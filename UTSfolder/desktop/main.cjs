const { app, BrowserWindow, dialog, ipcMain, screen, session, shell } = require('electron');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const {
  ensureOllamaService,
  getOllamaModels,
  postOllamaChat,
  pullOllamaModel,
  smokeTestOllamaModel,
  stopOwnedOllama,
  validateModelName
} = require('./ollama-service.cjs');
const { checkSupabaseConnectivity } = require('./launcher-health.cjs');
const { installOllama } = require('./ollama-provisioning.cjs');
const {
  getAgentBridgeConfig,
  sendAgentActions,
  validateAgentActions
} = require('./agent-control.cjs');

const PORT = 8000;
const DEFAULT_OLLAMA_MODEL = 'llama3.2';
const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

let server;

function assertUtsAppFrame(event) {
  let origin;
  try {
    origin = new URL(event.senderFrame.url).origin;
  } catch {
    throw new Error('Local integrations are only available to the UTS app window.');
  }
  if (!['http://localhost:8000', 'http://127.0.0.1:8000'].includes(origin)) {
    throw new Error('Local integrations are only available to the UTS app window.');
  }
}

function isUtsAudioRequest(webContents, permission, details) {
  if (permission !== 'media' || details?.mediaTypes?.length !== 1 ||
      details.mediaTypes[0] !== 'audio') return false;
  try {
    const appOrigin = new URL(webContents.getURL()).origin;
    const requestOrigin = new URL(details.requestingUrl || webContents.getURL()).origin;
    const trustedOrigins = new Set(['http://localhost:8000', 'http://127.0.0.1:8000']);
    return trustedOrigins.has(appOrigin) && trustedOrigins.has(requestOrigin);
  } catch {
    return false;
  }
}

ipcMain.handle('uts:ollama-chat', (event, request) => {
  assertUtsAppFrame(event);
  return postOllamaChat(request);
});

ipcMain.handle('uts:ollama-models', event => {
  assertUtsAppFrame(event);
  return getOllamaModels();
});

ipcMain.handle('uts:ollama-pull', async (event, model) => {
  assertUtsAppFrame(event);
  validateModelName(model);
  const choice = await dialog.showMessageBox({
    type: 'question',
    title: 'Download Ollama model',
    message: `Download "${model}" to this device?`,
    detail: 'Model downloads may be several gigabytes and use your network connection. The model will remain installed on this device.',
    buttons: ['Download model', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  });
  if (choice.response !== 0) return { cancelled: true, models: [] };
  await pullOllamaModel(model);
  return { cancelled: false, models: await getOllamaModels() };
});

ipcMain.handle('uts:agent-status', event => {
  assertUtsAppFrame(event);
  const bridge = getAgentBridgeConfig();
  return bridge
    ? { available: true, platform: process.platform }
    : { available: false, reason: 'Start UTS from the cross-platform launcher to enable approved input actions.' };
});

ipcMain.handle('uts:agent-execute', async (event, actions) => {
  assertUtsAppFrame(event);
  const bridge = getAgentBridgeConfig();
  if (!bridge) throw new Error('The local input bridge is not running. Start UTS from the cross-platform launcher.');

  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window || window.isDestroyed() || !window.isFocused()) {
    throw new Error('Focus the UTS window before reviewing an action plan.');
  }

  const contentBounds = window.getContentBounds();
  const display = screen.getDisplayMatching(window.getBounds());
  const primaryDisplay = screen.getPrimaryDisplay();
  if (display.id !== primaryDisplay.id) {
    throw new Error('Move the UTS window to the primary display before running an action plan.');
  }

  const safeActions = validateAgentActions(actions, {
    width: contentBounds.width,
    height: contentBounds.height
  });
  const summary = safeActions.map((action, index) => {
    if (action.type === 'click') return `${index + 1}. Click inside UTS at (${action.x}, ${action.y})`;
    if (action.type === 'press') return `${index + 1}. Press ${action.key.toUpperCase()}`;
    const text = action.text.replace(/[\r\n\t]+/g, ' ').slice(0, 64);
    return `${index + 1}. Type ${JSON.stringify(text)}${action.text.length > 64 ? '…' : ''}`;
  }).join('\n');

  const confirmation = await dialog.showMessageBox(window, {
    type: 'warning',
    title: 'Review local input actions',
    message: `Allow ${safeActions.length} mouse or keyboard action${safeActions.length === 1 ? '' : 's'}?`,
    detail: `These actions are restricted to the UTS window. Review every item before continuing:\n\n${summary}\n\nNo shell commands, key combinations, browser control, or system settings are available.`,
    buttons: ['Execute in UTS', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  });
  if (confirmation.response !== 0) return { cancelled: true, executed: 0 };
  if (window.isDestroyed()) throw new Error('The UTS window closed before the actions could run.');
  window.restore();
  window.focus();
  await new Promise(resolve => setTimeout(resolve, 100));
  if (window.isDestroyed()) throw new Error('The UTS window closed before the actions could run.');
  if (!window.isFocused()) throw new Error('UTS must be focused before local input actions can run.');

  const scaleFactor = display.scaleFactor || 1;
  const displayOffsetX = Math.round((contentBounds.x - display.bounds.x) * scaleFactor);
  const displayOffsetY = Math.round((contentBounds.y - display.bounds.y) * scaleFactor);
  const screenActions = safeActions.map(action => action.type === 'click'
    ? {
        type: 'click',
        x: displayOffsetX + Math.round(action.x * scaleFactor),
        y: displayOffsetY + Math.round(action.y * scaleFactor)
      }
    : action);
  return sendAgentActions(screenActions, bridge);
});

function getWebRoot() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'web')
    : path.resolve(__dirname, '..', 'web');
}

