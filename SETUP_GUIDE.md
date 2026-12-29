# 📅 Complete Setup Guide: Apps Script, Google Meet, Gemini & Zoho SMTP

This guide configures your weekend booking system (`SahooShuvranshu/slot`). Once set up, bookings submitted on **[sahooshuvranshu.is-a.dev/slot/](https://sahooshuvranshu.is-a.dev/slot/)** will automatically:

1. Validate the booking server-side (**weekends only**, valid **IST `UTC+5:30`** slot, no conflicts/double-booking).
2. *(Optional)* Run **Gemini** triage in Apps Script (`GEMINI_MODEL` configurable) to tag the category, block obvious spam, create a 3-bullet prep brief for you, and draft a tailored greeting for the guest.
3. Create the event on **your Google / Workspace Calendar** and generate a real **Google Meet link** (`sendUpdates: 'none'` so emails come strictly from your Zoho custom domain).
4. Append the safe public slot entry to **`appointments.ics`** (no guest email, Meet link, or AI brief is written publicly).
5. Send **Zoho SMTP confirmation emails** from **`contact@sahooshuvranshu.is-a.dev`** with the **Meet link** and a one-click **`appointment.ics`** attachment.

---

## 🚀 Step 1: Deploy the Google Apps Script Proxy (Calendar + Meet + Gemini)

Because Apps Script runs as **you (`Execute as: Me`)**, it can create events and Google Meet links directly on your Google / Workspace calendar — no Service Account JSON key required.

1. Go to [Google Apps Script](https://script.google.com/) → **New Project**.
2. Copy the full code from **[`apps_script/Code.gs`](apps_script/Code.gs)** and paste it into `Code.gs`.
3. In the left sidebar, click **Services (+)** → select **Google Calendar API** (`v3`, identifier `Calendar`) → **Add**.
4. Go to **Project Settings** (gear icon) → **Script Properties** and add:

| Property Name | Required? | Value |
| :--- | :---: | :--- |
| `GITHUB_TOKEN` | **Yes** | Fine-grained GitHub PAT scoped **only** to `SahooShuvranshu/slot` (`Contents: Read and write`) |
| `GEMINI_API_KEY` | Optional | Gemini API key from [Google AI Studio](https://aistudio.google.com/) |
| `GEMINI_MODEL` | Optional | Defaults to **`gemini-3.8-flash`** (override anytime from [ai.google.dev/gemini-api/docs/models](https://ai.google.dev/gemini-api/docs/models)) |

> **Graceful Fallback:** If `GEMINI_API_KEY` is empty (or if the Gemini API returns an error), `Code.gs` automatically falls back to `category: "General"` and raw notes so real bookings never break.

5. Click **Deploy** → **New deployment** → **Web app**:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
6. Authorize the Calendar / UrlFetch permissions and copy the **Web App URL**.
7. Paste that URL into [`config.js`](config.js) under `appsScriptUrl`.

---

## 📧 Step 2: Configure Zoho Mail SMTP Secrets (Recommended)

Your Zoho custom domain (`contact@sahooshuvranshu.is-a.dev`) sends all guest-facing emails and attaches the private `appointment.ics` containing the Meet link.

1. Open [Zoho Mail Security Center](https://accounts.zoho.com/) and enable **Two-Factor Authentication**.
2. Under **App Passwords**, generate a new password (e.g., `GitHub Actions Booking`) — this is your `SMTP_PASSWORD`.
3. Go to `SahooShuvranshu/slot` → **Settings** → **Secrets and variables** → **Actions** → **New repository secret** and add:

| Secret Name | Value |
| :--- | :--- |
| `SMTP_SERVER` | `smtp.zoho.in` (India), `smtp.zoho.com` (US/global), or `smtp.zoho.eu` (EU) |
| `SMTP_PORT` | `465` (SSL) or `587` (TLS) |
| `SMTP_USERNAME` | `contact@sahooshuvranshu.is-a.dev` |
| `SMTP_PASSWORD` | Your Zoho app-specific password |

---

## 🔐 Optional: Service Account Calendar Sync (Fallback Only)

If you ever prefer **not** to create Calendar events inside Apps Script, `scripts/sync_google_calendar.js` supports a Google Cloud Service Account via `GOOGLE_SERVICE_ACCOUNT_KEY` and `GOOGLE_CALENDAR_ID` (use your actual email/Calendar ID — **never** `primary`). Leave those two secrets unset when using `apps_script/Code.gs` so you don't create duplicate events!

---

## 🛡️ Privacy Summary

| Field | Public `appointments.ics` | Emailed `appointment.ics` | Guest Email | Owner Email |
| :--- | :---: | :---: | :---: | :---: |
| Date / Time (IST) & Platform | Yes | Yes | Yes | Yes |
| Guest Name & Notes | Yes | Yes | Yes | Yes |
| Guest Email | **No** | **No** | Recipient | Yes (`replyTo`) |
| Google Meet Link | **No** | **Yes** | **Yes** | **Yes** |
| Gemini Category / Prep Brief | **No** | **No** | Opening line only | **Yes** |
