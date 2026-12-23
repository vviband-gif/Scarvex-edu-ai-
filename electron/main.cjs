/**
 * SCARVEX EDU AI — Windows Desktop Application Main Process (Electron)
 * Developer: SCARVEX LABS
 *
 * Security defaults:
 * - contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true
 * - Zero secret API keys bundled in the desktop app
 * - Local loopback static server with strict path confinement + server-side /api/* proxy
 * - Safe external link handling (https/http only) and strict origin-scoped permissions
 */
'use strict';

const {
  app,
  BrowserWindow,
  Menu,
  Notification,
  dialog,
  ipcMain,
  session,
  shell,
} = require('electron');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const path = require('node:path');

const APP_NAME = 'SCARVEX EDU AI';
const DEFAULT_API_BASE_URL =
  'https://ais-pre-js26q3yckdzhok3zqhxizh-1044045998582.asia-southeast1.run.app';
const MAX_OPEN_FILE_BYTES = 50 * 1024 * 1024; // 50 MB safety cap
const MAX_SAVE_FILE_BYTES = 100 * 1024 * 1024; // 100 MB safety cap

function getConfiguredApiBase() {
  const raw = String(process.env.SCARVEX_API_BASE_URL || DEFAULT_API_BASE_URL).trim();
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return DEFAULT_API_BASE_URL;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_API_BASE_URL;
  }
}

const API_BASE_URL = getConfiguredApiBase();
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const ICON_PATH = path.resolve(__dirname, '..', 'build-resources', 'icon.png');
const WINDOW_STATE_FILE = () => path.join(app.getPath('userData'), 'window-state.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

let mainWindow = null;
let splashWindow = null;
let localServer = null;
let localOrigin = '';
let autoUpdater = null;

try {
  // Optional: active when packaged with electron-updater installed
  ({ autoUpdater } = require('electron-updater'));
} catch {
  autoUpdater = null;
}

// Ensure only a single instance of SCARVEX EDU AI runs at a time
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
  process.exit(0);
}

app.setAppUserModelId('com.scarvexlabs.eduai');

function loadWindowState() {
  const defaults = { width: 1380, height: 860, isMaximized: false };
  try {
    const raw = fs.readFileSync(WINDOW_STATE_FILE(), 'utf8');
    const parsed = JSON.parse(raw);
    const width = Number.isFinite(parsed.width) ? Math.max(960, Math.min(3840, parsed.width)) : defaults.width;
    const height = Number.isFinite(parsed.height) ? Math.max(640, Math.min(2160, parsed.height)) : defaults.height;
    return {
      width,
      height,
      x: Number.isFinite(parsed.x) ? parsed.x : undefined,
      y: Number.isFinite(parsed.y) ? parsed.y : undefined,
      isMaximized: Boolean(parsed.isMaximized),
    };
  } catch {
    return defaults;
  }
}

function saveWindowState(win) {
  if (!win || win.isDestroyed()) return;
  try {
    const isMaximized = win.isMaximized();
    const bounds = win.getNormalBounds();
    fs.mkdirSync(app.getPath('userData'), { recursive: true });
    fs.writeFileSync(
      WINDOW_STATE_FILE(),
      JSON.stringify({
        width: bounds.width,
        height: bounds.height,
        x: bounds.x,
        y: bounds.y,
        isMaximized,
      }),
      'utf8',
    );
  } catch {
    // Non-fatal
  }
}

function isTrustedAppUrl(urlString) {
  try {
    const parsed = new URL(urlString);
    if (localOrigin && parsed.origin === localOrigin) return true;
    if (parsed.origin === API_BASE_URL) return true;
    if (parsed.protocol === 'file:') return true;
    return false;
  } catch {
    return false;
  }
}

function openSafeExternal(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      void shell.openExternal(parsed.toString());
    }
  } catch {
    // Ignore invalid/unsafe URLs
  }
}

