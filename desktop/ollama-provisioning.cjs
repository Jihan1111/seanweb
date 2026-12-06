const { createHash } = require('node:crypto');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { Readable } = require('node:stream');

const RELEASE_API = 'https://api.github.com/repos/ollama/ollama/releases/latest';
const MAX_ASSET_BYTES = 350 * 1024 * 1024;
const RELEASE_ASSETS = {
  win32: 'install.ps1',
  darwin: 'Ollama-darwin.zip',
  linux: 'install.sh'
};

function getReleaseAsset(release, platform) {
  const assetName = RELEASE_ASSETS[platform];
  if (!assetName) throw new Error(`Ollama installation is not supported on ${platform}.`);
  const asset = release.assets?.find(candidate => candidate.name === assetName);
  if (!asset || !/^sha256:[a-f0-9]{64}$/i.test(asset.digest || '')) {
    throw new Error(`The latest official Ollama release has no verifiable ${assetName} asset.`);
  }

  const url = new URL(asset.browser_download_url);
  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'github.com' ||
    !url.pathname.startsWith('/ollama/ollama/releases/download/')
  ) {
    throw new Error('The Ollama installer URL is not an approved official release URL.');
  }
  return asset;
}

function verifyAssetDigest(buffer, digest) {
  const expected = /^sha256:([a-f0-9]{64})$/i.exec(digest || '');
  if (!expected) throw new Error('The Ollama release did not provide a SHA-256 digest.');
  const actual = createHash('sha256').update(buffer).digest('hex');
  if (actual.toLowerCase() !== expected[1].toLowerCase()) {
    throw new Error('The downloaded Ollama installer failed its SHA-256 integrity check.');
  }
}

async function downloadVerifiedAsset({ platform, directory, fetchImpl = fetch }) {
  const metadataResponse = await fetchImpl(RELEASE_API, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'UTS-Desktop' },
    redirect: 'error',
    signal: AbortSignal.timeout(30000)
  });
  if (!metadataResponse.ok) throw new Error(`Could not check the official Ollama release (${metadataResponse.status}).`);

  const asset = getReleaseAsset(await metadataResponse.json(), platform);
  const response = await fetchImpl(asset.browser_download_url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(10 * 60 * 1000)
  });
  if (!response.ok || !response.body) {
    throw new Error(`Could not download the official Ollama installer (${response.status}).`);
  }
  const finalUrl = new URL(response.url || asset.browser_download_url);
  if (
    finalUrl.protocol !== 'https:' ||
    (finalUrl.hostname !== 'github.com' && !finalUrl.hostname.endsWith('.githubusercontent.com'))
  ) {
    throw new Error('The Ollama installer download redirected to an unapproved host.');
  }

  const filePath = path.join(directory, asset.name);
  const hash = createHash('sha256');
  let totalBytes = 0;
  const hashStream = new (require('node:stream').Transform)({
    transform(chunk, encoding, callback) {
      totalBytes += chunk.length;
      if (totalBytes > MAX_ASSET_BYTES) {
        callback(new Error('The Ollama installer download exceeded the allowed size.'));
        return;
      }
      hash.update(chunk);
      callback(null, chunk);
    }
  });
  await pipeline(Readable.fromWeb(response.body), hashStream, require('node:fs').createWriteStream(filePath));
  if (hash.digest('hex').toLowerCase() !== asset.digest.slice('sha256:'.length).toLowerCase()) {
    throw new Error('The downloaded Ollama installer failed its SHA-256 integrity check.');
  }
  return filePath;
}

function runProcess(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      ...options
    });
    let output = '';
    const remember = chunk => {
      output = `${output}${chunk}`.slice(-8000);
    };
    child.stdout?.on('data', remember);
    child.stderr?.on('data', remember);
    child.once('error', reject);
    child.once('close', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(
        `Ollama installer exited with ${signal ? `signal ${signal}` : `code ${code}`}.${output ? `\n${output}` : ''}`
      ));
    });
  });
}

async function installMacApp(archivePath, homeDirectory, run = runProcess) {
  const extractDirectory = `${archivePath}.contents`;
  await fs.mkdir(extractDirectory);
  await run('/usr/bin/ditto', ['-x', '-k', archivePath, extractDirectory]);
  const appPath = path.join(extractDirectory, 'Ollama.app');
  await fs.access(path.join(appPath, 'Contents', 'Resources', 'ollama'));
  const applicationsDirectory = path.join(homeDirectory, 'Applications');
  await fs.mkdir(applicationsDirectory, { recursive: true });
  const installedAppPath = path.join(applicationsDirectory, 'Ollama.app');
  await fs.cp(appPath, installedAppPath, { recursive: true, errorOnExist: true, force: false });
  return installedAppPath;
}

async function installOllama({
  platform = process.platform,
  homeDirectory = os.homedir(),
  temporaryRoot = os.tmpdir(),
  fetchImpl = fetch,
  run = runProcess
} = {}) {
  const temporaryDirectory = await fs.mkdtemp(path.join(temporaryRoot, 'uts-ollama-'));
  try {
    const installerPath = await downloadVerifiedAsset({
      platform,
      directory: temporaryDirectory,
      fetchImpl
    });

    if (platform === 'win32') {
      await run('powershell.exe', [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        installerPath
      ]);
    } else if (platform === 'linux') {
      const options = process.stdin.isTTY ? { stdio: 'inherit' } : undefined;
      await run('sh', [installerPath], options);
    } else if (platform === 'darwin') {
      const installedAppPath = await installMacApp(installerPath, homeDirectory, run);
      await run('/usr/bin/open', ['-a', installedAppPath]);
    } else {
      throw new Error(`Ollama installation is not supported on ${platform}.`);
    }
  } finally {
    await fs.rm(temporaryDirectory, { recursive: true, force: true });
  }
}

module.exports = {
  downloadVerifiedAsset,
  getReleaseAsset,
  installMacApp,
  installOllama,
  verifyAssetDigest
};
