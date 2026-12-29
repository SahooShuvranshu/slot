const fs = require('fs');
const crypto = require('crypto');
const {
    ICS_FILE_PATH,
    parseAppointmentInput,
    validateAppointment,
    toISTDateRange,
    formatICSDate,
    isSlotBooked,
    buildICSFileHeader,
    buildVEventBlock
} = require('./appointment_utils');

function generateICS(rawAppointment, icsFilePath = ICS_FILE_PATH) {
    const appointment = validateAppointment(rawAppointment);
    const range = toISTDateRange(appointment.date, appointment.time);
    const dtStart = formatICSDate(range.startDate);
    const dtStamp = formatICSDate(new Date());

    let icsContent = '';
    if (fs.existsSync(icsFilePath)) {
        icsContent = fs.readFileSync(icsFilePath, 'utf-8');
    }

    if (!icsContent.trim()) {
        icsContent = buildICSFileHeader();
    }

    if (isSlotBooked(icsContent, dtStart)) {
        throw new Error(`Slot already booked: ${appointment.date} at ${appointment.time} IST.`);
    }

    const insertIndex = icsContent.lastIndexOf('END:VCALENDAR');
    if (insertIndex === -1) {
        throw new Error('Malformed ICS file: "END:VCALENDAR" not found.');
    }

    const uid = `${dtStart}-${crypto.randomBytes(4).toString('hex')}@sahooshuvranshu.is-a.dev`;
    const newEvent = buildVEventBlock({ appointment, range, uid, dtStamp });
    const updatedIcsContent = icsContent.slice(0, insertIndex) + newEvent + icsContent.slice(insertIndex);

    fs.writeFileSync(icsFilePath, updatedIcsContent, 'utf-8');
    return { appointment, range, uid, newEvent };
}

if (require.main === module) {
    try {
        const raw = parseAppointmentInput(process.env);
        const { appointment } = generateICS(raw, ICS_FILE_PATH);
        console.log(`Successfully booked ${appointment.name} on ${appointment.date} at ${appointment.time} IST.`);
    } catch (e) {
        console.error('Failed to generate ICS event:', e.message || e);
        process.exit(1);
    }
}

module.exports = { generateICS };
