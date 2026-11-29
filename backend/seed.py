from auth import digest
from db import db, migrate, demo


def seed():
    migrate()
    if not demo():
        return
    with db() as d:
        if not d.one("SELECT id FROM users WHERE id='demo-user'"):
            d.run(
                "INSERT INTO users VALUES (?,?,?,?,?,0) ON CONFLICT DO NOTHING",
                [
                    "demo-user",
                    "Demo Reporter",
                    "user@resqvoice.demo",
                    None,
                    digest("DemoUser123!"),
                ],
            )
        for hid, name, city in [
            ("pune", "Demo Hinjewadi Hospital", "Pune"),
            ("chopda", "Demo Valley Hospital", "Chopda"),
        ]:
            d.run(
                "INSERT INTO hospitals VALUES (?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING",
                [
                    hid,
                    name,
                    "DEMO-" + hid,
                    hid + "@resqvoice.demo",
                    "0000000000",
                    "Fictional campus",
                    city,
                    "Maharashtra",
                ],
            )
        for user, role, hid in [
            ("hospital", "admin", "pune"),
            ("desk", "desk", "pune"),
            ("medical", "medical", "pune"),
            ("valley", "admin", "chopda"),
        ]:
            if not d.one("SELECT id FROM hospital_staff WHERE id=?", [user]):
                d.run(
                    "INSERT INTO hospital_staff VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING",
                    [
                        user,
                        hid,
                        role.title() + " Demo",
                        user + "@resqvoice.demo",
                        digest("DemoHospital123!"),
                        role,
                    ],
                )


if __name__ == "__main__":
    seed()
    print("Schema and demo accounts ready.")
