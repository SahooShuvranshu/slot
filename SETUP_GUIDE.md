# 📅 Complete Setup Guide: Google Calendar, SMTP & Apps Script

This guide configures your weekend booking system (`SahooShuvranshu/slot`). Once set up, bookings submitted on **[sahooshuvranshu.is-a.dev/slot/](https://sahooshuvranshu.is-a.dev/slot/)** will automatically:

1. Validate the booking server-side (**weekends only**, valid **IST `UTC+5:30`** slot, no double-booking).
2. Append the event to **`appointments.ics`** (so future visitors see booked slots disabled automatically).
3. *(Optional)* Sync the event to your **Google Calendar** in real time.
4. *(Optional)* Send **SMTP confirmation emails** with a one-click `appointment.ics` attachment to both you and the guest.

---

## 🛠️ Step 1: Create a Google Cloud Service Account (Optional)

A Service Account lets GitHub Actions add events to your calendar without storing your personal Google password.

1. Open the [Google Cloud Console](https://console.cloud.google.com/) and create/select a project (e.g., `slot-booking`).
2. Search for **Google Calendar API** and click **Enable**.
3. Go to **IAM & Admin** → **Service Accounts** → **Create Service Account** (e.g., `calendar-bot`).
4. Open the created account → **Keys** tab → **Add Key** → **Create new key** → **JSON** and download it.

---

## 📅 Step 2: Share Your Google Calendar with the Service Account

1. Copy `"client_email"` from the downloaded JSON key (e.g., `calendar-bot@your-project-id.iam.gserviceaccount.com`).
2. Open [Google Calendar](https://calendar.google.com/) → hover your calendar → **Settings and sharing**.
3. Under **Share with specific people or groups**, click **Add people**, paste `"client_email"`, and set permission to **Make changes to events**.
4. Scroll to **Integrate calendar** and copy your **Calendar ID** (usually your Gmail address).

> **Important:** Do **not** set `GOOGLE_CALENDAR_ID` to `primary`! With a Service Account, `primary` points to the bot's own empty calendar — always use your actual Calendar ID / Gmail address.
>
> **Note on Google Meet & Calendar Invites:** Personal `@gmail.com` calendars reject Service Account `attendees` and `hangoutsMeet` creation unless you have Google Workspace with Domain-Wide Delegation. By default both are disabled so sync succeeds cleanly; guests still get a one-click `appointment.ics` invite via SMTP. If you use Google Workspace with DWD, set repository variables `ENABLE_GOOGLE_MEET=true` and/or `ENABLE_CALENDAR_INVITES=true`.

---

## 📧 Step 3: Configure SMTP Email Credentials (Optional)

### If using Zoho Mail with your custom domain:
1. Open [Zoho Mail Security Center](https://accounts.zoho.com/) and enable **Two-Factor Authentication**.
2. Under **App Passwords**, generate a new password (e.g., `GitHub Actions Booking`) — this is your `SMTP_PASSWORD`.
3. Zoho SMTP settings:
   - **Host:** `smtp.zoho.com` (`smtp.zoho.in` for India, `smtp.zoho.eu` for Europe)
   - **Port:** `465` (SSL) or `587` (TLS)
   - **Username:** `contact@sahooshuvranshu.is-a.dev`

---

## 🔑 Step 4: Add Secrets to GitHub

Go to `SahooShuvranshu/slot` → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**:

| Secret Name | Value |
| :--- | :--- |
| `GOOGLE_SERVICE_ACCOUNT_KEY` | Entire contents of the downloaded Service Account JSON key |
| `GOOGLE_CALENDAR_ID` | Your actual Calendar ID / Gmail address (not `primary`) |
| `SMTP_SERVER` | e.g., `smtp.zoho.com` or `smtp.zoho.in` |
| `SMTP_PORT` | `465` (SSL) or `587` (TLS) |
| `SMTP_USERNAME` | e.g., `contact@sahooshuvranshu.is-a.dev` |
| `SMTP_PASSWORD` | App-specific SMTP password |

---

## 🚀 Step 5: Deploy the Google Apps Script Proxy

This keeps your GitHub token completely private while letting visitors submit bookings from the static page:

1. Go to [Google Apps Script](https://script.google.com/) → **New Project**.
2. Paste this code (includes server-side weekend validation & basic payload checks):

```javascript
const ALLOWED_SLOTS = ['10:00', '11:00', '12:00', '14:00', '15:00', '16:00', '17:00'];
const ALLOWED_PLATFORMS = ['Google Meet', 'Zoom'];

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    var payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var name = String(payload.name || '').trim();
    var email = String(payload.email || '').trim();
    var date = String(payload.date || '').trim();
    var time = String(payload.time || '').trim();
    var platform = String(payload.platform || '').trim();
    var notes = String(payload.notes || '').trim();

    if (!name || name.length > 100) return jsonResponse({ ok: false, error: 'Invalid name.' });
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonResponse({ ok: false, error: 'Invalid email.' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return jsonResponse({ ok: false, error: 'Invalid date.' });

    var parts = date.split('-').map(Number);
    var utcDate = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    var day = utcDate.getUTCDay();
    if (day !== 0 && day !== 6) {
      return jsonResponse({ ok: false, error: 'Appointments are weekends only (IST).' });
    }
    if (ALLOWED_SLOTS.indexOf(time) === -1) return jsonResponse({ ok: false, error: 'Invalid time slot.' });
    if (ALLOWED_PLATFORMS.indexOf(platform) === -1) return jsonResponse({ ok: false, error: 'Invalid platform.' });
    if (notes.length > 1000) return jsonResponse({ ok: false, error: 'Notes too long.' });

    var token = PropertiesService.getScriptProperties().getProperty('GITHUB_TOKEN');
    if (!token) return jsonResponse({ ok: false, error: 'Server token not configured.' });

    var url = 'https://api.github.com/repos/SahooShuvranshu/slot/dispatches';
    var response = UrlFetchApp.fetch(url, {
      method: 'post',
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'SahooShuvranshu-Slot-Proxy'
      },
      contentType: 'application/json',
      payload: JSON.stringify({
        event_type: 'new_booking',
        client_payload: { name: name, email: email, date: date, time: time, platform: platform, notes: notes }
      }),
      muteHttpExceptions: true
    });

    var code = response.getResponseCode();
    if (code >= 200 && code < 300) {
      return jsonResponse({ ok: true });
    }
    return jsonResponse({ ok: false, error: 'GitHub dispatch failed (' + code + ').' });
  } catch (err) {
    return jsonResponse({ ok: false, error: 'Invalid request payload.' });
  }
}
```

3. Go to **Project Settings** → **Script Properties** → add **`GITHUB_TOKEN`** with a **fine-grained GitHub PAT** scoped **only** to `SahooShuvranshu/slot` (`Contents: Read and write`).
4. Click **Deploy** → **New deployment** → **Web app**:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
5. Copy the deployed Web App URL and paste it into [`config.js`](config.js) under `appsScriptUrl`.

> **Tip:** To avoid spam triggering excess GitHub Actions runs, consider adding a simple honeypot field or Cloudflare Turnstile in front of the proxy if you ever get unwanted traffic.
