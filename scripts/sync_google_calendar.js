const https = require('https');
const crypto = require('crypto');

const serviceAccountKeyRaw = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
const calendarId = process.env.GOOGLE_CALENDAR_ID;
const issueBody = process.env.ISSUE_BODY || '';
const appointmentDataRaw = process.env.APPOINTMENT_DATA || '';

if (!serviceAccountKeyRaw || !calendarId) {
    console.log('Google Calendar sync credentials not configured. Skipping real-time Google Calendar sync.');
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
const startDateTime = new Date(`${date}T${time}:00`);
const endDateTime = new Date(startDateTime.getTime() + 60 * 60 * 1000); // 1 hour duration

// Helper to make https request
function makeRequest(options, postData) {
    return new Promise((resolve, reject) => {
        const req = https.request(options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                if (res.statusCode >= 200 && res.statusCode < 300) {
                    resolve(JSON.parse(data));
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

// 2. Obtain Google OAuth Token using Service Account JWT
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
            'Content-Type': 'application/x-www-form-urlencoded'
        }
    }, postData);

    return res.access_token;
}

async function run() {
    try {
        const serviceAccount = JSON.parse(serviceAccountKeyRaw);
        console.log('Authenticating with Google Calendar API...');
        const token = await getAccessToken(serviceAccount);
        console.log('Authentication successful.');

        let location = platform || 'None';
        let conferenceData = undefined;

        if (platform === 'Jitsi Meet') {
            const randomCode = Math.random().toString(36).substring(2, 6);
            location = `https://meet.jit.si/SahooShuvranshu-Booking-${startDateTime.getTime()}-${randomCode}`;
        } else if (platform === 'Google Meet') {
            location = 'Google Meet';
            conferenceData = {
                createRequest: {
                    requestId: `meet-${Date.now()}`,
                    conferenceSolutionKey: {
                        type: 'hangoutsMeet'
                    }
                }
            };
        }

        const eventData = JSON.stringify({
            summary: `Appointment: ${name} (${platform || 'Meeting'})`,
            description: notes || 'No notes provided',
            location: location,
            start: {
                dateTime: startDateTime.toISOString(),
                timeZone: 'UTC'
            },
            end: {
                dateTime: endDateTime.toISOString(),
                timeZone: 'UTC'
            },
            attendees: [
                { email: email }
            ],
            conferenceData: conferenceData
        });

        console.log('Inserting event into Google Calendar...');
        const eventRes = await makeRequest({
            hostname: 'www.googleapis.com',
            path: `/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?conferenceDataVersion=1`,
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        }, eventData);

        console.log(`Event created successfully! Link: ${eventRes.htmlLink}`);
    } catch (e) {
        console.error('Google Calendar Sync failed:', e);
        process.exit(1);
    }
}

run();
