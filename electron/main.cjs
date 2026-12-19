/**
 * Apex Horizon — Electron Desktop Shell
 *
 * Menjalankan game balap 3D sebagai aplikasi desktop:
 * 1. Mencari port bebas, lalu menjalankan server Express/Vite-mode-production
 *    (dist-server/server.js) DI DALAM proses utama Electron (asar-safe).
 * 2. Membuka BrowserWindow ke http://127.0.0.1:<port> setelah server siap.
 * 3. Menu minimal (Fullscreen F11), link eksternal dibuka di browser sistem.
 */
const { app, BrowserWindow, Menu, shell } = require('electron');
const http = require('http');
const net = require('net');
const path = require('path');

const PRODUCT = 'Apex Horizon';
let mainWindow = null;

/** Cari port TCP bebas di localhost. */
function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

/** Poll sampai server game menjawab HTTP. */
function waitForServer(port, timeoutMs = 30000) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get({ host: '127.0.0.1', port, path: '/', timeout: 1500 }, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - started > timeoutMs) reject(new Error('Server game tidak siap dalam batas waktu'));
        else setTimeout(attempt, 250);
      });
      req.on('timeout', () => {
        req.destroy();
      });
    };
    attempt();
  });
}

async function startGameServer() {
  const port = await findFreePort();
  process.env.NODE_ENV = 'production';
  process.env.PORT = String(port);
  // Dinamis: ESM bundle server (express + ws) berjalan di dalam proses ini
  await import(`file://${path.join(__dirname, '..', 'dist-server', 'server.js')}`);
  await waitForServer(port);
  return port;
}

function buildMenu() {
  const template = [
    {
      label: 'View',
      submenu: [
        {
          label: 'Fullscreen',
          accelerator: 'F11',
          click: () => {
            if (mainWindow) mainWindow.setFullScreen(!mainWindow.isFullScreen());
          },
        },
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          click: () => {
            if (mainWindow) mainWindow.reload();
          },
        },
        { type: 'separator' },
        { role: 'toggleDevTools', label: 'Developer Tools' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Tentang Apex Horizon',
          click: () => {
            if (mainWindow) {
              mainWindow.webContents.executeJavaScript(
                `alert('Apex Horizon — Game Balapan Mobil 3D\\nPOV Kursi Pembalap · Fisika Simcade · Pit Studio AI')`,
              );
            }
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1600,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#0b0d12',
    title: PRODUCT,
    show: false,
    autoHideMenuBar: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });

  mainWindow.once('ready-to-show', () => mainWindow.show());

  // Link eksternal (repo, referensi) dibuka di browser sistem, bukan di game
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(`http://127.0.0.1:${port}/`);
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    app.setName(PRODUCT);
    buildMenu();
    try {
      const port = await startGameServer();
      createWindow(port);
    } catch (err) {
      console.error(err);
      app.exit(1);
    }
  });

  app.on('window-all-closed', () => {
    app.quit();
  });
}
