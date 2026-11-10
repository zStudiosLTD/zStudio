const fs = require("fs");
const log = require("electron-log");
import { app, BrowserWindow, Menu } from "electron";
import * as path from "path";
import { DebugUtils } from "../../DebugUtils";
import { AppUpdater } from "../AppUpdater";
import { MessageData } from "../PostMessageTypes";
import { AuthWindow } from "./AuthWindow";
import { LicenseFeaturesManager } from "../LicenseFeaturesManager";
import { AuthMessageSender } from "./AuthMessageSender";
import { TopMenu } from "../TopMenu";

// Set ZSTUDIO_SERVER_URL to run against another server, e.g. staging:
//   ZSTUDIO_SERVER_URL=https://zstudiolicenseserver-staging-gx2p.onrender.com npm start
export const SERVER_URL = process.env.ZSTUDIO_SERVER_URL || "https://zstudiolicenseserver.onrender.com";

export interface UserInfo {
    id: number;
    email: string;
    credit_balance: number;
}



export interface GenerateServerResult {
    imageUrl: string;
    creditsCharged: number;
    creditsRemaining: number;
}




export class AuthManager {


    // ─── Account ─────────────────────────────────────────────────────────────
    // zStudio is open source with no plans. Signing in only unlocks the online
    // services (cloud AI, paid with credits).

    /** Validates the stored login (refreshing it silently if possible) and
     *  updates the feature set. Returns whether the user is signed in. */
    static async runAccountFlow(win: BrowserWindow | null): Promise<{ signedIn: boolean; tokenExpired?: boolean }> {
        let token = AuthManager.getToken();
        if (!token) token = await AuthManager.silentReLogin();
        if (!token) {
            LicenseFeaturesManager.setSignedIn(false);
            return { signedIn: false };
        }
        if (AuthManager.isTokenExpired(token)) {
            AuthManager.clearToken();
            token = await AuthManager.silentReLogin();
            if (!token) {
                LicenseFeaturesManager.setSignedIn(false);
                return { signedIn: false, tokenExpired: true };
            }
        }
        LicenseFeaturesManager.setSignedIn(true);
        AuthManager.rebuildMenu(win);
        return { signedIn: true };
    }

    /** Asks the server's /check-update (falls back to the public release file); no account needed. */
    static async runCheckUpdateFlow(win: BrowserWindow | null, _appVersion: string = app.getVersion(), userPrompt: boolean = false): Promise<void> {
        const progressCb = (per: number) => {
            win?.webContents.send("data-from-main", { message: "appUpdating", payload: per } as MessageData);
        };
        await AppUpdater.getInstance().checkForUpdates(progressCb, userPrompt, SERVER_URL);
    }

    private static get passwordPath(): string {
        return path.join(app.getPath("userData"), "zstudio_auth_pw.json");
    }

    static savePassword(password: string): void {
        try {
            fs.writeFileSync(AuthManager.passwordPath, JSON.stringify({ password }), "utf-8");
        } catch { /* ignore */ }
    }

    static getPassword(): string | null {
        try {
            if (!fs.existsSync(AuthManager.passwordPath)) return null;
            const raw = fs.readFileSync(AuthManager.passwordPath, "utf-8");
            const json = JSON.parse(raw);
            return typeof json.password === "string" && json.password.length > 0 ? json.password : null;
        } catch {
            return null;
        }
    }

    /**
     * Attempts a quiet re-authentication using stored credentials and returns
     * the refreshed login token, or null if it cannot be recovered.
     * Uses the saved email + password (POST /login).
     */
    static async silentReLogin(): Promise<string | null> {
        const email = AuthManager.getUserEmail();
        const password = AuthManager.getPassword();
        if (email && password) {
            try {
                const err = await AuthManager.emailLogin(email, password);
                if (!err) return AuthManager.getToken();
            } catch { /* fall through */ }
        }

        return null; // login JWT could not be recovered
    }

