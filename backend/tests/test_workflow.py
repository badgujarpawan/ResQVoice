"""Execute with python -m unittest discover -s backend/tests -v from the project root."""

import base64
import io
import os
import sys
import tempfile
import unittest
from pathlib import Path
from urllib.parse import urlencode
from uuid import uuid4
from unittest.mock import patch
from fastapi.testclient import TestClient
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app import app
from seed import seed
from extraction import SCENARIOS, NR, extract


class Workflow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp = tempfile.TemporaryDirectory()
        cls.pg = os.environ.get("TEST_DATABASE_URL")
        test_url = ""
        if cls.pg:
            import psycopg

            cls.schema = "rq_test_" + uuid4().hex
            with psycopg.connect(cls.pg, autocommit=True) as conn:
                conn.execute("CREATE SCHEMA " + cls.schema)
            test_url = (
                cls.pg
                + ("&" if "?" in cls.pg else "?")
                + urlencode({"options": "-csearch_path=" + cls.schema})
            )
        cls.env = patch.dict(
            os.environ,
            {
                "SQLITE_PATH": str(Path(cls.temp.name) / "test.db"),
                "DATABASE_URL": test_url,
                "DEMO_MODE": "true",
                "COOKIE_SECURE": "false",
            },
        )
        cls.env.start()
        seed()
        seed()  # Migrations and seeding can run again.

    @classmethod
    def tearDownClass(cls):
        cls.env.stop()
        if cls.pg:
            import psycopg

            with psycopg.connect(cls.pg, autocommit=True) as conn:
                conn.execute("DROP SCHEMA " + cls.schema + " CASCADE")
        cls.temp.cleanup()

    def login(self, user="user"):
        c = TestClient(app)
        self.addCleanup(c.close)
        portal = "user" if user == "user" else "hospital"
        pwd = "DemoUser123!" if portal == "user" else "DemoHospital123!"
        r = c.post(
            "/api/auth/" + portal + "/login",
            json={"login": user + "@resqvoice.demo", "password": pwd},
        )
        self.assertEqual(r.status_code, 200, r.text)
        return c

    def payload(self):
        return {
            "draft_key": uuid4().hex,
            "original": SCENARIOS[0]["text"],
            "corrected": SCENARIOS[0]["text"],
            "language": "mix",
            "category": "Accident",
            "place": "Hinjewadi Chowk",
            "count_people": 2,
            "persons": [{"label": "Person 1"}, {"label": "Person 2"}],
            "sample": True,
        }

    def new(self, c):
        v = self.payload()
        r = c.post("/api/reports", json=v)
        self.assertEqual(r.status_code, 201, r.text)
        return r.json()["id"], v

    def test_portals_and_sessions(self):
        u = self.login()
        self.assertEqual(u.get("/api/hospital/cases").status_code, 403)
        self.assertEqual(
            u.post(
                "/api/auth/hospital/login",
                json={"login": "user@resqvoice.demo", "password": "DemoUser123!"},
            ).status_code,
            401,
        )
        s = self.login("desk")
        self.assertEqual(s.get("/api/reports").status_code, 403)
        self.assertEqual(s.get("/api/hospital/profile").status_code, 403)
        self.assertEqual(
            u.post(
                "/api/auth/logout", headers={"origin": "https://elsewhere.example"}
            ).status_code,
            403,
        )
        u.post("/api/auth/logout")
        self.assertEqual(u.get("/api/auth/me").status_code, 401)

    def test_consent_isolation_status_and_idempotence(self):
        u = self.login()
        desk = self.login("desk")
        other = self.login("valley")
        rid, v = self.new(u)
        self.assertEqual(u.post("/api/reports", json=v).json()["id"], rid)
        self.assertEqual(desk.get("/api/hospital/cases/" + rid).status_code, 404)
        prefix = "/api/reports/" + rid
        consent = {"confirmed": True, "hospital_id": "pune", "share_consent": True}
        self.assertEqual(
            u.post(
                prefix + "/confirm", json={**consent, "share_consent": False}
            ).status_code,
            422,
        )
        self.assertEqual(u.put(prefix, json=v).status_code, 200)
        for _ in range(2):
            self.assertEqual(u.post(prefix + "/confirm", json=consent).status_code, 200)
        case = "/api/hospital/cases/" + rid
        self.assertEqual(other.get(case).status_code, 404)
        self.assertEqual(
            other.put(case + "/status", json={"status": "Under Review"}).status_code,
            404,
        )
        self.assertEqual(desk.get(case).json()["persons"][1]["injuries"], NR)
        self.assertEqual(desk.post(case + "/review").status_code, 200)
        self.assertEqual(u.get(prefix).json()["status"], "Under Review")
        self.assertEqual(
            desk.post(
                case + "/notes", json={"text": "Demo record reviewed."}
            ).status_code,
            200,
        )
        self.assertEqual(
            desk.put(case + "/status", json={"status": "Demo Case Closed"}).status_code,
            200,
        )
        self.assertEqual(u.get(prefix).json()["status"], "Demo Case Closed")
        self.assertGreaterEqual(len(u.get(prefix + "/audit-log").json()), 6)
        self.assertEqual(u.put(prefix, json=v).status_code, 409)
        self.assertEqual(u.delete(prefix).status_code, 200)
        self.assertEqual(desk.get(case).status_code, 404)

    def test_private_guest_and_paramedic(self):
        u = TestClient(app)
        self.addCleanup(u.close)
        self.assertEqual(u.post("/api/auth/guest").status_code, 200)
        rid, _ = self.new(u)
        prefix = "/api/reports/" + rid
        self.assertEqual(
            u.post(prefix + "/confirm", json={"confirmed": True}).status_code, 200
        )
        self.assertEqual(
            self.login("hospital").get("/api/hospital/cases/" + rid).status_code, 404
        )
        stranger = self.login()
        self.assertEqual(stranger.get(prefix).status_code, 404)
        p = u.post(
            prefix + "/paramedic-updates",
            json={"text": "BP 90 by 60, patient conscious."},
        ).json()
        self.assertEqual(u.get(prefix).json()["paramedic"], [])
        self.assertEqual(p["fields"]["blood_pressure"], "90/60")
        self.assertEqual(p["fields"]["pulse"], NR)
        confirm = "/api/paramedic-updates/" + p["id"] + "/confirm"
        data = {"confirmed": True, "fields": p["fields"]}
        self.assertEqual(stranger.post(confirm, json=data).status_code, 404)
        self.assertEqual(u.post(confirm, json=data).status_code, 200)
        self.assertEqual(len(u.get(prefix).json()["paramedic"]), 1)

    def test_demo_inputs_and_conservative_extraction(self):
        one, two, three = [extract(s["text"]) for s in SCENARIOS]
        self.assertEqual(
            (one["category"], one["count_people"], one["place"]),
            ("Accident", 2, "Hinjewadi Chowk"),
        )
        self.assertEqual(one["persons"][0]["injuries"], NR)
        self.assertTrue(two["urgent"])
        self.assertEqual(two["category"], "Medical")
        self.assertIn("बोलत नाही", two["persons"][0]["consciousness"])
        self.assertTrue(three["urgent"])
        self.assertIsNone(three["count_people"])
        self.assertEqual(three["place"], NR)
        self.assertEqual(extract("Something happened.")["category"], "Other")
        p = extract("Two people. Person 1: leg injury. Person 2: head injury.")[
            "persons"
        ]
        self.assertIn("leg injury", p[0]["injuries"])
        self.assertIn("head injury", p[1]["injuries"])

    def test_photo_validation_and_privacy(self):
        u = self.login()
        v = self.payload()
        bad = u.post("/api/uploads", json={"image": "bm90YW5pbWFnZQ=="})
        self.assertEqual(bad.status_code, 422)
        stream = io.BytesIO()
        Image.new("RGB", (4, 4)).save(stream, "PNG")
        image = u.post(
            "/api/uploads", json={"image": base64.b64encode(stream.getvalue()).decode()}
        ).json()["id"]
        v["photo"] = image
        rid = u.post("/api/reports", json=v).json()["id"]
        u.post(
            "/api/reports/" + rid + "/confirm",
            json={"confirmed": True, "hospital_id": "pune", "share_consent": True},
        )
        self.assertEqual(
            self.login("medical").get("/api/uploads/" + image).headers["content-type"],
            "image/jpeg",
        )
        self.assertEqual(
            self.login("valley").get("/api/uploads/" + image).status_code, 404
        )
        self.assertEqual(
            self.login("medical")
            .post("/api/hospital/cases/" + rid + "/review")
            .status_code,
            403,
        )
        self.assertEqual(
            self.login("medical")
            .post(
                "/api/hospital/cases/" + rid + "/notes",
                json={"text": "Pre-arrival demo note"},
            )
            .status_code,
            200,
        )

    def test_registration_admin_and_duplicates(self):
        c = TestClient(app)
        self.addCleanup(c.close)
        creds = {"name": "Reporter", "phone": "9123456789", "password": "Example123!"}
        self.assertEqual(c.post("/api/auth/user/register", json=creds).status_code, 201)
        self.assertEqual(
            c.post(
                "/api/auth/user/login",
                json={"login": creds["phone"], "password": creds["password"]},
            ).status_code,
            200,
        )
        rid, v = self.new(c)
        v["draft_key"] = uuid4().hex
        self.assertIn(
            rid, [r["id"] for r in c.post("/api/reports/duplicates", json=v).json()]
        )
        self.assertEqual(c.post("/api/reports/" + rid + "/cancel").status_code, 200)
        self.assertEqual(
            c.post(
                "/api/reports/" + rid + "/confirm", json={"confirmed": True}
            ).status_code,
            409,
        )
        h = {
            **creds,
            "email": "admin@example.test",
            "registration": "TEST-001",
            "hospital_name": "Fictional",
            "address": "Demo Road",
            "city": "Pune",
            "state": "MH",
        }
        self.assertEqual(c.post("/api/auth/hospital/register", json=h).status_code, 201)
        self.assertEqual(c.get("/api/hospital/cases").json(), [])
        s = {**creds, "name": "Desk", "email": "desk@example.test", "role": "desk"}
        self.assertEqual(c.post("/api/hospital/staff", json=s).status_code, 201)
        staff = c.get("/api/hospital/profile").json()["staff"]
        sid = next(row["id"] for row in staff if row["role"] == "desk")
        self.assertEqual(c.delete("/api/hospital/staff/" + sid).status_code, 200)

    def test_demo_guard_and_location_validation(self):
        u = self.login()
        for kind in [
            "noise",
            "unclear",
            "offline",
            "gps",
            "timeout",
            "upload",
            "recognition",
            "duplicate",
            "reset",
        ]:
            self.assertEqual(
                u.post("/api/demo/failures", json={"kind": kind}).json()["kind"], kind
            )
        with patch.dict(os.environ, {"DEMO_MODE": "false"}):
            self.assertEqual(u.get("/api/demo/scenarios").status_code, 404)
            self.assertEqual(
                u.post("/api/demo/failures", json={"kind": "gps"}).status_code, 404
            )
        self.assertEqual(
            u.post(
                "/api/reports", json={**self.payload(), "latitude": 18, "longitude": 74}
            ).status_code,
            422,
        )


if __name__ == "__main__":
    unittest.main()
