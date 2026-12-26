# FolioRoom

**FolioRoom** is an Android app that turns nested Google Drive folders into curated, client-ready deal rooms with live previews, review notes, approvals, milestones, audit logs, and branded exports.

Built with direct Google Drive and Firebase Firestore integration (no dummy or placeholder data).

## Key Features
- **Google Drive Sync:** Automatically converts nested Drive folders into structured client deal rooms on Android.
- **Live Previews:** View documents and project assets directly inside the app.
- **Client Collaboration:** Built-in review notes, approvals, and project milestones.
- **Audit Logs:** Track views, comments, and approval activity in real time.
- **Branded Exports:** Generate clean, shareable client reports.

## Tech Stack
- **Platform:** Android App
- **Frontend:** Vite, TypeScript
- **Backend & Database:** Firebase Firestore (`firestore.rules`, `firebase-blueprint.json`, `firebase-applet-config.json`)
- **Integrations:** Google Drive API
- **Package Manager:** Bun

## Getting Started

1. Clone the repository:
   git clone https://github.com/vidishapanchal143/FolioRoom.git
   cd FolioRoom

2. Install dependencies:
   bun install

3. Configure environment variables:
   Copy `.env.example` to `.env` and add your Firebase and Google API credentials.

4. Run locally:
   bun run dev

## Security
Security rules and specifications are documented in `security_spec.md` and `firestore.rules`.
