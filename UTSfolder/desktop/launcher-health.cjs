const fs = require('node:fs/promises');
const path = require('node:path');

async function checkSupabaseConnectivity(webRoot, fetchImpl = fetch) {
  const html = await fs.readFile(path.join(webRoot, 'index.html'), 'utf8');
  const match = html.match(/window\.UTS_SUPABASE_CONFIG\s*=\s*(null|\{[^\n;]*\});/);
  if (!match || match[1] === 'null') return { available: false, reason: 'not-configured' };

  let config;
  try {
    config = JSON.parse(match[1]);
  } catch {
    return { available: false, reason: 'invalid-config' };
  }
  let url;
  try {
    url = new URL(config.url);
  } catch {
    return { available: false, reason: 'invalid-config' };
  }
  if (
    url.protocol !== 'https:' ||
    typeof config.anonKey !== 'string' ||
    config.anonKey.length === 0
  ) {
    return { available: false, reason: 'invalid-config' };
  }

  const response = await fetchImpl(`${url.origin}/auth/v1/health`, {
    headers: { apikey: config.anonKey },
    redirect: 'error',
    signal: AbortSignal.timeout(10000)
  });
  return {
    available: response.ok,
    reason: response.ok ? undefined : 'http-error',
    status: response.status,
    project: url.hostname
  };
}

module.exports = { checkSupabaseConnectivity };
