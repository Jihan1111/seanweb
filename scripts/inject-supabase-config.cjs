const fs = require('node:fs');

const url = process.env.UTS_SUPABASE_URL;
const anonKey = process.env.UTS_SUPABASE_PUBLISHABLE_KEY;
if (!url || !anonKey) {
  throw new Error('Set UTS_SUPABASE_URL and UTS_SUPABASE_PUBLISHABLE_KEY in repository Actions secrets.');
}

const parsedUrl = new URL(url);
if (parsedUrl.protocol !== 'https:') {
  throw new Error('UTS_SUPABASE_URL must use HTTPS.');
}

const indexPath = 'UTSweb/index.html';
const index = fs.readFileSync(indexPath, 'utf8');
const marker = 'window.UTS_SUPABASE_CONFIG = null;';
if (index.split(marker).length - 1 !== 1) {
  throw new Error('Expected exactly one Supabase configuration marker in UTSweb/index.html.');
}

fs.writeFileSync(
  indexPath,
  index.replace(marker, `window.UTS_SUPABASE_CONFIG = ${JSON.stringify({ url, anonKey })};`)
);
