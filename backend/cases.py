import base64
import binascii
import io
import json
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal
from PIL import Image, ImageOps, UnidentifiedImageError
from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, Field, StringConstraints, model_validator
from auth import fail, identity, require
from db import db, uid, now
from extraction import NR, extract, observations

router = APIRouter(prefix="/api")
Short = Annotated[str, StringConstraints(max_length=500)]
Long = Annotated[str, StringConstraints(max_length=8000)]
Category = Literal["Medical", "Accident", "Fire", "Police/Safety", "Other"]
Status = Literal[
    "New Report", "Under Review", "Information Requested", "Demo Case Closed"
]


class Person(BaseModel):
    label: Short
    injuries: Long = NR
    symptoms: Long = NR
    consciousness: Long = NR
    breathing: Long = NR


class Draft(BaseModel):
    draft_key: str = Field(min_length=8, max_length=80)
    original: str = Field(min_length=1, max_length=8000)
    corrected: str = Field(min_length=1, max_length=8000)
    language: Literal["en", "hi", "mr", "mix"]
    category: Category
    count_people: int | None = Field(default=None, ge=1, le=1000000)
    persons: list[Person] = Field(default_factory=list, max_length=50)
    notes: Long = NR
    place: Short = NR
    gps_consent: bool = False
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    accuracy: float | None = Field(default=None, ge=0)
    question: Short = ""
    answer: Short = ""
    photo: str | None = None
    sample: bool = False

    @model_validator(mode="after")
    def coherent(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Both coordinates are required.")
        if not self.gps_consent and any(
            x is not None for x in (self.latitude, self.longitude, self.accuracy)
        ):
            raise ValueError("GPS consent is required.")
        if self.count_people is not None and len(self.persons) > self.count_people:
            raise ValueError("Person records exceed the reported total.")
        return self


class Confirm(BaseModel):
    confirmed: Literal[True]
    hospital_id: str | None = None
    share_consent: bool = False


class Message(BaseModel):
    text: str = Field(min_length=1, max_length=8000)


class StatusChange(BaseModel):
    status: Status


def audit(d, rid, actor, action):
    d.run(
        "INSERT INTO audit_logs VALUES (?,?,?,?,?)",
        [uid(), rid, actor["id"], action, now()],
    )


def access(d, rid, a, hospital=False, lock=False):
    sql = "SELECT * FROM emergency_reports WHERE id=? AND "
    sql += "hospital_id=? AND confirmed IS NOT NULL" if hospital else "owner=?"
    if lock and d.pg:
        sql += " FOR UPDATE"
    row = d.one(sql, [rid, a["hospital_id"] if hospital else a["id"]])
    if not row:
        fail(404, "Report unavailable.")
    return row


def write_fields(d, rid, a, v):
    ext = extract(v.corrected)
    d.run(
        "UPDATE emergency_reports SET category=?,count_people=?,notes=?,extracted=?,sample=? WHERE id=?",
        [
            v.category,
            v.count_people,
            v.notes,
            json.dumps(ext, ensure_ascii=False),
            int(v.sample),
            rid,
        ],
    )
    for table in [
        "affected_persons",
        "report_locations",
        "report_transcripts",
        "follow_up_questions",
    ]:
        d.run(f"DELETE FROM {table} WHERE report_id=?", [rid])
    d.run(
        "INSERT INTO report_locations VALUES(?,?,?,?,?)",
        [rid, v.place, v.latitude, v.longitude, v.accuracy],
    )
    d.run(
        "INSERT INTO report_transcripts VALUES(?,?,?,?)",
        [rid, v.original, v.corrected, v.language],
    )
    d.run("INSERT INTO follow_up_questions VALUES(?,?,?)", [rid, v.question, v.answer])
    for pos, p in enumerate(v.persons):
        pid = uid()
        d.run(
            "INSERT INTO affected_persons VALUES(?,?,?,?,?,?,?)",
            [pid, rid, pos, p.label, p.symptoms, p.consciousness, p.breathing],
        )
        d.run("INSERT INTO reported_injuries VALUES(?,?,?)", [uid(), pid, p.injuries])
    d.run("UPDATE uploaded_files SET report_id=NULL WHERE report_id=?", [rid])
    if (
        v.photo
        and not d.run(
            "UPDATE uploaded_files SET report_id=? WHERE id=? AND owner=? AND report_id IS NULL",
            [rid, v.photo, a["id"]],
        ).rowcount
    ):
        fail(422, "Photo unavailable. Remove it or retry the upload.")


def detail(d, r):
    rid = r["id"]
    result = {**r, "extracted": json.loads(r["extracted"])}
    result.pop("owner")
    result.pop("draft_key")
    result["location"] = d.one(
        "SELECT place,latitude,longitude,accuracy FROM report_locations WHERE report_id=?",
        [rid],
    )
    result["transcript"] = d.one(
        "SELECT original,corrected,language FROM report_transcripts WHERE report_id=?",
        [rid],
    )
    result["followup"] = d.one(
        "SELECT question,answer FROM follow_up_questions WHERE report_id=?", [rid]
    )
    result["persons"] = d.all(
        """SELECT label,symptoms,consciousness,breathing,description AS injuries FROM affected_persons
                    JOIN reported_injuries ON person_id=affected_persons.id WHERE report_id=? ORDER BY position""",
        [rid],
    )
    result["photos"] = d.all("SELECT id FROM uploaded_files WHERE report_id=?", [rid])
    result["updates"] = d.all(
        "SELECT kind,content,created FROM hospital_case_updates WHERE report_id=? ORDER BY created",
        [rid],
    )
    result["paramedic"] = [
        {**p, "fields": json.loads(p["fields"])}
        for p in d.all(
            "SELECT statement,fields,confirmed FROM paramedic_updates WHERE report_id=? AND confirmed IS NOT NULL ORDER BY confirmed",
            [rid],
        )
    ]
    result["hospital"] = d.one(
        "SELECT name,city FROM hospitals WHERE id=?", [r["hospital_id"]]
    )
    missing = [
        label
        for label, val in [
            ("Location", result["location"]["place"]),
            ("People affected", r["count_people"]),
        ]
        if val in (None, "", NR)
    ]
    if not result["persons"]:
        missing.extend(["Individual injuries", "Consciousness", "Breathing"])
    for p in result["persons"]:
        missing.extend(
            f"{p['label']} · {k}"
            for k in ("injuries", "symptoms", "consciousness", "breathing")
            if p[k] in ("", NR)
        )
    result["missing"] = missing
    return result


@router.post("/reports", status_code=201)
def create(v: Draft, request: Request):
    with db() as d:
        a = require(d, request, "user")
        rid = "RQ-" + now()[:4] + "-" + uid()[:16].upper()
        saved = d.run(
            """INSERT INTO emergency_reports(id,owner,draft_key,category,created,status,notes,extracted)
                      VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(owner,draft_key) DO NOTHING""",
            [rid, a["id"], v.draft_key, v.category, now(), "Draft", NR, "{}"],
        )
        if not saved.rowcount:
            return d.one(
                "SELECT id,status FROM emergency_reports WHERE owner=? AND draft_key=?",
                [a["id"], v.draft_key],
            )
        write_fields(d, rid, a, v)
        audit(d, rid, a, "Draft created")
        return {"id": rid, "status": "Draft"}


@router.get("/reports")
def mine(request: Request):
    with db() as d:
        a = require(d, request, "user")
        return [
            detail(d, r)
            for r in d.all(
                "SELECT * FROM emergency_reports WHERE owner=? AND status<>'Cancelled' ORDER BY created DESC",
                [a["id"]],
            )
        ]


@router.post("/reports/duplicates")
def duplicates(v: Draft, request: Request):
    with db() as d:
        a = require(d, request, "user")
        cutoff = (datetime.now(timezone.utc) - timedelta(minutes=10)).isoformat()
        rows = d.all(
            """SELECT r.id,r.status,r.category,l.place,t.corrected FROM emergency_reports r
                    JOIN report_locations l ON r.id=l.report_id JOIN report_transcripts t ON r.id=t.report_id
                    WHERE r.owner=? AND r.draft_key<>? AND r.created>=? AND r.status<>'Cancelled'""",
            [a["id"], v.draft_key, cutoff],
        )
        return [
            {"id": r["id"], "status": r["status"]}
            for r in rows
            if r["corrected"].casefold() == v.corrected.casefold()
            or (
                v.place != NR
                and v.place.casefold() == r["place"].casefold()
                and v.category == r["category"]
            )
        ]


@router.put("/reports/{rid}")
def edit(rid: str, v: Draft, request: Request):
    with db() as d:
        a = require(d, request, "user")
        if access(d, rid, a, lock=True)["status"] != "Draft":
            fail(409, "Only drafts can be edited.")
        write_fields(d, rid, a, v)
        audit(d, rid, a, "Draft edited")
        return {"id": rid}


@router.post("/reports/{rid}/confirm")
def confirm(rid: str, v: Confirm, request: Request):
    with db() as d:
        a = require(d, request, "user")
        row = access(d, rid, a, lock=True)
        if row["confirmed"]:
            return {"id": rid, "status": row["status"]}
        if row["status"] != "Draft":
            fail(409, "This draft is closed.")
        if v.hospital_id and not v.share_consent:
            fail(422, "Select sharing consent first.")
        if v.hospital_id and not d.one(
            "SELECT id FROM hospitals WHERE id=?", [v.hospital_id]
        ):
            fail(422, "Demo hospital unavailable.")
        d.run(
            "UPDATE emergency_reports SET hospital_id=?,confirmed=?,status='New Report' WHERE id=?",
            [v.hospital_id, now(), rid],
        )
        audit(
            d,
            rid,
            a,
            "User confirmed report"
            + (
                " and consented to demo hospital sharing"
                if v.hospital_id
                else " privately"
            ),
        )
        return {"id": rid, "status": "New Report"}


@router.post("/reports/{rid}/cancel")
def cancel(rid: str, request: Request):
    with db() as d:
        a = require(d, request, "user")
        if access(d, rid, a, lock=True)["status"] != "Draft":
            fail(409, "Only drafts can be cancelled.")
        d.run("UPDATE emergency_reports SET status='Cancelled' WHERE id=?", [rid])
        audit(d, rid, a, "Draft cancelled")
        return {"ok": True}


@router.delete("/reports/{rid}")
def delete_report(rid: str, request: Request):
    with db() as d:
        a = require(d, request, "user")
        access(d, rid, a, lock=True)
        d.run("DELETE FROM emergency_reports WHERE id=?", [rid])
        return {"ok": True}


@router.get("/reports/{rid}")
@router.get("/hospital/cases/{rid}")
def read_report(rid: str, request: Request):
    hospital = "/hospital/" in request.url.path
    with db() as d:
        a = require(
            d, request, *("admin", "desk", "medical") if hospital else ("user",)
        )
        return detail(d, access(d, rid, a, hospital))


@router.get("/hospital/cases")
def cases(request: Request):
    with db() as d:
        a = require(d, request, "admin", "desk", "medical")
        return [
            detail(d, r)
            for r in d.all(
                "SELECT * FROM emergency_reports WHERE hospital_id=? AND confirmed IS NOT NULL ORDER BY confirmed DESC",
                [a["hospital_id"]],
            )
        ]


def action(rid, request, kind, content, status=None, medical=False):
    with db() as d:
        roles = ("admin", "desk", "medical") if medical else ("admin", "desk")
        a = require(d, request, *roles)
        access(d, rid, a, True, lock=True)
        if status:
            d.run("UPDATE emergency_reports SET status=? WHERE id=?", [status, rid])
        d.run(
            "INSERT INTO hospital_case_updates VALUES(?,?,?,?,?,?)",
            [uid(), rid, a["id"], kind, content, now()],
        )
        audit(d, rid, a, kind)
        return {"ok": True}


@router.post("/hospital/cases/{rid}/review")
def review(rid: str, request: Request):
    return action(rid, request, "Desk review", "Marked as reviewed", "Under Review")


@router.post("/hospital/cases/{rid}/notes")
def notes(rid: str, data: Message, request: Request):
    return action(rid, request, "Simulated case note", data.text, medical=True)


@router.put("/hospital/cases/{rid}/status")
def change(rid: str, data: StatusChange, request: Request):
    return action(rid, request, "Demo status changed", data.status, data.status)


@router.get("/reports/{rid}/audit-log")
def log(rid: str, request: Request):
    with db() as d:
        a = identity(d, request)
        access(d, rid, a, a["role"] != "user")
        return d.all(
            "SELECT action,created FROM audit_logs WHERE report_id=? ORDER BY created",
            [rid],
        )


class Observations(BaseModel):
    blood_pressure: Short = NR
    pulse: Short = NR
    consciousness: Long = NR
    breathing: Long = NR
    observations: Long = NR


@router.post("/reports/{rid}/paramedic-updates", status_code=201)
def paramedic(rid: str, v: Message, request: Request):
    with db() as d:
        a = require(d, request, "user")
        if not access(d, rid, a)["confirmed"]:
            fail(409, "Confirm the report first.")
        fields = observations(v.text)
        pid = uid()
        d.run(
            "INSERT INTO paramedic_updates VALUES(?,?,?,?,?,?,NULL)",
            [pid, rid, a["id"], v.text, json.dumps(fields), now()],
        )
        audit(d, rid, a, "Paramedic draft created")
        return {"id": pid, "fields": fields}


class ConfirmObservations(BaseModel):
    confirmed: Literal[True]
    fields: Observations


@router.post("/paramedic-updates/{pid}/confirm")
def confirm_observations(pid: str, v: ConfirmObservations, request: Request):
    with db() as d:
        a = require(d, request, "user")
        row = d.one(
            "SELECT * FROM paramedic_updates WHERE id=? AND author=?", [pid, a["id"]]
        )
        if not row:
            fail(404, "Update unavailable.")
        changed = d.run(
            "UPDATE paramedic_updates SET fields=?,confirmed=? WHERE id=? AND confirmed IS NULL",
            [v.fields.model_dump_json(), now(), pid],
        )
        if changed.rowcount:
            audit(d, row["report_id"], a, "Paramedic observation confirmed")
        return {"ok": True}


class Upload(BaseModel):
    image: str = Field(min_length=4, max_length=2800000)


@router.post("/uploads", status_code=201)
def upload(data: Upload, request: Request):
    with db() as d:
        a = require(d, request, "user")
        try:
            raw = base64.b64decode(data.image, validate=True)
            if len(raw) > 2 * 1024 * 1024:
                fail(413, "Image exceeds 2 MiB.")
            with Image.open(io.BytesIO(raw)) as image:
                if (
                    image.format not in ("JPEG", "PNG")
                    or image.width * image.height > 16_000_000
                ):
                    fail(422, "Choose a JPEG or PNG up to 16 megapixels.")
                image.thumbnail((1600, 1600))
                clean = ImageOps.exif_transpose(image).convert("RGB")
                out = io.BytesIO()
                clean.save(out, format="JPEG", quality=82)
        except (
            ValueError,
            OSError,
            UnidentifiedImageError,
            Image.DecompressionBombError,
            binascii.Error,
        ):
            fail(422, "Image could not be read. Choose another JPEG or PNG.")
        pid = uid()
        d.run(
            "INSERT INTO uploaded_files VALUES(?,?,NULL,?)",
            [pid, a["id"], base64.b64encode(out.getvalue()).decode()],
        )
        return {"id": pid}


@router.get("/uploads/{pid}")
def image_file(pid: str, request: Request):
    with db() as d:
        a = identity(d, request)
        row = d.one("SELECT * FROM uploaded_files WHERE id=?", [pid])
        if not row:
            fail(404, "Image unavailable.")
        if a["role"] != "user":
            access(d, row["report_id"], a, True)
        elif row["owner"] != a["id"]:
            fail(404, "Image unavailable.")
        return Response(
            base64.b64decode(row["payload"]),
            media_type="image/jpeg",
            headers={"Cache-Control": "no-store"},
        )
