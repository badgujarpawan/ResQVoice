"""Account portals use opaque, revocable server-side sessions."""

import hashlib
import hmac
import os
import re
import secrets
import time
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field
from db import db, uid

router = APIRouter(prefix="/api")
COOKIE = "rq_session"


def fail(code, message):
    raise HTTPException(code, message)


def digest(password, salt=None):
    salt = salt or secrets.token_hex(16)
    result = hashlib.scrypt(
        password.encode(), salt=bytes.fromhex(salt), n=2**14, r=8, p=1
    )
    return salt + "." + result.hex()


def email_field(value):
    value = value.strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
        fail(422, "Enter a valid email address.")
    return value


def phone_field(value):
    value = re.sub(r"[ ()-]", "", value)
    if not re.fullmatch(r"\+?\d{10,15}", value):
        fail(422, "Enter a valid mobile number with 10–15 digits.")
    return value


class Login(BaseModel):
    login: str = Field(min_length=1, max_length=160)
    password: str = Field(min_length=1, max_length=128)


class Register(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: str = Field(default="", max_length=160)
    phone: str = Field(default="", max_length=20)
    password: str = Field(min_length=8, max_length=128)


class Hospital(Register):
    hospital_name: str = Field(min_length=1, max_length=120)
    registration: str = Field(min_length=1, max_length=80)
    address: str = Field(min_length=1, max_length=200)
    city: str = Field(min_length=1, max_length=80)
    state: str = Field(min_length=1, max_length=80)


class Staff(Register):
    role: str = Field(pattern="^(desk|medical)$")


def key(request):
    return hashlib.sha256(request.cookies.get(COOKIE, "").encode()).hexdigest()


def issue(d, request, response, person_id, staff=False):
    token = secrets.token_urlsafe(32)
    d.run(
        "DELETE FROM sessions WHERE token=? OR expires<?",
        [key(request), int(time.time())],
    )
    d.run(
        "INSERT INTO sessions VALUES (?,?,?,?)",
        [
            hashlib.sha256(token.encode()).hexdigest(),
            None if staff else person_id,
            person_id if staff else None,
            int(time.time()) + 86400,
        ],
    )
    response.set_cookie(
        COOKIE,
        token,
        httponly=True,
        samesite="strict",
        secure=os.getenv("COOKIE_SECURE", "").lower() == "true",
        max_age=86400,
    )
    return {"ok": True}


def identity(d, request):
    token = d.one(
        "SELECT * FROM sessions WHERE token=? AND expires>?",
        [key(request), int(time.time())],
    )
    if not token:
        fail(401, "Please sign in or continue as a guest.")
    if token["staff_id"]:
        return d.one(
            """SELECT s.id,s.name,s.email,s.role,s.hospital_id,h.name AS hospital_name
                        FROM hospital_staff s JOIN hospitals h ON h.id=s.hospital_id WHERE s.id=?""",
            [token["staff_id"]],
        )
    user = d.one(
        "SELECT id,name,email,phone,guest FROM users WHERE id=?", [token["user_id"]]
    )
    return {**user, "role": "user"}


def require(d, request, *roles):
    actor = identity(d, request)
    if actor["role"] not in roles:
        fail(403, "Your portal does not have this permission.")
    return actor


@router.get("/auth/me")
def me(request: Request):
    with db() as d:
        return identity(d, request)


@router.post("/auth/guest")
def guest(request: Request, response: Response):
    with db() as d:
        person = uid()
        d.run("INSERT INTO users(id,name,guest) VALUES(?,?,1)", [person, "Guest"])
        return issue(d, request, response, person)


@router.post("/auth/user/register", status_code=201)
def register(data: Register, request: Request, response: Response):
    mail = email_field(data.email) if data.email else None
    phone = phone_field(data.phone) if data.phone else None
    if not (mail or phone):
        fail(422, "Enter an email or mobile number.")
    with db() as d:
        person = uid()
        inserted = d.run(
            "INSERT INTO users VALUES(?,?,?,?,?,0) ON CONFLICT DO NOTHING",
            [person, data.name.strip(), mail, phone, digest(data.password)],
        )
        if not inserted.rowcount:
            fail(409, "Email or mobile already registered.")
        return issue(d, request, response, person)


@router.post("/auth/user/login")
@router.post("/auth/hospital/login")
def login(data: Login, request: Request, response: Response):
    staff = "/hospital/" in request.url.path
    with db() as d:
        ident = data.login.strip().lower()
        if staff:
            row = d.one("SELECT * FROM hospital_staff WHERE email=?", [ident])
        elif "@" in ident:
            row = d.one("SELECT * FROM users WHERE email=?", [ident])
        else:
            row = d.one("SELECT * FROM users WHERE phone=?", [phone_field(ident)])
        if (
            not row
            or not row["password"]
            or not hmac.compare_digest(
                row["password"], digest(data.password, row["password"].split(".")[0])
            )
        ):
            fail(401, "Credentials do not match this portal.")
        return issue(d, request, response, row["id"], staff)


@router.post("/auth/hospital/register", status_code=201)
def register_hospital(data: Hospital, request: Request, response: Response):
    mail, phone = email_field(data.email), phone_field(data.phone)
    with db() as d:
        hid, sid = uid(), uid()
        saved = d.run(
            "INSERT INTO hospitals VALUES(?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
            [
                hid,
                data.hospital_name,
                data.registration,
                mail,
                phone,
                data.address,
                data.city,
                data.state,
            ],
        )
        if not saved.rowcount:
            fail(409, "Registration identifier already in use.")
        saved = d.run(
            "INSERT INTO hospital_staff VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING",
            [sid, hid, data.name, mail, digest(data.password), "admin"],
        )
        if not saved.rowcount:
            fail(409, "Staff email already in use.")
        return issue(d, request, response, sid, True)


@router.post("/auth/logout")
def logout(request: Request, response: Response):
    with db() as d:
        d.run("DELETE FROM sessions WHERE token=?", [key(request)])
    response.delete_cookie(COOKIE)
    return {"ok": True}


@router.get("/hospitals")
def directory(request: Request):
    with db() as d:
        require(d, request, "user")
        return d.all("SELECT id,name,city FROM hospitals ORDER BY name")


@router.get("/hospital/profile")
def profile(request: Request):
    with db() as d:
        a = require(d, request, "admin")
        return {
            "hospital": d.one("SELECT * FROM hospitals WHERE id=?", [a["hospital_id"]]),
            "staff": d.all(
                "SELECT id,name,email,role FROM hospital_staff WHERE hospital_id=? ORDER BY name",
                [a["hospital_id"]],
            ),
        }


class Profile(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    address: str = Field(min_length=1, max_length=200)
    city: str = Field(min_length=1, max_length=80)
    state: str = Field(min_length=1, max_length=80)
    phone: str = Field(min_length=10, max_length=20)


@router.put("/hospital/profile")
def update_profile(data: Profile, request: Request):
    with db() as d:
        a = require(d, request, "admin")
        d.run(
            "UPDATE hospitals SET name=?,address=?,city=?,state=?,phone=? WHERE id=?",
            [
                data.name,
                data.address,
                data.city,
                data.state,
                phone_field(data.phone),
                a["hospital_id"],
            ],
        )
        return {"ok": True}


@router.post("/hospital/staff", status_code=201)
def add_staff(data: Staff, request: Request):
    with db() as d:
        a = require(d, request, "admin")
        saved = d.run(
            "INSERT INTO hospital_staff VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING",
            [
                uid(),
                a["hospital_id"],
                data.name,
                email_field(data.email),
                digest(data.password),
                data.role,
            ],
        )
        if not saved.rowcount:
            fail(409, "Email already in use.")
        return {"ok": True}


@router.delete("/hospital/staff/{sid}")
def remove_staff(sid: str, request: Request):
    with db() as d:
        a = require(d, request, "admin")
        if not d.run(
            "DELETE FROM hospital_staff WHERE hospital_id=? AND id=? AND role<>'admin'",
            [a["hospital_id"], sid],
        ).rowcount:
            fail(404, "Staff member unavailable.")
        return {"ok": True}
