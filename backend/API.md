# ResQVoice API

Run the app and open `/docs` for the interactive request schemas or `/openapi.json` for the OpenAPI document. All paths below start with `/api`. Send JSON with `Content-Type: application/json`. The browser uses the same origin for the interface and API.

Login issues a random 24-hour, HttpOnly, SameSite=Strict cookie. The backend stores its hash and revokes it on logout. Reporter and staff sessions have different permissions. A report ID alone grants no access. A hidden or foreign report normally returns 404. Requests without a session return 401. Requests from a role with no permission return 403. Field errors use 422 and invalid workflow transitions use 409.

| Method and route | Who | Purpose |
| --- | --- | --- |
| GET /config | Public | Demo-mode setting |
| POST /auth/guest | Public | Start guest reporter session |
| POST /auth/user/register | Public | Name, email or phone, password |
| POST /auth/user/login | Public | Reporter email or mobile in `login`, plus password |
| POST /auth/hospital/register | Public | Create fictional hospital and administrator |
| POST /auth/hospital/login | Public | Staff email in `login`, plus password |
| GET /auth/me, POST /auth/logout | Current session | Current profile or sign out |
| GET /hospitals | Reporter | Fictional destinations for explicit sharing |
| GET /hospital/profile, PUT /hospital/profile | Admin | View and edit own institution |
| POST /hospital/staff, DELETE /hospital/staff/{id} | Admin | Add desk or medical staff, revoke access |
| POST /extract | Reporter | Suggest structured fields from `text` |
| POST /reports/duplicates | Reporter | Compare owner’s recent reports within ten minutes |
| POST /reports | Reporter | Create private draft, idempotent by owner and draft key |
| GET /reports, GET /reports/{id} | Reporter | List own reports or get details |
| PUT /reports/{id} | Owner | Edit an unconfirmed draft |
| POST /reports/{id}/confirm | Owner | Confirm and optionally share with one demo hospital |
| POST /reports/{id}/cancel | Owner | Cancel an unconfirmed draft |
| DELETE /reports/{id} | Owner | Delete the report and its dependent records |
| GET /hospital/cases, GET /hospital/cases/{id} | Staff | Read confirmed reports explicitly shared with own hospital |
| POST /hospital/cases/{id}/review | Desk/admin | Mark under review |
| POST /hospital/cases/{id}/notes | Staff | Append a case note or simulated pre-arrival information |
| PUT /hospital/cases/{id}/status | Desk/admin | Set New Report, Under Review, Information Requested or Demo Case Closed |
| POST /reports/{id}/paramedic-updates | Owner | Save unconfirmed observation, return editable fields |
| POST /paramedic-updates/{id}/confirm | Author | Publish reviewed fields into the report |
| POST /uploads | Reporter | Upload a base64-encoded JPEG/PNG in `image` |
| GET /uploads/{id} | Owner or recipient staff | Read access-controlled re-encoded photograph |
| GET /reports/{id}/audit-log | Owner or recipient staff | Report workflow event timeline |
| GET /events | Current session | Authorized SSE change signal named `refresh` |
| GET /demo/scenarios | Demo mode | Three labelled sample inputs |
| POST /demo/failures | Demo reporter | Validate failure selection, then client applies corresponding simulated state |

## Minimal request sequence

Start with `POST /auth/guest` and preserve the session cookie. Create a private draft with `POST /reports`:

```json
{
  "draft_key": "unique-demo-draft-001",
  "original": "Two people near Hinjewadi Chowk.",
  "corrected": "Two people near Hinjewadi Chowk.",
  "language": "en",
  "category": "Other",
  "count_people": 2,
  "place": "Hinjewadi Chowk",
  "persons": [{"label": "Person 1"}, {"label": "Person 2"}],
  "sample": true
}
```

Use the returned report ID with `POST /reports/{id}/confirm` after the reporter has reviewed the information:

```json
{"confirmed": true, "hospital_id": "pune", "share_consent": true}
```

For a private report send only `{"confirmed":true}`. A hospital ID requires explicit sharing consent. Drafts are invisible to all hospital accounts. From the matching staff session, the confirmed record appears under `GET /hospital/cases`.

Images belong to their uploader until attached to a report. Precise coordinates require `gps_consent: true`. API timestamps use UTC. The dashboard formats them in the viewer’s local timezone. The database stores the original statement, corrected statement, machine extraction and user-reviewed fields separately.
