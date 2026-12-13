import { app } from "electron";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { SERVER_URL } from "./auth/AuthManager";
import { ManagedPolicy } from "./ManagedPolicy";
import { Analytics } from "./Analytics";

export interface CrashErrorInfo {
    message: string;
    stack?: string;
    name?: string;
    [key: string]: any;
}

export class CrashReporter {
    private static get crashDir(): string {
        return path.join(app.getPath("userData"), "crash-reports");
    }

    // Benign errors we never want to persist. The pixiDevtools extension can't load from
    // inside app.asar in a packaged build, which is expected (it's a dev-only convenience)
    // and would otherwise spam the crash-reports folder with unhandledRejection noise.
    private static readonly IGNORED_MESSAGE_SUBSTRINGS = [
        "Extension directory not found",
    ];

    // The server's /report-error endpoint is rate-limited to 30 req/min per IP, and a
    // single defect can throw the same error many times a second (see the pointermove
    // crash loop). Skip re-sending an identical (source + message) error seen within this
    // window so a tight loop can't exhaust the limit.
    private static readonly DEDUPE_WINDOW_MS = 60_000;
    private static readonly recentlySent = new Map<string, number>();

    private static shouldIgnore(error: CrashErrorInfo): boolean {
        const message = error?.message ?? "";
        return CrashReporter.IGNORED_MESSAGE_SUBSTRINGS.some((s) => message.includes(s));
    }

    /** source: e.g. "renderer-error" | "renderer-unhandledrejection" | "main-uncaughtException" | "main-unhandledRejection" | "render-process-gone" */
    static report(source: string, error: CrashErrorInfo): void {
        if (CrashReporter.shouldIgnore(error)) {
            return;
        }
        if (!app.isPackaged) {
            console.error(`[CrashReporter:${source}]`, error);
            return;
        }
        const report = {
            source,
            timestamp: new Date().toISOString(),
            appVersion: app.getVersion(),
            platform: process.platform,
            osRelease: os.release(),
            ...error,
        };
        try {
            fs.mkdirSync(this.crashDir, { recursive: true });
            const fileStamp = report.timestamp.replace(/[:.]/g, "-");
            const filePath = path.join(this.crashDir, `crash-${source}-${fileStamp}.json`);
            fs.writeFileSync(filePath, JSON.stringify(report, null, 2), "utf-8");
        } catch (writeErr) {
            console.error("[CrashReporter] Failed to write crash report:", writeErr);
        }
        // The report is always kept locally. It's only sent when the user allows usage
        // statistics (Help menu) and no enterprise policy turns telemetry or the cloud off.
        if (Analytics.isUserEnabled() && ManagedPolicy.cloudAllowed()) {
            CrashReporter.sendToServer(source, report);
        }
    }

    // Fire-and-forget POST to the license server. Deduped and fully swallowed — reporting
    // must never throw or block the app.
    private static sendToServer(source: string, report: Record<string, any>): void {
        const now = Date.now();
        const key = `${source}:${report.message ?? ""}`;
        const lastSent = CrashReporter.recentlySent.get(key);
        if (lastSent !== undefined && now - lastSent < CrashReporter.DEDUPE_WINDOW_MS) {
            return;
        }
        CrashReporter.recentlySent.set(key, now);
        CrashReporter.pruneDedupe(now);

        void (async () => {
            try {
                await fetch(`${SERVER_URL}/report-error`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(report),
                });
            } catch (err) {
                console.error("[CrashReporter] Failed to POST error report:", err);
            }
        })();
    }

    private static pruneDedupe(now: number): void {
        for (const [key, ts] of CrashReporter.recentlySent) {
            if (now - ts >= CrashReporter.DEDUPE_WINDOW_MS) {
                CrashReporter.recentlySent.delete(key);
            }
        }
    }
}