function proxyApiRequest(req, res) {
  let targetUrl;
  try {
    targetUrl = new URL(req.url || '/', API_BASE_URL);
    if (targetUrl.origin !== API_BASE_URL) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Blocked proxy target.' }));
      return;
    }
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid API request path.' }));
    return;
  }

  const client = targetUrl.protocol === 'https:' ? https : http;
  const headers = { ...req.headers };
  delete headers.host;
  delete headers.origin;
  delete headers.referer;
  headers['x-scarvex-client'] = 'windows-desktop';

  const proxyReq = client.request(
    {
      protocol: targetUrl.protocol,
      hostname: targetUrl.hostname,
      port: targetUrl.port || (targetUrl.protocol === 'https:' ? 443 : 80),
      path: `${targetUrl.pathname}${targetUrl.search}`,
      method: req.method,
      headers,
      timeout: 60000,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res, { end: true });
    },
  );

  proxyReq.on('timeout', () => {
    proxyReq.destroy(new Error('Backend request timed out'));
  });

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          error: 'Could not reach SCARVEX servers. Check your internet connection and retry.',
          offline: true,
          detail: err.code || 'NETWORK_ERROR',
        }),
      );
    } else {
      res.end();
    }
  });

  req.pipe(proxyReq, { end: true });
}

function startLocalAppServer() {
  return new Promise((resolve, reject) => {
    if (!fs.existsSync(DIST_DIR)) {
      reject(new Error(`Production dist directory not found at ${DIST_DIR}. Run npm run build first.`));
      return;
    }

    const server = http.createServer((req, res) => {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');

      // Proxy all /api/* traffic server-side to avoid CORS and cookie issues
      if (reqUrl.pathname.startsWith('/api/')) {
        proxyApiRequest(req, res);
        return;
      }

      // Safely resolve static file path strictly inside DIST_DIR
      let decodedPath;
      try {
        decodedPath = decodeURIComponent(reqUrl.pathname);
      } catch {
        res.writeHead(400);
        res.end('Bad Request');
        return;
      }

      if (decodedPath === '/' || !decodedPath) {
        decodedPath = '/index.html';
      }

      const candidate = path.resolve(DIST_DIR, `.${decodedPath}`);
      if (candidate !== DIST_DIR && !candidate.startsWith(DIST_DIR + path.sep)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      let filePath = candidate;
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        // SPA history fallback for clean routes
        filePath = path.join(DIST_DIR, 'index.html');
      }

      const ext = path.extname(filePath).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      res.writeHead(200, {
        'Content-Type': contentType,
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'no-referrer',
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable',
      });
      fs.createReadStream(filePath).pipe(res);
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind local desktop server port.'));
        return;
      }
      localServer = server;
      localOrigin = `http://127.0.0.1:${addr.port}`;
      resolve(localOrigin);
    });
  });
}

