import * as fs from "fs";
import * as path from "path";

/**
 * Enterprise policy: lets an organisation's IT turn off zStudio's network features on
 * managed machines (pushed by MDM, Intune, Group Policy, Ansible…).
 *
 * Policy file (JSON), in a location only administrators can write:
 *   macOS    /Library/Application Support/zStudio/policy.json
 *   Windows  %ProgramData%\zStudio\policy.json
 *   Linux    /etc/zstudio/policy.json
 *
 *   {
 *     "disableTelemetry": true,      // no usage statistics, no crash reports
 *     "disableAutoUpdate": true,     // no update checks or downloads: IT deploys updates
 *     "disableMcpServer": true,      // no local MCP server (127.0.0.1) for AI agents
 *     "disableCloudFeatures": true   // no sign-in, zStudio server, cloud AI or OpenAI calls
 *   }
 *
 * The same switches can be set as environment variables (ZSTUDIO_DISABLE_TELEMETRY=1,
 * ZSTUDIO_DISABLE_AUTO_UPDATE=1, ZSTUDIO_DISABLE_MCP_SERVER=1,
 * ZSTUDIO_DISABLE_CLOUD_FEATURES=1). Sources are combined so they can only turn things
 * off: nothing a user sets can re-enable a feature the policy file disables.
 * A policy file that exists but can't be read or parsed disables everything (fail closed).
 * Everything zStudio does locally keeps working under any policy.
 */
export interface Policy {
    disableTelemetry: boolean;
    disableAutoUpdate: boolean;
    disableMcpServer: boolean;
    disableCloudFeatures: boolean;
}

const KEYS: Array<keyof Policy> = ["disableTelemetry", "disableAutoUpdate", "disableMcpServer", "disableCloudFeatures"];

const ENV: Record<keyof Policy, string> = {
    disableTelemetry: "ZSTUDIO_DISABLE_TELEMETRY",
    disableAutoUpdate: "ZSTUDIO_DISABLE_AUTO_UPDATE",
    disableMcpServer: "ZSTUDIO_DISABLE_MCP_SERVER",
    disableCloudFeatures: "ZSTUDIO_DISABLE_CLOUD_FEATURES",
};

/** Where the policy file lives on this platform. */
export function policyFilePath(platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env): string {
    if (platform === "darwin") return "/Library/Application Support/zStudio/policy.json";
    if (platform === "win32") return path.win32.join(env.ProgramData || "C:\\ProgramData", "zStudio", "policy.json");
    return "/etc/zstudio/policy.json";
}

const isOn = (v: string | undefined) => v !== undefined && /^(1|true|yes|on)$/i.test(v.trim());

/** Reads the policy from a file and the environment. Pure, for tests; use ManagedPolicy.get() in the app. */
export function loadPolicy(filePath: string, env: NodeJS.ProcessEnv): { policy: Policy; managed: boolean; error?: string } {
    const policy: Policy = { disableTelemetry: false, disableAutoUpdate: false, disableMcpServer: false, disableCloudFeatures: false };
    let managed = false;
    let error: string | undefined;

    if (fs.existsSync(filePath)) {
        managed = true;
        try {
            const json = JSON.parse(fs.readFileSync(filePath, "utf-8"));
            if (!json || typeof json !== "object" || Array.isArray(json)) throw new Error("policy must be a JSON object");
            for (const k of KEYS) if (json[k] === true) policy[k] = true;
        } catch (err: any) {
            // Fail closed: an admin's policy we can't read must not silently allow everything.
            error = `Couldn't read ${filePath} (${err?.message ?? err}); all network features are disabled.`;
            for (const k of KEYS) policy[k] = true;
        }
    }
    for (const k of KEYS) {
        if (isOn(env[ENV[k]])) {
            policy[k] = true;
            managed = true;
        }
    }
    return { policy, managed, error };
}

export class ManagedPolicy {
    private static cached: { policy: Policy; managed: boolean; error?: string } | null = null;

    private static load() {
        if (!this.cached) {
            this.cached = loadPolicy(policyFilePath(), process.env);
            if (this.cached.error) console.error("[ManagedPolicy]", this.cached.error);
        }
        return this.cached;
    }

    static get(): Readonly<Policy> { return this.load().policy; }
    /** True when a policy file or policy environment variable is present. */
    static isManaged(): boolean { return this.load().managed; }

    static telemetryAllowed(): boolean { return !this.get().disableTelemetry; }
    static autoUpdateAllowed(): boolean { return !this.get().disableAutoUpdate && !this.get().disableCloudFeatures; }
    static mcpServerAllowed(): boolean { return !this.get().disableMcpServer; }
    static cloudAllowed(): boolean { return !this.get().disableCloudFeatures; }

    /** Message shown when the user tries something the policy turned off. */
    static readonly DISABLED_MESSAGE = "This feature has been turned off by your organisation.";

    /** Tests only: re-read the policy on next use. */
    static resetForTests(): void { this.cached = null; }
}
