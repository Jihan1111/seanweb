# Ultimate Tool for Student

## Version 4.1

UTS v4.1 expands the app from a browser-based learning toolkit into a connected desktop experience:

- Groq-assisted microphone transcription and English text-to-speech conversation
- Authenticated one-to-one voice calls using Supabase signaling and WebRTC
- Approval-gated Agentic AI actions inside the focused UTS window
- Cross-platform Python launchers for Windows, macOS, and ChromeOS Crostini
- SHA-256 verification for official GitHub release downloads
- Share packages for browser use and Windows desktop distribution
- Ollama local-model setup and verified local AI chat
- Supabase accounts, shared chat, online presence, and protected administrator controls

## Recent platform support

The Electron desktop wrapper serves the web app locally and is packaged separately for Windows, macOS, and ChromeOS Crostini.
The cross-platform `launcher/UTSLauncher.py` can download verified release assets or open a local app build through a file picker.
ChromeOS support is limited to the Linux (Crostini) x86_64 environment; ARM devices and ChromeOS itself require the browser/PWA route.

## Project layout

- `web/` — UTS browser app, PWA manifest, service worker, and web assets.
- `desktop/` — Electron launcher, Ollama provisioning, and desktop tests.
- `launchers/windows/` — Windows script launcher for the browser/PWA version.
- `scripts/` — deployment configuration helpers.
- `supabase/` — database setup SQL and cloud configuration guide.
- `share/` — the share-package guide and browser/Windows launchers.
- `웹_배포_안내.txt` — what to prepare and how to publish UTS outside VS Code.
- `.github/workflows/` remains at the repository root because GitHub Actions only discovers workflows there.

## Local development

Run these commands from this directory:

```powershell
npm ci
npm run test:desktop
npm run test:web
npm start
```

Build outputs go to the repository-level `release/` directory. Run each build on its matching platform, or start the repository's GitHub Actions packaging workflow:

```powershell
npm run package:windows
npm run package:chromeos
npm run package:mac
```

`package:windows` is for Windows, `package:chromeos` creates an x64 Linux AppImage for Crostini, and `package:mac` requires macOS.

For browser/PWA testing on Windows, run `launchers/windows/Launch UTS with Ollama.cmd`.
The launcher serves `web/` over localhost; it does not publish the site to the internet.

See [`supabase/README.md`](./supabase/README.md) for cloud setup and [`웹_배포_안내.txt`](./웹_배포_안내.txt)
for the public website deployment checklist.

## Sharing UTS

After building the Windows portable app, run `powershell -NoProfile -File scripts/create-share-package.ps1`.
It creates `../release/UTS-Share-Package-<version>.zip` with the Windows app, a Windows launcher,
a cross-platform browser launcher, a start guide, a SHA-256 checksum, and the owner-side Supabase setup files.
The included `.exe` is Windows x64 only; the browser launcher is the supported route for macOS, ChromeOS,
and other devices.
