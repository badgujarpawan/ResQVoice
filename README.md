# ResQVoice

Working Video : https://youtu.be/huUB16MJUKo?si=6zDUE3PTosAoNeqx

A local, two-portal emergency reporting prototype for India. A reporter speaks or types, checks extracted fields and confirms a report. The reporter can keep it private or explicitly share it with one fictional demo hospital. Staff can review the case, add notes and change its demo status. The user sees those changes in the same report.

All ambulance, hospital, police, fire and PM-RAHAT workflows are **SIMULATED**. The **Call 112 (REAL CALL)** link opens the device's telephone handler. No report action contacts an emergency service.

## Start on Windows in VS Code

1. Extract the ZIP. Open the inner **ResQVoice** folder in VS Code. You should see `README.md`, `frontend` and `backend` in the Explorer.
2. Install Python 3.11 or newer if needed. Python 3.13 is suitable. Open **Terminal → New Terminal** in VS Code.
3. Run these commands from the folder containing this README, one line at a time.

```powershell
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.\.venv\Scripts\python.exe backend\app.py
```

4. Open **http://127.0.0.1:8000** in your browser. Leave the terminal running. Stop the server with **Ctrl+C**. On subsequent runs you only need the last command. The Python server serves both folders on the same port. Use this address for the application, including microphone access.
5. Interactive API documentation is at **http://127.0.0.1:8000/docs**. The endpoints and roles are also described in `backend/API.md`.

If Windows recognizes `python` instead of `py`, use `python -m venv .venv` in the first line. If port 8000 is occupied, enter `$env:PORT="8010"` in PowerShell, start the app again and use port 8010.

