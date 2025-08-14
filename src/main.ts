import { app, BrowserWindow, ipcMain, dialog, Menu } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { exec } from 'child_process';

let currentFilePath: string | null = null;
let mainWindow: BrowserWindow | null = null;

// Reusable function to open a file
async function handleOpenFile() {
    if (!mainWindow) return;
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
        properties: ['openFile']
    });
    if (!canceled) {
        const filePath = filePaths[0];
        currentFilePath = filePath;
        const content = fs.readFileSync(filePath, 'utf-8');
        mainWindow?.webContents.send('file-opened', { filePath, content });
    }
}

function createMenu() {
    const template: (Electron.MenuItemConstructorOptions | Electron.MenuItem)[] = [
        {
            label: 'File',
            submenu: [
                {
                    label: 'Open File',
                    accelerator: 'CmdOrCtrl+O',
                    click: async () => {
                        await handleOpenFile();
                    }
                },
                {
                    label: 'Save File',
                    accelerator: 'CmdOrCtrl+S',
                    click: () => {
                        mainWindow?.webContents.send('trigger-save');
                    }
                },
                { type: 'separator' },
                { role: 'quit' }
            ]
        },
        {
            label: 'Code',
            submenu: [
                {
                    label: 'Run Code',
                    accelerator: 'CmdOrCtrl+Alt+R',
                    click: () => {
                        mainWindow?.webContents.send('trigger-run');
                    }
                }
            ]
        },
        {
            label: 'Edit',
            submenu: [
                { role: 'undo' },
                { role: 'redo' },
                { type: 'separator' },
                { role: 'cut' },
                { role: 'copy' },
                { role: 'paste' },
            ]
        }
    ];

    const menu = Menu.buildFromTemplate(template);
    Menu.setApplicationMenu(menu);
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1000,
        height: 800,
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false,
        }
    });

    mainWindow.loadFile(path.join(__dirname, 'index.html'));
}

app.on('ready', () => {
    createWindow();
    createMenu(); // Create and set the application menu

    ipcMain.handle('dialog:openFile', handleOpenFile);

    ipcMain.handle('dialog:saveFile', async (event, data: string) => {
        let savePath = currentFilePath;
        if (!savePath) {
            const { canceled, filePath } = await dialog.showSaveDialog(mainWindow!, {});
            if (canceled || !filePath) {
                return null;
            }
            savePath = filePath;
            currentFilePath = filePath;
        }
        fs.writeFileSync(savePath, data);
        return savePath;
    });

    ipcMain.handle('code:run', async (event, code: string) => {
        // For simplicity, we assume the code is JavaScript/Node.js
        const tempFilePath = path.join(app.getPath('temp'), 'temp_code.js');
        fs.writeFileSync(tempFilePath, code);

        return new Promise((resolve) => {
            exec(`node ${tempFilePath}`, (error, stdout, stderr) => {
                fs.unlinkSync(tempFilePath); // Clean up the temp file
                if (error) {
                    resolve(stderr);
                    return;
                }
                resolve(stdout);
            });
        });
    });

    ipcMain.handle('fs:readDirectory', async (event, dirPath) => {
        type FileNode = {
            name: string;
            path: string;
            type: 'file' | 'directory';
            children?: FileNode[];
        };

        const readDirRecursive = (dir: string): FileNode[] => {
            const result: FileNode[] = [];
            const files = fs.readdirSync(dir);
            const ignore = ['.git', 'node_modules', '.idea', 'dist'];

            for (const file of files) {
                if (ignore.includes(file)) continue;

                const filePath = path.join(dir, file);
                const stat = fs.statSync(filePath);

                if (stat.isDirectory()) {
                    result.push({
                        name: file,
                        path: filePath,
                        type: 'directory',
                        children: readDirRecursive(filePath)
                    });
                } else {
                    result.push({
                        name: file,
                        path: filePath,
                        type: 'file'
                    });
                }
            }
            return result;
        };
        try {
            // Ensure the path is resolved relative to the project root
            const projectRoot = process.cwd();
            const fullPath = path.resolve(projectRoot, dirPath);
            return readDirRecursive(fullPath);
        } catch (error) {
            console.error(`Failed to read directory: ${dirPath}`, error);
            return []; // Return empty array on error
        }
    });

    ipcMain.handle('file:openByPath', async (event, filePath) => {
        try {
            currentFilePath = filePath;
            const content = fs.readFileSync(filePath, 'utf-8');
            mainWindow?.webContents.send('file-opened', { filePath, content });
            return true;
        } catch (error) {
            console.error('Failed to open file by path:', error);
            return false;
        }
    });
});

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
    }
});
//aaaaa
