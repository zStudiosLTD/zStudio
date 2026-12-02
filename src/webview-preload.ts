import { DebugUtils } from "./DebugUtils";
const { contextBridge, ipcRenderer } = require("electron");

interface ElectronAPI {
    fromBrowser: (data: unknown) => void;
    onMessage: (callback: (data: unknown) => void) => void;
}

contextBridge.exposeInMainWorld(
    "electron",
    {
        fromBrowser: (data: unknown) => ipcRenderer.sendToHost("message-from-webview", data),
        onMessage: (callback: (data: unknown) => void) => ipcRenderer.on("data-from-main", (_e: Electron.IpcRendererEvent, data: unknown) => callback(data)),
    } as ElectronAPI
);

//DebugUtils.log("Webview preloaded");