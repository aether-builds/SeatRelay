# SeatRelay

**Scan. Sit. Relay.**

SeatRelay is a QR-based smart seat management system for libraries and study rooms. Every desk gets a printed QR sticker and a live digital identity, so students can see which seats are free, check in by scanning the desk QR, take a timed break, and hand the seat over to the next student with a Seat Relay QR.

Built by **Team AETHER** for Baloon National Hackathon 2.0 — "Smartify the Physical World".

- **Surya Pratap Singh** — Team Leader & Full-Stack Developer
- **Afeefa Zareen Khan** — Frontend, UI/UX & Backend Support

## Live Links

- Frontend: https://seatrelay-rho.vercel.app
- Backend: https://seatrelay.onrender.com

## The Problem

In libraries and reading rooms, seats stay blocked by bags during long breaks. Nobody knows which seat is actually free, students keep searching floor to floor, and owners cannot see real occupancy or stop seat hogging.

## How It Works

1. The owner prints one QR sticker per desk from the owner dashboard and sticks it on the matching desk. No desk hardware is needed.
2. A student scans the desk QR before sitting. The app shows the library details — free government/campus library or paid private reading room — and checks the student in.
3. **Break Mode** holds the seat for 20 minutes with a visible back-by time. If the student does not return, the seat auto-releases and the waitlist is notified.
4. **Seat Relay** lets a leaving student hand the seat to the next student through a QR code. The next student scans, claims, and is registered instantly.
5. The owner sees live occupancy, auto-released seats and the waitlist on a dashboard. Students cannot see the owner dashboard — Student, Owner and Admin access are separate.
6. **Library owner onboarding:** any private library owner can tap **Register your library**, fill owner details, library name, area, total seats, free/paid mode, fee per hour and timing, and optionally capture the library location. The library is submitted as **pending**; an admin approves or rejects it from the Admin panel. Only approved libraries appear to students.
7. Students can tap **Use my location** to see nearby approved libraries nearest-first with distance, free government vs paid private detail, fee and timing. Location is used only for distance and is not stored.

## Features

- Live floor map: Free, Occupied, On Break, Relay Available
- Desk QR scan check-in with manual desk-code fallback
- Library selection with free vs paid mode, timing and pricing
- 20-minute Break Mode with auto-release
- Seat Relay QR hand-off and waitlist
- Test-mode payment checkout with wallet and transaction history
- Role-based access: Student, Owner, Admin
- Printable desk QR stickers from the owner dashboard
- Profile page with editable name and email
- Seat Assistant for seat status and waitlist help
- Library owner registration with admin approval/rejection; approved libraries appear in the student list
- Nearest-library location sorting with distance (optional permission, not stored)
- Forgot password with 6-digit reset code and 10-minute expiry (test-mode code shown in demo when email service is not configured)
- Installable PWA — add SeatRelay to the phone home screen with the SeatRelay logo
- SeatRelay logo across login, sidebar, profile, stickers and browser tab
- Light and dark mode, mobile-first responsive design

## Who Pays

- Private reading room owners pay a pitch price of **₹149 per desk per month** for the dashboard, QR system and occupancy control.
- In paid libraries, students pay a pitch price of **₹20 per hour** through the wallet. Billing stops on checkout or relay.
- Government and campus libraries run in free mode with an optional refundable **₹20 deposit** to stop seat hogging.
- First customers: 3 private reading rooms near DDU Gorakhpur University, one pilot row each.

Payment is in test mode for the hackathon demo. In a real pilot, the library owner's Razorpay/UPI account receives student payments directly, and SeatRelay takes its platform plan.

## Tech Stack

- Frontend: HTML, CSS, JavaScript
- Backend: Python, FastAPI
- Database: SQLite
- QR codes: Python `qrcode` library, phone camera scanning in the browser
- Hosting: Vercel (frontend), Render (backend)

## Run Locally

Backend:

```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload
```

Frontend: open `frontend/index.html` in a browser, or serve the folder with any static server. The `frontend/` folder contains `index.html`, `style.css`, `script.js`, `logo.png`, `manifest.json` and `sw.js` (PWA files).

Optional email for password reset: set `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` (and optionally `SMTP_PORT`) environment variables on the backend. Without them, forgot-password runs in clearly labelled test mode and shows the reset code in the app for demo testing.

## Honest Limits

- A QR sticker cannot physically stop someone from sitting without scanning. SeatRelay makes every seat visible, timed and accountable. Optional sensor or lock hardware can be added later.
- Payment is test mode in this prototype.
- Forgot-password email is real only when SMTP environment variables are configured; otherwise the reset code is shown in test mode for the hackathon demo.
- Owner-registered libraries need admin approval before students can see them; owner identity verification is a production step.
- Prices are pitch assumptions to validate with pilot libraries.

## Future Plan

- **6 months:** Pilot in 3 private reading rooms, measure seat utilisation and hogging honestly.
- **1 year:** Campus libraries and coaching study halls, seat-free prediction, membership analytics, mobile apps.
- **3 years:** Smart-seat platform for libraries, co-working spaces and study pods across India, with optional sensor/lock hardware and locker, book and print integrations.
