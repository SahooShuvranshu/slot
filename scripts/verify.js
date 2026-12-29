const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
    validateAppointment,
    toISTDateRange,
    formatICSDate,
    escapeICS,
    isSlotBooked,
    buildVEventBlock
} = require('./appointment_utils');
const { generateICS } = require('./generate_ics');

// Find the next upcoming Saturday in YYYY-MM-DD (UTC safe)
function getNextWeekendDate(now = new Date()) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
    while (d.getUTCDay() !== 6) {
        d.setUTCDate(d.getUTCDate() + 1);
    }
    return d.toISOString().slice(0, 10);
}

// Find the next upcoming Monday in YYYY-MM-DD
function getNextWeekdayDate(now = new Date()) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
    while (d.getUTCDay() !== 1) {
        d.setUTCDate(d.getUTCDate() + 1);
    }
    return d.toISOString().slice(0, 10);
}

const nextSaturday = getNextWeekendDate();
const nextMonday = getNextWeekdayDate();

// 1. IST timezone conversion check (10:00 IST == 04:30 UTC)
const range = toISTDateRange('2026-12-26', '10:00');
assert.strictEqual(range.startISO, '2026-12-26T04:30:00.000Z', '10:00 IST must equal 04:30 UTC');
assert.strictEqual(range.endISO, '2026-12-26T05:30:00.000Z', '11:00 IST must equal 05:30 UTC');
assert.strictEqual(formatICSDate(range.startDate), '20261226T043000Z');

// 2. RFC 5545 escaping check
assert.strictEqual(escapeICS('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');

// 3. Validation checks
const valid = validateAppointment({
    name: 'Jane Doe',
    email: 'jane@example.com',
    date: nextSaturday,
    time: '10:00',
    platform: 'Google Meet',
    notes: 'Discuss ML pipeline, models; and timelines\nThanks!',
    meetLink: 'https://meet.google.com/abc-defg-hij',
    category: 'AI/ML',
    friendlyOpening: 'Excited to chat about your ML pipeline!',
    aiSummary: 'Wants feedback on ML pipeline architecture and timeline.',
    prepBullets: ['Review pipeline scope', 'Discuss model choices', 'Outline milestones', 'Extra bullet ignored']
});
assert.strictEqual(valid.name, 'Jane Doe');
assert.strictEqual(valid.meetLink, 'https://meet.google.com/abc-defg-hij');
assert.strictEqual(valid.category, 'AI/ML');
assert.strictEqual(valid.prepBullets.length, 3, 'prepBullets must be capped at 3 items');

// Unknown AI category gracefully defaults to General
const unknownCat = validateAppointment({ ...valid, category: 'RandomUnlistedLabel' });
assert.strictEqual(unknownCat.category, 'General', 'Unknown category must fall back to General');

// Nested `ai` object (GitHub repository_dispatch <= 10 top-level properties)
const nestedPayload = {
    name: valid.name,
    email: valid.email,
    date: valid.date,
    time: valid.time,
    platform: valid.platform,
    notes: valid.notes,
    meetLink: valid.meetLink,
    ai: {
        category: 'Freelance',
        friendlyOpening: 'Looking forward to discussing your project!',
        aiSummary: 'Freelance inquiry.',
        prepBullets: ['Scope', 'Budget']
    }
};
assert.ok(Object.keys(nestedPayload).length <= 10, 'client_payload must stay <= 10 top-level keys');
const nestedValidated = validateAppointment(nestedPayload);
assert.strictEqual(nestedValidated.category, 'Freelance');
assert.strictEqual(nestedValidated.prepBullets.length, 2);

// Approval URL allowlist check (only Apps Script /exec? URLs accepted)
const withApproval = validateAppointment({
    ...nestedPayload,
    ai: {
        ...nestedPayload.ai,
        approveUrl: 'https://script.google.com/macros/s/AKfycbTest123/exec?action=approve&id=1&token=abc',
        rejectUrl: 'https://evil.example/steal?action=reject'
    }
});
assert.ok(withApproval.approveUrl.startsWith('https://script.google.com/macros/s/'));
assert.strictEqual(withApproval.rejectUrl, '', 'Non-Apps-Script approval URL must be ignored');

assert.throws(
    () => validateAppointment({ ...valid, meetLink: 'https://evil.example/phish' }),
    /Invalid Google Meet link/,
    'Non-Meet URLs must be rejected'
);

assert.throws(
    () => validateAppointment({ ...valid, date: nextMonday }),
    /Saturdays and Sundays/,
    'Weekdays must be rejected'
);

assert.throws(
    () => validateAppointment({ ...valid, date: '2020-01-04' }),
    /past/,
    'Past dates must be rejected'
);

assert.throws(
    () => validateAppointment({ ...valid, email: 'bad@example.com\r\nBcc:evil@x.com' }),
    /valid email/,
    'CRLF header injection in email must be rejected'
);

assert.throws(
    () => validateAppointment({ ...valid, time: '03:00' }),
    /Invalid time slot/,
    'Unknown slot time must be rejected'
);

assert.throws(
    () => validateAppointment({ ...valid, platform: 'Carrier Pigeon' }),
    /Invalid meeting platform/,
    'Unknown platform must be rejected'
);

// 4. Public vs private ICS privacy check
const eventRange = toISTDateRange(valid.date, valid.time);
const privateEvent = buildVEventBlock({
    appointment: valid,
    range: eventRange,
    uid: 'test-private@sahooshuvranshu.is-a.dev',
    dtStamp: '20261229T000000Z',
    includePrivateDetails: true
});
assert.ok(privateEvent.includes('https://meet.google.com/abc-defg-hij'), 'Private emailed ICS must include Meet link');

// 5. ICS generation + double-booking prevention in temp file
const tmpFile = path.join(os.tmpdir(), `slot-verify-${Date.now()}.ics`);
try {
    const res = generateICS(valid, tmpFile);
    const written = fs.readFileSync(tmpFile, 'utf-8');
    assert.ok(written.includes('BEGIN:VCALENDAR\r\n'), 'ICS header must use CRLF');
    assert.ok(written.includes('END:VEVENT\r\nEND:VCALENDAR\r\n'), 'No mixed LF/CRLF around END:VEVENT');
    assert.ok(written.includes('@sahooshuvranshu.is-a.dev'), 'UID must use current domain');
    assert.ok(written.includes('Discuss ML pipeline\\, models\\; and timelines\\nThanks!'), 'Notes must be RFC 5545 escaped');
    assert.ok(!written.includes('meet.google.com'), 'Public appointments.ics must NOT leak Meet link');
    assert.ok(!written.includes('jane@example.com'), 'Public appointments.ics must NOT leak guest email');
    assert.ok(!written.includes('Review pipeline scope'), 'Public appointments.ics must NOT leak AI prep bullets');
    assert.ok(isSlotBooked(written, formatICSDate(res.range.startDate)), 'Booked slot must be detected');

    assert.throws(
        () => generateICS(valid, tmpFile),
        /already booked/,
        'Double-booking the same slot must be rejected'
    );
} finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
}

console.log('All slot verification tests passed!');
