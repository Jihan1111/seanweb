const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const test = require('node:test');
const {
  ensureOllamaService,
  getOllamaModels,
  pullOllamaModel,
  resolveOllamaExecutable,
  smokeTestOllamaModel,
  validateOllamaChatRequest
} = require('./ollama-service.cjs');

test('finds Ollama in the Windows install directory', () => {
  const executable = resolveOllamaExecutable({
    platform: 'win32',
    env: { LOCALAPPDATA: 'C:\\Users\\Student\\AppData\\Local', PATH: '' },
    exists: path => path === 'C:\\Users\\Student\\AppData\\Local\\Programs\\Ollama\\ollama.exe'
  });
  assert.equal(executable, 'C:\\Users\\Student\\AppData\\Local\\Programs\\Ollama\\ollama.exe');
});

test('does not spawn Ollama when it is already running', async () => {
  let spawnCount = 0;
  const result = await ensureOllamaService({
    probe: async () => true,
    resolveExecutable: () => 'ollama',
    spawnProcess: () => { spawnCount += 1; }
  });
  assert.deepEqual(result, { available: true, started: false });
  assert.equal(spawnCount, 0);
});

test('starts installed Ollama and waits for its API', async () => {
  let probes = 0;
  let spawned;
  const child = new EventEmitter();
  child.killed = false;
  child.kill = () => { child.killed = true; };
  const result = await ensureOllamaService({
    probe: async () => ++probes > 1,
    resolveExecutable: () => 'C:\\Ollama\\ollama.exe',
    spawnProcess: (...args) => {
      spawned = args;
      return child;
    },
    env: { OLLAMA_ORIGINS: 'https://example.test' }
  });
  assert.equal(result.available, true);
  assert.equal(result.started, true);
  assert.equal(spawned[0], 'C:\\Ollama\\ollama.exe');
  assert.deepEqual(spawned[1], ['serve']);
  assert.equal(spawned[2].env.OLLAMA_HOST, '127.0.0.1:11434');
  assert.equal(spawned[2].env.OLLAMA_ORIGINS, 'https://example.test,http://localhost:8000,http://127.0.0.1:8000');
});

test('rejects remote hosts and malformed Ollama payloads in the desktop bridge', () => {
  const payload = { model: 'llama3.2', stream: false, messages: [{ role: 'user', content: 'hello' }] };
  assert.throws(
    () => validateOllamaChatRequest({ endpoint: 'https://remote.example/api/chat', payload }),
    /only supports the local Ollama/
  );
  assert.throws(
    () => validateOllamaChatRequest({
      endpoint: 'http://localhost:11434/api/chat',
      payload: { ...payload, messages: [{ role: 'tool', content: 'hello' }] }
    }),
    /Invalid Ollama chat message/
  );
});

test('lists installed models and downloads a requested model through the local API', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    return {
      ok: true,
      json: async () => url.endsWith('/api/tags')
        ? { models: [{ name: 'llama3.2:latest' }] }
        : { status: 'success' }
    };
  };
  assert.deepEqual(await getOllamaModels(fetchImpl), ['llama3.2:latest']);
  await pullOllamaModel('llama3.2', fetchImpl);
  assert.equal(calls[1].options.method, 'POST');
  assert.deepEqual(JSON.parse(calls[1].options.body), { model: 'llama3.2', stream: false });
});

test('preserves every installed Ollama model and its exact tag', async () => {
  const installed = [
    { name: 'llama3.2:latest' },
    { name: 'qwen2.5-coder:14b-instruct-q4_K_M' },
    { name: 'community/vision-model:fp16' }
  ];
  assert.deepEqual(
    await getOllamaModels(async () => ({ ok: true, json: async () => ({ models: installed }) })),
    installed.map(model => model.name)
  );
});

test('rejects unsafe model names and empty model smoke-test results', async () => {
  let fetchCount = 0;
  const fetchImpl = async () => {
    fetchCount += 1;
    return { ok: true, json: async () => ({ message: { content: ' ' } }) };
  };
  await assert.rejects(pullOllamaModel('../remote', fetchImpl), /Invalid Ollama model name/);
  await assert.rejects(smokeTestOllamaModel('llama3.2', fetchImpl), /empty response/);
  assert.equal(fetchCount, 1);
});
