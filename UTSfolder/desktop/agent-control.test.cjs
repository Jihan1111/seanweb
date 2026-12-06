const assert = require('node:assert/strict');
const test = require('node:test');
const {
  getAgentBridgeConfig,
  sendAgentActions,
  validateAgentActions
} = require('./agent-control.cjs');

test('accepts only bounded clicks, short text, and individual safe keys', () => {
  assert.deepEqual(
    validateAgentActions([
      { type: 'click', x: 24, y: 80 },
      { type: 'type', text: 'Open settings' },
      { type: 'press', key: 'ENTER' }
    ], { width: 400, height: 300 }),
    [
      { type: 'click', x: 24, y: 80 },
      { type: 'type', text: 'Open settings' },
      { type: 'press', key: 'enter' }
    ]
  );
});

test('rejects actions outside the UTS window and unsupported keyboard shortcuts', () => {
  assert.throws(
    () => validateAgentActions([{ type: 'click', x: 400, y: 10 }], { width: 400, height: 300 }),
    /inside the UTS window/
  );
  assert.throws(
    () => validateAgentActions([{ type: 'press', key: 'ctrl+c' }], { width: 400, height: 300 }),
    /not allowed/
  );
  assert.throws(
    () => validateAgentActions([{ type: 'run', command: 'anything' }], { width: 400, height: 300 }),
    /unsupported action type/
  );
});

test('limits action batches and typed text', () => {
  assert.throws(
    () => validateAgentActions(Array.from({ length: 13 }, () => ({ type: 'press', key: 'tab' })), { width: 10, height: 10 }),
    /between 1 and 12/
  );
  assert.throws(
    () => validateAgentActions([{ type: 'type', text: 'x'.repeat(501) }], { width: 10, height: 10 }),
    /1–500 printable ASCII characters/
  );
  assert.throws(
    () => validateAgentActions([{ type: 'type', text: '안녕' }], { width: 10, height: 10 }),
    /printable ASCII/
  );
});

test('accepts only a tokenized bridge port from the launcher', () => {
  const token = 'a'.repeat(43);
  assert.deepEqual(
    getAgentBridgeConfig({ UTS_AGENT_BRIDGE_PORT: '41000', UTS_AGENT_BRIDGE_TOKEN: token }),
    { url: 'http://127.0.0.1:41000/actions', token }
  );
  assert.equal(getAgentBridgeConfig({ UTS_AGENT_BRIDGE_PORT: '41000', UTS_AGENT_BRIDGE_TOKEN: 'short' }), null);
});

test('sends approved actions only to a loopback bridge with its private token', async () => {
  const calls = [];
  const token = 'b'.repeat(43);
  const result = await sendAgentActions([{ type: 'press', key: 'enter' }], {
    url: 'http://127.0.0.1:41000/actions',
    token,
    fetchImpl: async (url, options) => {
      calls.push({ url: String(url), options });
      return { ok: true, json: async () => ({ ok: true, executed: 1 }) };
    }
  });
  assert.deepEqual(result, { executed: 1 });
  assert.equal(calls[0].options.headers['X-UTS-Agent-Token'], token);
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    actions: [{ type: 'press', key: 'enter' }]
  });
  await assert.rejects(
    sendAgentActions([{ type: 'press', key: 'enter' }], {
      url: 'http://127.0.0.1:41000/actions',
      token,
      fetchImpl: async () => ({
        ok: false,
        json: async () => ({ ok: false, executed: 0, error: 'Access denied.' })
      })
    }),
    /Access denied\. \(0 of 1 actions completed\)/
  );
  await assert.rejects(
    sendAgentActions([], {
      url: 'http://192.168.1.2:41000/actions',
      token,
      fetchImpl: async () => ({ ok: true, json: async () => ({ ok: true, executed: 0 }) })
    }),
    /loopback/
  );
});
