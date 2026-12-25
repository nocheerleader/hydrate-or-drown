import { contextBridge, ipcRenderer } from 'electron'
contextBridge.exposeInMainWorld('desk', {
  read: () => ipcRenderer.invoke('read'),
  store: (data: unknown) => ipcRenderer.invoke('store', data),
  erase: () => ipcRenderer.invoke('erase'),
  command: (name: string) => ipcRenderer.send('action', name),
  status: (state: string, tip: string) => ipcRenderer.send('state', state, tip),
  receive: (cb: (name: string) => void) => ipcRenderer.on('command', (_, name) => cb(name)),
})
