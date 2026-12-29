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
    // Include private Meet link ONLY inside the emailed attachment (never in public appointments.ics).
    const vevent = buildVEventBlock({
        appointment,
        range,
        uid,
        dtStamp,
        includePrivateDetails: true
    });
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

    // 1. Confirmation to the guest (sent strictly from branded Zoho address)
    const guestOpening = appointment.friendlyOpening || 'Your weekend slot has been scheduled.';
    const meetLineGuest = appointment.meetLink
        ? `- Google Meet Link: ${appointment.meetLink}`
        : null;
    const followUpLine = appointment.meetLink
        ? 'You can join directly using the Google Meet link above when our session starts.'
        : 'I will follow up with the meeting link before the session.';

    const guestText = [
        `Hello ${appointment.name},`,
        '',
        guestOpening,
        '',
        'Details:',
        `- Date: ${appointment.date}`,
        `- Time: ${appointment.time} IST (UTC+5:30)`,
        `- Duration: 60 minutes`,
        `- Platform: ${appointment.platform}`,
        ...(meetLineGuest ? [meetLineGuest] : []),
        `- Notes: ${appointment.notes || 'None'}`,
        '',
        'An appointment.ics file is attached so you can add it to your calendar in one click.',
        followUpLine,
        '',
        '— Shuvransu Sekhar Sahoo (ItsCrystal)',
        'https://sahooshuvranshu.is-a.dev/'
    ].join('\n');

    await transporter.sendMail({
        from: `"Shuvransu Sekhar Sahoo" <${smtpUsername}>`,
        to: appointment.email,
        subject: `Appointment Confirmed: ${appointment.date} at ${appointment.time} IST`,
        text: guestText,
        attachments: [icsAttachment]
    });

    // 2. Notification to the owner (with category tag, Meet link & optional Gemini prep brief)
    const ownerLines = [
        'A new appointment has been booked:',
        '',
        `- Category: ${appointment.category}`,
        `- Name: ${appointment.name}`,
        `- Email: ${appointment.email}`,
        `- Date: ${appointment.date}`,
        `- Time: ${appointment.time} IST (UTC+5:30)`,
        `- Platform: ${appointment.platform}`,
        ...(appointment.meetLink ? [`- Google Meet Link: ${appointment.meetLink}`] : []),
        `- Notes: ${appointment.notes || 'None'}`
    ];

    if (appointment.aiSummary || appointment.prepBullets.length > 0) {
        ownerLines.push('', '--- AI Prep Brief ---');
        if (appointment.aiSummary) {
            ownerLines.push(`Summary: ${appointment.aiSummary}`);
        }
        if (appointment.prepBullets.length > 0) {
            ownerLines.push('Suggested Prep:');
            for (const bullet of appointment.prepBullets) {
                ownerLines.push(`  • ${bullet}`);
            }
        }
    }

    await transporter.sendMail({
        from: `"Slot Booking Bot" <${smtpUsername}>`,
        to: smtpUsername,
        replyTo: appointment.email,
        subject: `[${appointment.category}] New Booking: ${appointment.name} — ${appointment.date} ${appointment.time} IST`,
        text: ownerLines.join('\n'),
        attachments: [icsAttachment]
    });

    console.log(`Confirmation emails sent to guest (${appointment.email}) and owner.`);
}

run().catch((e) => {
    console.error('Failed to send email:', e.message || e);
    process.exit(1);
});
