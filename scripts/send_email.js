const nodemailer = require('nodemailer');

const smtpServer = process.env.SMTP_SERVER;
const smtpPort = process.env.SMTP_PORT;
const smtpUsername = process.env.SMTP_USERNAME;
const smtpPassword = process.env.SMTP_PASSWORD;
const issueBody = process.env.ISSUE_BODY || '';
const appointmentDataRaw = process.env.APPOINTMENT_DATA || '';

if (!smtpServer || !smtpUsername || !smtpPassword) {
    console.log('SMTP credentials not configured. Skipping email notification.');
    process.exit(0);
}

// 1. Parse appointment data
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
    console.error('Failed to parse appointment JSON:', e);
    process.exit(1);
}

const { name, email, date, time, platform, notes } = appointment;

// 2. Configure Transporter
const transporter = nodemailer.createTransport({
    host: smtpServer,
    port: parseInt(smtpPort || '587'),
    secure: smtpPort === '465', // true for 465, false for other ports
    auth: {
        user: smtpUsername,
        pass: smtpPassword
    }
});

// 3. Setup email content
const mailOptions = {
    from: `"Appointments" <${smtpUsername}>`,
    to: `${email}, ${smtpUsername}`, // Sends confirmation to guest and owner
    subject: `Appointment Booking Confirmed: ${name}`,
    text: `Hello ${name},

Your appointment has been successfully scheduled.

Details:
- Date: ${date}
- Time: ${time}
- Platform: ${platform}
- Notes: ${notes || 'None'}

A calendar invitation has also been sent to your email.

Thank you!`,
};

// 4. Send Mail
transporter.sendMail(mailOptions, (error, info) => {
    if (error) {
        console.error('Failed to send email:', error);
        process.exit(1);
    }
    console.log('Email sent successfully:', info.response);
});
