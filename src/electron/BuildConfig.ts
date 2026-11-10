import { app } from "electron";
import * as fs from "fs";
import * as path from "path";

/**
 * Reads small JSON config files that the release build writes into assets/
 * from GitHub Actions secrets (see .github/workflows/build-and-upload.yml).
 * They are git-ignored, so no secret ever lives in the repository.
 * Missing file → null, and the feature that needs it simply stays off.
 */
export function readBuildConfig<T>(fileName: string): T | null {
    const candidates = [
        path.join(process.resourcesPath ?? "", "app.asar.unpacked", "bin", "assets", fileName),
        path.join(app.getAppPath(), "assets", fileName),
        path.join(__dirname, "..", "..", "assets", fileName),
    ];
    for (const p of candidates) {
        try {
            if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, "utf-8")) as T;
        } catch { /* try the next location */ }
    }
    return null;
}

/**
 * True only for builds made by the official zStudio release workflow, which
 * writes assets/official.json when it runs in the official repository. Forks
 * and self-built copies never auto-update from, or show notices from, zStudio.
 */
export function isOfficialBuild(): boolean {
    return readBuildConfig<{ official?: boolean }>("official.json")?.official === true;
}
