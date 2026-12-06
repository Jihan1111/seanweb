const fs = require('node:fs');
const path = require('node:path');

const url = process.env.UTS_SUPABASE_URL;
const anonKey = process.env.UTS_SUPABASE_PUBLISHABLE_KEY;
const indexPath = path.resolve(__dirname, '..', 'web', 'index.html');
const index = fs.readFileSync(indexPath, 'utf8');
const configPattern = /window\.UTS_SUPABASE_CONFIG\s*=\s*(null|\{[^\n;]*\});/g;
const matches = [...index.matchAll(configPattern)];
if (matches.length !== 1) {
  throw new Error('Expected exactly one Supabase configuration assignment in web/index.html.');
}

if (!url && !anonKey) {
  if (matches[0][1] === 'null') {
    throw new Error('Set UTS_SUPABASE_URL and UTS_SUPABASE_PUBLISHABLE_KEY or configure them in web/index.html.');
  }
  process.stdout.write('Using the browser-safe Supabase configuration already in web/index.html.\n');
  process.exit(0);
}
if (!url || !anonKey) {
  throw new Error('Set both UTS_SUPABASE_URL and UTS_SUPABASE_PUBLISHABLE_KEY.');
}

const parsedUrl = new URL(url);
if (parsedUrl.protocol !== 'https:') {
  throw new Error('UTS_SUPABASE_URL must use HTTPS.');
}

fs.writeFileSync(
  indexPath,
  index.replace(configPattern, `window.UTS_SUPABASE_CONFIG = ${JSON.stringify({ url, anonKey })};`)
);
