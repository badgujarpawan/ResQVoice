CREATE TABLE hospitals (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, registration TEXT NOT NULL UNIQUE,
 email TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, city TEXT NOT NULL, state TEXT NOT NULL
);
CREATE TABLE users (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE, phone TEXT UNIQUE,
 password TEXT, guest INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE hospital_staff (
 id TEXT PRIMARY KEY, hospital_id TEXT NOT NULL REFERENCES hospitals(id), name TEXT NOT NULL,
 email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','desk','medical'))
);
CREATE TABLE sessions (
 token TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
 staff_id TEXT REFERENCES hospital_staff(id) ON DELETE CASCADE, expires BIGINT NOT NULL,
 CHECK ((user_id IS NULL) <> (staff_id IS NULL))
);
CREATE TABLE emergency_reports (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 draft_key TEXT NOT NULL, category TEXT NOT NULL, hospital_id TEXT REFERENCES hospitals(id),
 created TEXT NOT NULL, confirmed TEXT, status TEXT NOT NULL,
 count_people INTEGER, notes TEXT NOT NULL, extracted TEXT NOT NULL,
 sample INTEGER NOT NULL DEFAULT 0, UNIQUE(owner,draft_key)
);
CREATE INDEX hospital_cases ON emergency_reports(hospital_id,confirmed);
CREATE TABLE affected_persons (
 id TEXT PRIMARY KEY, report_id TEXT NOT NULL REFERENCES emergency_reports(id) ON DELETE CASCADE,
 position INTEGER NOT NULL, label TEXT NOT NULL, symptoms TEXT NOT NULL, consciousness TEXT NOT NULL, breathing TEXT NOT NULL,
 UNIQUE(report_id,position)
);
CREATE TABLE reported_injuries (
 id TEXT PRIMARY KEY, person_id TEXT NOT NULL REFERENCES affected_persons(id) ON DELETE CASCADE, description TEXT NOT NULL
);
CREATE TABLE report_locations (
 report_id TEXT PRIMARY KEY REFERENCES emergency_reports(id) ON DELETE CASCADE, place TEXT NOT NULL,
 latitude DOUBLE PRECISION, longitude DOUBLE PRECISION, accuracy DOUBLE PRECISION
);
CREATE TABLE report_transcripts (
 report_id TEXT PRIMARY KEY REFERENCES emergency_reports(id) ON DELETE CASCADE, original TEXT NOT NULL, corrected TEXT NOT NULL, language TEXT NOT NULL
);
CREATE TABLE follow_up_questions (
 report_id TEXT PRIMARY KEY REFERENCES emergency_reports(id) ON DELETE CASCADE, question TEXT NOT NULL, answer TEXT NOT NULL
);
CREATE TABLE paramedic_updates (
 id TEXT PRIMARY KEY, report_id TEXT NOT NULL REFERENCES emergency_reports(id) ON DELETE CASCADE,
 author TEXT NOT NULL REFERENCES users(id), statement TEXT NOT NULL, fields TEXT NOT NULL, created TEXT NOT NULL, confirmed TEXT
);
CREATE TABLE hospital_case_updates (
 id TEXT PRIMARY KEY, report_id TEXT NOT NULL REFERENCES emergency_reports(id) ON DELETE CASCADE,
 staff_id TEXT REFERENCES hospital_staff(id) ON DELETE SET NULL, kind TEXT NOT NULL, content TEXT NOT NULL, created TEXT NOT NULL
);
CREATE TABLE uploaded_files (
 id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 report_id TEXT REFERENCES emergency_reports(id) ON DELETE CASCADE, payload TEXT NOT NULL
);
CREATE TABLE audit_logs (
 id TEXT PRIMARY KEY, report_id TEXT NOT NULL REFERENCES emergency_reports(id) ON DELETE CASCADE,
 actor TEXT NOT NULL, action TEXT NOT NULL, created TEXT NOT NULL
);
CREATE INDEX report_audit ON audit_logs(report_id,created);
