import {
    app,
    dialog,
    shell
} from "electron";
import { get as httpsGet } from 'https';
import { get as httpGet } from 'http';

const fs = require("fs");
const https = require("https");
const { exec, spawn } = require('child_process');
import * as path from "path";
import { DebugUtils } from "../DebugUtils";
import { isOfficialBuild } from "./BuildConfig";
import { ManagedPolicy } from "./ManagedPolicy";

interface RemoteVersionInfo {
    version: string;
    windows: string;
    mac: string;
    linux: string;
}
export class AppUpdater {
    private static instance: AppUpdater | null = null;
    VERSION_URL = "https://zstudiosltd.com/latest-release.json"; // JSON with { "version": "x.y.z", "windows": "...", "mac": "..." }
    TEMP_FILE_NAME = process.platform === "darwin" ? "updater.dmg" :
        process.platform === "linux" ? "updater.AppImage" :
            "updater.exe";
    private updateCallback?: (percent: number) => void
    private retryCount = 0;
    private maxRetries = 3;
    private busy = false;
    private constructor() { }

    public static getInstance(): AppUpdater {
        if (this.instance === null) {
            this.instance = new AppUpdater();
        }
        return this.instance;
    }

    /** Called when the server has already determined an update is needed — skips the redundant server round-trip. */
    offerUpdate(downloadUrl: string, newVersion: string, progressCallback?: (percent: number) => void) {
        if (!ManagedPolicy.autoUpdateAllowed()) return;
        if (this.busy) return;
        this.updateCallback = progressCallback;
        this.promptUpdate(downloadUrl, newVersion);
    }

    /**
     * The update check used on startup and by Help → Check for Updates.
     * Asks the zStudio server's /check-update first (the same endpoint installed apps
     * use, so releases can be steered from the server), and falls back to the public
     * latest-release.json only if the server can't be reached.
     */
    async checkForUpdates(updateCallback?: (percent: number) => void, userPrompt: boolean = false, serverUrl?: string): Promise<void> {
        // Enterprise policy: IT deploys updates, so never check, download or install.
        if (!ManagedPolicy.autoUpdateAllowed()) {
            if (userPrompt) {
                dialog.showMessageBox({ type: "info", title: "Check for Updates", message: "Updates are managed by your organisation.", buttons: ["OK"] });
            }
            return;
        }
        // Forks must not update themselves to the official zStudio release.
        if (!isOfficialBuild()) {
            if (userPrompt) {
                dialog.showMessageBox({ type: "info", title: "Check for Updates", message: "This is not an official zStudio build, so it doesn't check zstudiosltd.com for updates.", buttons: ["OK"] });
            }
            return;
        }
        if (this.busy) {
            this.showBusyMessage(userPrompt);
            return;
        }
        this.busy = true;
        this.updateCallback = updateCallback;
        this.retryCount = 0;
        const answer = serverUrl ? await this.askServer(serverUrl) : null;
        if (!answer) {
            // Server down or unexpected reply: never let that block an update.
            this.fetchVersionInfo(userPrompt);
            return;
        }
        if (answer.shouldUpdate && answer.downloadUrl && answer.newVersion) {
            this.showUpdatePrompt(answer.downloadUrl, answer.newVersion);
        } else {
            if (userPrompt) {
                dialog.showMessageBox({ type: "info", title: "No Updates", message: `You are already on the latest version: ${app.getVersion()}.`, buttons: ["OK"] })
                    .then(() => { this.busy = false; })
                    .catch((err) => {
                        this.busy = false;
                        console.error("Error showing update status:", err);
                    });
            } else {
                this.busy = false;
            }
        }
    }

