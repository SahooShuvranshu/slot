<div align="center">

<a href="https://sahooshuvranshu.is-a.dev/slot/">
  <img src="https://avatars.githubusercontent.com/u/70892515?v=4" alt="Shuvransu Sekhar Sahoo Avatar" width="96" height="96" />
</a>

# Shuvransu Sekhar Sahoo — Slot Booking

**Retro Discord Brutalist Weekend Booking System — Part of [sahooshuvranshu.is-a.dev](https://sahooshuvranshu.is-a.dev/).**  
Zero-framework static frontend paired with **GitHub Actions**, RFC 5545 **`appointments.ics`** generation, optional **Google Calendar** sync, and **`.ics` email confirmation attachments**.

<p>
  <a href="https://sahooshuvranshu.is-a.dev/slot/">📅 Booking Page</a> •
  <a href="https://sahooshuvranshu.is-a.dev/">🏠 Main Portfolio</a> •
  <a href="https://sahooshuvranshu.is-a.dev/blog/">📝 Blog</a> •
  <a href="SETUP_GUIDE.md">⚙️ Setup Guide</a>
</p>

[![HTML5](https://img.shields.io/badge/HTML5-Static_Page-E34F26?style=for-the-badge&logo=html5&logoColor=white)](https://html.spec.whatwg.org/)
[![CSS3](https://img.shields.io/badge/CSS3-Discord_Brutalism-1572B6?style=for-the-badge&logo=css3&logoColor=white)](https://www.w3.org/Style/CSS/)
[![Node.js](https://img.shields.io/badge/Node.js-22+-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![GitHub Actions](https://img.shields.io/badge/Backend-GitHub_Actions-2088FF?style=for-the-badge&logo=githubactions&logoColor=white)](.github/workflows/book_appointment.yml)
[![License](https://img.shields.io/github/license/SahooShuvranshu/slot?style=for-the-badge&logo=opensourceinitiative&logoColor=white)](LICENSE)

</div>

---

## ✨ Key Features

| Area | Details |
| :--- | :--- |
| **Discord Brutalist UI** | Matches the v2 design system of [sahooshuvranshu.is-a.dev](https://sahooshuvranshu.is-a.dev/) — self-hosted assets, spinning orbital avatar ring, click-to-copy `#2801` handle, custom modal alerts, and `snow.js` snowfall. |
| **Strict Security Baseline** | Content Security Policy (`script-src 'self'`, zero inline executable JS), server-side validation, CRLF/header-injection guards, RFC 5545 ICS escaping, and workflow concurrency locking. |
| **IST Timezone & Double-Booking Guard** | Explicit **`Asia/Kolkata` (`UTC+5:30`)** handling everywhere; frontend disables already-booked slots from `appointments.ics`, and `scripts/generate_ics.js` rejects duplicate bookings server-side. |
| **Email + `.ics` Invite** | Optional SMTP confirmation sends separate emails to the guest and owner with a one-click `appointment.ics` calendar attachment. |
| **Optional Google Calendar Sync** | Zero-SDK RS256 Service Account JWT integration (`scripts/sync_google_calendar.js`). Gracefully skipped if secrets aren't configured. |

---

## 📁 Project Structure

```text
slot/
├── index.html                           # Booking page (zero inline JS/CSS, full SEO/OG/CSP)
├── style.css                            # Discord Retro Brutalist v2 stylesheet
├── config.js                            # Apps Script endpoint & timezone config
├── app.js                               # Frontend logic, slot loader & double-booking UI
├── snow.js                              # Pixel snowflake overlay (synced with main site)
├── slots.json                           # Available weekend time slots (IST)
├── package.json                         # Pinned nodemailer dependency + test/check scripts
├── SETUP_GUIDE.md                       # Step-by-step setup for Calendar, SMTP & Apps Script
├── SECURITY.md                          # Vulnerability reporting & security baseline
├── .gitattributes                       # LF normalization (CRLF preserved for .ics)
├── scripts/
│   ├── appointment_utils.js             # Shared parser, validator, IST helpers & ICS builder
│   ├── generate_ics.js                  # Validates & appends events to appointments.ics
│   ├── sync_google_calendar.js          # Optional Google Calendar API sync (no SDK)
│   ├── send_email.js                    # Optional SMTP confirmation with .ics attachment
│   └── verify.js                        # Built-in unit & regression test suite
└── .github/workflows/
    └── book_appointment.yml             # Serialized GitHub Actions booking pipeline
```

---

## 🚀 Quick Start & Verification

```bash
npm run check   # Syntax-check all JS files
npm test        # Run validation, IST timezone, escaping & double-booking tests
python3 -m http.server 8000
```

Open `http://localhost:8000/` to preview the booking form locally.

See **[SETUP_GUIDE.md](SETUP_GUIDE.md)** to connect the Google Apps Script proxy, Google Calendar service account, and SMTP credentials.

---

## 📬 Links

- **Portfolio:** [sahooshuvranshu.is-a.dev](https://sahooshuvranshu.is-a.dev/)
- **Blog:** [sahooshuvranshu.is-a.dev/blog/](https://sahooshuvranshu.is-a.dev/blog/)
- **Email:** [contact@sahooshuvranshu.is-a.dev](mailto:contact@sahooshuvranshu.is-a.dev)
- **License:** [MIT](LICENSE)
