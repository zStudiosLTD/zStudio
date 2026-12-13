import { contextBridge, ipcRenderer, IpcRendererEvent, webUtils } from "electron";

contextBridge.exposeInMainWorld("electron", {
    // Send data from renderer → main
    fromBrowser: (data: any): void => {
        ipcRenderer.send("data-from-browser", data);
    },

    // Ask main to show context menu
    showContextMenu: (): void => {
        ipcRenderer.send("show-context-menu");
    },

    // Listen for messages from main → renderer
    fromMain: (callback: (data: any) => void): (() => void) => {
        const listener = (_event: IpcRendererEvent, data: any) => {
            callback(data);
        };
        ipcRenderer.on("data-from-main", listener);

        // Return unsubscribe function for cleanup
        return () => {
            ipcRenderer.removeListener("data-from-main", listener);
        };
    },

    // Absolute path of a dropped/pasted/picked File ("" if it has none). Replaces the
    // File.path that Electron 32 removed; webUtils is only available here, not in the page.
    getPathForFile: (file: File): string => webUtils.getPathForFile(file),

    // Alias used by renderer.ts
    onMessage: (callback: (data: any) => void): void => {
        ipcRenderer.on("data-from-main", (_event, data) => callback(data));
    },

    // MCP: receive a tool call request from the main process
    onMcpRequest: (callback: (data: { message: string; payload: any; callId: string }) => void): void => {
        ipcRenderer.on("mcp-request", (_event, data) => callback(data));
    },

    // MCP: send a tool call result back to the main process
    mcpReply: (callId: string, result: any): void => {
        ipcRenderer.send("mcp-reply", { callId, result });
    },
});
