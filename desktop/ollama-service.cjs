const { spawn } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const OLLAMA_HOST = '127.0.0.1';
const OLLAMA_PORT = 11434;
const UTS_ORIGINS = ['http://localhost:8000', 'http://127.0.0.1:8000'];
let ownedProcess = null;

function resolveOllamaExecutable({
  platform = process.platform,
  env = process.env,
  exists = fs.existsSync
} = {}) {
  const executableName = platform === 'win32' ? 'ollama.exe' : 'ollama';
  const candidates = [];

  if (platform === 'win32') {
    if (env.LOCALAPPDATA) {
      candidates.push(path.join(env.LOCALAPPDATA, 'Programs', 'Ollama', executableName));
    }
    if (env.ProgramFiles) candidates.push(path.join(env.ProgramFiles, 'Ollama', executableName));
    if (env['ProgramFiles(x86)']) {
      candidates.push(path.join(env['ProgramFiles(x86)'], 'Ollama', executableName));
    }
  } else if (platform === 'darwin') {
    if (env.HOME) {
      candidates.push(path.join(env.HOME, 'Applications', 'Ollama.app', 'Contents', 'Resources', executableName));
    }
    candidates.push('/Applications/Ollama.app/Contents/Resources/ollama');
    candidates.push('/opt/homebrew/bin/ollama', '/usr/local/bin/ollama');
  } else {
    candidates.push('/usr/local/bin/ollama', '/usr/bin/ollama');
  }

  const pathSeparator = platform === 'win32' ? ';' : ':';
  for (const directory of (env.PATH || '').split(pathSeparator).filter(Boolean)) {
    candidates.push(path.join(directory, executableName));
  }

  return candidates.find(candidate => exists(candidate)) || null;
}

function probeOllama() {
  return new Promise(resolve => {
    const request = http.get({
      hostname: OLLAMA_HOST,
      port: OLLAMA_PORT,
      path: '/api/tags',
      timeout: 1000
    }, response => {
      response.resume();
      resolve(response.statusCode === 200);
    });
    request.on('timeout', () => {
      request.destroy();
      resolve(false);
    });
    request.on('error', () => resolve(false));
  });
}

function delay(milliseconds) {
  return new Promise(resolve => setTimeout(resolve, milliseconds));
}

async function waitForOllama(probe, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  do {
    if (await probe()) return true;
    await delay(300);
  } while (Date.now() < deadline);
  return false;
}

async function ensureOllamaService({
  probe = probeOllama,
  resolveExecutable = resolveOllamaExecutable,
  spawnProcess = spawn,
  env = process.env
} = {}) {
  if (await probe()) return { available: true, started: false };

  const executable = resolveExecutable();
  if (!executable) return { available: false, started: false, reason: 'not-installed' };

  const origins = new Set([
    ...(env.OLLAMA_ORIGINS || '').split(',').map(origin => origin.trim()).filter(Boolean),
    ...UTS_ORIGINS
  ]);
  const child = spawnProcess(executable, ['serve'], {
    env: {
      ...env,
      OLLAMA_HOST: `${OLLAMA_HOST}:${OLLAMA_PORT}`,
      OLLAMA_ORIGINS: [...origins].join(',')
    },
    stdio: 'ignore',
    windowsHide: true
  });
  ownedProcess = child;
  let serviceReady = false;
  const launchFailure = new Promise(resolve => {
    child.once('error', error => {
      if (ownedProcess === child) ownedProcess = null;
      resolve({ error });
    });
    child.once('exit', code => {
      if (ownedProcess === child) ownedProcess = null;
      if (!serviceReady) resolve({ exitCode: code });
    });
  });
  child.once('exit', () => {
    if (ownedProcess === child) ownedProcess = null;
  });

  const startup = await Promise.race([
    waitForOllama(probe).then(available => ({ available })),
    launchFailure
  ]);
  serviceReady = startup.available === true;
  return {
    available: serviceReady,
    started: true,
    reason: serviceReady
      ? undefined
      : startup.error
        ? 'launch-failed'
        : startup.exitCode !== undefined
          ? 'process-exited'
          : 'startup-timeout',
    error: startup.error?.message
  };
}

