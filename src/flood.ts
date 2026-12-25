import { contextBridge, ipcRenderer } from 'electron'
contextBridge.exposeInMainWorld('wave', {
  ready: () => ipcRenderer.send('clip', 'ready'),
  done: (id: number, ok: boolean) => ipcRenderer.send('clip', ok ? 'end' : 'fail', id),
  listen: (cb: (id: number) => void) => ipcRenderer.on('wave', (_, id) => cb(id)),
})
