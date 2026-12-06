const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { checkSupabaseConnectivity } = require('./launcher-health.cjs');

test('checks only the configured Supabase auth health endpoint', async () => {
  const webRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'uts-supabase-health-'));
  const html = '<script>window.UTS_SUPABASE_CONFIG = {"url":"https://project.supabase.co","anonKey":"public-key"};</script>';
  await fs.writeFile(path.join(webRoot, 'index.html'), html);
  let request;
  try {
    const result = await checkSupabaseConnectivity(webRoot, async (url, options) => {
      request = { url, options };
      return { ok: true, status: 200 };
    });
    assert.deepEqual(result, {
      available: true,
      reason: undefined,
      status: 200,
      project: 'project.supabase.co'
    });
    assert.equal(request.url, 'https://project.supabase.co/auth/v1/health');
    assert.equal(request.options.headers.apikey, 'public-key');
  } finally {
    await fs.rm(webRoot, { recursive: true, force: true });
  }
});

test('reports absent or invalid Supabase configuration without making a request', async () => {
  const webRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'uts-supabase-health-'));
  try {
    await fs.writeFile(path.join(webRoot, 'index.html'), '<script>window.UTS_SUPABASE_CONFIG = null;</script>');
    let requestCount = 0;
    assert.deepEqual(await checkSupabaseConnectivity(webRoot, async () => {
      requestCount += 1;
    }), { available: false, reason: 'not-configured' });
    assert.equal(requestCount, 0);

    await fs.writeFile(path.join(webRoot, 'index.html'), '<script>window.UTS_SUPABASE_CONFIG = {"url":"http://invalid","anonKey":"key"};</script>');
    assert.deepEqual(await checkSupabaseConnectivity(webRoot, async () => {
      requestCount += 1;
    }), { available: false, reason: 'invalid-config' });
    assert.equal(requestCount, 0);
  } finally {
    await fs.rm(webRoot, { recursive: true, force: true });
  }
});