    private static get tokenPath(): string {
        return path.join(app.getPath("userData"), "zstudio_auth_token.json");
    }

    // ─── Token Storage ────────────────────────────────────────────────────────

    static saveToken(token: string): void {
        try {
            fs.writeFileSync(
                AuthManager.tokenPath,
                JSON.stringify({ token, savedAt: Date.now() }),
                "utf-8"
            );
        } catch (err) {
            console.error("[AuthManager] Failed to save token:", err);
        }
    }

    static getToken(): string | null {
        try {
            if (!fs.existsSync(AuthManager.tokenPath)) return null;
            const raw = fs.readFileSync(AuthManager.tokenPath, "utf-8");
            const json = JSON.parse(raw);
            return typeof json.token === "string" && json.token.length > 10
                ? json.token
                : null;
        } catch {
            return null;
        }
    }

    static clearToken(): void {
        try {
            if (fs.existsSync(AuthManager.tokenPath)) {
                fs.unlinkSync(AuthManager.tokenPath);
            }
        } catch (err) {
            console.error("[AuthManager] Failed to clear token:", err);
        }
    }

    static isLoggedIn(): boolean {
        return AuthManager.getToken() !== null;
    }

    static getServerUrl(): string {
        return SERVER_URL;
    }

    // ─── Email/Password Auth ──────────────────────────────────────────────────

