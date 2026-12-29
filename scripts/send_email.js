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
const bookingAction = (process.env.BOOKING_ACTION || 'new_booking').trim();

function escapeHtml(value) {
    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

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

function buildOwnerBriefLines(appointment) {
    const lines = [];
    if (appointment.aiSummary || appointment.prepBullets.length > 0) {
        lines.push('', '--- AI Prep Brief ---');
        if (appointment.aiSummary) {
            lines.push(`Summary: ${appointment.aiSummary}`);
        }
        if (appointment.prepBullets.length > 0) {
            lines.push('Suggested Prep:');
            for (const bullet of appointment.prepBullets) {
                lines.push(`  • ${bullet}`);
            }
        }
    }
    return lines;
}

async function run() {
    if (!smtpServer || !smtpUsername || !smtpPassword) {
        console.log('SMTP credentials not configured. Skipping email notification.');
        return;
    }

    const raw = parseAppointmentInput(process.env);
    const appointment = validateAppointment(raw);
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

    // === STATE 1: PENDING APPROVAL ===
    if (bookingAction === 'booking_requested') {
        await transporter.sendMail({
            from: `"Shuvransu Sekhar Sahoo" <${smtpUsername}>`,
            to: appointment.email,
            subject: `Request Received (Pending Approval): ${appointment.date} at ${appointment.time} IST`,
            text: [
                `Hello ${appointment.name},`,
                '',
                'Thanks for reaching out! Your weekend session request has been received and is pending approval.',
                '',
                'Requested Details:',
                `- Date: ${appointment.date}`,
                `- Time: ${appointment.time} IST (UTC+5:30)`,
                `- Duration: 60 minutes`,
                `- Platform: ${appointment.platform}`,
                `- Notes: ${appointment.notes || 'None'}`,
                '',
                'Once approved, you will receive a confirmation email with the meeting link and calendar invite.',
                '',
                '— Shuvransu Sekhar Sahoo (ItsCrystal)',
                'https://sahooshuvranshu.is-a.dev/'
            ].join('\n')
        });

        const ownerText = [
            'A new booking request is waiting for your approval:',
            '',
            `- Category: ${appointment.category}`,
            `- Name: ${appointment.name}`,
            `- Email: ${appointment.email}`,
            `- Date: ${appointment.date}`,
            `- Time: ${appointment.time} IST (UTC+5:30)`,
            `- Platform: ${appointment.platform}`,
            `- Notes: ${appointment.notes || 'None'}`,
            ...buildOwnerBriefLines(appointment),
            '',
            ...(appointment.approveUrl ? [`APPROVE: ${appointment.approveUrl}`] : []),
            ...(appointment.rejectUrl ? [`REJECT:  ${appointment.rejectUrl}`] : [])
        ].join('\n');

        const prepHtml = (appointment.aiSummary || appointment.prepBullets.length > 0)
            ? `<div style="margin-top:16px;padding:12px;background:#202225;border:1px solid #40444b;">
                <div style="font-size:11px;font-weight:700;color:#00b0f4;text-transform:uppercase;margin-bottom:6px;">AI Prep Brief</div>
                ${appointment.aiSummary ? `<p style="margin:0 0 8px 0;color:#dcddde;"><strong>Summary:</strong> ${escapeHtml(appointment.aiSummary)}</p>` : ''}
                ${appointment.prepBullets.length > 0 ? `<ul style="margin:0;padding-left:18px;color:#dcddde;">${appointment.prepBullets.map(b => `<li>${escapeHtml(b)}</li>`).join('')}</ul>` : ''}
               </div>`
            : '';

        const buttonsHtml = (appointment.approveUrl && appointment.rejectUrl)
            ? `<div style="margin-top:20px;">
                <a href="${escapeHtml(appointment.approveUrl)}" style="display:inline-block;padding:10px 18px;background:#3ba55c;color:#ffffff;text-decoration:none;font-weight:700;border:2px solid #2d7d46;margin-right:10px;">&#10004; Approve Booking</a>
                <a href="${escapeHtml(appointment.rejectUrl)}" style="display:inline-block;padding:10px 18px;background:#ed4245;color:#ffffff;text-decoration:none;font-weight:700;border:2px solid #c03537;">&#10006; Reject Booking</a>
               </div>`
            : '';

        const ownerHtml = `
            <div style="font-family:'Courier New',monospace;background:#2f3136;color:#dcddde;border:2px solid #40444b;padding:20px;max-width:560px;">
              <div style="font-size:11px;font-weight:700;color:#faa61a;text-transform:uppercase;letter-spacing:1px;">Action Required • Pending Approval</div>
              <h2 style="color:#ffffff;margin:8px 0 14px 0;">[${escapeHtml(appointment.category)}] ${escapeHtml(appointment.name)}</h2>
              <p style="margin:4px 0;"><strong>Email:</strong> ${escapeHtml(appointment.email)}</p>
              <p style="margin:4px 0;"><strong>Date:</strong> ${escapeHtml(appointment.date)}</p>
              <p style="margin:4px 0;"><strong>Time:</strong> ${escapeHtml(appointment.time)} IST (UTC+5:30)</p>
              <p style="margin:4px 0;"><strong>Platform:</strong> ${escapeHtml(appointment.platform)}</p>
              <p style="margin:4px 0;"><strong>Notes:</strong> ${escapeHtml(appointment.notes || 'None')}</p>
              ${prepHtml}
              ${buttonsHtml}
            </div>`;

        await transporter.sendMail({
            from: `"Slot Booking Bot" <${smtpUsername}>`,
            to: smtpUsername,
            replyTo: appointment.email,
            subject: `[${appointment.category}] Action Required: ${appointment.name} — ${appointment.date} ${appointment.time} IST`,
            text: ownerText,
            html: ownerHtml
        });

        console.log(`Pending approval emails sent for ${appointment.email}.`);
        return;
    }

    // === STATE 2: REJECTED ===
    if (bookingAction === 'booking_rejected') {
        await transporter.sendMail({
            from: `"Shuvransu Sekhar Sahoo" <${smtpUsername}>`,
            to: appointment.email,
            subject: `Booking Update: ${appointment.date} at ${appointment.time} IST`,
            text: [
                `Hello ${appointment.name},`,
                '',
                'Thank you for reaching out! Unfortunately, I am unable to take your session request for this slot.',
                '',
                `- Requested Date: ${appointment.date}`,
                `- Requested Time: ${appointment.time} IST (UTC+5:30)`,
                `- Platform: ${appointment.platform}`,
                '',
                'Feel free to request another weekend slot at https://sahooshuvranshu.is-a.dev/slot/ or reply to this email to coordinate.',
                '',
                '— Shuvransu Sekhar Sahoo (ItsCrystal)',
                'https://sahooshuvranshu.is-a.dev/'
            ].join('\n')
        });

        await transporter.sendMail({
            from: `"Slot Booking Bot" <${smtpUsername}>`,
            to: smtpUsername,
            subject: `[${appointment.category}] Declined: ${appointment.name} — ${appointment.date} ${appointment.time} IST`,
            text: `You declined the booking request from ${appointment.name} (${appointment.email}) for ${appointment.date} at ${appointment.time} IST.`
        });

        console.log(`Rejection emails sent for ${appointment.email}.`);
        return;
    }

    // === STATE 3: APPROVED / CONFIRMED (new_booking) ===
    const range = toISTDateRange(appointment.date, appointment.time);
    const inviteICS = buildInviteAttachment(appointment, range);
    const icsAttachment = {
        filename: 'appointment.ics',
        content: inviteICS,
        contentType: 'text/calendar; charset=utf-8; method=PUBLISH'
    };

    const guestOpening = appointment.friendlyOpening || 'Your weekend slot has been approved and scheduled!';
    const meetLineGuest = appointment.meetLink
        ? `- Google Meet Link: ${appointment.meetLink}`
        : null;
    const followUpLine = appointment.meetLink
        ? 'You can join directly using the Google Meet link above when our session starts.'
        : 'I will follow up with the meeting link before the session.';

    await transporter.sendMail({
        from: `"Shuvransu Sekhar Sahoo" <${smtpUsername}>`,
        to: appointment.email,
        subject: `Appointment Confirmed: ${appointment.date} at ${appointment.time} IST`,
        text: [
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
        ].join('\n'),
        attachments: [icsAttachment]
    });

    const ownerLines = [
        'Appointment approved and booked:',
        '',
        `- Category: ${appointment.category}`,
        `- Name: ${appointment.name}`,
        `- Email: ${appointment.email}`,
        `- Date: ${appointment.date}`,
        `- Time: ${appointment.time} IST (UTC+5:30)`,
        `- Platform: ${appointment.platform}`,
        ...(appointment.meetLink ? [`- Google Meet Link: ${appointment.meetLink}`] : []),
        `- Notes: ${appointment.notes || 'None'}`,
        ...buildOwnerBriefLines(appointment)
    ];

    await transporter.sendMail({
        from: `"Slot Booking Bot" <${smtpUsername}>`,
        to: smtpUsername,
        replyTo: appointment.email,
        subject: `[${appointment.category}] Confirmed: ${appointment.name} — ${appointment.date} ${appointment.time} IST`,
        text: ownerLines.join('\n'),
        attachments: [icsAttachment]
    });

    console.log(`Confirmation emails sent to guest (${appointment.email}) and owner.`);
}

run().catch((e) => {
    console.error('Failed to send email:', e.message || e);
    process.exit(1);
});
