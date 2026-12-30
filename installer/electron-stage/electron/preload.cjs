const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('wcsDesktop', {
  isElectron: true,
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    node: process.versions.node,
    chrome: process.versions.chrome,
  },
});
