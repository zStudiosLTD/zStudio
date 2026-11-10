import { MessageData } from "../PostMessageTypes";
import { UserInfo } from "./AuthManager";

export class AuthMessageSender{
    private static win: Electron.BrowserWindow | null = null;
    private static lastPayload: { loggedIn: boolean, user: UserInfo | null } | null = null;

    public static setWindow(win: Electron.BrowserWindow): void {
        this.win = win;
    }
    public static sendAuthStatusChanged(payload:{ loggedIn: boolean, user: UserInfo | null }):void{
        this.lastPayload = payload;
        const dataToSend: MessageData = { message: "authStatusChanged", payload };
        this.win!.webContents.send("data-from-main", dataToSend);
    }
    public static resendAuthStatus(): void {
        if (this.lastPayload) this.sendAuthStatusChanged(this.lastPayload);
    }
}