function startStaticServer() {
  if (server?.listening) return Promise.resolve(`http://localhost:${PORT}/`);
  const webRoot = getWebRoot();
  const rootPrefix = `${webRoot}${path.sep}`;
  server = http.createServer(async (request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    } catch {
      response.writeHead(400).end('Bad request');
      return;
    }

    const relativePath = pathname === '/' ? 'index.html' : pathname.replace(/^[/\\]+/, '');
    let filePath = path.resolve(webRoot, relativePath);
    if (filePath !== webRoot && !filePath.startsWith(rootPrefix)) {
      response.writeHead(403).end('Forbidden');
      return;
    }

    try {
      const file = await fs.stat(filePath);
      if (file.isDirectory()) filePath = path.join(filePath, 'index.html');
      const content = await fs.readFile(filePath);
      response.writeHead(200, {
        'Content-Type': MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff'
      });
      if (request.method === 'HEAD') response.end();
      else response.end(content);
    } catch (error) {
      const status = error.code === 'ENOENT' || error.code === 'ENOTDIR' ? 404 : 500;
      response.writeHead(status).end(status === 404 ? 'Not found' : 'Unable to read app resource');
    }
  });

  return new Promise((resolve, reject) => {
    server.once('error', error => {
      server = null;
      reject(error);
    });
    server.listen(PORT, 'localhost', () => resolve(`http://localhost:${PORT}/`));
  });
}

function isExistingUtsServer() {
  return new Promise(resolve => {
    let settled = false;
    const finish = result => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    const request = http.get(`http://localhost:${PORT}/`, response => {
      let html = '';
      response.setEncoding('utf8');
      response.on('data', chunk => {
        html += chunk;
        if (html.includes('<title>Ultimate Tool for Student (UTS)</title>')) {
          finish(true);
          request.destroy();
        } else if (html.length > 16_384) {
          finish(false);
          request.destroy();
        }
      });
      response.on('end', () => finish(false));
      response.on('error', () => finish(false));
    });
    request.setTimeout(1500, () => {
      request.destroy();
      finish(false);
    });
    request.on('error', () => finish(false));
  });
}

async function createWindow() {
  let appUrl;
  try {
    appUrl = await startStaticServer();
  } catch (error) {
    if (error.code !== 'EADDRINUSE' || !(await isExistingUtsServer())) throw error;
    appUrl = `http://localhost:${PORT}/`;
  }

  const window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 800,
    minHeight: 640,
    title: 'Ultimate Tool for Student',
    backgroundColor: '#07111b',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.cjs')
    }
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  await window.loadURL(appUrl);
  return window;
}

async function writeLauncherLog(message) {
  const line = `${new Date().toISOString()} ${message}\n`;
  try {
    await fs.appendFile(path.join(app.getPath('userData'), 'launcher.log'), line, 'utf8');
  } catch (error) {
    console.error(`Could not write launcher diagnostics: ${error.message}`);
  }
}

async function getAiPreferences(window) {
  try {
    return await window.webContents.executeJavaScript(`(() => {
      try {
        const settings = JSON.parse(localStorage.getItem('uts_ai_settings_v4') || '{}');
        return {
          provider: typeof settings.provider === 'string' ? settings.provider : 'groq',
          model: typeof settings.model === 'string' ? settings.model : '${DEFAULT_OLLAMA_MODEL}'
        };
      } catch {
        return { provider: 'groq', model: '${DEFAULT_OLLAMA_MODEL}' };
      }
    })()`);
  } catch (error) {
    await writeLauncherLog(`Could not read the selected AI provider: ${error.message}`);
    return { provider: 'groq', model: DEFAULT_OLLAMA_MODEL };
  }
}