function createSplashWindow() {
  splashWindow = new BrowserWindow({
    width: 440,
    height: 320,
    frame: false,
    resizable: false,
    movable: true,
    center: true,
    show: true,
    alwaysOnTop: true,
    backgroundColor: '#08080A',
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  void splashWindow.loadFile(path.join(__dirname, 'splash.html'));
}

function buildAppMenu() {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Reload Workspace',
          accelerator: 'CmdOrCtrl+R',
          click: () => mainWindow?.reload(),
        },
        {
          label: 'Check for Updates…',
          click: async () => {
            const result = await performUpdateCheck(true);
            if (mainWindow && !mainWindow.isDestroyed()) {
              await dialog.showMessageBox(mainWindow, {
                type: 'info',
                title: APP_NAME,
                message: result.message || `Status: ${result.status}`,
              });
            }
          },
        },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen', accelerator: 'F11' },
      ],
    },
    { role: 'windowMenu' },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Open SCARVEX Web Platform',
          click: () => openSafeExternal('https://scarvexeduai.ai.studio/'),
        },
        {
          label: 'About SCARVEX EDU AI',
          click: () => {
            if (!mainWindow || mainWindow.isDestroyed()) return;
            void dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: `About ${APP_NAME}`,
              message: `${APP_NAME} v${app.getVersion()}`,
              detail: 'Developer: SCARVEX LABS\nTagline: LEARN • PRACTICE • GROW',
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createMainWindow(startUrl) {
  const state = loadWindowState();

  mainWindow = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 960,
    minHeight: 640,
    show: false,
    title: APP_NAME,
    backgroundColor: '#08080A',
    autoHideMenuBar: false,
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: true,
    },
  });

  // Safe external links open in the default OS browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // Allow Firebase OAuth popup windows on trusted Google/Firebase domains
    try {
      const parsed = new URL(url);
      const isAuthPopup =
        parsed.protocol === 'https:' &&
        (parsed.hostname === 'accounts.google.com' ||
          parsed.hostname.endsWith('.firebaseapp.com') ||
          parsed.hostname.endsWith('.web.app'));
      if (isAuthPopup) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            width: 520,
            height: 680,
            backgroundColor: '#08080A',
            autoHideMenuBar: true,
            webPreferences: {
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
            },
          },
        };
      }
    } catch {
      // fall through
    }
    openSafeExternal(url);
    return { action: 'deny' };
  });

  // Prevent arbitrary in-window navigation outside our trusted origins
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isTrustedAppUrl(targetUrl)) {
      try {
        const parsed = new URL(targetUrl);
        if (
          parsed.protocol === 'https:' &&
          (parsed.hostname === 'accounts.google.com' || parsed.hostname.endsWith('.firebaseapp.com'))
        ) {
          return;
        }
      } catch {
        // block
      }
      event.preventDefault();
      openSafeExternal(targetUrl);
    }
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, _desc, validatedUrl, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return; // ignore aborted loads
    void mainWindow?.loadFile(path.join(__dirname, 'offline.html'), {
      query: { retry: validatedUrl || startUrl },
    });
  });

  mainWindow.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
      splashWindow = null;
    }
    if (state.isMaximized) {
      mainWindow.maximize();
    }
    mainWindow.show();
    mainWindow.focus();
  });

  mainWindow.on('close', () => saveWindowState(mainWindow));
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  void mainWindow.loadURL(startUrl);
}

function setupPermissions() {
  const allowed = new Set([
    'media',
    'audioCapture',
    'videoCapture',
    'notifications',
    'fullscreen',
    'clipboard-sanitized-write',
    'display-capture',
  ]);
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const url = webContents?.getURL() || '';
    if (isTrustedAppUrl(url) && allowed.has(permission)) {
      callback(true);
    } else {
      callback(false);
    }
  });
}

function sanitizeFileName(rawName) {
  const base = path.basename(String(rawName || 'scarvex-export.bin'));
  return base.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 140) || 'scarvex-export.bin';
}

