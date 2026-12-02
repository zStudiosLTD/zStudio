import { BrowserWindow, dialog, MessageBoxOptions } from "electron";

/**
 * Popups while an AI drives zStudio over MCP.
 *
 * A popup during MCP work jams it: a renderer alert() stops the scene until someone
 * clicks OK (so tool calls time out), and the AI never learns what went wrong. While
 * MCP is active, messages go into a queue instead and are attached to the next tool
 * result, so the AI can handle them. Otherwise they are shown as usual.
 *
 * Use notify() for messages (fire-and-forget) and ask() for questions that need an
 * answer: in MCP mode ask() takes the answer you pass as mcpResponse, without asking.
 */

/** How long after an MCP call MCP still counts as active (the AI is between steps). */
export const MCP_ACTIVE_WINDOW_MS = 45_000;
const MAX_NOTICES = 20;
const MAX_NOTICE_CHARS = 600;

let inFlight = 0;
let lastCallEnd = -Infinity;
let now: () => number = () => Date.now();

const queue: { text: string; count: number }[] = [];

export const McpActivity = {
    begin() {
        inFlight++;
    },
    end() {
        inFlight = Math.max(0, inFlight - 1);
        lastCallEnd = now();
    },
    isActive(): boolean {
        return inFlight > 0 || now() - lastCallEnd < MCP_ACTIVE_WINDOW_MS;
    },
};

function addNotice(text: string) {
    const t = text.length > MAX_NOTICE_CHARS ? text.slice(0, MAX_NOTICE_CHARS) + "…" : text;
    const same = queue.find((n) => n.text === t);
    if (same) { same.count++; return; }
    if (queue.length >= MAX_NOTICES) queue.shift();
    queue.push({ text: t, count: 1 });
}

/** The queued messages (repeats folded into "(×N)"), emptying the queue. */
export function takeNotices(): string[] {
    return queue.splice(0).map((n) => (n.count > 1 ? `${n.text} (×${n.count})` : n.text));
}

export function hasNotices(): boolean {
    return queue.length > 0;
}

function noticeText(opts: { title?: string; message: string; detail?: string }) {
    return [opts.title, opts.message, opts.detail].filter(Boolean).join(": ").replace(/\s+/g, " ").trim();
}

/** Show a message, or queue it for the AI while MCP is active. Never blocks. */
export function notify(opts: MessageBoxOptions, win?: BrowserWindow | null): void {
    if (McpActivity.isActive()) {
        addNotice(noticeText(opts));
        return;
    }
    const p = win ? dialog.showMessageBox(win, opts) : dialog.showMessageBox(opts);
    Promise.resolve(p).catch((err) => console.error("[UserNotices] showMessageBox failed:", err));
}

/**
 * Ask a question. While MCP is active, nobody is asked: the answer is `mcpResponse`
 * (the index of the button that is safe without the user) and the AI is told.
 */
export async function ask(opts: MessageBoxOptions & { mcpResponse: number }, win?: BrowserWindow | null): Promise<{ response: number; fromMcp: boolean }> {
    const { mcpResponse, ...box } = opts;
    if (McpActivity.isActive()) {
        const chosen = box.buttons?.[mcpResponse];
        addNotice(noticeText(box) + (chosen ? ` → answered "${chosen}" automatically, no popup was shown` : ""));
        return { response: mcpResponse, fromMcp: true };
    }
    const r = win ? await dialog.showMessageBox(win, box) : await dialog.showMessageBox(box);
    return { response: r.response, fromMcp: false };
}

/** The text block added to a tool result when messages are waiting. */
export function noticesBlock(): { type: "text"; text: string } | null {
    const notices = takeNotices();
    if (notices.length === 0) return null;
    return {
        type: "text",
        text: "zStudio reported these instead of showing popups (handle them, or tell the user):\n- " + notices.join("\n- "),
    };
}

export const userNoticesForTests = {
    reset() {
        inFlight = 0;
        lastCallEnd = -Infinity;
        queue.splice(0);
        now = () => Date.now();
    },
    setClock(fn: () => number) {
        now = fn;
    },
};