    /** Register with email + password. Returns error string on failure, null on success (token saved). */
    static async register(email: string, password: string): Promise<string | null> {
        try {
            const res = await fetch(`${SERVER_URL}/register`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, password }),
            });
            let json: any = {};
            try { json = await res.json(); } catch { /* non-JSON response */ }
            if (!res.ok || !json.success) return json.error ?? `Server error (${res.status})`;
            AuthManager.saveToken(json.token);
            AuthManager.savePassword(password);
            return null;
        } catch (err) {
            return "Could not connect to the server. Check your internet connection.";
        }
    }

    /** Request a password-reset email. Returns error string on failure, null on success. */
    static async forgotPassword(email: string): Promise<string | null> {
        try {
            const res = await fetch(`${SERVER_URL}/forgot-password`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email }),
            });
            let json: any = {};
            try { json = await res.json(); } catch { /* non-JSON response */ }
            if (!res.ok && !json.success) return json.error ?? `Server error (${res.status})`;
            return null;
        } catch (err) {
            return "Could not connect to the server. Check your internet connection.";
        }
    }

    /** Sign in with email + password. Returns error string on failure, null on success (token saved). */
    static async emailLogin(email: string, password: string): Promise<string | null> {
        try {
            const res = await fetch(`${SERVER_URL}/login`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email, password }),
            });
            let json: any = {};
            try { json = await res.json(); } catch { /* non-JSON response */ }
            if (!res.ok || !json.success) return json.error ?? `Server error (${res.status})`;
            AuthManager.saveToken(json.token);
            AuthManager.savePassword(password);
            return null;
        } catch (err) {
            return "Could not connect to the server. Check your internet connection.";
        }
    }

    // ─── Server API calls ─────────────────────────────────────────────────────

    public static authHeaders(): Record<string, string> {
        const token = AuthManager.getToken();
        return {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token ?? ""}`,
        };
    }

    static async getUserInfo(): Promise<UserInfo | null> {
        let token = AuthManager.getToken();
        if (!token) token = await AuthManager.silentReLogin();
        if (!token) return null;
        try {
            const res = await fetch(`${SERVER_URL}/user/me`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            if (!res.ok) {
                // Server's authenticateJWT middleware sends 401 only when the header is missing
                // entirely; an expired/invalid token (the real-world case) comes back as 403.
                if (res.status === 401 || res.status === 403) AuthManager.clearToken(); // expired
                return null;
            }
            const json = await res.json();
            return json.user as UserInfo;
        } catch (err) {
            console.error("[AuthManager] getUserInfo error:", err);
            return null;
        }
    }





    private static get userEmailPath(): string {
        return path.join(app.getPath("userData"), "zstudio_user_email.json");
    }

    static saveUserEmail(email: string): void {
        try {
            fs.writeFileSync(AuthManager.userEmailPath, JSON.stringify({ email }), "utf-8");
        } catch { /* ignore */ }
    }

    static getUserEmail(): string {
        try {
            if (!fs.existsSync(AuthManager.userEmailPath)) return "";
            const raw = fs.readFileSync(AuthManager.userEmailPath, "utf-8");
            return JSON.parse(raw).email ?? "";
        } catch {
            return "";
        }
    }

    static clearUserEmail(): void {
        try {
            if (fs.existsSync(AuthManager.userEmailPath)) fs.unlinkSync(AuthManager.userEmailPath);
        } catch { /* ignore */ }
    }

    static clearPassword(): void {
        try {
            if (fs.existsSync(AuthManager.passwordPath)) fs.unlinkSync(AuthManager.passwordPath);
        } catch { /* ignore */ }
    }

    // ─── Menu ─────────────────────────────────────────────────────────────────
    /** Rebuilds the native app menu so feature-gated items (e.g. "Copy Asset
     *  between Scenes") reflect whatever LicenseFeatures were just resolved —
     *  the menu built during startup may predate this async auth call finishing. */
    static rebuildMenu(win: BrowserWindow | null): void {
        if (win) {
            Menu.setApplicationMenu(Menu.buildFromTemplate(TopMenu.getMenu(win)));
        }
    }

    /** Returns true if the JWT's exp claim is in the past (or the token is unparseable). */
    static isTokenExpired(token: string): boolean {
        try {
            const part = token.split(".")[1];
            if (!part) return true;
            const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
            const payload = JSON.parse(Buffer.from(base64, "base64").toString("utf-8"));
            if (typeof payload.exp !== "number") return false;
            return Math.floor(Date.now() / 1000) >= payload.exp;
        } catch {
            return true;
        }
    }

    static handleDeepLink(url: string, win: BrowserWindow | null = null): void {
        try {
            const parsed = new URL(url);
            if (parsed.hostname === "auth") {
                const token = parsed.searchParams.get("token");
                const error = parsed.searchParams.get("error");

                if (token) {
                    AuthManager.saveToken(token);
                    LicenseFeaturesManager.setSignedIn(true);
                    DebugUtils.log("[AuthManager] Token saved via deep link.");
                    AuthManager.getUserInfo().then((userInfo) => {
                        if (win) {
                            win.webContents.send("data-from-main", {
                                message: "authStatusChanged",
                                payload: { loggedIn: true, user: userInfo },
                            } as MessageData);
                        }
                        // Close the auth window on successful OAuth
                        AuthWindow.close();
                    });
                } else if (error) {
                    console.error("[AuthManager] OAuth error:", error);
                    AuthWindow.sendMessage({ message: "authError", payload: error });
                }
            }
        } catch (err) {
            console.error("[AuthManager] Failed to parse deep link:", url, err);
        }
    }

    /** Restores the signed-in state on launch. Signing in is optional: a
     *  signed-out user can use every local feature, so no window is forced open. */
    public static async checkUserAuthOnStartup(win: BrowserWindow | null = null): Promise<void> {
        const { signedIn } = await AuthManager.runAccountFlow(win);
        if (signedIn) {
            const userInfo = await AuthManager.getUserInfo();
            AuthMessageSender.sendAuthStatusChanged({ loggedIn: userInfo !== null, user: userInfo });
            if (userInfo?.email) AuthManager.saveUserEmail(userInfo.email);
        } else {
            AuthMessageSender.sendAuthStatusChanged({ loggedIn: false, user: null });
        }
        AuthManager.rebuildMenu(win);
    }
}
