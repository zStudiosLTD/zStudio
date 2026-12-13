"use strict";
/*
 * Preload for zStudio's small tool windows (Skill Libraries, Local Image Models, User
 * Components, validation and report popups).
 *
 * Those pages run sandboxed with context isolation and no Node.js. All they need from
 * the app is IPC on their own channels, so that's all this exposes, as window.zsIpc:
 *   invoke(channel, ...args)  → ipcRenderer.invoke
 *   send(channel, ...args)    → ipcRenderer.send
 *   on(channel, listener)     → ipcRenderer.on; listener(null, ...args) like ipcRenderer's
 * Any other channel is refused, so a compromised page can't reach the rest of the app.
 *
 * Plain JavaScript, copied to bin/ as is by the build scripts: sandboxed preloads can
 * only require Electron's own modules and needn't support CommonJS exports, so keep it
 * self-contained (no imports or exports). Keep ALLOWED in step with the windows'
 * channels (popup-preload.test.ts checks that).
 */
(() => {
    const { contextBridge, ipcRenderer } = require("electron");

    const ALLOWED = [
        /^(skill-libraries|local-models|user-components):[a-z-]+$/,
        /^(validation-result|report-closed)-[0-9][0-9.e-]*$/,
    ];
    const check = (channel) => {
        if (typeof channel !== "string" || !ALLOWED.some((re) => re.test(channel))) {
            throw new Error(`zsIpc: channel not allowed: ${String(channel)}`);
        }
        return channel;
    };

    contextBridge.exposeInMainWorld("zsIpc", {
        invoke: (channel, ...args) => ipcRenderer.invoke(check(channel), ...args),
        send: (channel, ...args) => ipcRenderer.send(check(channel), ...args),
        on: (channel, listener) => {
            ipcRenderer.on(check(channel), (_event, ...args) => listener(null, ...args));
        },
    });
})();
