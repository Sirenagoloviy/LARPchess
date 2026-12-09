/* LARPchess — Electron main process */
const { app, BrowserWindow, Menu, shell, ipcMain } = require('electron');
const path = require('path');
const { autoUpdater } = require('electron-updater');

function sendStatus(data) {
  for (const w of BrowserWindow.getAllWindows()) {
    w.webContents.send('updates:status', data);
  }
}

/* auto-updates: check GitHub releases, download silently,
   install when the app closes */
autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;
autoUpdater.on('update-downloaded', () => sendStatus({ state: 'downloaded' }));
autoUpdater.on('error', () => { /* offline / no release — stay quiet */ });

function createWindow() {
  const win = new BrowserWindow({
    width: 1220,
    height: 860,
    minWidth: 680,
    minHeight: 560,
    backgroundColor: '#292826',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => win.show());

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });

  return win;
}

Menu.setApplicationMenu(null);

ipcMain.handle('updates:check', async () => {
  try {
    const r = await autoUpdater.checkForUpdates();
    const v = r && r.updateInfo ? r.updateInfo.version : app.getVersion();
    const current = app.getVersion();
    if (v && v !== current) return { state: 'available', version: v };
    return { state: 'up-to-date', version: current };
  } catch (e) {
    return { state: 'error', message: String((e && e.message) || e) };
  }
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
  // check for updates soon after launch, then every 4 hours
  setTimeout(() => { autoUpdater.checkForUpdates().catch(() => {}); }, 6000);
  setInterval(() => { autoUpdater.checkForUpdates().catch(() => {}); }, 4 * 60 * 60 * 1000);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
