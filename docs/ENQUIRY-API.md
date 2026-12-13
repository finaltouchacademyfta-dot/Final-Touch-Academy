# Enquiry contract for FTA Command Center

The website keeps its own secure lead store, so no enquiry is lost if Command Center is unavailable. Command Center can **pull** enquiries through the API below, and/or receive a **push** for each new enquiry through a signed webhook. No live connection to Command Center has been made or tested; this document is the contract to build against.

## Authentication

Set `ENQUIRY_API_TOKEN` on the website server to a long random value and give it to Command Center. Every request sends:

```
Authorization: Bearer <ENQUIRY_API_TOKEN>
```

Without the variable, the endpoints return `404`. A wrong token returns `401`. Use HTTPS only.

## Stages

| Value | Label |
| --- | --- |
| `new_enquiry` | New Enquiry |
| `contacted` | Contacted |
| `demo_scheduled` | Demo Scheduled |
| `demo_completed` | Demo Completed |
| `awaiting_decision` | Awaiting Decision |
| `enrolled` | Enrolled |
| `closed` | Closed |

## Enquiry record

```json
{
  "ref": "FTA-261209-K7Q2M",
  "intent": "demo",
  "createdAt": "2026-12-09T16:01:02.068Z",
  "updatedAt": "2026-12-09T16:01:02.068Z",
  "sourcePage": "/book-a-demo/",
  "programme": { "value": "cambridge-edexcel", "label": "Cambridge or Pearson Edexcel (English Medium)" },
  "level": { "value": "cambridge-igcse", "label": "Cambridge IGCSE" },
  "subjects": ["Physics", "Mathematics"],
  "otherSubjects": "",
  "examSession": "June 2027",
  "contact": { "role": "guardian", "name": "…", "whatsapp": "+8801XXXXXXXXX", "email": null },
  "student": { "name": "…" },
  "location": { "country": "Bangladesh", "timeZone": "Asia/Dhaka" },
  "schedule": { "days": ["sat", "mon"], "times": ["evening"] },
  "topic": null,
  "challenges": "…",
  "mentorPreferences": null,
  "message": null,
  "consent": { "given": true, "at": "2026-12-09T16:01:02.068Z", "text": "I agree that Final Touch Academy may contact me about this enquiry by WhatsApp, phone or email." },
  "status": "new_enquiry",
  "statusLabel": "New Enquiry",
  "assignedTo": null,
  "nextFollowUp": null,
  "notification": { "status": "sent", "attempts": 1, "lastError": null },
  "sync": { "status": "sent", "attempts": 1 }
}
```

- `intent`: `demo` or `consultation`. Consultations carry `topic`: `programme`, `challenges`, `mentor`, `fees`, `scholarship`, `admissions` or `other`, and an optional `message`.
- `examSession`: a series and year (`June 2027`, `May/June 2027`), a national exam year (`SSC 2027`), a planned test month (`2027-03`), `not-decided` or empty.
- `days`: `sat` … `fri`. `times`: `morning`, `afternoon`, `evening`, `late`, in the student's time zone.
- `notification.status`: `not_configured`, `pending`, `sent`, `fallback_sent` (delivered by email), `failed` (will retry) or `gave_up`.

## Endpoints

### List enquiries

```
GET /api/enquiries/?status=new_enquiry&since=2026-12-01T00:00:00Z&limit=50&offset=0
```

Returns `{ "ok": true, "enquiries": [ …records, newest first ] }`. `limit` is 1 to 200.

### One enquiry with its history

```
GET /api/enquiries/FTA-261209-K7Q2M/
```

Returns `{ "ok": true, "enquiry": {…}, "events": [ { "at", "type", "detail" } ] }`. Event types include `created`, `duplicate_submission`, `notification_sent`, `notification_failed`, `sync_sent`, `sync_failed` and `updated`.

### Update stage, assignment or follow-up

```
PATCH /api/enquiries/FTA-261209-K7Q2M/
Content-Type: application/json

{ "status": "demo_scheduled", "assignedTo": "Admissions desk", "nextFollowUp": "2026-12-12", "note": "Demo on Saturday 7 pm", "actor": "staff-id-123" }
```

All fields are optional. `assignedTo` and `nextFollowUp` accept `null` to clear. Returns the updated record. Every update is recorded in the history.

### Errors

`400` invalid reference or body, `401` wrong token, `404` unknown reference or API disabled, `422` invalid field (with `errors`), `503` storage unavailable.

## Webhook (push)

Set `COMMAND_CENTER_WEBHOOK_URL` and `COMMAND_CENTER_WEBHOOK_SECRET`. For each new enquiry the website sends:

```
POST <COMMAND_CENTER_WEBHOOK_URL>
Content-Type: application/json
X-FTA-Event: enquiry.created
Idempotency-Key: FTA-261209-K7Q2M
X-FTA-Signature: sha256=<hex HMAC-SHA256 of the raw body with the secret>

{ "event": "enquiry.created", "sentAt": "…", "enquiry": { …record } }
```

Respond with any `2xx` to acknowledge. Timeouts, `408`, `429` and `5xx` are retried with backoff (up to `NOTIFY_MAX_ATTEMPTS`). Other `4xx` responses are not retried. Use `Idempotency-Key` (the reference) to ignore repeats.

Verifying the signature (Node):

```js
import { createHmac, timingSafeEqual } from 'node:crypto';
const expected = 'sha256=' + createHmac('sha256', process.env.FTA_WEBHOOK_SECRET).update(rawBody).digest('hex');
const ok = expected.length === signature.length && timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
```

## Public submission endpoint (used by the website)

`POST /api/enquiry/` accepts the form's JSON. It is not intended for Command Center. Responses: `201` stored, `200` duplicate (same reference returned), `400` rejected or too fast, `409` form token expired (a fresh token is returned), `422` validation errors, `429` rate limited, `503` storage unavailable.
