import { BrowserWindow } from "electron";
import { MessageData } from "../PostMessageTypes";
import { AuthManager, UserInfo } from "../auth/AuthManager";
import * as http from "http";
import {
    app,
    clipboard,
    ipcMain,
    Menu,
    protocol,
    screen,
    session,
    shell,
    webContents
} from "electron";
import { AuthWindow } from "../auth/AuthWindow";
import { TopMenu } from "../TopMenu";
import { LicenseFeaturesManager } from "../LicenseFeaturesManager";
import { AuthMessageSender } from "../auth/AuthMessageSender";

export class AuthMessagesHandler {
    static async handle(data: MessageData, win: BrowserWindow | null = null): Promise<void> {
        //When the app first loads up, i get here.
        //the welcome page triggers this.
        if (data.message === "getAuthStatus") {
            const userInfo = await AuthManager.getUserInfo();
            AuthMessageSender.sendAuthStatusChanged(userInfo ? { loggedIn: true, user: userInfo } : { loggedIn: false, user: null });
            return;
        }
        if (data.message === "rendererLoaded") {
            // Auth already ran from did-finish-load. Re-send the current auth status
            // and features so the now-ready PixiJS renderer has them (it wasn't alive
            // during startup). Also rebuild the menu.
            AuthMessageSender.resendAuthStatus();
            LicenseFeaturesManager.setSignedIn(LicenseFeaturesManager.isSignedIn());
            if (win) {
                Menu.setApplicationMenu(Menu.buildFromTemplate(TopMenu.getMenu(win)));
            }
        }
        if (data.message === "emailLogin" || data.message === "registerUser") {
            const { email, password } = data.payload as { email: string; password: string };
            const err = data.message === "emailLogin"
                ? await AuthManager.emailLogin(email, password)
                : await AuthManager.register(email, password);
            if (err) {
                AuthWindow.sendMessage({ message: "authError", payload: err });
                return;
            }
            AuthManager.saveUserEmail(email);
            await AuthManager.runAccountFlow(win);
            const userInfo = await AuthManager.getUserInfo();
            AuthMessageSender.sendAuthStatusChanged({ loggedIn: true, user: userInfo });
            AuthWindow.close();
            return;
        }
        if (data.message === "forgotPassword") {
            const { email } = data.payload as { email: string };
            const err = await AuthManager.forgotPassword(email);
            if (err) {
                AuthWindow.sendMessage({ message: "forgotPasswordError", payload: err });
            } else {
                AuthWindow.sendMessage({ message: "forgotPasswordSent" });
            }
            return;
        }
        if (data.message === "logoutFromAuthWindow" || data.message === "logout") {
            AuthManager.clearToken();
            AuthManager.clearUserEmail();
            AuthManager.clearPassword();
            LicenseFeaturesManager.setSignedIn(false);
            AuthMessageSender.sendAuthStatusChanged({ loggedIn: false, user: null });
            // From the auth window, it stays open so the user can sign in with another account.
            return;
        }
        if (data.message === "openAuthWindow") {
            if (win) AuthWindow.open(win);
            return;
        }

        //-------Not currently used------////
        if (data.message === "loginWithOAuth") {
            const provider = data.payload as "google" | "github" | "facebook";
            // In dev mode (process.defaultApp), open a loopback HTTP server to receive
            // the OAuth callback instead of relying on the deep link (which macOS may
            // route to a different Electron instance during development).
            if (process.defaultApp) {
                const server = http.createServer((req, res) => {
                    const reqUrl = new URL(req.url || "/", "http://127.0.0.1");
                    const token = reqUrl.searchParams.get("token");
                    const error = reqUrl.searchParams.get("error");
                    res.writeHead(200, { "Content-Type": "text/html" });
                    res.end(`<html><body><h2>${token ? "Login successful! You can close this tab." : "Login failed: " + error}</h2><script>window.close();</script></body></html>`);
                    server.close();
                    if (token) AuthManager.handleDeepLink(`zstudio://auth?token=${encodeURIComponent(token)}`, win);
                });
                server.listen(0, "127.0.0.1", () => {
                    const port = (server.address() as any).port;
                    const url = `${AuthManager.getServerUrl()}/auth/${provider}?callback_port=${port}`;
                    shell.openExternal(url);
                });
            } else {
                const url = `${AuthManager.getServerUrl()}/auth/${provider}`;
                shell.openExternal(url);
            }
            return;
        }


    }
}

