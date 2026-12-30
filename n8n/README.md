# n8n workflow: Rihla booking -> email

This workflow receives a booking payload from the Rihla server (POST webhook) and sends:
- an **admin** email: ¡°new booking¡± (includes base price, markup %, final price, passenger/contact/flight details)
- a **customer** email: booking confirmation

The server sends ready-to-use `htmlAdmin` / `htmlCustomer` and subjects, so the workflow is simple.

## 1) Import
1. In n8n: **Workflows -> Import from File** (or paste JSON) and import `n8n/rihla-booking-webhook.workflow.json`.
2. Open the **Send Admin Email** and **Send Customer Email** nodes and select your SMTP/email credential.
3. (Optional but recommended) In the **Webhook** node set ¡°Respond¡± = immediately (already set) and configure Header Auth:
   - Header Name: `x-rihla-secret`
   - Header Value: the same value you put in `N8N_WEBHOOK_SECRET` on the server
   If you don¡¯t want auth, remove the header check and leave `N8N_WEBHOOK_SECRET` empty.
4. Activate the workflow and copy the **Production Webhook URL**.

## 2) Server .env
Set on the Rihla server (see `server/.env.example`):
```env
N8N_BOOKING_WEBHOOK_URL=https://YOUR-N8N/webhook/rihla-booking
N8N_WEBHOOK_SECRET=optional-shared-secret
ADMIN_NOTIFY_EMAIL=ops@yourdomain.com
```

## 3) Payload the server sends (reference)
```json
{
  "type": "flight.booking.created",
  "reference": "RHL-XXXXXX",
  "status": "confirmed",
  "createdAt": "...",
  "offer": { "from":"BGW","to":"IST","departAt":"...","airline":"...","flightNumbers":["..."],"baggage":"30KG" },
  "passengers": [{ "title":"MR","firstName":"...","lastName":"...","passport":"...","dob":"..." }],
  "contact": { "name":"...","email":"...","phone":"..." },
  "pricing": { "basePrice": 174.09, "markupPercent": 10, "finalPrice": 191.5, "currency": "USD" },
  "payment": "card",
  "adminNotifyEmail": "ops@yourdomain.com",
  "customerEmail": "customer@example.com",
  "subjectAdmin": "[Rihla] New booking ...",
  "subjectCustomer": "Rihla booking confirmed ¡ª ...",
  "htmlAdmin": "<!doctype html>...",
  "htmlCustomer": "<!doctype html>..."
}
```

## 4) Notes
- The server treats a 2xx webhook response as ¡°notification accepted¡±. Actual email delivery is handled by n8n.
- If the webhook fails, the booking is still created; the failure is logged on the booking/email log.
- The admin email includes the supplier fare, markup, final price and order IDs.

## Notes (production)

- `type = rihla.ticket.issued` carries the PNR and e-ticket email for the customer (the admin gets a copy).

- The workflow sends the admin email only to `adminNotifyEmail`. It never falls back to the customer's address, because that email contains the supplier fare and the Rihla margin.
- Payloads with `type = rihla.admin.notice` (cancellations, wallet top-up requests, service requests) carry only the admin email; the customer email node is set to "Continue on fail".
- If you set `SMTP_HOST` on the server, it sends the emails itself and this workflow is not needed.
- Re-import the workflow JSON after updating Rihla, then activate it.
