import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron'
import fs from 'fs'
import path from 'path'
import { Service } from './core/service'

let win: BrowserWindow | null = null
let service: Service

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json')

function loadSettings(): { root: string } {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), 'utf8'))
  } catch {
    return { root: path.join(app.getPath('documents'), 'QuanLyChiPhi') }
  }
}

function saveSettings(s: { root: string }) {
  fs.mkdirSync(path.dirname(settingsFile()), { recursive: true })
  fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2))
}

async function startService(root: string) {
  service = new Service(root)
  await service.init()
  try {
    service.backup()
  } catch {
    /* sao lưu lỗi không chặn mở phần mềm */
  }
}

/** Danh sách lệnh giao diện được phép gọi. */
const ALLOWED = new Set([
  'state', 'openProject', 'createProject', 'createDemo', 'dashboard', 'warnings', 'setWarningStatus', 'templates',
  'exportTemplates', 'previewImport', 'commitImport', 'importLog', 'undoImport', 'ledger', 'inventory', 'advances',
  'estimate', 'prices', 'periods', 'closePeriod', 'catalog', 'setThresholds', 'backup', 'exportReport'
])

function registerIpc() {
  ipcMain.handle('call', async (_e, method: string, args: unknown[]) => {
    if (!ALLOWED.has(method)) throw new Error(`Lệnh không hợp lệ: ${method}`)
    const fn = (service as unknown as Record<string, (...a: unknown[]) => unknown>)[method]
    return await fn.apply(service, args ?? [])
  })
  ipcMain.handle('dialog:openXlsx', async () => {
    const r = await dialog.showOpenDialog(win!, {
      title: 'Chọn file Excel để import',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Excel', extensions: ['xlsx'] }]
    })
    return r.canceled ? [] : r.filePaths
  })
  ipcMain.handle('dialog:chooseRoot', async () => {
    const r = await dialog.showOpenDialog(win!, { title: 'Chọn thư mục dữ liệu', properties: ['openDirectory', 'createDirectory'] })
    if (r.canceled || !r.filePaths[0]) return null
    const root = r.filePaths[0]
    saveSettings({ root })
    await startService(root)
    return service.state()
  })
  ipcMain.handle('shell:openPath', (_e, p: string) => shell.openPath(p))
  ipcMain.handle('shell:showItem', (_e, p: string) => shell.showItemInFolder(p))
}

async function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: '#070D1A',
    title: 'Quản lý chi phí thi công',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#070D1A', symbolColor: '#8C9CC0', height: 44 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: false
    }
  })
  win.once('ready-to-show', () => win?.show())
  if (process.env.ELECTRON_RENDERER_URL) await win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else await win.loadFile(path.join(__dirname, '../renderer/index.html'))

  // Chế độ chụp màn hình để kiểm tra giao diện (chỉ dùng khi phát triển)
  const shotDir = process.env.QLCP_SCREENSHOT
  if (shotDir) {
    fs.mkdirSync(shotDir, { recursive: true })
    const pages = (process.env.QLCP_PAGES || 'tong-quan').split(',')
    await new Promise((r) => setTimeout(r, 2500))
    for (const pg of pages) {
      await win.webContents.executeJavaScript(`window.location.hash = '#/${pg}'`)
      await new Promise((r) => setTimeout(r, 1800))
      const img = await win.webContents.capturePage()
      fs.writeFileSync(path.join(shotDir, `${pg}.png`), img.toPNG())
    }
    app.quit()
  }
}

app.whenReady().then(async () => {
  const s = loadSettings()
  if (process.env.QLCP_ROOT) s.root = process.env.QLCP_ROOT
  await startService(s.root)
  registerIpc()
  await createWindow()
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow())
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
