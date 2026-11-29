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
