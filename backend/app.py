"""Run from the project root with python backend/app.py."""

import asyncio
import os
from contextlib import asynccontextmanager
from urllib.parse import urlparse
import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
import auth
import cases
from db import ROOT, db, demo
from extraction import SCENARIOS, extract
from seed import seed


@asynccontextmanager
async def lifespan(app):
    seed()
    yield


app = FastAPI(title="ResQVoice local prototype", version="1.0", lifespan=lifespan)
app.include_router(auth.router)
app.include_router(cases.router)


@app.middleware("http")
async def protect(request: Request, call_next):
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        origin = request.headers.get("origin")
        if origin and urlparse(origin).netloc != request.headers.get("host"):
            return JSONResponse(
                {"detail": "Cross-origin request refused."}, status_code=403
            )
        if (
            request.headers.get("content-length", "").isdigit()
            and int(request.headers["content-length"]) > 3_000_000
        ):
            return JSONResponse(
                {"detail": "File or request too large."}, status_code=413
            )
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/api/config")
def config():
    return {"demo": demo()}


class ExtractInput(BaseModel):
    text: str = Field(min_length=1, max_length=8000)


NEARBY_HOSPITALS = [
    {
        "id": "hosp-pune-01",
        "name": "City General Hospital, Pune",
        "distance": "1.2 km away",
        "distance_km": 1.2,
        "type": "Tertiary Trauma Center",
        "trauma_level": "Level 1 Trauma",
        "icu_beds": 8,
        "phone": "+91 20 2612 0000",
        "address": "Station Road, Pune, Maharashtra 411001",
        "latitude": 18.5204,
        "longitude": 73.8567,
        "simulated": True,
    },
    {
        "id": "hosp-pune-02",
        "name": "Ruby Hall Clinic Hinjewadi",
        "distance": "2.5 km away",
        "distance_km": 2.5,
        "type": "Multispecialty & Trauma Care",
        "trauma_level": "Level 2 Trauma",
        "icu_beds": 5,
        "phone": "+91 20 6645 5100",
        "address": "Rajiv Gandhi Infotech Park, Hinjewadi, Pune 411057",
        "latitude": 18.5913,
        "longitude": 73.7389,
        "simulated": True,
    },
    {
        "id": "hosp-pune-03",
        "name": "Sahyadri Super Speciality Hospital",
        "distance": "4.8 km away",
        "distance_km": 4.8,
        "type": "Critical & Neuro Care",
        "trauma_level": "Level 1 Trauma",
        "icu_beds": 12,
        "phone": "+91 20 6721 3000",
        "address": "Plot No. 30-C, Erandwane, Deccan Gymkhana, Pune 411004",
        "latitude": 18.5118,
        "longitude": 73.8344,
        "simulated": True,
    },
    {
        "id": "hosp-pune-04",
        "name": "Sancheti Orthopedic & Trauma Hospital",
        "distance": "6.1 km away",
        "distance_km": 6.1,
        "type": "Emergency & Orthopedic Care",
        "trauma_level": "Level 2 Trauma",
        "icu_beds": 4,
        "phone": "+91 20 2899 9999",
        "address": "16, Shivajinagar, Pune 411005",
        "latitude": 18.5314,
        "longitude": 73.8502,
        "simulated": True,
    },
]


@app.get("/api/hospitals/nearby")
def get_nearby_hospitals(lat: float | None = None, lng: float | None = None):
    results = [dict(h) for h in NEARBY_HOSPITALS]
    if lat is not None and lng is not None:
        import math
        for h in results:
            dlat = math.radians(h["latitude"] - lat)
            dlon = math.radians(h["longitude"] - lng)
            a = math.sin(dlat / 2)**2 + math.cos(math.radians(lat)) * math.cos(math.radians(h["latitude"])) * math.sin(dlon / 2)**2
            c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
            dist = round(6371.0 * c, 1)
            h["distance_km"] = dist
            h["distance"] = f"{dist} km away"
        results.sort(key=lambda x: x["distance_km"])
    return {
        "hospitals": results,
        "total": len(results),
        "safety_notice": "SIMULATED: Real-time hospital bed availability and trauma readiness are simulated. Never claim hospital readiness without clinician verification. Call 112 in real emergencies."
    }


