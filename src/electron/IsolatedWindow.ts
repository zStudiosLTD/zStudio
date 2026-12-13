import * as path from "path";

/**
 * webPreferences for zStudio's small tool windows: no Node.js in the page, context
 * isolation and the Chromium sandbox on. The page talks to the app only through
 * window.zsIpc (popup-preload.ts), limited to its own IPC channels.
 */
export function isolatedWebPreferences(): Electron.WebPreferences {
    return {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        preload: path.join(__dirname, "..", "popup-preload.js"),
    };
}
