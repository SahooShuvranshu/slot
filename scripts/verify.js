const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
    validateAppointment,
    toISTDateRange,
    formatICSDate,
    escapeICS,
    isSlotBooked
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
    notes: 'Discuss ML pipeline, models; and timelines\nThanks!'
});
assert.strictEqual(valid.name, 'Jane Doe');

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

// 4. ICS generation + double-booking prevention in temp file
const tmpFile = path.join(os.tmpdir(), `slot-verify-${Date.now()}.ics`);
try {
    const res = generateICS(valid, tmpFile);
    const written = fs.readFileSync(tmpFile, 'utf-8');
    assert.ok(written.includes('BEGIN:VCALENDAR\r\n'), 'ICS header must use CRLF');
    assert.ok(written.includes('END:VEVENT\r\nEND:VCALENDAR\r\n'), 'No mixed LF/CRLF around END:VEVENT');
    assert.ok(written.includes('@sahooshuvranshu.is-a.dev'), 'UID must use current domain');
    assert.ok(written.includes('Discuss ML pipeline\\, models\\; and timelines\\nThanks!'), 'Notes must be RFC 5545 escaped');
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
