# Staff notifications on WhatsApp

Two different WhatsApp functions exist on the website. Keep them apart:

1. **Direct WhatsApp enquiry (visitor).** Links such as “Discuss This Subject on WhatsApp” open WhatsApp with a prefilled message. Nothing is sent until the visitor presses Send. This works today with no setup beyond confirming the academy number in `site.yaml`.
2. **Automatic staff notification (server).** After a form enquiry is stored, the server sends a WhatsApp message to staff numbers through the **WhatsApp Business Platform (Cloud API)**. This needs a Meta business setup and credentials. It has been implemented and tested against a mock provider only, not against Meta.

## Why a template

Meta only allows template messages to reach a WhatsApp user outside a 24-hour customer service window, and staff alerts are sent at any time. The implementation therefore sends an approved **utility** template. Meta has recently documented a “direct send” option for some utility messages; if the academy's account has it, the sender in `src/server/notify.mjs` can be adapted. Check Meta's current documentation and pricing before going live, as rules and rates change.

## Suggested template

- **Name:** `fta_new_enquiry`
- **Category:** Utility
- **Language:** English (`en`)
- **Body:**

```
New website enquiry {{1}}
Type: {{2}}
Programme: {{3}}
Subjects: {{4}}
Contact: {{5}}, WhatsApp {{6}}
Location: {{7}}
Please follow up and update the status in Command Center.
```

| Variable | Filled with | Example for approval |
| --- | --- | --- |
| `{{1}}` | Reference | FTA-261209-K7Q2M |
| `{{2}}` | Enquiry type | Demo class request |
| `{{3}}` | Programme and level | Cambridge or Pearson Edexcel, Cambridge IGCSE |
| `{{4}}` | Subjects | Physics, Mathematics |
| `{{5}}` | Contact name | Guardian name |
| `{{6}}` | Contact WhatsApp | +8801XXXXXXXXX |
| `{{7}}` | Country and time zone | Bangladesh, Asia/Dhaka |

Empty values are sent as “Not specified”. Line breaks are removed from values, as Meta requires.

## Setup checklist

1. Create or use the academy's Meta Business account and complete business verification if Meta asks for it.
2. Add a WhatsApp Business Account and register a phone number for the Cloud API. A number used by the Cloud API is normally separate from the number staff use in the WhatsApp Business app; check Meta's current guidance (including any option to use both) before choosing.
3. Create a **system user** access token with WhatsApp messaging permission. Never use a personal token, and never put it in browser code.
4. Submit the template above and wait for approval.
5. Ask each staff member who will receive alerts to opt in to messages from the academy's business number.
6. Set on the server:

```
WHATSAPP_ACCESS_TOKEN=…
WHATSAPP_PHONE_NUMBER_ID=…            # from WhatsApp Manager
WHATSAPP_GRAPH_VERSION=v…             # the current Graph API version you have tested
WHATSAPP_TEMPLATE_NAME=fta_new_enquiry
WHATSAPP_TEMPLATE_LANG=en
WHATSAPP_STAFF_NUMBERS=+8801XXXXXXXXX,+8801YYYYYYYYY
```

7. Also configure the email fallback (`RESEND_API_KEY`, `EMAIL_FROM`, `STAFF_EMAILS`) so staff are still told if WhatsApp delivery fails.
8. Submit a test enquiry, then check the alert arrived and that `GET /api/enquiries/<ref>/` shows `notification.status: "sent"`.

## How delivery behaves

- The enquiry is stored first. A notification problem never loses an enquiry or blocks the visitor's confirmation.
- One attempt is made immediately. If WhatsApp fails and email is configured, the email fallback is sent (`fallback_sent`).
- Temporary failures (timeouts, rate limits, server errors) are retried with backoff by the running server every minute, or by `npm run notifications:retry`. Retries reuse the stored enquiry, so they never create duplicates, and a notification that has succeeded is never repeated.
- After `NOTIFY_MAX_ATTEMPTS` (default 6), or on a permanent error such as an unapproved template, the status becomes `gave_up`. Staff can still see the enquiry through the Command Center API or the CSV export.
