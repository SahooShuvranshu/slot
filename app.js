(function () {
    'use strict';

    const config = window.SLOT_CONFIG || {};
    const APPS_SCRIPT_URL = config.appsScriptUrl || '';
    const CONTACT_EMAIL = config.contactEmail || 'contact@sahooshuvranshu.is-a.dev';
    const TZ = config.timezone || 'Asia/Kolkata';
    const TZ_OFFSET = config.timezoneOffset || '+05:30';
    const TZ_LABEL = config.timezoneLabel || 'IST (UTC+5:30)';

    const form = document.getElementById('bookingForm');
    const dateInput = document.getElementById('date');
    const timeSelect = document.getElementById('time');
    const alertOverlay = document.getElementById('customAlert');
    const alertTitle = document.getElementById('alertTitle');
    const alertMessage = document.getElementById('alertMessage');
    const alertCloseBtn = document.getElementById('alertCloseBtn');
    const copyEl = document.getElementById('copyDiscordTag');
    const copyToast = document.getElementById('copyToast');

    let availableSlots = [];
    const bookedDtStarts = new Set();

    function getTodayIST() {
        return new Intl.DateTimeFormat('en-CA', {
            timeZone: TZ,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).format(new Date());
    }

    function toICSUtcStamp(dateStr, timeStr) {
        const dt = new Date(`${dateStr}T${timeStr}:00${TZ_OFFSET}`);
        if (Number.isNaN(dt.getTime())) return null;
        return dt.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    }

    function isWeekendDate(dateStr) {
        const parts = dateStr.split('-').map(Number);
        if (parts.length !== 3) return false;
        const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
        const day = d.getUTCDay();
        return day === 0 || day === 6;
    }

    function showCustomAlert(title, message) {
        alertTitle.textContent = title;
        alertMessage.textContent = message;
        alertOverlay.classList.add('active');
        alertCloseBtn.focus();
    }

    function closeAlert() {
        alertOverlay.classList.remove('active');
    }

    function renderTimeOptions(selectedDate) {
        timeSelect.innerHTML = '';

        if (!availableSlots.length) {
            const opt = document.createElement('option');
            opt.value = '';
            opt.disabled = true;
            opt.selected = true;
            opt.textContent = 'No slots available';
            timeSelect.appendChild(opt);
            return;
        }

        const placeholder = document.createElement('option');
        placeholder.value = '';
        placeholder.disabled = true;
        placeholder.selected = true;
        placeholder.textContent = 'Choose a slot (IST)';
        timeSelect.appendChild(placeholder);

        let openCount = 0;
        availableSlots.forEach((slot) => {
            const opt = document.createElement('option');
            opt.value = slot.value;

            const stamp = selectedDate ? toICSUtcStamp(selectedDate, slot.value) : null;
            const booked = stamp ? bookedDtStarts.has(stamp) : false;

            if (booked) {
                opt.disabled = true;
                opt.textContent = `${slot.label} — Booked`;
            } else {
                openCount += 1;
                opt.textContent = `${slot.label} IST`;
            }
            timeSelect.appendChild(opt);
        });

        if (selectedDate && openCount === 0) {
            placeholder.textContent = 'All slots booked for this date';
        }
    }

    function isConfiguredEndpoint(url) {
        return (
            typeof url === 'string' &&
            url.startsWith('https://script.google.com/macros/s/') &&
            !url.includes('YOUR_APPS_SCRIPT_DEPLOYMENT_ID')
        );
    }

    // Initialize min date in IST
    dateInput.setAttribute('min', getTodayIST());

    // Wire up modal close
    alertCloseBtn.addEventListener('click', closeAlert);
    alertOverlay.addEventListener('click', function (e) {
        if (e.target === alertOverlay) closeAlert();
    });
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && alertOverlay.classList.contains('active')) {
            closeAlert();
        }
    });

    // Click-to-copy Discord handle (matching main site)
    if (copyEl && copyToast) {
        copyEl.addEventListener('click', function () {
            const handle = 'Shuvransu Sekhar Sahoo#2801';
            if (navigator.clipboard) {
                navigator.clipboard.writeText(handle).catch(function () {});
            }
            copyToast.classList.add('show');
            setTimeout(function () { copyToast.classList.remove('show'); }, 1500);
        });
    }

    // Load slots & existing booked events (to prevent double-booking in UI)
    Promise.all([
        fetch('slots.json').then((res) => {
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return res.json();
        }),
        fetch('appointments.ics')
            .then((res) => (res.ok ? res.text() : ''))
            .catch(() => '')
    ])
        .then(([slots, icsText]) => {
            availableSlots = Array.isArray(slots) ? slots : [];
            if (icsText) {
                const matches = icsText.matchAll(/^DTSTART(?:;[^:]*)?:(\d{8}T\d{6}Z)\r?$/gm);
                for (const m of matches) {
                    bookedDtStarts.add(m[1]);
                }
            }
            renderTimeOptions(dateInput.value);
        })
        .catch((err) => {
            console.error('Failed to load slots:', err);
            timeSelect.innerHTML = '<option value="" disabled selected>Error loading slots</option>';
        });

    // Weekend-only validation
    dateInput.addEventListener('change', function () {
        if (!this.value) {
            renderTimeOptions('');
            return;
        }
        const todayIST = getTodayIST();
        if (this.value < todayIST) {
            showCustomAlert('Invalid Date', `Please choose a date on or after ${todayIST} (${TZ_LABEL}).`);
            this.value = '';
            renderTimeOptions('');
            return;
        }
        if (!isWeekendDate(this.value)) {
            showCustomAlert('Weekend Only', `Appointments can only be scheduled on Saturdays and Sundays (${TZ_LABEL}).`);
            this.value = '';
            renderTimeOptions('');
            return;
        }
        renderTimeOptions(this.value);
    });

    // Form submit
    form.addEventListener('submit', function (e) {
        e.preventDefault();

        const submitBtn = form.querySelector('.submit-btn');
        const originalBtnText = submitBtn.textContent;

        const name = document.getElementById('name').value.trim();
        const email = document.getElementById('email').value.trim();
        const date = dateInput.value;
        const time = timeSelect.value;
        const platform = document.getElementById('platform').value;
        const notes = document.getElementById('notes').value.trim();

        const todayIST = getTodayIST();
        if (!date || date < todayIST) {
            showCustomAlert('Invalid Date', `Please select a valid upcoming weekend date (${TZ_LABEL}).`);
            return;
        }
        if (!isWeekendDate(date)) {
            showCustomAlert('Weekend Only', `Appointments can only be scheduled on Saturdays and Sundays (${TZ_LABEL}).`);
            return;
        }
        if (!time) {
            showCustomAlert('Missing Slot', 'Please choose an available time slot.');
            return;
        }

        const stamp = toICSUtcStamp(date, time);
        if (stamp && bookedDtStarts.has(stamp)) {
            showCustomAlert('Slot Unavailable', 'That slot is already booked. Please choose a different time.');
            renderTimeOptions(date);
            return;
        }

        if (!isConfiguredEndpoint(APPS_SCRIPT_URL)) {
            showCustomAlert(
                'Booking Endpoint Offline',
                `Online booking isn't connected yet. Please email ${CONTACT_EMAIL} with your preferred weekend slot (${date} at ${time} IST).`
            );
            return;
        }

        const appointmentData = { name, email, date, time, platform, notes };

        submitBtn.textContent = 'Submitting...';
        submitBtn.disabled = true;

        const controller = new AbortController();
        const slowHintTimer = setTimeout(function () {
            submitBtn.textContent = 'Finalizing booking...';
        }, 4000);
        const timeoutTimer = setTimeout(function () {
            controller.abort();
        }, 45000);

        // Google Apps Script Web Apps respond with CORS on 302->200 for text/plain simple POSTs.
        fetch(APPS_SCRIPT_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'text/plain;charset=utf-8'
            },
            body: JSON.stringify(appointmentData),
            signal: controller.signal
        })
            .then(async (res) => {
                if (!res.ok) {
                    throw new Error(`HTTP ${res.status}`);
                }
                const data = await res.json().catch(() => ({}));
                if (data && data.ok === false) {
                    throw new Error(data.error || 'Booking rejected by server.');
                }
                if (stamp && (!data || data.status !== 'pending')) bookedDtStarts.add(stamp);
                showCustomAlert(
                    'Request Received',
                    data && data.status === 'pending'
                        ? `Your request for ${date} at ${time} IST (${platform}) has been submitted and is awaiting approval. You'll receive an email confirmation once approved!`
                        : `Your request for ${date} at ${time} IST (${platform}) has been queued! Watch your inbox for the confirmation email and calendar invite.`
                );
                form.reset();
                dateInput.setAttribute('min', getTodayIST());
                renderTimeOptions('');
            })
            .catch((error) => {
                console.error('Booking failed:', error);
                const msg = error.name === 'AbortError'
                    ? 'The booking server took too long to respond (timeout after 45s). Please check your inbox before re-submitting.'
                    : (error.message || 'network error');
                showCustomAlert(
                    'Submission Failed',
                    `Could not confirm your booking right now (${msg}). Please try again or email ${CONTACT_EMAIL}.`
                );
            })
            .finally(() => {
                clearTimeout(slowHintTimer);
                clearTimeout(timeoutTimer);
                submitBtn.textContent = originalBtnText;
                submitBtn.disabled = false;
            });
    });
})();