    /** GET {server}/check-update. Returns null on any failure so the caller can fall back. */
    private async askServer(serverUrl: string): Promise<{ shouldUpdate: boolean; newVersion?: string; downloadUrl?: string } | null> {
        const url = `${serverUrl}/check-update?appVersion=${encodeURIComponent(app.getVersion())}&platform=${encodeURIComponent(process.platform)}`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
            const res = await fetch(url, { signal: controller.signal });
            if (!res.ok) return null;
            const json = await res.json();
            return typeof json?.shouldUpdate === "boolean" ? json : null;
        } catch (err) {
            console.error("[AppUpdater] /check-update failed, using the public release file:", err);
            return null;
        } finally {
            clearTimeout(timer);
        }
    }

    /** Public release file only (zstudiosltd.com/latest-release.json): the fallback when the server is unreachable. */
    checkForUpdatesPublic(updateCallback?: (percent: number) => void, userPrompt: boolean = false) {
        // Enterprise policy: IT deploys updates, so never check, download or install.
        if (!ManagedPolicy.autoUpdateAllowed()) {
            if (userPrompt) {
                dialog.showMessageBox({ type: "info", title: "Check for Updates", message: "Updates are managed by your organisation.", buttons: ["OK"] });
            }
            return;
        }
        // Forks must not update themselves to the official zStudio release.
        if (!isOfficialBuild()) {
            if (userPrompt) {
                dialog.showMessageBox({ type: "info", title: "Check for Updates", message: "This is not an official zStudio build, so it doesn't check zstudiosltd.com for updates.", buttons: ["OK"] });
            }
            return;
        }
        if (this.busy) {
            this.showBusyMessage(userPrompt);
            return;
        }
        this.busy = true;
        this.updateCallback = updateCallback;
        this.retryCount = 0;
        this.fetchVersionInfo(userPrompt);
    }

    private fetchVersionInfo(userPrompt: boolean) {
        https.get(this.VERSION_URL, (res: import("http").IncomingMessage) => {
            let data = "";
            res.on("data", (chunk: Buffer) => (data += chunk));
            res.on("end", () => {
                try {
                    const remote: RemoteVersionInfo = JSON.parse(data);
                    const currentVersion: string = app.getVersion();
                    const downloadUrl =
                        process.platform === "darwin" ? remote.mac :
                            process.platform === "linux" ? remote.linux :
                                remote.windows;

                    if (!downloadUrl) {
                        console.error("No download URL found for this platform.");
                        this.busy = false;
                        return;
                    }

                    if (this.compareVersions(remote.version, currentVersion) > 0) {
                        this.showUpdatePrompt(downloadUrl, remote.version);
                    } else if (userPrompt) {
                        dialog.showMessageBox({
                            type: "info",
                            title: "No Updates",
                            message: `You are already on the latest version: ${currentVersion}.`,
                            buttons: ["OK", "Download Again"]
                        }).then((result) => {
                            this.busy = false;
                            if (result.response === 1) {
                                this.downloadInstaller(downloadUrl);
                            }
                        }).catch((err) => {
                            this.busy = false;
                            console.error("Error showing update status:", err);
                        });
                    } else {
                        this.busy = false;
                    }
                } catch (e: unknown) {
                    this.busy = false;
                    console.error("Error parsing version info:", e);
                }
            });
        }).on("error", (err: Error) => {
            console.error("Error fetching version info:", err);
            if (this.retryCount < this.maxRetries) {
                this.retryCount++;
                setTimeout(() => this.fetchVersionInfo(userPrompt), 1000 * this.retryCount);
            } else {
                this.busy = false;
            }
        });
    }

    compareVersions(v1: string, v2: string): number {
        const a = v1.split(".").map(Number);
        const b = v2.split(".").map(Number);
        for (let i = 0; i < Math.max(a.length, b.length); i++) {
            if ((a[i] || 0) > (b[i] || 0)) return 1;
            if ((a[i] || 0) < (b[i] || 0)) return -1;
        }
        return 0;
    }

    promptUpdate(downloadUrl: string, newVersion: string) {
        if (this.busy) return;
        this.busy = true;
        this.showUpdatePrompt(downloadUrl, newVersion);
    }

    private showUpdatePrompt(downloadUrl: string, newVersion: string) {
        dialog
            .showMessageBox({
                type: "info",
                title: "Update Available",
                message: `Version ${newVersion} is available. Download and install now?`,
                buttons: ["Yes", "No"]
            })
            .then((result) => {
                if (result.response === 0) {
                    this.busy = false;
                    this.downloadInstaller(downloadUrl);
                } else {
                    this.busy = false;
                }
            })
            .catch((err) => {
                this.busy = false;
                console.error("Error showing update prompt:", err);
            });
    }

    private showBusyMessage(userPrompt: boolean) {
        if (userPrompt) {
            dialog.showMessageBox({
                type: "info",
                title: "Check for Updates",
                message: "An update is already in progress.",
                buttons: ["OK"]
            }).catch((err) => console.error("Error showing update status:", err));
        }
    }

    downloadInstaller(url: string) {
        if (this.busy) return;
        this.busy = true;

        const filePath = path.join(app.getPath("temp"), this.TEMP_FILE_NAME);
        let failureStarted = false;
        const failDownload = (message: string, err?: Error) => {
            if (failureStarted) return;
            failureStarted = true;
            DebugUtils.error(message);
            if (err) console.error("Download error:", err);
            fs.unlink(filePath, () => {
                this.busy = false;
            });
        };

        const requestDownload = (downloadUrl: string, redirectCount = 0) => {
            const client = downloadUrl.startsWith("https") ? httpsGet : httpGet;
            const request = client(downloadUrl, (response: import("http").IncomingMessage) => {
                if (response.statusCode && response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
                    response.resume();
                    if (redirectCount >= 10) {
                        failDownload("Download failed: too many redirects.");
                        return;
                    }
                    const redirectedUrl = new URL(response.headers.location, downloadUrl).toString();
                    DebugUtils.log(`Redirected to ${redirectedUrl}`);
                    requestDownload(redirectedUrl, redirectCount + 1);
                    return;
                }

                if (response.statusCode !== 200) {
                    response.resume();
                    failDownload(`Download failed, status code: ${response.statusCode}`);
                    return;
                }

                const file = fs.createWriteStream(filePath);
                const total = parseInt(response.headers["content-length"] || "0", 10);
                let downloaded = 0;
                let failed = false;

                const failStream = (err: Error) => {
                    if (failed) return;
                    failed = true;
                    file.destroy();
                    failDownload("Download error while writing installer.", err);
                };
                file.on("error", failStream);
                response.on("error", failStream);
                response.on("aborted", () => failStream(new Error("Download response was aborted.")));

                response.on("data", (chunk: Buffer) => {
                    downloaded += chunk.length;
                    if (total > 0) {
                        const percent = ((downloaded / total) * 100).toFixed(1);
                        this.updateCallback?.(downloaded / total);
                        DebugUtils.log(`Downloading: ${percent}%`);
                    }
                });

                file.on("finish", () => {
                    if (failed) return;
                    file.close(() => {
                        // Make the file executable on Linux
                        if (process.platform === "linux") {
                            exec(`chmod +x "${filePath}"`, (error: any) => {
                                if (error) {
                                    DebugUtils.error(`Failed to make file executable: ${error}`);
                                }
                            });
                        }
                        dialog.showMessageBox({
                            type: "info",
                            message: "Download complete. The installer will open now."
                        }).then(() => {
                            if (process.platform === "win32") {
                                // Write a small bat script that waits for Electron to
                                // exit (~2 s), then launches the installer and deletes
                                // itself. This avoids all Node.js/cmd quoting issues
                                // that arise when embedding the path in a spawn argument.
                                const batPath = path.join(app.getPath("temp"), "launch_updater.bat");
                                const bat = `@echo off\r\nping -n 3 127.0.0.1 > nul\r\nstart "" "${filePath}"\r\ndel "%~f0"\r\n`;
                                fs.writeFileSync(batPath, bat);
                                const child = spawn("cmd.exe", ["/c", batPath], {
                                    detached: true,
                                    stdio: "ignore"
                                });
                                child.unref();
                                app.exit(0);
                            } else {
                                shell.openPath(filePath);
                                app.quit();
                            }
                        }).catch((err) => {
                            this.busy = false;
                            console.error("Error showing download completion message:", err);
                        });
                    });
                });
                response.pipe(file);
            });

            request.on("error", (err: Error) => {
                failDownload("Download error:", err);
            });
        };

        requestDownload(url);
    }
}
