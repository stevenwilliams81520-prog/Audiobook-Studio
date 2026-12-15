const { contextBridge, ipcRenderer } = require('electron');

// Same shape as the iPhone app's Apple voices plugin, so the app treats them alike
contextBridge.exposeInMainWorld('WindowsTTS', {
  voices: async () => ({ voices: await ipcRenderer.invoke('tts:voices') }),
  synthesize: opts => ipcRenderer.invoke('tts:synth', opts)
});

contextBridge.exposeInMainWorld('desktop', {
  platform: 'windows',
  installVoiceCloning: () => ipcRenderer.invoke('vc:install'),
  keepAwake: on => ipcRenderer.invoke('power:keepAwake', !!on),
  saveFiles: files => ipcRenderer.invoke('file:save', files),
  showFile: p => ipcRenderer.invoke('file:show', p)
});

// Voice cloning (My Voice): same calls as the iPhone app's VoiceClone plugin
const call = (ch, arg) => ipcRenderer.invoke(ch, arg).catch(e => { throw new Error(String(e && e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); });
contextBridge.exposeInMainWorld('VoiceCloneDesktop', {
  isInstalled: () => ipcRenderer.sendSync('vc:installed'),
  status: () => call('vc:status'),
  load: o => call('vc:load', o),
  unload: () => call('vc:unload'),
  listVoices: () => call('vc:list'),
  saveVoice: o => call('vc:save', o),
  renameVoice: o => call('vc:rename', o),
  deleteVoice: o => call('vc:delete', o),
  voiceAudio: o => call('vc:audio', o),
  openFolder: () => call('vc:folder'),
  synthesize: o => call('vc:synth', o),
  synthesizeNative: o => call('vc:synthNative', o),
  addListener: (event, cb) => {
    const h = (_e, data) => cb(data);
    ipcRenderer.on('vc:' + event, h);
    return { remove: () => ipcRenderer.removeListener('vc:' + event, h) };
  }
});
