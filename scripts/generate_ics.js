const fs = require('fs');
const path = require('path');

// Extract payload data passed by the workflow runner
const issueBody = process.env.ISSUE_BODY || '';
const appointmentDataRaw = process.env.APPOINTMENT_DATA || '';
const icsFilePath = path.join(__dirname, 'appointments.ics');

let appointment;
try {
    if (appointmentDataRaw.trim()) {
        appointment = JSON.parse(appointmentDataRaw);
    } else {
        const dataMatch = issueBody.match(/<!-- APPOINTMENT_DATA\r?\n([\s\S]*?)\r?\n-->/);
        if (!dataMatch) {
            throw new Error('No APPOINTMENT_DATA match found in issue body.');
        }
        appointment = JSON.parse(dataMatch[1].trim());
    }
} catch (e) {
    console.error('Failed to parse appointment data JSON:', e);
    process.exit(1);
}

const { name, date, time, platform, notes } = appointment;

// Format dates for ICS (YYYYMMDDTHHMMSSZ format in UTC)
// Let's assume the selected time is in local timezone, and convert to UTC for iCalendar compliance
const localDateTimeStr = `${date}T${time}:00`;
const eventDate = new Date(localDateTimeStr);
if (isNaN(eventDate.getTime())) {
    console.error('Invalid date or time provided.');
    process.exit(1);
}

// Helper to format Date into ICS format
function formatICSDate(dateObj) {
    return dateObj.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
}

const dtStamp = formatICSDate(new Date());
const dtStart = formatICSDate(eventDate);
// Default appointment duration = 1 hour
const eventEndDate = new Date(eventDate.getTime() + 60 * 60 * 1000);
const dtEnd = formatICSDate(eventEndDate);

// Unique UID for the calendar event
const uid = `${dtStart}-${Math.random().toString(36).substring(2, 9)}@sahooshuvranshu.website`;

let location = platform || 'None';
if (platform === 'Jitsi Meet') {
    location = `https://meet.jit.si/SahooShuvranshu-Booking-${dtStart}-${Math.random().toString(36).substring(2, 6)}`;
}

// Build standard VEVENT block
const newEvent = [
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:Appointment: ${name} (${platform || 'Meeting'})`,
    `LOCATION:${location}`,
    `DESCRIPTION:${notes ? notes.replace(/\n/g, '\\n') : 'No notes provided'}`,
    'STATUS:CONFIRMED',
    'END:VEVENT\n'
].join('\r\n');

// Read existing ICS file or create new structure
let icsContent = '';
if (fs.existsSync(icsFilePath)) {
    icsContent = fs.readFileSync(icsFilePath, 'utf-8');
}

if (!icsContent.trim()) {
    // Write standard iCalendar template header
    icsContent = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Sahoo Shuvranshu//Booking System//EN',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'END:VCALENDAR'
    ].join('\r\n');
}

// Insert new VEVENT block right before "END:VCALENDAR"
const insertIndex = icsContent.lastIndexOf('END:VCALENDAR');
if (insertIndex === -1) {
    console.error('Malformed ICS template. "END:VCALENDAR" not found.');
    process.exit(1);
}

const updatedIcsContent = icsContent.slice(0, insertIndex) + newEvent + icsContent.slice(insertIndex);

// Save updated ICS calendar
fs.writeFileSync(icsFilePath, updatedIcsContent, 'utf-8');
console.log(`Successfully appended appointment for ${name} on ${date} at ${time}.`);
