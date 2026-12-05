// 빵굽는 URL 오븐 - 데스크톱 위젯 (Electron)
const { app, BrowserWindow, Tray, Menu, ipcMain, clipboard, nativeImage, screen } = require('electron');
const path = require('path');
const fs = require('fs');

const ICON = path.join(__dirname, 'build', 'icon.png');
let win = null;
let tray = null;
let quitting = false;

// ---- 설정(창 위치, 항상 위) 저장 ----
const cfgPath = () => path.join(app.getPath('userData'), 'widget.json');
function loadCfg() {
  try { return JSON.parse(fs.readFileSync(cfgPath(), 'utf8')); } catch (e) { return {}; }
}
function saveCfg(patch) {
  const next = Object.assign(loadCfg(), patch);
  try { fs.mkdirSync(path.dirname(cfgPath()), { recursive: true }); fs.writeFileSync(cfgPath(), JSON.stringify(next)); } catch (e) {}
  return next;
}

// 저장된 위치가 지금 화면 안에 있는지 확인
function onScreen(x, y) {
  return screen.getAllDisplays().some(d => {
    const a = d.workArea;
    return x >= a.x - 40 && y >= a.y - 40 && x < a.x + a.width - 60 && y < a.y + a.height - 60;
  });
}

function createWindow() {
  const cfg = loadCfg();
  const wa = screen.getPrimaryDisplay().workArea;
  const W = 352, H = 420;
  // 처음엔 바탕화면 오른쪽 아래 구석
  let x = wa.x + wa.width - W - 12, y = wa.y + wa.height - H - 12;
  if (typeof cfg.x === 'number' && typeof cfg.y === 'number' && onScreen(cfg.x, cfg.y)) { x = cfg.x; y = cfg.y; }

  win = new BrowserWindow({
    x, y, width: W, height: H,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    alwaysOnTop: cfg.onTop !== false || !!cfg.pinned,
    movable: !cfg.pinned,
    skipTaskbar: false,
    show: false,
    icon: ICON,
    title: '빵굽는 URL 오븐',
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => win.show());

  // 링크는 기본 브라우저로
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) require('electron').shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) { e.preventDefault(); if (/^https:\/\//.test(url)) require('electron').shell.openExternal(url); }
  });

  let moveT = null;
  win.on('moved', () => {
    clearTimeout(moveT);
    moveT = setTimeout(() => { if (win) { const [px, py] = win.getPosition(); saveCfg({ x: px, y: py }); } }, 300);
  });
  // 창 닫기 = 트레이로 숨기기 (종료는 트레이 메뉴에서)
  win.on('close', e => { if (!quitting) { e.preventDefault(); win.hide(); } });
}

function toggle() {
  if (!win) return;
  if (win.isVisible()) win.hide(); else { win.show(); win.focus(); }
}

function buildTrayMenu() {
  const onTop = win ? win.isAlwaysOnTop() : true;
  return Menu.buildFromTemplate([
    { label: '오븐 보이기', click: () => { win.show(); win.focus(); } },
    { label: '오븐 숨기기', click: () => win.hide() },
    { type: 'separator' },
    { label: '위치 고정', type: 'checkbox', checked: !!loadCfg().pinned, click: item => setPinned(item.checked, true) },
    { label: '항상 위에 두기', type: 'checkbox', checked: onTop, click: item => { win.setAlwaysOnTop(item.checked); saveCfg({ onTop: item.checked }); } },
    { label: '윈도우 시작 시 실행', type: 'checkbox', checked: app.getLoginItemSettings().openAtLogin, click: item => app.setLoginItemSettings({ openAtLogin: item.checked, path: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath }) },
    { type: 'separator' },
    { label: '종료', click: () => { quitting = true; app.quit(); } }
  ]);
}

function createTray() {
  const img = nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 });
  tray = new Tray(img);
  tray.setToolTip('빵굽는 URL 오븐');
  tray.setContextMenu(buildTrayMenu());
  tray.on('click', toggle);
  tray.on('right-click', () => tray.setContextMenu(buildTrayMenu()));
}

function setPinned(p, fromTray) {
  saveCfg({ pinned: p });
  if (!win) return;
  win.setMovable(!p);
  if (p) win.setAlwaysOnTop(true);
  else win.setAlwaysOnTop(loadCfg().onTop !== false);
  if (fromTray) win.webContents.send('oven:pinned', p);
  if (tray) tray.setContextMenu(buildTrayMenu());
}

// ---- 화면 쪽에서 오는 요청 ----
ipcMain.handle('oven:state', () => ({ pinned: !!loadCfg().pinned }));
ipcMain.on('oven:pin', (e, p) => setPinned(!!p, false));
ipcMain.handle('oven:copy', (e, text) => { clipboard.writeText(String(text)); return true; });
ipcMain.on('oven:resize', (e, w, h) => {
  if (!win) return;
  const W = Math.max(240, Math.min(600, Math.round(w))), H = Math.max(200, Math.min(1400, Math.round(h)));
  const b = win.getBounds();
  if (b.width === W && b.height === H) return;
  // 화면 아래쪽에 붙어 있으면 아래 가장자리를 기준으로 늘고 줄어듦
  const wa = screen.getDisplayMatching(b).workArea;
  const bottomAnchored = b.y + b.height / 2 > wa.y + wa.height / 2;
  let y = bottomAnchored ? b.y + b.height - H : b.y;
  y = Math.max(wa.y, Math.min(y, wa.y + wa.height - H));
  const movable = win.isMovable();
  win.setResizable(true); win.setMovable(true);
  win.setBounds({ x: b.x, y, width: W, height: H });
  win.setResizable(false); win.setMovable(movable);
});
ipcMain.on('oven:hide', () => win && win.hide());
ipcMain.on('oven:quit', () => { quitting = true; app.quit(); });

// 한 번만 실행 (두 번째 실행 시 기존 창을 보여줌)
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { win.show(); win.focus(); } });
  app.setAppUserModelId('com.kimkangrae.breadovenurl');
  app.whenReady().then(() => { createWindow(); createTray(); });
  app.on('before-quit', () => { quitting = true; });
  app.on('window-all-closed', () => { /* 트레이에 남아 있음 */ });
}
