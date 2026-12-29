const fs = require('fs');
const path = require('path');

const DEFAULT_TIMEZONE = 'Asia/Kolkata';
const DEFAULT_OFFSET = '+05:30';
const ALLOWED_PLATFORMS = ['Google Meet', 'Zoom'];
const ALLOWED_CATEGORIES = ['Freelance', 'AI/ML', 'Mentoring', 'Collaboration', 'General'];
const SLOT_DURATION_MINUTES = 60;
const ROOT_DIR = path.join(__dirname, '..');
const ICS_FILE_PATH = path.join(ROOT_DIR, 'appointments.ics');
const SLOTS_FILE_PATH = path.join(ROOT_DIR, 'slots.json');

const GOOGLE_MEET_REGEX = /^https:\/\/meet\.google\.com\/[a-z0-9-]+$/i;
const APPS_SCRIPT_URL_REGEX = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec\?/;

function loadSlots() {
    const raw = fs.readFileSync(SLOTS_FILE_PATH, 'utf-8');
    const slots = JSON.parse(raw);
    if (!Array.isArray(slots) || slots.length === 0) {
        throw new Error('slots.json must be a non-empty array.');
    }
    return slots;
}

function parseAppointmentInput(env = process.env) {
    const appointmentDataRaw = env.APPOINTMENT_DATA || '';
    const issueBody = env.ISSUE_BODY || '';

    if (appointmentDataRaw.trim()) {
        return JSON.parse(appointmentDataRaw);
    }

    const dataMatch = issueBody.match(/<!--\s*APPOINTMENT_DATA\r?\n([\s\S]*?)\r?\n-->/);
    if (!dataMatch) {
        throw new Error('No APPOINTMENT_DATA payload found in APPOINTMENT_DATA or ISSUE_BODY.');
    }
    return JSON.parse(dataMatch[1].trim());
}

function stripControlChars(value) {
    return String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
}

function toISTDateRange(date, time, durationMinutes = SLOT_DURATION_MINUTES) {
    const startDate = new Date(`${date}T${time}:00${DEFAULT_OFFSET}`);
    if (Number.isNaN(startDate.getTime())) {
        throw new Error(`Invalid IST date/time: ${date} ${time}`);
    }
    const endDate = new Date(startDate.getTime() + durationMinutes * 60 * 1000);
    return {
        startDate,
        endDate,
        startISO: startDate.toISOString(),
        endISO: endDate.toISOString(),
        timeZone: DEFAULT_TIMEZONE,
        offset: DEFAULT_OFFSET
    };
}

function formatICSDate(dateObj) {
    return dateObj.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
}

function escapeICS(value) {
    return stripControlChars(value || '')
        .replace(/\\/g, '\\\\')
        .replace(/;/g, '\\;')
        .replace(/,/g, '\\,')
        .replace(/\r?\n/g, '\\n');
}

function getTodayISTString(now = new Date()) {
    const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone: DEFAULT_TIMEZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    });
    return formatter.format(now);
}

function sanitizeOptionalText(value, maxLen) {
    if (value === undefined || value === null) return '';
    return stripControlChars(value).replace(/\r?\n/g, ' ').trim().slice(0, maxLen);
}

