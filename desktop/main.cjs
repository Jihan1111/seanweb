const { app, BrowserWindow, dialog, shell } = require('electron');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');

const PORT = 8000;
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

function getWebRoot() {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'UTSweb')
    : path.resolve(__dirname, '..', 'UTSweb');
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
      sandbox: true
    }
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  await window.loadURL(appUrl);
}

app.whenReady().then(() => createWindow()).catch(error => {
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
  if (server?.listening) server.close();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
