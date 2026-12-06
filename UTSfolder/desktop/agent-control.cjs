const ALLOWED_KEYS = new Set([
  'backspace',
  'delete',
  'down',
  'end',
  'enter',
  'esc',
  'home',
  'left',
  'right',
  'space',
  'tab',
  'up'
]);
const MAX_ACTIONS = 12;
const MAX_TEXT_LENGTH = 500;

function validateAgentActions(actions, { width, height }) {
  if (!Array.isArray(actions) || actions.length === 0 || actions.length > MAX_ACTIONS) {
    throw new Error(`Choose between 1 and ${MAX_ACTIONS} mouse or keyboard actions.`);
  }
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error('The UTS window size is unavailable.');
  }

  return actions.map((action, index) => {
    if (!action || typeof action !== 'object' || Array.isArray(action)) {
      throw new Error(`Action ${index + 1} is invalid.`);
    }

    if (action.type === 'click') {
      if (
        !Number.isInteger(action.x) ||
        !Number.isInteger(action.y) ||
        action.x < 0 ||
        action.y < 0 ||
        action.x >= width ||
        action.y >= height
      ) {
        throw new Error(`Action ${index + 1} must click inside the UTS window.`);
      }
      return { type: 'click', x: action.x, y: action.y };
    }

    if (action.type === 'type') {
      if (
        typeof action.text !== 'string' ||
        action.text.length === 0 ||
        action.text.length > MAX_TEXT_LENGTH ||
        !/^[\x20-\x7e]+$/.test(action.text)
      ) {
        throw new Error(`Action ${index + 1} text must contain 1–${MAX_TEXT_LENGTH} printable ASCII characters.`);
      }
      return { type: 'type', text: action.text };
    }

    if (action.type === 'press') {
      if (typeof action.key !== 'string' || !ALLOWED_KEYS.has(action.key.toLowerCase())) {
        throw new Error(`Action ${index + 1} uses a key that is not allowed.`);
      }
      return { type: 'press', key: action.key.toLowerCase() };
    }

    throw new Error(`Action ${index + 1} has an unsupported action type.`);
  });
}

function getAgentBridgeConfig(env = process.env) {
  const port = Number(env.UTS_AGENT_BRIDGE_PORT);
  const token = env.UTS_AGENT_BRIDGE_TOKEN;
  if (!Number.isInteger(port) || port < 1 || port > 65535 || typeof token !== 'string' || token.length < 32) {
    return null;
  }
  return { url: `http://127.0.0.1:${port}/actions`, token };
}

async function sendAgentActions(actions, { url, token, fetchImpl = fetch }) {
  if (!Array.isArray(actions) || typeof token !== 'string' || token.length < 32) {
    throw new Error('The local input bridge is not configured.');
  }
  const endpoint = new URL(url);
  if (
    endpoint.protocol !== 'http:' ||
    endpoint.hostname !== '127.0.0.1' ||
    endpoint.pathname !== '/actions' ||
    endpoint.search ||
    endpoint.hash
  ) {
    throw new Error('The input bridge must use its local loopback endpoint.');
  }

  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-UTS-Agent-Token': token
    },
    body: JSON.stringify({ actions }),
    signal: AbortSignal.timeout(15000)
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error('The local input bridge returned an invalid response.');
  }
  if (!response.ok || result?.ok !== true || result.executed !== actions.length) {
    const message = typeof result?.error === 'string'
      ? result.error
      : 'The local input bridge did not complete the action batch.';
    const progress = Number.isInteger(result?.executed)
      ? ` (${result.executed} of ${actions.length} actions completed)`
      : '';
    throw new Error(`${message}${progress}.`);
  }
  return { executed: result.executed };
}

module.exports = {
  getAgentBridgeConfig,
  sendAgentActions,
  validateAgentActions
};
