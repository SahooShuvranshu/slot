const https = require('https');
const crypto = require('crypto');
const {
    parseAppointmentInput,
    validateAppointment,
    toISTDateRange
} = require('./appointment_utils');

const serviceAccountKeyRaw = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
const calendarId = (process.env.GOOGLE_CALENDAR_ID || '').trim();
const enableGoogleMeet = process.env.ENABLE_GOOGLE_MEET === 'true';
const enableCalendarInvites = process.env.ENABLE_CALENDAR_INVITES === 'true';

function makeRequest(options, postData) {
    return new Promise((resolve, reject) => {
        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', chunk => { data += chunk; });
            res.on('end', () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    if (!data.trim()) {
                        resolve({});
                        return;
                    }
                    try {
                        resolve(JSON.parse(data));
                    } catch {
                        reject(new Error(`Status ${res.statusCode}: Expected JSON response, received: ${data.slice(0, 200)}`));
                    }
                } else {
                    reject(new Error(`Status ${res.statusCode}: ${data}`));
                }
            });
        });
        req.on('error', reject);
        if (postData) {
            req.write(postData);
        }
        req.end();
    });
}

async function getAccessToken(serviceAccount) {
    const jwtHeader = Buffer.from(JSON.stringify({ alg: 'RS256', typ: 'JWT' })).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const jwtPayload = Buffer.from(JSON.stringify({
        iss: serviceAccount.client_email,
        sub: serviceAccount.client_email,
        scope: 'https://www.googleapis.com/auth/calendar.events',
        aud: 'https://oauth2.googleapis.com/token',
        exp: now + 3600,
        iat: now
    })).toString('base64url');

    const signatureInput = `${jwtHeader}.${jwtPayload}`;
    const sign = crypto.createSign('RSA-SHA256');
    sign.update(signatureInput);
    const signature = sign.sign(serviceAccount.private_key, 'base64url');

    const jwt = `${signatureInput}.${signature}`;
    const postData = `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${jwt}`;

    const res = await makeRequest({
        hostname: 'oauth2.googleapis.com',
        path: '/token',
        method: 'POST',
        headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': Buffer.byteLength(postData)
        }
    }, postData);

    return res.access_token;
}

async function run() {
    if (!serviceAccountKeyRaw || !calendarId) {
        console.log('Google Calendar sync credentials not configured. Skipping real-time Google Calendar sync.');
        return;
    }

    if (calendarId === 'primary') {
        console.warn('WARNING: GOOGLE_CALENDAR_ID is set to "primary". With a Service Account, "primary" points to the bot\'s own empty calendar, not your personal calendar. Set it to your actual Google Calendar ID (e.g. your Gmail address).');
    }

    const raw = parseAppointmentInput(process.env);
    const appointment = validateAppointment(raw);
    const range = toISTDateRange(appointment.date, appointment.time);

    const serviceAccount = JSON.parse(serviceAccountKeyRaw);
    console.log('Authenticating with Google Calendar API...');
    const token = await getAccessToken(serviceAccount);
    console.log('Authentication successful.');

    const payload = {
        summary: `Appointment: ${appointment.name} (${appointment.platform})`,
        description: [
            `Booked by: ${appointment.name} <${appointment.email}>`,
            `Platform: ${appointment.platform}`,
            `Time: ${appointment.date} ${appointment.time} IST (UTC+5:30)`,
            '',
            appointment.notes ? `Agenda / Notes:\n${appointment.notes}` : 'No notes provided.'
        ].join('\n'),
        location: appointment.platform,
        start: {
            dateTime: range.startISO,
            timeZone: range.timeZone
        },
        end: {
            dateTime: range.endISO,
            timeZone: range.timeZone
        }
    };

    // Only attach attendees / Meet conferenceData when explicitly enabled
    // (personal @gmail.com calendars reject service-account invites and hangoutsMeet without Workspace DWD).
    if (enableCalendarInvites) {
        payload.attendees = [{ email: appointment.email }];
    }

    if (enableGoogleMeet && appointment.platform === 'Google Meet') {
        payload.conferenceData = {
            createRequest: {
                requestId: `meet-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
                conferenceSolutionKey: { type: 'hangoutsMeet' }
            }
        };
    }

    const query = new URLSearchParams();
    if (payload.conferenceData) query.set('conferenceDataVersion', '1');
    if (payload.attendees) query.set('sendUpdates', 'all');
    const queryStr = query.toString() ? `?${query.toString()}` : '';

    const eventData = JSON.stringify(payload);
    console.log('Inserting event into Google Calendar...');
    const eventRes = await makeRequest({
        hostname: 'www.googleapis.com',
        path: `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events${queryStr}`,
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(eventData)
        }
    }, eventData);

    console.log(`Event created successfully! Link: ${eventRes.htmlLink || '(no link returned)'}`);
}

run().catch((e) => {
    console.error('Google Calendar Sync failed:', e.message || e);
    process.exit(1);
});
