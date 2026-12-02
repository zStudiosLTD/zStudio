import { BrowserWindow, Menu } from "electron";
import * as path from "path";

/**
 * Modal sign-in / sign-up window.
 * Uses the same preload as the main window so it can send/receive IPC messages.
 */
export class AuthWindow {
    private static win: BrowserWindow | null = null;
    private static parentWin: BrowserWindow | null = null;

    static open(parentWin: BrowserWindow, initialMessage?: { message: string; payload?: any }): void {
        if (this.win) {
            this.win.focus();
            if (initialMessage) AuthWindow.sendMessage(initialMessage);
            return;
        }
        this.parentWin = parentWin;
        this.win = new BrowserWindow({
            width: 400,
            height: 540,
            parent: parentWin,
            modal: true,
            resizable: false,
            minimizable: false,
            maximizable: false,
            title: "Sign in to zStudio",
            webPreferences: {
                preload: path.join(__dirname, "../../preload.js"),
                contextIsolation: true,
                nodeIntegration: false,
            },
        });

        // Minimal menu that enables clipboard shortcuts (Cmd+C/V/X/A) on all platforms.
        // setMenu(null) would strip them on Windows/Linux; an empty Edit menu restores them.
        this.win.setMenu(Menu.buildFromTemplate([
            {
                label: "Edit",
                submenu: [
                    { role: "undo" },
                    { role: "redo" },
                    { type: "separator" },
                    { role: "cut" },
                    { role: "copy" },
                    { role: "paste" },
                    { role: "selectAll" },
                ],
            },
        ]));
        if (initialMessage) {
            this.win.webContents.once("did-finish-load", () => {
                AuthWindow.sendMessage(initialMessage!);
            });
        }
        this.win.loadFile(path.join(__dirname, "../../auth.html"));

        // Ensure clipboard shortcuts work regardless of platform/menu state.
        // webContents.paste/copy/etc. bypass all menu/focus edge-cases.
        this.win.webContents.on("before-input-event", (event, input) => {
            if (input.type !== "keyDown") return;
            const mod = input.meta || input.control;
            if (!mod) return;
            switch (input.key.toLowerCase()) {
                case "v": this.win?.webContents.paste(); event.preventDefault(); break;
                case "c": this.win?.webContents.copy();  event.preventDefault(); break;
                case "x": this.win?.webContents.cut();   event.preventDefault(); break;
                case "a": this.win?.webContents.selectAll(); event.preventDefault(); break;
                case "z": input.shift
                    ? this.win?.webContents.redo()
                    : this.win?.webContents.undo();
                    event.preventDefault(); break;
            }
        });

        this.win.on("closed", () => {
            this.win = null;
            this.parentWin = null;
        });
    }

    static close(): void {
        if (this.win && !this.win.isDestroyed()) {
            this.win.setClosable(true);
            this.win.close();
        }
        this.win = null;
        if (this.parentWin && !this.parentWin.isDestroyed()) {
            this.parentWin.focus();
        }
        this.parentWin = null;
    }

    static isOpen(): boolean {
        return this.win !== null && !this.win.isDestroyed();
    }

    /** Send a message to the auth window (e.g. show an error). */
    static sendMessage(data: { message: string; payload?: any }): void {
        if (this.win && !this.win.isDestroyed()) {
            this.win.webContents.send("data-from-main", data);
        }
    }
}