function validateAppointment(input, options = {}) {
    if (!input || typeof input !== 'object') {
        throw new Error('Appointment payload must be a JSON object.');
    }

    const name = stripControlChars(input.name || '').replace(/\r?\n/g, ' ').trim();
    const email = stripControlChars(input.email || '').trim();
    const date = String(input.date || '').trim();
    const time = String(input.time || '').trim();
    const platform = String(input.platform || '').trim();
    const notes = stripControlChars(input.notes || '').trim();

    if (!name || name.length > 100) {
        throw new Error('Name is required and must be 100 characters or fewer.');
    }

    // Strict basic email check with header-injection characters blocked
    if (
        !email ||
        email.length > 254 ||
        /[\r\n,;<>]/.test(email) ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
        throw new Error('A valid email address is required.');
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        throw new Error('Date must be in YYYY-MM-DD format.');
    }

    const [y, m, d] = date.split('-').map(Number);
    const calendarCheck = new Date(Date.UTC(y, m - 1, d));
    if (
        calendarCheck.getUTCFullYear() !== y ||
        calendarCheck.getUTCMonth() !== m - 1 ||
        calendarCheck.getUTCDate() !== d
    ) {
        throw new Error(`Invalid calendar date: ${date}`);
    }

    // Weekend-only validation (Saturday = 6, Sunday = 0)
    const dayOfWeek = calendarCheck.getUTCDay();
    if (dayOfWeek !== 0 && dayOfWeek !== 6) {
        throw new Error('Appointments can only be scheduled on Saturdays and Sundays (IST).');
    }

    if (!options.allowPastDates) {
        const todayIST = getTodayISTString(options.now || new Date());
        if (date < todayIST) {
            throw new Error(`Cannot book a date in the past (${date} < ${todayIST} IST).`);
        }
    }

    const allowedSlots = (options.slots || loadSlots()).map(s => s.value);
    if (!allowedSlots.includes(time)) {
        throw new Error(`Invalid time slot "${time}". Allowed slots: ${allowedSlots.join(', ')}.`);
    }

    if (!ALLOWED_PLATFORMS.includes(platform)) {
        throw new Error(`Invalid meeting platform "${platform}". Allowed: ${ALLOWED_PLATFORMS.join(', ')}.`);
    }

    if (notes.length > 1000) {
        throw new Error('Notes must be 1000 characters or fewer.');
    }

    // Optional Google Meet link (strictly allowlisted to meet.google.com)
    let meetLink = '';
    if (input.meetLink !== undefined && input.meetLink !== null && String(input.meetLink).trim() !== '') {
        const candidate = String(input.meetLink).trim();
        if (!GOOGLE_MEET_REGEX.test(candidate)) {
            throw new Error('Invalid Google Meet link URL.');
        }
        meetLink = candidate;
    }

    // Optional Gemini enrichment fields (supports nested input.ai or top-level keys)
    const ai = (input.ai && typeof input.ai === 'object') ? input.ai : {};
    const rawCategory = sanitizeOptionalText(ai.category ?? input.category, 40);
    const category = ALLOWED_CATEGORIES.includes(rawCategory) ? rawCategory : 'General';
    const friendlyOpening = sanitizeOptionalText(ai.friendlyOpening ?? input.friendlyOpening, 280);
    const aiSummary = sanitizeOptionalText(ai.aiSummary ?? input.aiSummary, 240);

    const rawBullets = Array.isArray(ai.prepBullets) ? ai.prepBullets : input.prepBullets;
    let prepBullets = [];
    if (Array.isArray(rawBullets)) {
        prepBullets = rawBullets
            .map(item => sanitizeOptionalText(item, 180))
            .filter(Boolean)
            .slice(0, 3);
    }

    // Optional one-click approve/reject URLs (strictly allowlisted to Apps Script Web Apps)
    let approveUrl = '';
    let rejectUrl = '';
    const rawApprove = ai.approveUrl ?? input.approveUrl;
    const rawReject = ai.rejectUrl ?? input.rejectUrl;
    if (rawApprove && APPS_SCRIPT_URL_REGEX.test(String(rawApprove).trim())) {
        approveUrl = String(rawApprove).trim();
    }
    if (rawReject && APPS_SCRIPT_URL_REGEX.test(String(rawReject).trim())) {
        rejectUrl = String(rawReject).trim();
    }

    return {
        name,
        email,
        date,
        time,
        platform,
        notes,
        meetLink,
        category,
        friendlyOpening,
        aiSummary,
        prepBullets,
        approveUrl,
        rejectUrl
    };
}

function isSlotBooked(icsContent, targetDtStart) {
    if (!icsContent) return false;
    const regex = new RegExp(`^DTSTART(?:;[^:]*)?:${targetDtStart}\\r?$`, 'm');
    return regex.test(icsContent);
}

function buildICSFileHeader() {
    return [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Shuvransu Sekhar Sahoo//Slot Booking System//EN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'X-WR-TIMEZONE:Asia/Kolkata',
        'END:VCALENDAR',
        ''
    ].join('\r\n');
}

function buildVEventBlock({ appointment, range, uid, dtStamp, includePrivateDetails = false }) {
    const dtStart = formatICSDate(range.startDate);
    const dtEnd = formatICSDate(range.endDate);
    const summary = `Appointment: ${appointment.name} (${appointment.platform})`;
    const location = includePrivateDetails && appointment.meetLink
        ? appointment.meetLink
        : appointment.platform;

    const descriptionParts = [
        `Platform: ${appointment.platform}`,
        `Local Time: ${appointment.date} ${appointment.time} IST (UTC+5:30)`
    ];

    // Keep Meet links out of the public repo appointments.ics; include them only in emailed invites.
    if (includePrivateDetails && appointment.meetLink) {
        descriptionParts.push(`Google Meet Link: ${appointment.meetLink}`);
    }

    descriptionParts.push(
        '',
        appointment.notes ? `Agenda / Notes:\n${appointment.notes}` : 'No notes provided.'
    );

    return [
        'BEGIN:VEVENT',
        `UID:${uid}`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART:${dtStart}`,
        `DTEND:${dtEnd}`,
        `SUMMARY:${escapeICS(summary)}`,
        `LOCATION:${escapeICS(location)}`,
        `DESCRIPTION:${escapeICS(descriptionParts.join('\n'))}`,
        'STATUS:CONFIRMED',
        'END:VEVENT'
    ].join('\r\n') + '\r\n';
}

module.exports = {
    DEFAULT_TIMEZONE,
    DEFAULT_OFFSET,
    ALLOWED_PLATFORMS,
    ALLOWED_CATEGORIES,
    SLOT_DURATION_MINUTES,
    ROOT_DIR,
    ICS_FILE_PATH,
    SLOTS_FILE_PATH,
    loadSlots,
    parseAppointmentInput,
    stripControlChars,
    toISTDateRange,
    formatICSDate,
    escapeICS,
    getTodayISTString,
    validateAppointment,
    isSlotBooked,
    buildICSFileHeader,
    buildVEventBlock
};
