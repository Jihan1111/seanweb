const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { Readable } = require('node:stream');
const test = require('node:test');
const {
  getReleaseAsset,
  installOllama,
  verifyAssetDigest
} = require('./ollama-provisioning.cjs');

function releaseWithAsset(name, contents) {
  const digest = createHash('sha256').update(contents).digest('hex');
  return {
    assets: [{
      name,
      digest: `sha256:${digest}`,
      browser_download_url: `https://github.com/ollama/ollama/releases/download/test/${name}`
    }]
  };
}

test('only accepts verified assets from the expected official Ollama release', () => {
  const release = releaseWithAsset('install.ps1', Buffer.from('script'));
  assert.equal(getReleaseAsset(release, 'win32').name, 'install.ps1');
  assert.throws(() => getReleaseAsset(release, 'unsupported'), /not supported/);
  assert.throws(() => getReleaseAsset({
    assets: [{ ...release.assets[0], browser_download_url: 'https://example.test/installer' }]
  }, 'win32'), /not an approved official/);
  assert.throws(() => getReleaseAsset({
    assets: [{ ...release.assets[0], digest: null }]
  }, 'win32'), /no verifiable/);
});

test('rejects a downloaded asset with the wrong SHA-256 digest', () => {
  assert.throws(
    () => verifyAssetDigest(Buffer.from('tampered'), `sha256:${'0'.repeat(64)}`),
    /failed its SHA-256/
  );
});

test('removes temporary installers when platform installation fails', async () => {
  const temporaryRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'uts-provisioning-test-'));
  const contents = Buffer.from('verified script');
  const release = releaseWithAsset('install.ps1', contents);
  const fetchImpl = async url => {
    if (url === 'https://api.github.com/repos/ollama/ollama/releases/latest') {
      return new Response(JSON.stringify(release), { status: 200 });
    }
    return new Response(Readable.toWeb(Readable.from([contents])), { status: 200 });
  };
  try {
    await assert.rejects(installOllama({
      platform: 'win32',
      temporaryRoot,
      fetchImpl,
      run: async () => { throw new Error('test installer failure'); }
    }), /test installer failure/);
    assert.deepEqual(await fs.readdir(temporaryRoot), []);
  } finally {
    await fs.rm(temporaryRoot, { recursive: true, force: true });
  }
});