async function prepareOllama(window) {
  let service = await ensureOllamaService();
  if (service.reason === 'not-installed') {
    const choice = await dialog.showMessageBox(window, {
      type: 'question',
      title: 'Set up local AI',
      message: 'Ollama is not installed on this device.',
      detail: 'UTS can download and verify the official Ollama installer for this operating system. The installer will be removed after setup. Ollama and any downloaded models remain installed for future launches.',
      buttons: ['Install Ollama', 'Continue without local AI'],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    });
    if (choice.response !== 0) {
      await writeLauncherLog('Ollama installation was skipped by the user.');
      return;
    }

    await writeLauncherLog(`Starting verified Ollama installation for ${process.platform}.`);
    try {
      await installOllama();
    } catch (error) {
      await writeLauncherLog(`Ollama installation failed: ${error.message}`);
      dialog.showErrorBox(
        'Ollama setup failed',
        `${error.message}\n\nUTS will still open. Install Ollama from https://ollama.com/download and relaunch UTS to use local AI.`
      );
      return;
    }
    service = await ensureOllamaService();
  }

  if (!service.available) {
    const reason = service.reason || 'unknown';
    await writeLauncherLog(`Ollama API is unavailable (${reason}).`);
    dialog.showErrorBox(
      'Ollama is not ready',
      'UTS will still open, but local AI is unavailable. Check the Ollama installation and restart UTS.'
    );
    return;
  }
  await writeLauncherLog(`Ollama API is ready${service.started ? ' (started by UTS)' : ''}.`);

  const preferences = await getAiPreferences(window);
  const selectedForLocalAi = preferences.provider === 'ollama';
  const model = selectedForLocalAi ? preferences.model : DEFAULT_OLLAMA_MODEL;
  let models;
  try {
    models = await getOllamaModels();
  } catch (error) {
    await writeLauncherLog(`Could not list Ollama models: ${error.message}`);
    return;
  }

  const normalizedModel = name => name.replace(/:latest$/, '');
  const modelIsInstalled = models.some(name => normalizedModel(name) === normalizedModel(model));
  if (!modelIsInstalled) {
    const choice = await dialog.showMessageBox(window, {
      type: 'question',
      title: 'Download the local model?',
      message: `The Ollama model "${model}" is not installed.`,
      detail: 'Downloading a model can use several gigabytes of storage and data. UTS will keep the model on this device after the download.',
      buttons: ['Download model', 'Not now'],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    });
    if (choice.response === 0) {
      try {
        await writeLauncherLog(`Downloading the selected Ollama model: ${model}.`);
        await pullOllamaModel(model);
        models = await getOllamaModels();
        if (!models.some(name => normalizedModel(name) === normalizedModel(model))) {
          throw new Error('Ollama completed the download but the selected model is not listed as installed.');
        }
      } catch (error) {
        await writeLauncherLog(`Ollama model download failed: ${error.message}`);
        dialog.showErrorBox('Model download failed', `${error.message}\n\nUTS will still open.`);
        return;
      }
    } else {
      await writeLauncherLog(`Ollama model download was skipped: ${model}.`);
      return;
    }
  }

  if (models.some(name => normalizedModel(name) === normalizedModel(model))) {
    try {
      await smokeTestOllamaModel(model);
      await writeLauncherLog(`Ollama model smoke test passed: ${model}.`);
    } catch (error) {
      await writeLauncherLog(`Ollama model smoke test failed for ${model}: ${error.message}`);
      dialog.showErrorBox(
        'Local AI model check failed',
        `${error.message}\n\nUTS will still open. Check available memory and the Ollama model, then try again.`
      );
    }
  } else {
    await writeLauncherLog(`Ollama model smoke test skipped because ${model} is not installed.`);
  }
}

async function checkCloudConnectivity() {
  try {
    const result = await checkSupabaseConnectivity(getWebRoot());
    if (result.available) {
      await writeLauncherLog(`Supabase endpoint is reachable (${result.project}). Authentication was not tested.`);
      return;
    }
    await writeLauncherLog(`Supabase endpoint check did not succeed (${result.reason || result.status}).`);
  } catch (error) {
    await writeLauncherLog(`Supabase endpoint check failed: ${error.message}`);
  }
}

app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback, details) => {
    callback(isUtsAudioRequest(webContents, permission, details));
  });
  return createWindow().then(window => {
    void prepareOllama(window).catch(async error => {
      await writeLauncherLog(`Unexpected local AI setup error: ${error.message}`);
      dialog.showErrorBox('Local AI setup failed', `${error.message}\n\nUTS will still open.`);
    });
    void checkCloudConnectivity();
  });
}).catch(error => {
  dialog.showErrorBox(
    'UTS could not start',
    `${error.message}\n\nClose any other app using local port ${PORT}, then try again.`
  );
  app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) void createWindow();
});

app.on('before-quit', () => {
  stopOwnedOllama();
  if (server?.listening) server.close();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
