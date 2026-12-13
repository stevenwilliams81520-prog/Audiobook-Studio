const { contextBridge, ipcRenderer } = require('electron');

// Same shape as the iPhone app's Apple voices plugin, so the app treats them alike
contextBridge.exposeInMainWorld('WindowsTTS', {
  voices: async () => ({ voices: await ipcRenderer.invoke('tts:voices') }),
  synthesize: opts => ipcRenderer.invoke('tts:synth', opts)
});

contextBridge.exposeInMainWorld('desktop', {
  platform: 'windows',
  saveFiles: files => ipcRenderer.invoke('file:save', files),
  showFile: p => ipcRenderer.invoke('file:show', p)
});
