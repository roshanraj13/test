# 🏋 Jai Fitness — Gym Management System

Complete desktop app built with Electron.js

## Quick Start

### 1. Install Node.js
Download from https://nodejs.org (LTS version)

### 2. Install dependencies
```
npm install
```

### 3. Run the app (for testing)
```
npm start
```

### 4. Build Windows EXE
```
npm run build
```
Output will be in the `dist/` folder.

### 5. Portable EXE (no installation needed)
```
npm run build:portable
```

---

## Default Owner PIN
**1234** — Change it in Settings after first login.

## Features
- ✅ Public attendance tab (enrollment number or fingerprint)
- ✅ PIN-protected owner panel
- ✅ Member register (add, edit, delete)
- ✅ Payment tracking with receipts
- ✅ In/Out time log
- ✅ PDF export (members, payments, attendance)
- ✅ Fee receipt printing (PDF)
- ✅ WhatsApp renewal reminders
- ✅ Settings (gym name, PIN change)
- ✅ Local SQLite database (data stored on your PC)

## Data Location
Your data is saved in:
- Windows: `C:\Users\YourName\AppData\Roaming\jai-fitness\`

## Fingerprint Reader (Mantra MFS100)
1. Install **"Mantra RD Service"** software from https://www.mantratecnology.com (free download)
2. Plug in the MFS100 USB reader — Windows will detect it automatically
3. Make sure the Mantra RD Service is running in the background (check system tray)
4. In Jai Fitness — go to Members → Edit a member → click "Enroll fingerprint" → place finger when prompted
5. On the Attendance tab, click "Scan Fingerprint" — place finger to mark attendance automatically

**Note:** The free RD Service provides capture only. For production-grade 1:N fingerprint matching across hundreds of members, Mantra's paid Match SDK is recommended for higher accuracy — contact Mantra support for licensing. The current implementation works well for small-to-medium gyms.

## Expired Membership Alerts
When a member with an expired membership marks attendance, the app will:
- Play a loud 3-beep alert sound
- Show a red pulsing warning banner with the expiry date
- Log the attempt in the "Expired access attempts" table on the In/Out Log tab
- Show a live count on the Dashboard

## WhatsApp Receipt Sending
On the Payments tab, click "💬 Send" next to any payment to:
- Auto-generate the receipt PDF to Documents/JaiFitness-Receipts folder
- Open WhatsApp Web/Desktop with a pre-filled message to the member
- The receipt PDF folder opens automatically so you can drag-and-drop attach it in the WhatsApp chat


