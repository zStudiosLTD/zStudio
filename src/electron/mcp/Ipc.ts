import { BrowserWindow } from "electron";

const pendingCalls = new Map<string, (result: any) => void>();

// Long enough for a slow-but-alive scene (big get_scene, heavy redraw) to answer — the
// "no scene tab" case is answered at once by index.html, so this only fires when the
// renderer is busy or hung. Under the MCP SDK client's 60s default request timeout.
export const IPC_TIMEOUT = 30_000;
// Tab-host requests are answered synchronously by index.html.
export const HOST_TIMEOUT = 5_000;

/**
 * Error for a call the renderer didn't answer in time. Either the renderer is blocked (the
 * call is queued, and a check sent now runs after it) or the call is an import still
 * loading (a check of its name answers "still being imported"). Either way it most likely
 * will apply, so tell the AI not to retry (which duplicates creates) or re-plan around it.
 */
export function ipcTimeoutMessage(message: string, payload: any, timeoutMs: number): string {
    const named = typeof payload?.name === "string" && payload.name;
    const check = named ? `get_element("${payload.name}")` : "list_elements";
    return `MCP IPC timeout: zStudio didn't respond to ${message} within ${Math.round(timeoutMs / 1000)}s. ` +
        `It is probably still queued or loading and will apply when zStudio catches up — don't retry it. ` +
        `Check the result first with ${check}; if that also times out, zStudio is stuck: stop and tell the user.` +
        // Only a name lets the editor refuse a duplicate, so an unnamed retry must add one
        (named ? "" : " If you do retry a create, pass a name so a duplicate is refused.");
}

export function ipcCall(win: BrowserWindow, message: string, payload: any = {}, timeoutMs = IPC_TIMEOUT): Promise<any> {
    return new Promise((resolve, reject) => {
        const callId = `${Date.now()}-${Math.random()}`;
        const timer = setTimeout(() => {
            pendingCalls.delete(callId);
            reject(new Error(ipcTimeoutMessage(message, payload, timeoutMs)));
        }, timeoutMs);
        pendingCalls.set(callId, (result) => {
            clearTimeout(timer);
            resolve(result);
        });
        win.webContents.send("mcp-request", { message, payload, callId });
    });
}

/** main.ts wires ipcMain "mcp-reply" to this. */
export function handleMcpReply(_event: any, { callId, result }: { callId: string; result: any }) {
    const resolver = pendingCalls.get(callId);
    if (resolver) {
        pendingCalls.delete(callId);
        resolver(result);
    }
}
