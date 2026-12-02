/**
 * Error and warning popups from a scene.
 *
 * Never call alert() for these: it stops the scene until someone clicks OK, which jams
 * an AI working over MCP (its calls time out). The main process shows the message
 * instead (without blocking the scene), or, while MCP is active, hands it to the AI
 * with its next tool result. See electron/UserNotices.ts.
 */
export type UserAlertType = "error" | "warning" | "info";

export function userAlert(message: string, type: UserAlertType = "error"): void {
    const electron = (window as any).electron;
    if (electron?.fromBrowser) {
        electron.fromBrowser({ message: "userNotice", payload: { message, type } });
        return;
    }
    // Outside Electron (tests, a plain browser) there is no main process to ask.
    window.alert(message);
}
