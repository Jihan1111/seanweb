# Supabase and GitHub Pages setup

## 1. Configure Supabase

In the Supabase SQL Editor for your project, run [`setup.sql`](./setup.sql). It creates the profile and message tables, signup profile trigger, authenticated-user RLS policies, Realtime publication/policies, protected administrator role, and last-seen tracking. Re-run it when updating an existing project; the schema changes are idempotent. In **Project Settings → Realtime**, disable **Allow public access** so the app's private presence and chat channels require authentication.

The browser app uses Supabase Auth email/password accounts. If email confirmation is enabled in Supabase Auth, users must confirm their email before signing in. The shared study channels are readable by authenticated users; users can insert messages only as their own account. Online status is provided by Realtime presence, while last-seen is recorded when a user signs in.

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

For local testing, open UTS Settings → Cloud Lounge Connection and enter the Supabase project URL and publishable key. These browser-local settings are stored only in that browser. Serve the `UTSweb` directory over HTTP (for example, with the included UTS launcher) and open the local site.

## 3. Deploy to GitHub Pages

In the repository settings, add these Actions secrets:

- `UTS_SUPABASE_URL`: the Supabase project URL.
- `UTS_SUPABASE_PUBLISHABLE_KEY`: the browser-safe publishable key (legacy anon key is also accepted by Supabase).

Enable GitHub Pages with **GitHub Actions** as the build/deployment source. The workflow at [`.github/workflows/deploy-uts-pages.yml`](../.github/workflows/deploy-uts-pages.yml) deploys the contents of `UTSweb/` on pushes to `main` and can also be started manually.

The Supabase publishable key is intentionally delivered to the browser. RLS policies—not secrecy of that key—protect user data. Never use a Supabase `service_role` or secret key in this frontend or its workflow.

## 4. Portable desktop builds

The Electron wrapper serves the existing `UTSweb/` files locally and bundles Chromium, so users do not need Python or a browser installation:

- **Windows:** `npm ci` followed by `npm run package:windows` produces a portable x64 `.exe` in `release/`.
- **Chromebook:** `npm ci` followed by `npm run package:chromeos` produces an x64 AppImage in `release/`. This bundle is for ChromeOS devices with the Linux development environment (Crostini) enabled; ChromeOS does not run Linux AppImages natively. Extract the workflow's `.tar.gz` bundle in Crostini and run the AppImage with `--appimage-extract-and-run` if FUSE is unavailable. The existing browser/PWA route remains the no-install option for Chromebooks and ARM devices.

The workflow at [`.github/workflows/package-uts.yml`](../.github/workflows/package-uts.yml) builds both downloadable artifacts when manually dispatched or when a `uts-v*` tag is pushed. It uses the same Supabase Actions secrets as the Pages workflow; local builds can instead be configured in UTS Settings. Ollama remains an optional separately installed service.
