import { app, safeStorage } from "electron";
import * as fs from "fs";
import * as path from "path";

/**
 * Secrets at rest (the zStudio login token and password, the user's OpenAI API key).
 *
 * They're encrypted with Electron's safeStorage, which uses the OS credential store:
 * Keychain on macOS, DPAPI on Windows, libsecret/kwallet on Linux. A secret is never
 * written to disk in plain text: where no real encryption is available (Linux with
 * only the "basic_text" backend) it's kept in memory for this session only.
 *
 * Older versions saved these as plain-text JSON. init() migrates each one to an
 * encrypted file and deletes the plain-text file.
 *
 * safeStorage is async, but the app reads these synchronously in many places, so
 * init() (awaited once at startup, after app "ready") decrypts them into memory;
 * get() reads memory and set() updates memory and encrypts to disk in the background.
 */
export type SecretName = "authToken" | "authPassword" | "openAiApiKey";

interface SecretFiles {
    /** Encrypted file (safeStorage ciphertext). */
    file: string;
    /** Plain-text JSON written by older versions, and the field holding the secret. */
    legacyFile: string;
    legacyField: string;
}

const SECRETS: Record<SecretName, SecretFiles> = {
    authToken: { file: "zstudio_auth_token.enc", legacyFile: "zstudio_auth_token.json", legacyField: "token" },
    authPassword: { file: "zstudio_auth_pw.enc", legacyFile: "zstudio_auth_pw.json", legacyField: "password" },
    openAiApiKey: { file: "openai_api_key.enc", legacyFile: "openai_api_key.json", legacyField: "apiKey" },
};

const NAMES = Object.keys(SECRETS) as SecretName[];

export class SecureStore {
    private static cache = new Map<SecretName, string>();
    private static encryptionAvailable = false;
    private static initialized = false;
    /** Pending background writes, so tests (and shutdown) can wait for them. */
    private static pending: Promise<void> = Promise.resolve();

    private static dir(): string { return app.getPath("userData"); }
    private static filePath(name: SecretName): string { return path.join(this.dir(), SECRETS[name].file); }
    private static legacyPath(name: SecretName): string { return path.join(this.dir(), SECRETS[name].legacyFile); }

    /** True when secrets are encrypted at rest (false: kept in memory only). */
    static isEncrypted(): boolean { return this.encryptionAvailable; }

    private static async checkEncryption(): Promise<boolean> {
        try {
            if (!(await safeStorage.isAsyncEncryptionAvailable())) return false;
            // On Linux "basic_text" is a fixed, publicly known key: obfuscation, not encryption.
            if (process.platform === "linux" && safeStorage.getSelectedStorageBackend() === "basic_text") return false;
            return true;
        } catch {
            return false;
        }
    }

    /** Call once after app "ready", before anything reads a secret. */
    static async init(): Promise<void> {
        this.cache.clear();
        this.encryptionAvailable = await this.checkEncryption();
        if (!this.encryptionAvailable) {
            console.warn("[SecureStore] OS encryption isn't available: secrets are kept for this session only.");
        }
        for (const name of NAMES) {
            try {
                await this.loadOne(name);
            } catch (err) {
                console.error(`[SecureStore] Couldn't read ${name}:`, err);
            }
        }
        this.initialized = true;
    }

    private static async loadOne(name: SecretName): Promise<void> {
        const enc = this.filePath(name);
        if (fs.existsSync(enc) && this.encryptionAvailable) {
            const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(fs.readFileSync(enc));
            if (result) this.cache.set(name, result);
            if (result && shouldReEncrypt) await this.persist(name, result); // key rotated
            return;
        }
        // Migrate a plain-text secret from an older version.
        const legacy = this.legacyPath(name);
        if (!fs.existsSync(legacy)) return;
        let value: unknown;
        try {
            value = JSON.parse(fs.readFileSync(legacy, "utf-8"))?.[SECRETS[name].legacyField];
        } catch { /* unreadable: treat as absent */ }
        if (typeof value === "string" && value.length > 0) {
            this.cache.set(name, value);
            if (this.encryptionAvailable) await this.persist(name, value);
        }
        // Remove the plain-text copy once it's encrypted, or if it was unusable. Where
        // encryption isn't available it's left alone, so the user isn't signed out on
        // every launch; nothing new is ever written in plain text.
        if (this.encryptionAvailable || typeof value !== "string") this.unlink(legacy);
    }

    private static async persist(name: SecretName, value: string): Promise<void> {
        const buf = await safeStorage.encryptStringAsync(value);
        // Cleared or replaced while encrypting (e.g. signed out): don't resurrect it.
        if (this.cache.get(name) !== value) return;
        fs.mkdirSync(this.dir(), { recursive: true });
        fs.writeFileSync(this.filePath(name), buf, { mode: 0o600 });
    }

    private static unlink(p: string): void {
        try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch { /* ignore */ }
    }

    static get(name: SecretName): string | null {
        if (!this.initialized) console.warn(`[SecureStore] ${name} read before init()`);
        return this.cache.get(name) ?? null;
    }

    /** Saves a secret: available immediately, encrypted to disk in the background. */
    static set(name: SecretName, value: string): Promise<void> {
        this.cache.set(name, value);
        this.unlink(this.legacyPath(name));
        if (!this.encryptionAvailable) return Promise.resolve();
        const write = this.persist(name, value).catch((err) => console.error(`[SecureStore] Couldn't save ${name}:`, err));
        this.pending = this.pending.then(() => write);
        return write;
    }

    static clear(name: SecretName): void {
        this.cache.delete(name);
        this.unlink(this.filePath(name));
        this.unlink(this.legacyPath(name));
    }

    /** Tests only: forget every secret held in memory (as if freshly started with nothing saved). */
    static resetForTests(): void {
        this.cache.clear();
        this.initialized = true;
    }

    /** Resolves when every background write so far has finished. */
    static flush(): Promise<void> { return this.pending; }
}