On macOS/Linux the equivalent commands are:

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
.venv/bin/python backend/app.py
```

## Database setup

The default setup creates a SQLite database at `backend/data/resqvoice.db`. Reports and status updates persist after a restart. The first startup applies the versioned SQL migration and seeds the demo accounts. Both tasks can safely run again. To run either by hand use the virtual environment's Python with `backend/db.py` or `backend/seed.py`.

**For PostgreSQL**, install Docker Desktop and start its engine, then run the following in PowerShell from the project root before starting the Python server.

```powershell
docker compose up -d --wait
$env:DATABASE_URL="postgresql://resqvoice:local-demo-only@127.0.0.1:5433/resqvoice"
.\.venv\Scripts\python.exe backend\app.py
```

The compose file runs PostgreSQL 16 with a named data volume and a loopback port. You can also point `DATABASE_URL` at your own PostgreSQL database. The database user needs permission to create tables in its schema. For a persistent setting, copy `backend/.env.example` to `backend/.env`, then uncomment the connection string. Restart the app after changing it. Each database has its own reports. To return to SQLite, remove the environment variable and comment out the connection string in `.env`.

## Demonstrate the two portals

Open the user portal in a normal browser window and the hospital portal in an **Incognito/InPrivate window**. Two ordinary tabs in the same browser profile share a sign-in cookie.

| Portal / role | Email | Password |
| --- | --- | --- |
| Emergency user | user@resqvoice.demo | DemoUser123! |
| Hinjewadi hospital administrator | hospital@resqvoice.demo | DemoHospital123! |
| Hinjewadi emergency desk | desk@resqvoice.demo | DemoHospital123! |
| Hinjewadi medical staff | medical@resqvoice.demo | DemoHospital123! |
| Valley hospital administrator (isolation demo) | valley@resqvoice.demo | DemoHospital123! |

1. In the hospital window, choose **Hospital login**, sign in as the Hinjewadi desk and leave the dashboard open.
2. In the user window, choose **Continue as guest** or **User login**. Open **Demo scenarios → Road accident → Use this scenario**. You can also type a statement or select **Use microphone**. Edit the transcript and press **Confirm transcript**.
3. Review the incident type, count and individual records. Unknown details appear as **Not reported**. The follow-up screen appears when a priority detail is missing. Skip is available.
4. On the confirmation screen, select **Share with one fictional demo hospital** and choose **Demo Hinjewadi Hospital**. Click **Confirm report**. The user receives an ID, and the hospital dashboard shows a new case. Leave sharing off to create a private report.
5. At the hospital desk, open the report and click **Mark as reviewed**. Watch the status change in the user window. The Valley login cannot open this report.
6. In the user window open **Paramedic mode**. Try `BP 90 by 60, patient conscious.` Review the structured fields, then select **Confirm observation**. The hospital view now includes the confirmed update.
7. In either portal, open **Audit log** for the report timeline. The user can delete their report and associated records. A guest's online report history depends on the current guest session. Use a registered account for later sign-in.

## Speech, extraction and offline behavior

- Use the language selector for Hindi, Marathi, English or Hinglish. Auto mode uses a small transcript-language heuristic. Before any text exists, recognition starts in Indian English. Select Marathi or Hindi before speaking when appropriate. Hinglish uses the Hindi recognizer.
- Voice capture uses the browser's speech engine. A permission prompt, installed voices, network access and recognition support depend on the browser/device. If recognition is unavailable or inaccurate, type or correct the transcript. Low-confidence phrases are highlighted as a whole because the browser reports confidence for a recognition result.
- Extraction runs locally on the server using a small trained-on-examples naïve Bayes category classifier and phrase/number matching. It can preserve reported clauses and present a record for each explicitly counted person (up to 50 detailed rows). Unparsed information remains in the user's statement. The user can correct every suggested field. For a structured demonstration, try `Two people. Person 1: leg injury. Person 2: head injury.`
- A GPS request needs explicit permission. A radius over 100 m triggers confirmation. A coordinate link can open OpenStreetMap after consent. No verified live service directory is configured. Photos accept actual JPEG/PNG files up to 2 MiB and 16 megapixels. The backend re-encodes accepted images and removes metadata.
- Simple Mode enlarges controls, reduces options and guides the reporter through one field at a time. The reporting prompts support the four language choices. Administrative forms and some technical labels use English.
- A service worker caches the app shell after the first online visit. An unfinished report stays in local storage for its current reporter. Offline recovery allows editing the transcript and resuming when the backend returns. Photos require a successful online upload. A report becomes shared only after server confirmation.
- Browser windows receive authorized change events through Server-Sent Events. The client polls every four seconds when the stream fails. An event never contains the report text.
- Device testing with real children’s voices, regional accents, panicked speech, whispering or slurred speech is still needed. Use sample data for demonstrations. A browser may send speech to its own recognition provider.

## Failure simulations

From the user reporting screen, open **Test controls**. Noise and unclear-speech simulations show a low-confidence review path. Recognition failure offers typing. GPS denial opens manual location entry. For upload failure, select a photo after arming it, then use **Retry photo**. Offline mode displays the offline banner and blocks confirmation. Timeout and duplicate prompts apply on the next confirmation. **Reset simulation** clears the active condition. Real offline mode can also be tested with the browser's network tools after an initial online load.

Set `DEMO_MODE=false` to disable test endpoints and demo seeding on a fresh database. Existing demo accounts remain in an already seeded database. The supplied server is configured for local college demonstrations and binds to loopback.

## Automated backend tests

From the project root on Windows:

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v
```

Tests normally use a temporary SQLite database. To run the same suite against PostgreSQL, set `TEST_DATABASE_URL` to an accessible test PostgreSQL connection string. The suite creates and removes its own uniquely named schema. It covers separate logins, role checks, guest privacy, sharing consent, idempotent creation/confirmation, hospital isolation, status updates, images, paramedic review, extraction, staff management and failure-simulation guards.

## Source layout

```text
ResQVoice/
  README.md
  compose.yaml
  frontend/
    index.html
    styles.css
    sw.js
    js/
      app.js          startup, navigation and login forms
      ui.js           shared controls, API client, draft and event helpers
      voice.js        browser recognition, silence and confidence handling
      reporting.js    reporting wizard, consent, samples and test panel
      reports.js      user dashboard, report details and paramedic mode
      hospital.js     hospital dashboard, filters and administration
  backend/
    app.py            FastAPI entry point, SSE and static hosting
    auth.py           users, sessions, roles and hospital accounts
    cases.py          report lifecycle, photos, notes and observations
    db.py             database connections, transactions and migrations
    extraction.py     local classifier and evidence extraction
    seed.py           fictional accounts and hospital profiles
    requirements.txt
    .env.example
    API.md
    migrations/001_initial.sql
    tests/test_workflow.py
```
#   R e a Q V o i c e 
 
 
