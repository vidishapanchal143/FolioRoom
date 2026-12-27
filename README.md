# FolioRoom

**FolioRoom** is a client deal-room web app that turns nested Google Drive folders into curated, client-ready deal rooms with live previews, visual & text revision diffs, review notes, approvals, milestones, audit logs, email digest previews, and branded PDF/CSV exports.

Built with direct Google Drive API and Firebase Firestore integration (no dummy or placeholder data).

## Key Features
- **Google Drive Sync:** Organizes nested Drive folders into structured client deal rooms with Cards, Index, Phases, Kanban Board, and Timeline views.
- **Live Previews & Revision Diffs:** Preview deliverables inline, compare text diffs, and visually compare image/PDF/Docs/Slides revisions with Side-by-side, Split slider, and Onion-skin modes.
- **Client Collaboration:** Per-reviewer quorum sign-offs, owner-final approvals, threaded review notes, and drag-and-drop milestones.
- **Executive Visibility:** Cross-room Action Queue, Room Readiness summary, Directory Health table, Activity Log audit trail, and Email Digest scheduler/preview.
- **Branded Exports:** Generate clean client briefing PDFs, filtered CSVs, and manifest downloads.

## Tech Stack
- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS, Framer Motion
- **Backend & Database:** Firebase Authentication & Cloud Firestore (`firestore.rules`, `firebase-blueprint.json`, `firebase-applet-config.json`)
- **Integrations:** Google Drive API (OAuth access token held in memory only)

## Local Development

1. Clone the repository:
   ```bash
   git clone https://github.com/vidishapanchal143/FolioRoom.git
   cd FolioRoom
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Run locally:
   ```bash
   npm run dev
   ```

4. Type-check & build:
   ```bash
   npm run lint
   npm run build
   ```

## Deploy to GitHub Pages (Automatic)

This repository includes `.github/workflows/main.yml` and auto-detects the GitHub Pages base path in `vite.config.ts`.

1. Push your changes to the `main` branch on GitHub.
2. In your GitHub repo, open **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. Wait for the **Deploy FolioRoom to GitHub Pages** workflow in the **Actions** tab to finish — your site will go live at:
   `https://<your-username>.github.io/<repo-name>/`
4. **Important for Google Sign-In:** Add `<your-username>.github.io` in **Firebase Console → Authentication → Settings → Authorized domains** so Google sign-in works on the live GitHub Pages URL.

## Security
Security rules and specifications are documented in `security_spec.md` and `firestore.rules`.
