# Security Policy

## Reporting a Vulnerability

If you discover a security issue in this booking system (for example, input validation bypass, ICS/email header injection, or workflow secret exposure), please report it privately rather than opening a public issue:

- **Email:** [contact@sahooshuvranshu.is-a.dev](mailto:contact@sahooshuvranshu.is-a.dev)

Please include steps to reproduce and any relevant payload details.

## Security Baseline

- Strict Content Security Policy (`script-src 'self'`, zero inline executable JS).
- Server-side validation in `scripts/appointment_utils.js` (weekend-only IST checks, allowlisted slots & platforms, strict email/CRLF rejection, length caps, RFC 5545 escaping).
- Concurrency serialization on `.github/workflows/book_appointment.yml` to prevent race conditions when writing `appointments.ics`.
- Secrets (`GOOGLE_SERVICE_ACCOUNT_KEY`, `SMTP_PASSWORD`, GitHub PAT) are never committed to the repository.
