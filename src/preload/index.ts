import { contextBridge, ipcRenderer, webUtils } from 'electron'

const api = {
  call: <T = unknown>(method: string, ...args: unknown[]): Promise<T> => ipcRenderer.invoke('call', method, args),
  openXlsx: (): Promise<string[]> => ipcRenderer.invoke('dialog:openXlsx'),
  chooseRoot: () => ipcRenderer.invoke('dialog:chooseRoot'),
  openPath: (p: string) => ipcRenderer.invoke('shell:openPath', p),
  showItem: (p: string) => ipcRenderer.invoke('shell:showItem', p),
  pathForFile: (f: File) => webUtils.getPathForFile(f),
  platform: process.platform
}

contextBridge.exposeInMainWorld('api', api)

export type Api = typeof api
