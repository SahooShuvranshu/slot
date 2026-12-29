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

/**
 * Renders a table-based, inline-CSS Discord Retro Brutalist email matching sahooshuvranshu.is-a.dev/slot/.
 */
function renderDiscordEmail({ headerLabel, badgeText, badgeBg, badgeColor, heading, intro, rows, aiBrief, buttons, footnote }) {
    const rowsHtml = (rows || []).map(([label, value, isLink]) => {
        const renderedVal = isLink
            ? `<a href="${escapeHtml(value)}" style="color:#00b0f4;text-decoration:underline;word-break:break-all;">${escapeHtml(value)}</a>`
            : escapeHtml(value);
        return `
          <tr>
            <td style="padding:9px 12px;border-bottom:1px solid #36393f;color:#b9bbbe;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.6px;white-space:nowrap;vertical-align:top;width:130px;">${escapeHtml(label)}</td>
            <td style="padding:9px 12px;border-bottom:1px solid #36393f;color:#ffffff;font-size:13px;line-height:1.45;vertical-align:top;word-break:break-word;">${renderedVal}</td>
          </tr>`;
    }).join('');

    const briefHtml = (aiBrief && (aiBrief.summary || (aiBrief.bullets && aiBrief.bullets.length > 0)))
        ? `
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;background-color:#202225;border:2px solid #40444b;border-left:4px solid #00b0f4;">
            <tr>
              <td style="padding:12px 14px;">
                <div style="font-size:11px;font-weight:700;color:#00b0f4;text-transform:uppercase;letter-spacing:0.8px;margin-bottom:6px;">🤖 AI Prep Brief</div>
                ${aiBrief.summary ? `<p style="margin:0 0 8px 0;color:#dcddde;font-size:13px;line-height:1.5;"><strong style="color:#ffffff;">Summary:</strong> ${escapeHtml(aiBrief.summary)}</p>` : ''}
                ${aiBrief.bullets && aiBrief.bullets.length > 0 ? `<ul style="margin:0;padding-left:18px;color:#dcddde;font-size:13px;line-height:1.55;">${aiBrief.bullets.map(b => `<li style="margin-bottom:3px;">${escapeHtml(b)}</li>`).join('')}</ul>` : ''}
              </td>
            </tr>
          </table>`
        : '';

    const buttonsHtml = (buttons && buttons.length > 0)
        ? `
          <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:20px;">
            <tr>
              ${buttons.map((btn, i) => `
                <td style="padding-right:${i < buttons.length - 1 ? '10px' : '0'};padding-bottom:6px;">
                  <a href="${escapeHtml(btn.href)}" style="display:inline-block;padding:10px 16px;background-color:${btn.bg};color:${btn.color || '#ffffff'};text-decoration:none;font-size:12.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;border:2px solid ${btn.border};font-family:'Courier New',Courier,monospace;">${escapeHtml(btn.label)}</a>
                </td>`).join('')}
            </tr>
          </table>`
        : '';

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1.0">
  <title>${escapeHtml(heading)}</title>
</head>
<body style="margin:0;padding:24px 12px;background-color:#18191c;font-family:'Courier New',Courier,monospace;color:#dcddde;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;margin:0 auto;background-color:#2f3136;border:2px solid #40444b;border-bottom:5px solid #0e0f11;border-right:5px solid #0e0f11;">
    <!-- Retro Header Bar -->
    <tr>
      <td style="background-color:#202225;padding:13px 18px;border-bottom:2px solid #18191c;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
          <tr>
            <td style="color:#00b0f4;font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;">📅 ${escapeHtml(headerLabel)}</td>
            <td align="right">
              <span style="display:inline-block;padding:3px 8px;background-color:${badgeBg};color:${badgeColor};border:1px solid ${badgeColor};font-size:10px;font-weight:700;letter-spacing:0.6px;text-transform:uppercase;">${escapeHtml(badgeText)}</span>
            </td>
          </tr>
        </table>
      </td>
    </tr>

    <!-- Body -->
    <tr>
      <td style="padding:20px 18px;">
        <h1 style="margin:0 0 10px 0;font-size:19px;line-height:1.3;color:#ffffff;">${escapeHtml(heading)}</h1>
        <p style="margin:0 0 16px 0;font-size:13.5px;line-height:1.6;color:#dcddde;">${escapeHtml(intro)}</p>

        <!-- Details Card -->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#202225;border:2px solid #40444b;">
          ${rowsHtml}
        </table>

        ${briefHtml}
        ${buttonsHtml}

        ${footnote ? `<p style="margin:18px 0 0 0;font-size:12px;line-height:1.55;color:#b9bbbe;">${escapeHtml(footnote)}</p>` : ''}

        <p style="margin:18px 0 0 0;font-size:13px;line-height:1.5;color:#ffffff;">
          — <strong>Shuvransu Sekhar Sahoo (ItsCrystal)</strong><br>
          <a href="https://sahooshuvranshu.is-a.dev/" style="color:#00b0f4;text-decoration:none;font-size:12px;">sahooshuvranshu.is-a.dev</a>
        </p>
      </td>
    </tr>

    <!-- Footer -->
    <tr>
      <td style="background-color:#202225;padding:14px 18px;border-top:2px solid #40444b;text-align:center;">
        <div style="font-size:12px;color:#b9bbbe;margin-bottom:6px;">
          Made with ❤️ and ☕ by <span style="color:#faa61a;font-weight:700;">Shuvransu Sekhar Sahoo</span>
        </div>
        <div style="font-size:11px;color:#72767d;">
          <a href="https://sahooshuvranshu.is-a.dev/" style="color:#00b0f4;text-decoration:none;">Portfolio</a>
          &nbsp;•&nbsp;
          <a href="https://sahooshuvranshu.is-a.dev/blog/" style="color:#00b0f4;text-decoration:none;">Blog</a>
          &nbsp;•&nbsp;
          <a href="https://sahooshuvranshu.is-a.dev/socials/" style="color:#00b0f4;text-decoration:none;">Socials</a>
          &nbsp;•&nbsp;
          <a href="https://sahooshuvranshu.is-a.dev/slot/" style="color:#00b0f4;text-decoration:none;">Book a Slot</a>
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;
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
        const guestRows = [
            ['Date', appointment.date],
            ['Time', `${appointment.time} IST (UTC+5:30)`],
            ['Duration', '60 minutes'],
            ['Platform', appointment.platform],
            ['Notes', appointment.notes || 'None']
        ];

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
            ].join('\n'),
            html: renderDiscordEmail({
                headerLabel: 'BOOK A SLOT',
                badgeText: 'PENDING',
                badgeBg: 'rgba(250,166,26,0.14)',
                badgeColor: '#faa61a',
                heading: `Hey ${appointment.name}, request received!`,
                intro: 'Your weekend session request is queued and awaiting approval. I will review it shortly and follow up.',
                rows: guestRows,
                footnote: 'Once approved, you will receive a confirmation email with the meeting link and a one-click calendar invite (.ics).'
            })
        });

        const ownerRows = [
            ['Category', appointment.category],
            ['Name', appointment.name],
            ['Email', appointment.email],
            ['Date', appointment.date],
            ['Time', `${appointment.time} IST (UTC+5:30)`],
            ['Platform', appointment.platform],
            ['Notes', appointment.notes || 'None']
        ];

        const ownerButtons = [];
        if (appointment.approveUrl) {
            ownerButtons.push({ label: '✔ Approve', href: appointment.approveUrl, bg: '#3ba55c', border: '#2d7d46', color: '#ffffff' });
        }
        if (appointment.rejectUrl) {
            ownerButtons.push({ label: '✖ Reject', href: appointment.rejectUrl, bg: '#ed4245', border: '#c03537', color: '#ffffff' });
        }

        await transporter.sendMail({
            from: `"Slot Booking Bot" <${smtpUsername}>`,
            to: smtpUsername,
            replyTo: appointment.email,
            subject: `[${appointment.category}] Action Required: ${appointment.name} — ${appointment.date} ${appointment.time} IST`,
            text: [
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
            ].join('\n'),
            html: renderDiscordEmail({
                headerLabel: 'ACTION REQUIRED',
                badgeText: appointment.category,
                badgeBg: 'rgba(250,166,26,0.14)',
                badgeColor: '#faa61a',
                heading: `New Request from ${appointment.name}`,
                intro: 'Review the details below and click Approve or Reject. Clicking Reply answers the guest directly.',
                rows: ownerRows,
                aiBrief: { summary: appointment.aiSummary, bullets: appointment.prepBullets },
                buttons: ownerButtons,
                footnote: 'Each approval link is single-use. Your Google Calendar event and Meet link are created only after you click Approve.'
            })
        });

        console.log(`Pending approval emails sent for ${appointment.email}.`);
        return;
    }

    // === STATE 2: REJECTED ===
    if (bookingAction === 'booking_rejected') {
        const rejectRows = [
            ['Requested Date', appointment.date],
            ['Requested Time', `${appointment.time} IST (UTC+5:30)`],
            ['Platform', appointment.platform]
        ];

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
            ].join('\n'),
            html: renderDiscordEmail({
                headerLabel: 'BOOKING UPDATE',
                badgeText: 'UNAVAILABLE',
                badgeBg: 'rgba(237,66,69,0.14)',
                badgeColor: '#ed4245',
                heading: `Sorry ${appointment.name}, this slot isn't available`,
                intro: 'Thanks for reaching out! I will not be able to take your session request for the time below, but feel free to pick another weekend slot.',
                rows: rejectRows,
                buttons: [
                    { label: 'Pick Another Slot', href: 'https://sahooshuvranshu.is-a.dev/slot/', bg: '#faa61a', border: '#d98b10', color: '#18191c' }
                ],
                footnote: 'You can also reply directly to this email if you would like to coordinate another time.'
            })
        });

        await transporter.sendMail({
            from: `"Slot Booking Bot" <${smtpUsername}>`,
            to: smtpUsername,
            subject: `[${appointment.category}] Declined: ${appointment.name} — ${appointment.date} ${appointment.time} IST`,
            text: `You declined the booking request from ${appointment.name} (${appointment.email}) for ${appointment.date} at ${appointment.time} IST.`,
            html: renderDiscordEmail({
                headerLabel: 'BOOKING DECLINED',
                badgeText: 'DECLINED',
                badgeBg: 'rgba(237,66,69,0.14)',
                badgeColor: '#ed4245',
                heading: `Declined: ${appointment.name}`,
                intro: 'The guest has been notified politely via Zoho Mail. Your Google Calendar and appointments.ics were not modified.',
                rows: [
                    ['Category', appointment.category],
                    ['Email', appointment.email],
                    ['Date', appointment.date],
                    ['Time', `${appointment.time} IST (UTC+5:30)`]
                ]
            })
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
        ? 'An appointment.ics file is attached so you can add it to your calendar in one click. Join using the Google Meet button above when we start!'
        : 'An appointment.ics file is attached so you can add it to your calendar in one click. I will follow up with the meeting link before the session.';

    const confirmRows = [
        ['Date', appointment.date],
        ['Time', `${appointment.time} IST (UTC+5:30)`],
        ['Duration', '60 minutes'],
        ['Platform', appointment.platform],
        ...(appointment.meetLink ? [['Google Meet', appointment.meetLink, true]] : []),
        ['Notes', appointment.notes || 'None']
    ];

    const guestButtons = appointment.meetLink
        ? [{ label: 'Join Google Meet', href: appointment.meetLink, bg: '#5865f2', border: '#4752c4', color: '#ffffff' }]
        : [];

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
            followUpLine,
            '',
            '— Shuvransu Sekhar Sahoo (ItsCrystal)',
            'https://sahooshuvranshu.is-a.dev/'
        ].join('\n'),
        html: renderDiscordEmail({
            headerLabel: 'BOOK A SLOT',
            badgeText: 'CONFIRMED',
            badgeBg: 'rgba(59,165,92,0.16)',
            badgeColor: '#3ba55c',
            heading: `You're booked, ${appointment.name}!`,
            intro: guestOpening,
            rows: confirmRows,
            buttons: guestButtons,
            footnote: followUpLine
        }),
        attachments: [icsAttachment]
    });

    const ownerConfirmRows = [
        ['Category', appointment.category],
        ['Name', appointment.name],
        ['Email', appointment.email],
        ['Date', appointment.date],
        ['Time', `${appointment.time} IST (UTC+5:30)`],
        ['Platform', appointment.platform],
        ...(appointment.meetLink ? [['Google Meet', appointment.meetLink, true]] : []),
        ['Notes', appointment.notes || 'None']
    ];

    await transporter.sendMail({
        from: `"Slot Booking Bot" <${smtpUsername}>`,
        to: smtpUsername,
        replyTo: appointment.email,
        subject: `[${appointment.category}] Confirmed: ${appointment.name} — ${appointment.date} ${appointment.time} IST`,
        text: [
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
        ].join('\n'),
        html: renderDiscordEmail({
            headerLabel: 'BOOKING CONFIRMED',
            badgeText: appointment.category,
            badgeBg: 'rgba(59,165,92,0.16)',
            badgeColor: '#3ba55c',
            heading: `Confirmed: ${appointment.name}`,
            intro: 'This slot is now locked in appointments.ics and synced to your Google Calendar. Clicking Reply answers the guest directly.',
            rows: ownerConfirmRows,
            aiBrief: { summary: appointment.aiSummary, bullets: appointment.prepBullets },
            buttons: guestButtons
        }),
        attachments: [icsAttachment]
    });

    console.log(`Confirmation emails sent to guest (${appointment.email}) and owner.`);
}

run().catch((e) => {
    console.error('Failed to send email:', e.message || e);
    process.exit(1);
});
