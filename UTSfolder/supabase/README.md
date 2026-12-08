# Supabase and GitHub Pages setup

## 1. Configure Supabase

In the Supabase SQL Editor for your project, run [`setup.sql`](./setup.sql). It creates the profile and message tables, signup profile trigger, authenticated-user RLS policies, Realtime publication/policies, protected administrator role, and last-seen tracking. Re-run it when updating an existing project; the schema changes are idempotent. In **Project Settings → Realtime**, disable **Allow public access** so the app's private presence and chat channels require authentication.

The browser app uses Supabase Auth email/password accounts. If email confirmation is enabled in Supabase Auth, users must confirm their email before signing in. The shared study channels are readable by authenticated users; users can insert messages only as their own account. Online status is provided by Realtime presence, while last-seen is recorded when a user signs in.

Private one-to-one voice calls require the latest `setup.sql`, including the `uts_call_signals` and `uts_call_sessions` tables and private Realtime policies. Both students must be signed in and grant microphone access. Supabase carries call setup signals only; voice audio travels directly between peers using WebRTC and Google's public STUN server. Network address information may be visible to the other participant, and restrictive firewalls or NATs can prevent a connection because no TURN relay is configured.

To authorize a cloud administrator, find that user's UUID in **Authentication → Users**, then set the role in the SQL Editor:

```sql
update public.uts_profiles
set is_admin = true
where user_id = 'REPLACE-WITH-AUTH-USER-UUID';
```

Only a trusted project administrator should run this SQL. The local UTS admin passcode does not grant cloud privileges; the protected Supabase role is independently checked by the admin-list RPC. Ordinary browser users cannot update `is_admin` or `last_seen_at`.

In Supabase **Authentication → URL Configuration**, set the Site URL to `https://jihan1111.github.io/seanweb/` and add `http://localhost:8000/**` to the redirect URL allow list for local development. Update the Pages URL if you use a custom domain.

The Direct Messages inbox and device-account moderation remain browser-local. The Cloud Activity Monitor lists users only for signed-in accounts whose Supabase profile has the protected administrator role. Cloud-wide account moderation or administrator DMs require a trusted server/Edge Function and are intentionally not granted to the public browser key.

## 2. Run locally

For local testing, open UTS Settings → Cloud Lounge Connection and enter the Supabase project URL and publishable key. These browser-local settings are stored only in that browser. Serve `UTSfolder/web` over HTTP (for example, with `launchers/windows/Launch UTS with Ollama.cmd`) and open the local site.

## 3. Deploy to GitHub Pages

In the repository settings, add these Actions secrets:

- `UTS_SUPABASE_URL`: the Supabase project URL.
- `UTS_SUPABASE_PUBLISHABLE_KEY`: the browser-safe publishable key (legacy anon key is also accepted by Supabase).

Enable GitHub Pages with **GitHub Actions** as the build/deployment source. The workflow at [`../../.github/workflows/deploy-uts-pages.yml`](../../.github/workflows/deploy-uts-pages.yml) deploys the contents of `UTSfolder/web/` on pushes to `main` and can also be started manually.

The Supabase publishable key is intentionally delivered to the browser. RLS policies—not secrecy of that key—protect user data. Never use a Supabase `service_role` or secret key in this frontend or its workflow.

## 4. Desktop builds and first-run setup

The Electron wrapper serves `UTSfolder/web/` locally and bundles Chromium, so users do not need Python or a browser installation. Run npm commands from `UTSfolder/`. Each operating system needs its own build; a Windows `.exe` cannot run natively on macOS or ChromeOS:

- **Windows:** `npm ci` followed by `npm run package:windows` produces a portable x64 `.exe` in `release/`.
- **Chromebook:** `npm ci` followed by `npm run package:chromeos` produces an x64 AppImage in `release/`. This bundle is for ChromeOS devices with the Linux development environment (Crostini) enabled; ChromeOS does not run Linux AppImages natively. Extract the workflow's `.tar.gz` bundle in Crostini and run the AppImage with `--appimage-extract-and-run` if FUSE is unavailable. The existing browser/PWA route remains the no-install option for Chromebooks and ARM devices.
- **macOS:** `npm ci` followed by `npm run package:mac` produces x64 and arm64 `.dmg` files in `release/`. The macOS app is unsigned unless signing credentials are configured; macOS may require the user to approve opening it.

The workflow at [`../../.github/workflows/package-uts.yml`](../../.github/workflows/package-uts.yml) builds platform-specific artifacts when manually dispatched or when a `uts-v*` tag is pushed. If the matching Supabase Actions secrets are set, CI uses them to override the embedded browser-safe configuration. Local builds also use the embedded configuration or can be changed in UTS Settings.

The Supabase URL and publishable key are browser-safe configuration and are embedded in the current app build. Keep the GitHub Actions secrets set if you want CI to override them for a different Supabase project. Do not embed a service-role or secret key. A portable executable built without a project URL/key cannot sync accounts or chat between devices.

On first launch, UTS offers to download and install Ollama from the official Ollama GitHub release. The launcher checks the release's published SHA-256 digest and deletes its temporary installer files after setup; the installed Ollama runtime and downloaded models remain on the device. The Ollama software and model weights are not embedded in the UTS downloads. Installing the default local model (or the currently selected Ollama model) requires a separate confirmation because it can consume multiple gigabytes of data and storage. UTS verifies the local API, confirms the model is installed, and sends a small test prompt. If an OS installer needs interactive elevated privileges that are not available from the desktop session, install Ollama using its official instructions and restart UTS.

The launcher separately checks the configured Supabase Auth health endpoint and records the result in `launcher.log` under the app's per-user data directory. This only tests network reachability; it does not verify that a user can authenticate, that the database migration has been applied, or that Realtime is configured. Those are separate Supabase setup requirements. The desktop bridge avoids browser CORS restrictions for the local `http://localhost:11434/api/chat` endpoint. Remote Ollama endpoints are not routed through that bridge.
