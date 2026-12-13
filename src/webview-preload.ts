import { DebugUtils } from "./DebugUtils";
const { contextBridge, ipcRenderer, webUtils } = require("electron");

interface ElectronAPI {
    fromBrowser: (data: unknown) => void;
    onMessage: (callback: (data: unknown) => void) => void;
    getPathForFile: (file: File) => string;
}

contextBridge.exposeInMainWorld(
    "electron",
    {
        fromBrowser: (data: unknown) => ipcRenderer.sendToHost("message-from-webview", data),
        onMessage: (callback: (data: unknown) => void) => ipcRenderer.on("data-from-main", (_e: Electron.IpcRendererEvent, data: unknown) => callback(data)),
        // Absolute path of a dropped/pasted/picked File ("" if it has none). The scene editor
        // and welcome screen run in webviews with this preload. Replaces the File.path that
        // Electron 32 removed; webUtils is only available in preloads, not in the page.
        getPathForFile: (file: File) => webUtils.getPathForFile(file),
    } as ElectronAPI
);

//DebugUtils.log("Webview preloaded");