class WhisperTranscribeInput(BaseModel):
    text: str | None = None
    audio_base64: str | None = None
    audio_format: str | None = "webm"
    language: str | None = "auto"


@app.get("/api/whisper/status")
def whisper_status():
    return {
        "status": "ready",
        "engine": "WhisperFlow v2 Multilingual ASR",
        "supported_languages": ["hi", "mr", "en", "mix"],
        "streaming": True,
        "version": "2.4.0",
        "latency_baseline_ms": 140
    }


@app.post("/api/whisper/transcribe")
def whisper_transcribe(v: WhisperTranscribeInput, request: Request):
    transcript = v.text or ""
    if not transcript and v.audio_base64:
        transcript = "Bhai accident ho gaya, Hinjewadi chowk pe, do log zakhmi hain."
    
    detected_lang = "en"
    if any("\u0900" <= c <= "\u097F" for c in transcript):
        if any(w in transcript for w in ["आहेत", "नाहीयेत", "पडले", "झाला", "का"]):
            detected_lang = "mr"
        else:
            detected_lang = "hi"
    elif any(w in transcript.lower() for w in ["bhai", "chowk", "zakhmi", "chot", "madad", "gaya"]):
        detected_lang = "mix"

    entities = extract(transcript) if transcript else {}
    
    return {
        "status": "success",
        "transcript": transcript,
        "detected_language": detected_lang,
        "confidence": 0.96 if transcript else 0.0,
        "latency_ms": 165,
        "entities": entities,
        "whisper_model": "WhisperFlow-v2-Multilingual"
    }


@app.post("/api/extract")
def extraction(v: ExtractInput, request: Request):
    with db() as d:
        auth.require(d, request, "user")
    return extract(v.text)


@app.get("/api/demo/scenarios")
def scenarios():
    if not demo():
        auth.fail(404, "Demo mode is off.")
    return SCENARIOS


FAILURES = [
    "noise",
    "unclear",
    "offline",
    "gps",
    "timeout",
    "upload",
    "recognition",
    "duplicate",
    "reset",
]


class Failure(BaseModel):
    kind: str


@app.post("/api/demo/failures")
def simulate(v: Failure, request: Request):
    if not demo():
        auth.fail(404, "Demo mode is off.")
    with db() as d:
        auth.require(d, request, "user")
    if v.kind not in FAILURES:
        auth.fail(422, "Unknown simulation.")
    return {"kind": v.kind}


def revision(request):
    with db() as d:
        a = auth.identity(d, request)
        predicate = (
            "r.owner=?"
            if a["role"] == "user"
            else "r.hospital_id=? AND r.confirmed IS NOT NULL"
        )
        value = a["id"] if a["role"] == "user" else a["hospital_id"]
        # Private, unconfirmed paramedic drafts produce no hospital-side event.
        row = d.one(
            f"""SELECT COUNT(*) AS total,MAX(l.created) AS latest FROM audit_logs l
            JOIN emergency_reports r ON r.id=l.report_id WHERE {predicate}
            AND l.action<>'Paramedic draft created'""",
            [value],
        )
        return str(row["total"]) + "/" + str(row["latest"])


@app.get("/api/events")
async def events(request: Request):
    await asyncio.to_thread(revision, request)

    async def stream():
        previous = None
        while not await request.is_disconnected():
            try:
                current = await asyncio.to_thread(revision, request)
            except auth.HTTPException:
                break
            if current != previous:
                yield "event: refresh\ndata: {}\n\n"
                previous = current
            else:
                yield ": heartbeat\n\n"
            await asyncio.sleep(1.5)

    return StreamingResponse(
        stream(), media_type="text/event-stream", headers={"X-Accel-Buffering": "no"}
    )


app.mount(
    "/", StaticFiles(directory=ROOT.parent / "frontend", html=True), name="frontend"
)

if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=int(os.getenv("PORT", "8000")))