function validateOllamaChatRequest(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    throw new Error('Invalid Ollama request.');
  }

  let endpoint;
  try {
    endpoint = new URL(request.endpoint);
  } catch {
    throw new Error('Invalid Ollama endpoint.');
  }
  if (
    endpoint.protocol !== 'http:' ||
    !['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname) ||
    endpoint.port !== String(OLLAMA_PORT) ||
    endpoint.pathname !== '/api/chat' ||
    endpoint.search ||
    endpoint.hash ||
    endpoint.username ||
    endpoint.password
  ) {
    throw new Error('The desktop Ollama bridge only supports the local Ollama chat endpoint.');
  }

  const { payload } = request;
  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof payload.model !== 'string' ||
    payload.model.length === 0 ||
    payload.model.length > 160 ||
    payload.stream !== false ||
    !Array.isArray(payload.messages) ||
    payload.messages.length === 0 ||
    payload.messages.length > 20
  ) {
    throw new Error('Invalid Ollama chat payload.');
  }

  let totalContentLength = 0;
  for (const message of payload.messages) {
    if (
      !message ||
      typeof message !== 'object' ||
      !['system', 'user', 'assistant'].includes(message.role) ||
      typeof message.content !== 'string'
    ) {
      throw new Error('Invalid Ollama chat message.');
    }
    totalContentLength += message.content.length;
  }
  if (totalContentLength > 150000) throw new Error('Ollama chat request is too large.');

  return { endpoint: endpoint.toString(), payload };
}

async function postOllamaChat(request) {
  const validated = validateOllamaChatRequest(request);
  const response = await fetch(validated.endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(validated.payload),
    redirect: 'error',
    signal: AbortSignal.timeout(120000)
  });
  return {
    ok: response.ok,
    status: response.status,
    statusText: response.statusText,
    body: await response.text()
  };
}

function validateModelName(model) {
  if (
    typeof model !== 'string' ||
    model.length === 0 ||
    model.length > 160 ||
    !/^[a-zA-Z0-9._:/-]+$/.test(model) ||
    model.split('/').some(part => part === '' || part === '.' || part === '..')
  ) {
    throw new Error('Invalid Ollama model name.');
  }
  return model;
}

async function getOllamaModels(fetchImpl = fetch) {
  const response = await fetchImpl(`http://${OLLAMA_HOST}:${OLLAMA_PORT}/api/tags`, {
    redirect: 'error',
    signal: AbortSignal.timeout(5000)
  });
  if (!response.ok) throw new Error(`Ollama model check failed with HTTP ${response.status}.`);
  const data = await response.json();
  if (!Array.isArray(data.models)) throw new Error('Ollama returned an invalid model list.');
  return data.models
    .filter(model => model && typeof model.name === 'string')
    .map(model => model.name);
}

async function pullOllamaModel(model, fetchImpl = fetch) {
  validateModelName(model);
  const response = await fetchImpl(`http://${OLLAMA_HOST}:${OLLAMA_PORT}/api/pull`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: false }),
    redirect: 'error',
    signal: AbortSignal.timeout(30 * 60 * 1000)
  });
  if (!response.ok) throw new Error(`Ollama model download failed with HTTP ${response.status}.`);
  const result = await response.json();
  if (result.status !== 'success') {
    throw new Error(`Ollama did not confirm the model download${result.status ? `: ${result.status}` : '.'}`);
  }
}

async function smokeTestOllamaModel(model, fetchImpl = fetch) {
  validateModelName(model);
  const response = await fetchImpl(`http://${OLLAMA_HOST}:${OLLAMA_PORT}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: 'Reply with OK.' }],
      stream: false,
      options: { num_predict: 8 }
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(120000)
  });
  if (!response.ok) throw new Error(`Ollama model test failed with HTTP ${response.status}.`);
  const result = await response.json();
  if (typeof result.message?.content !== 'string' || result.message.content.trim().length === 0) {
    throw new Error('Ollama returned an empty response in the model test.');
  }
}

function stopOwnedOllama() {
  if (!ownedProcess) return;
  const child = ownedProcess;
  ownedProcess = null;
  if (!child.killed) child.kill();
}

module.exports = {
  ensureOllamaService,
  getOllamaModels,
  postOllamaChat,
  pullOllamaModel,
  probeOllama,
  resolveOllamaExecutable,
  smokeTestOllamaModel,
  stopOwnedOllama,
  validateModelName,
  validateOllamaChatRequest,
  waitForOllama
};
