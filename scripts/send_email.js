const crypto = require('crypto');
const nodemailer = require('nodemailer');
const {
    parseAppointmentInput,
    validateAppointment,
    toISTDateRange,
    formatICSDate,
    buildICSFileHeader,
    buildVEventBlock
} = require('./appointment_utils');

const smtpServer = process.env.SMTP_SERVER;
const smtpPort = process.env.SMTP_PORT || '587';
const smtpUsername = process.env.SMTP_USERNAME;
const smtpPassword = process.env.SMTP_PASSWORD;

function buildInviteAttachment(appointment, range) {
    const dtStart = formatICSDate(range.startDate);
    const dtStamp = formatICSDate(new Date());
    const uid = `${dtStart}-${crypto.randomBytes(4).toString('hex')}@sahooshuvranshu.is-a.dev`;
    const header = buildICSFileHeader();
    const insertIndex = header.lastIndexOf('END:VCALENDAR');
    const vevent = buildVEventBlock({ appointment, range, uid, dtStamp });
    return header.slice(0, insertIndex) + vevent + header.slice(insertIndex);
}

async function run() {
    if (!smtpServer || !smtpUsername || !smtpPassword) {
        console.log('SMTP credentials not configured. Skipping email notification.');
        return;
    }

    const raw = parseAppointmentInput(process.env);
    const appointment = validateAppointment(raw);
    const range = toISTDateRange(appointment.date, appointment.time);
    const inviteICS = buildInviteAttachment(appointment, range);

    const port = parseInt(smtpPort, 10);
    const transporter = nodemailer.createTransport({
        host: smtpServer,
        port,
        secure: port === 465,
        auth: {
            user: smtpUsername,
            pass: smtpPassword
        }
    });

    const icsAttachment = {
        filename: 'appointment.ics',
        content: inviteICS,
        contentType: 'text/calendar; charset=utf-8; method=PUBLISH'
    };

    // 1. Confirmation to the guest
    await transporter.sendMail({
        from: `"Shuvransu Sekhar Sahoo" <${smtpUsername}>`,
        to: appointment.email,
        subject: `Appointment Confirmed: ${appointment.date} at ${appointment.time} IST`,
        text: [
            `Hello ${appointment.name},`,
            '',
            'Your weekend slot has been scheduled.',
            '',
            'Details:',
            `- Date: ${appointment.date}`,
            `- Time: ${appointment.time} IST (UTC+5:30)`,
            `- Duration: 60 minutes`,
            `- Platform: ${appointment.platform}`,
            `- Notes: ${appointment.notes || 'None'}`,
            '',
            'An appointment.ics file is attached so you can add it to your calendar in one click.',
            'I will follow up with the meeting link before the session.',
            '',
            '— Shuvransu Sekhar Sahoo',
            'https://sahooshuvranshu.is-a.dev/'
        ].join('\n'),
        attachments: [icsAttachment]
    });

    // 2. Notification to the owner (reply directly to guest)
    await transporter.sendMail({
        from: `"Slot Booking Bot" <${smtpUsername}>`,
        to: smtpUsername,
        replyTo: appointment.email,
        subject: `New Booking: ${appointment.name} — ${appointment.date} ${appointment.time} IST`,
        text: [
            'A new appointment has been booked:',
            '',
            `- Name: ${appointment.name}`,
            `- Email: ${appointment.email}`,
            `- Date: ${appointment.date}`,
            `- Time: ${appointment.time} IST (UTC+5:30)`,
            `- Platform: ${appointment.platform}`,
            `- Notes: ${appointment.notes || 'None'}`
        ].join('\n'),
        attachments: [icsAttachment]
    });

    console.log(`Confirmation emails sent to guest (${appointment.email}) and owner.`);
}

run().catch((e) => {
    console.error('Failed to send email:', e.message || e);
    process.exit(1);
});
