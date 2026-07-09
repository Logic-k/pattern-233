const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld("api", {
  store: {
    getAll: () => ipcRenderer.invoke("store:getAll"),
    set: (key, value) => ipcRenderer.invoke("store:set", key, value),
    backup: () => ipcRenderer.invoke("store:backup"),
  },
  llm: {
    complete: (args) => ipcRenderer.invoke("llm:complete", args),
  },
  stt: {
    transcribe: (args) => ipcRenderer.invoke("stt:transcribe", args),
  },
  tts: {
    synthesize: (args) => ipcRenderer.invoke("tts:synthesize", args),
  },
})