function setupIpcHandlers() {
  ipcMain.handle('scarvex:get-app-info', () => ({
    name: APP_NAME,
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    apiBaseUrl: API_BASE_URL,
    isPackaged: app.isPackaged,
  }));

  ipcMain.handle('scarvex:save-file', async (_event, options) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { canceled: true, error: 'Window unavailable.' };
    }
    if (!options || typeof options.dataBase64 !== 'string') {
      return { canceled: true, error: 'Invalid file payload.' };
    }
    const cleanBase64 = options.dataBase64.replace(/\s+/g, '');
    if (cleanBase64.length > Math.ceil((MAX_SAVE_FILE_BYTES * 4) / 3) + 16) {
      return { canceled: true, error: 'File exceeds maximum allowed desktop save size (100 MB).' };
    }
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.byteLength > MAX_SAVE_FILE_BYTES) {
      return { canceled: true, error: 'File exceeds maximum allowed desktop save size (100 MB).' };
    }
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Save File',
      defaultPath: sanitizeFileName(options.defaultPath),
      filters: Array.isArray(options.filters) ? options.filters : undefined,
    });
    if (result.canceled || !result.filePath) {
      return { canceled: true };
    }
    try {
      fs.writeFileSync(result.filePath, buffer);
      return { canceled: false, filePath: result.filePath };
    } catch (err) {
      return { canceled: false, error: err instanceof Error ? err.message : 'Failed to save file.' };
    }
  });

  ipcMain.handle('scarvex:open-file', async (_event, options) => {
    if (!mainWindow || mainWindow.isDestroyed()) {
      return { canceled: true, files: [] };
    }
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Open File',
      properties: options?.multiple ? ['openFile', 'multiSelections'] : ['openFile'],
      filters: Array.isArray(options?.filters) ? options.filters : undefined,
    });
    if (result.canceled || !result.filePaths.length) {
      return { canceled: true, files: [] };
    }
    const files = [];
    for (const filePath of result.filePaths) {
      const stat = fs.statSync(filePath);
      if (stat.size > MAX_OPEN_FILE_BYTES) {
        return {
          canceled: false,
          files: [],
          error: `${path.basename(filePath)} exceeds the 50 MB desktop upload limit.`,
        };
      }
      const dataBase64 = fs.readFileSync(filePath).toString('base64');
      files.push({
        name: path.basename(filePath),
        path: filePath,
        dataBase64,
        size: stat.size,
      });
    }
    return { canceled: false, files };
  });

  ipcMain.handle('scarvex:notify', (_event, payload) => {
    if (!Notification.isSupported() || !payload) return { ok: false };
    const title = String(payload.title || APP_NAME).slice(0, 100);
    const body = String(payload.body || '').slice(0, 300);
    try {
      const note = new Notification({
        title,
        body,
        icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
      });
      note.on('click', () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          if (mainWindow.isMinimized()) mainWindow.restore();
          mainWindow.focus();
        }
      });
      note.show();
      return { ok: true };
    } catch {
      return { ok: false };
    }
  });

  ipcMain.handle('scarvex:toggle-fullscreen', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return false;
    const next = !mainWindow.isFullScreen();
    mainWindow.setFullScreen(next);
    return next;
  });

  ipcMain.handle('scarvex:check-for-updates', async () => performUpdateCheck(false));

  ipcMain.handle('scarvex:open-external', (_event, rawUrl) => {
    try {
      const parsed = new URL(String(rawUrl || ''));
      if (parsed.protocol !== 'https:') {
        return { ok: false, error: 'Only HTTPS URLs can be opened externally.' };
      }
      void shell.openExternal(parsed.toString());
      return { ok: true };
    } catch {
      return { ok: false, error: 'Invalid external URL.' };
    }
  });
}

async function performUpdateCheck(interactive) {
  if (!app.isPackaged || !autoUpdater) {
    return {
      supported: false,
      status: 'not-configured',
      message: interactive
        ? 'Automatic updates are enabled in packaged release builds connected to your update feed.'
        : 'Development or portable build — auto-update feed not active.',
    };
  }
  try {
    autoUpdater.autoDownload = false;
    const res = await autoUpdater.checkForUpdates();
    const latest = res?.updateInfo?.version;
    if (latest && latest !== app.getVersion()) {
      return {
        supported: true,
        status: 'update-available',
        version: latest,
        message: `SCARVEX EDU AI v${latest} is available.`,
      };
    }
    return {
      supported: true,
      status: 'up-to-date',
      version: app.getVersion(),
      message: `You are running the latest version (v${app.getVersion()}).`,
    };
  } catch {
    return {
      supported: true,
      status: 'error',
      message: 'Could not reach the update server right now.',
    };
  }
}

app.on('second-instance', () => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  }
});

app.whenReady().then(async () => {
  setupPermissions();
  setupIpcHandlers();
  buildAppMenu();
  createSplashWindow();

  const useRemoteMode = String(process.env.SCARVEX_DESKTOP_MODE || '').toLowerCase() === 'remote';
  if (useRemoteMode) {
    createMainWindow(API_BASE_URL);
    return;
  }

  try {
    const startUrl = await startLocalAppServer();
    createMainWindow(startUrl);
  } catch (err) {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
      splashWindow = null;
    }
    dialog.showErrorBox(
      APP_NAME,
      err instanceof Error ? err.message : 'Failed to start the desktop application.',
    );
    app.quit();
  }
});

app.on('window-all-closed', () => {
  if (localServer) {
    localServer.close();
    localServer = null;
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0 && localOrigin) {
    createMainWindow(localOrigin);
  }
});
