const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    openFile: () => ipcRenderer.invoke('dialog:openFile'),
    saveFile: (data: string) => ipcRenderer.invoke('dialog:saveFile', data),
    runCode: (code: string) => ipcRenderer.invoke('code:run', code),
    onFileOpened: (callback: (value: { filePath: string, content: string }) => void) => 
        ipcRenderer.on('file-opened', (_event: any, value: { filePath: string, content: string }) => callback(value)),
    onTriggerSave: (callback: () => void) => ipcRenderer.on('trigger-save', callback),
    onTriggerRun: (callback: () => void) => ipcRenderer.on('trigger-run', callback),
    readDirectory: (path: string) => ipcRenderer.invoke('fs:readDirectory', path),
    openFileByPath: (path: string) => ipcRenderer.invoke('file:openByPath', path),
    resolveAndOpenFile: (currentFile: string, relativePath: string) => ipcRenderer.invoke('path:resolveAndOpenFile', currentFile, relativePath),
});
