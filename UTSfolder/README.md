# Ultimate Tool for Student

## Project layout

- `web/` — UTS browser app, PWA manifest, service worker, and web assets.
- `desktop/` — Electron launcher, Ollama provisioning, and desktop tests.
- `launchers/windows/` — Windows script launcher for the browser/PWA version.
- `scripts/` — deployment configuration helpers.
- `supabase/` — database setup SQL and cloud configuration guide.
- `웹_배포_안내.txt` — what to prepare and how to publish UTS outside VS Code.
- `.github/workflows/` remains at the repository root because GitHub Actions only discovers workflows there.

## Local development

Run these commands from this directory:

```powershell
npm ci
npm run test:desktop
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
