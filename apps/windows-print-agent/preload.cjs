const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("station", {
  devices: () => ipcRenderer.invoke("devices"),
  pair: (o) => ipcRenderer.invoke("pair", o),
  test: (name) => ipcRenderer.invoke("test", name),
});
