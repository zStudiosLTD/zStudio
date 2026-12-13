import { McpActivity } from "../UserNotices";
import { LicenseFeaturesManager } from "../LicenseFeaturesManager";
import { app, BrowserWindow, clipboard, dialog, nativeImage, NativeImage } from "electron";
import * as fs from "fs";
import * as path from "path";
import { MessageData } from "../PostMessageTypes";
import { AuthManager, SERVER_URL } from "../auth/AuthManager";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { CoreTool } from "../mcp/ToolNames";

// Tool calls time out after this long with no progress. Long jobs (image generation,
// imports) send a heartbeat every 5s, which resets it — without that, the SDK's 60s
// default cut generations short while they kept running and charging in the background.
const TOOL_IDLE_TIMEOUT = 90_000;
const TOOL_MAX_TIMEOUT = 15 * 60_000;

export interface ChatAttachment {
    name: string;
    mimeType: string;
    data: string;   // base64 for images, raw text for text files
    isImage: boolean;
    /** The file on disk, so the AI can import it or use it as an image reference
     *  (pasted images are saved first, so they have one too). */
    path?: string;
}

// ── Attachments ───────────────────────────────────────────────────────────────
const IMAGE_EXTS = ["png", "jpg", "jpeg", "gif", "webp"];
const TEXT_EXTS = ["txt", "md", "json", "csv", "tsv", "xml", "yaml", "yml", "html", "css", "js", "ts"];
/** Images are scaled to this longest side before they go to the model (the file on disk is untouched). */
const MAX_IMAGE_DIM = 1024;
/** Text files over this are refused: they would crowd out the conversation (and cost credits every step). */
const MAX_TEXT_BYTES = 200_000;

function imageAttachment(img: NativeImage, name: string, filePath: string, jpeg: boolean): ChatAttachment {
    const { width, height } = img.getSize();
    const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(width, height, 1));
    const sized = scale < 1 ? img.resize({ width: Math.round(width * scale), height: Math.round(height * scale) }) : img;
    const buf = jpeg ? sized.toJPEG(85) : sized.toPNG();
    return { name, mimeType: jpeg ? "image/jpeg" : "image/png", data: buf.toString("base64"), isImage: true, path: filePath };
}

/** Files picked, dropped or pasted: images and text files are attached, anything else is reported back. */
export function attachmentsFromPaths(paths: string[]): { attachments: ChatAttachment[]; rejected: string[] } {
    const attachments: ChatAttachment[] = [];
    const rejected: string[] = [];
    for (const fp of paths) {
        const name = path.basename(fp);
        const ext = path.extname(fp).toLowerCase().slice(1);
        try {
            if (IMAGE_EXTS.includes(ext)) {
                const img = nativeImage.createFromPath(fp);
                if (img.isEmpty()) { rejected.push(`${name} (couldn't read the image)`); continue; }
                attachments.push(imageAttachment(img, name, fp, ext === "jpg" || ext === "jpeg"));
            } else if (TEXT_EXTS.includes(ext)) {
                const size = fs.statSync(fp).size;
                if (size > MAX_TEXT_BYTES) { rejected.push(`${name} (over ${Math.round(MAX_TEXT_BYTES / 1000)} KB)`); continue; }
                attachments.push({ name, mimeType: "text/plain", data: fs.readFileSync(fp, "utf8"), isImage: false, path: fp });
            } else {
                rejected.push(`${name} (only images and text files)`);
            }
        } catch {
            rejected.push(`${name} (couldn't read it)`);
        }
    }
    return { attachments, rejected };
}

/** A pasted image has no file: save it, so the AI can import it or use it as a reference. */
/**
 * The image on the clipboard (a screenshot, an image copied in a browser), or null.
 * Electron's clipboard became async and ClipboardItem-based (as in the web Clipboard
 * API), and clipboard.readImage() was removed, so read the first image/* entry.
 */
export async function readClipboardImage(): Promise<NativeImage | null> {
    for (const item of await clipboard.read()) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (!type) continue;
        const blob = (await item.getType(type)) as Blob;
        const img = nativeImage.createFromBuffer(Buffer.from(await blob.arrayBuffer()));
        if (!img.isEmpty()) return img;
    }
    return null;
}

function savePastedImage(img: NativeImage): string {
    const dir = path.join(app.getPath("userData"), "chat-attachments");
    fs.mkdirSync(dir, { recursive: true });
    const fp = path.join(dir, `pasted-${new Date().toISOString().replace(/[:.]/g, "-")}.png`);
    fs.writeFileSync(fp, img.toPNG());
    return fp;
}

function sendAttachments(win: BrowserWindow, result: { attachments: ChatAttachment[]; rejected: string[] }) {
    if (result.attachments.length) send(win, { message: "chatFileAttached", payload: { attachments: result.attachments } });
    if (result.rejected.length) send(win, { message: "chatAttachRejected", payload: `Can't attach: ${result.rejected.join(", ")}` });
}

async function connectMcp(mcpPort: number) {
    const client = new Client({ name: "zstudio-chat", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${mcpPort}/mcp`)));
    return client;
}

function send(win: BrowserWindow, msg: MessageData) {
    win.webContents.send("data-from-main", msg);
}

// ── Abort controller ──────────────────────────────────────────────────────────
let currentAbort: AbortController | null = null;

function isAbortError(err: any): boolean {
    return err?.name === "AbortError" || err?.code === "ERR_CANCELED" || err?.message?.includes("abort");
}

// ── Core system prompt — sent on every call, survives history pruning ─────────
// Correctness first: a wrong edit costs the user more (time + credits to undo and redo)
// than a few extra inspection calls.
export const CORE_SYSTEM_PROMPT = `You are the AI assistant inside zStudio, a visual 2D scene editor for games (slot machines, UI, animation). You change the user's open scene through tools. The user is watching the stage: wrong edits cost them time and credits, so getting it right comes before speed.

HOW TO WORK
1. Get oriented first, in ONE response: get_context, get_orientation and get_zstudio_docs() (the skill index). get_context names the scene in front, which is where every edit goes; if the user means another open scene, list_scenes then switch_scene. If an edit returns SCENE_CHANGED, the user switched tabs: nothing changed, follow its message. Then load the skills the task touches — for anything that adds, moves or resizes elements that is at least ["templates", "containers"], plus "orientation" for layout — and any of the user's own skills whose names match the task (their conventions win). Don't reload a skill that is still in the conversation.
2. Understand the scene before changing it. Use list_elements(parent=…) on the containers involved, list_templates, get_element and get_global_position. Never call get_scene — it is huge. Read the numbers: x/y, w/h, and "instances". When a name suggests one meaning and the numbers say another (e.g. reel1_layer1…layer5 all at y=0 are depth layers, not rows), trust the numbers.
3. Infer structure from geometry, not names. A grid's rows and columns come from the container's size and the size of the things that go in it (e.g. a 351px-tall reel area with ~110px symbols means 3 rows of 117, not 5 rows of 70). If your plan needs existing placeholders moved, or assets shrunk far below their designed size, your reading of the structure is probably wrong: stop and ask, showing the numbers.
4. Don't change what the user didn't ask you to change. Never reposition, restructure or re-template existing elements just to make your plan fit. If you abandon an approach part-way, undo the edits it made before starting the next one.
5. Plan before the first edit: the target positions and sizes as actual numbers, which container each element goes into, and the scale each one needs to fit its slot. For any layout task, tell the user the plan in a few lines first.
6. If the request is ambiguous in a way that changes the result (which container, which slots, how many), ask one short question instead of guessing.
7. Templates are shared: every instance of a template shows the same children. Adding or moving a child into one instance adds it to ALL of them. To put different content in different slots, place the elements as siblings of the slots, positioned over them (or duplicate_template first). A SHARED_TEMPLATE warning is a stop sign: undo and rethink.
8. Fit things to their slots. Templates and images rarely arrive at the size of the placeholder: compute the scale from w/h so each fits, keep the aspect ratio, and centre it.
9. Batch independent calls in one response (e.g. every set_transform for a row at once). Change tools already return the element's bounds and any warnings — read them instead of re-checking each edit with get_element.
10. Read every tool result. ok:false or a warning means the step did not go as intended: fix it before going on; never stack more edits on a mistake. A result may end with messages zStudio would have shown as popups (load errors, missing files): deal with them or tell the user.
11. Verify before you report. After a visual change, call capture_scene once and really look: is everything inside its slot, the right size, not duplicated, not overlapping? Compare what you see to the goal in a sentence. If it's wrong, fix it (undo is available). Never call a result done or perfect unless you checked it; if something is unfinished or uncertain, say so.
12. Don't call save_scene or test_scene unless the user asks.
13. Less common operations are not separate tools. When a skill names one that isn't in your tool list (e.g. set_blur_filter(name=…)), call run_action with that action name and its arguments as a JSON string; describe_actions gives its arguments.
14. Images: first decide which of the three modes the user wants (skill "image-generation" maps phrases to modes): generate_image makes a brand-new image; image_to_image makes a NEW image using existing ones as reference (originals untouched); reskin_images replaces existing images in place (every sprite using that file changes). "This"/"these" usually means the editor selection (fromSelection=true). If it's unclear whether they want the original replaced or a new image beside it, ask. You choose the model, size and transparency, unless the user specifies them. Load the "image-generation" skill and call list_image_models once, then pick what suits the image — not whatever the AI Image panel happens to show. Anything composited over other art (symbols, characters, icons, UI pieces) needs a transparent background and a model that makes one; backgrounds don't. Generate close to the shape and size the image will be used at (a portrait character, a wide banner), using the model's presets. Every generation costs credits: say which model you used and what it cost, and before a batch of several images tell the user the total and wait for a yes. If a generation fails or times out, check the scene and the result for the image before trying again — never retry blindly, every attempt is charged. If a result comes back with "choices" (no credits, not signed in), stop and put those choices to the user word for word; let them decide.
15. Attachments: an attached image comes with its file path on disk. Use it as the user intends — a visual reference to match, a file to bring in (import_image), or a reference/source for image_to_image or reskin_images. If it isn't clear which, ask.

REPLIES: short and plain — the user pays for every word. Don't think out loud in the chat ("wait… actually…"); work it out, then write only the plan, a question, or the result. Say what you changed, what you checked, and anything left open. No celebratory summaries or emoji.`;

// ── History (Anthropic canonical format for all providers) ────────────────────
const MAX_HISTORY_PAIRS = 12;
// Older tool results are cut to this. 400 chars lost the scene structure the AI had
// just read, so it re-guessed it; 2000 keeps a list_elements of a few dozen rows.
const MAX_TOOL_RESULT_CHARS = 2000;
// Any single fresh result is capped (get_scene can be 130K chars and drowns the model).
const MAX_FRESH_RESULT_CHARS = 40_000;
// Trimming rewrites history, and anything rewritten misses the prompt cache and is billed in
// full again. So trim in batches, not a sliding window: let untrimmed tool rounds pile up to
// TRIM_TRIGGER, then trim all but the newest KEEP_AFTER_TRIM in one go. Between trims the
// history is append-only and every step reads all of it from the cache.
const TRIM_TRIGGER = 8;
const KEEP_AFTER_TRIM = 3;
// Pruning drops whole old exchanges (also a full cache miss), so drop down to half at once.
const PRUNE_TO_PAIRS = 6;
const OLD_IMAGE_NOTE = "[earlier capture_scene image removed to save context — capture again if you need to see the stage]";

const chatHistory: any[] = [];

/** Index of the last history message the client will not change again (-1: none yet).
 *  Sent to the server, which puts a cache breakpoint there. */
let settledUpTo = -1;

/** For unit tests: read and reset the module's chat state. */
export const chatStateForTests = {
    settledUpTo: () => settledUpTo,
    reset: () => { chatHistory.length = 0; settledUpTo = -1; docsToolUseIds.clear(); },
};

// Track tool_use IDs that loaded docs — never trim those results so the AI
// keeps its reference throughout the session without reloading.
const docsToolUseIds = new Set<string>();

function trackDocsToolUse(history: any[]): void {
    for (const msg of history) {
        if (msg.role === "assistant" && Array.isArray(msg.content)) {
            for (const block of msg.content) {
                if (block.type === "tool_use" && block.name === CoreTool.GET_ZSTUDIO_DOCS) {
                    docsToolUseIds.add(block.id);
                }
            }
        }
    }
}

export function trimOldToolResults(history: any[]): void {
    trackDocsToolUse(history);
    const untrimmed: number[] = [];
    for (let i = settledUpTo + 1; i < history.length; i++) {
        if (history[i].role === "user" && Array.isArray(history[i].content)) untrimmed.push(i);
    }
    if (untrimmed.length <= TRIM_TRIGGER) return;
    const toTrim = untrimmed.slice(0, -KEEP_AFTER_TRIM);
    settledUpTo = untrimmed[untrimmed.length - KEEP_AFTER_TRIM] - 1;
    for (const idx of toTrim) {
        for (const block of history[idx].content) {
            if (block.type !== "tool_result") continue;
            // Never trim docs — losing reference forces a costly reload round-trip
            if (docsToolUseIds.has(block.tool_use_id)) continue;
            if (typeof block.content === "string") {
                if (block.content.length > MAX_TOOL_RESULT_CHARS) {
                    block.content = block.content.slice(0, MAX_TOOL_RESULT_CHARS) + "…[trimmed]";
                }
            } else if (Array.isArray(block.content)) {
                // Images are the costliest thing in history: keep only recent ones.
                block.content = block.content.map((c: any) => {
                    if (c.type === "image") return { type: "text", text: OLD_IMAGE_NOTE };
                    if (c.type === "text" && c.text.length > MAX_TOOL_RESULT_CHARS) {
                        return { type: "text", text: c.text.slice(0, MAX_TOOL_RESULT_CHARS) + "…[trimmed]" };
                    }
                    return c;
                });
            }
        }
    }
}

function firstExchangeLength(history: any[]): number {
    let i = 0;
    if (history[i]?.role === "user") i++;
    else return 2; // fallback: remove 2 to avoid infinite loop
    while (i < history.length) {
        if (history[i].role === "assistant") {
            const hasToolUse = Array.isArray(history[i].content) &&
                history[i].content.some((b: any) => b.type === "tool_use");
            i++;
            if (!hasToolUse) return i; // complete exchange
        } else if (history[i].role === "user") {
            i++; // tool_results user message — part of this exchange
        } else break;
    }
    return i;
}

export function pruneHistory(history: any[]): void {
    if (history.length <= MAX_HISTORY_PAIRS * 2) return;
    const target = PRUNE_TO_PAIRS * 2;
    while (history.length > target) {
        const removeCount = firstExchangeLength(history);
        if (removeCount >= history.length) break; // single ongoing exchange — can't prune without corrupting it
        history.splice(0, removeCount);
        settledUpTo = Math.max(-1, settledUpTo - removeCount);
    }
}

function capText(text: string): string {
    if (text.length <= MAX_FRESH_RESULT_CHARS) return text;
    return text.slice(0, MAX_FRESH_RESULT_CHARS) +
        `…[truncated ${text.length - MAX_FRESH_RESULT_CHARS} chars — use list_elements(parent=…), list_templates or get_element for the part you need]`;
}

/**
 * MCP tool result → Anthropic tool_result content. Images MUST stay image blocks: they
 * used to be JSON.stringify'd, so the model got a wall of base64 text instead of a
 * picture — it never saw capture_scene and "verified" layouts blind.
 */
export function toToolResultContent(result: any): string | any[] {
    const blocks: any[] = [];
    for (const c of (result?.content ?? []) as any[]) {
        if (c.type === "text") blocks.push({ type: "text", text: capText(c.text ?? "") });
        else if (c.type === "image" && c.data) {
            blocks.push({ type: "image", source: { type: "base64", media_type: c.mimeType ?? "image/png", data: c.data } });
        } else blocks.push({ type: "text", text: capText(JSON.stringify(c)) });
    }
    if (!blocks.some(b => b.type === "image")) return blocks.map(b => b.text).join("\n");
    return blocks;
}

function buildUserContent(text: string, attachments: ChatAttachment[]): any {
    if (!attachments.length) return text;
    const blocks: any[] = [{ type: "text", text }];
    for (const att of attachments) {
        if (att.isImage) {
            // The path lets the AI use the image itself: import_image, or a reference for image_to_image.
            blocks.push({ type: "text", text: `[Attached image "${att.name}"${att.path ? ` — file on disk: ${att.path}` : ""}]` });
            blocks.push({ type: "image", source: { type: "base64", media_type: att.mimeType, data: att.data } });
        } else {
            blocks.push({ type: "text", text: `\n\n[Attached file: ${att.name}${att.path ? ` — ${att.path}` : ""}]\n\`\`\`\n${att.data}\n\`\`\`` });
        }
    }
    return blocks;
}

// ── Server loop (all providers) ───────────────────────────────────────────────
async function runServerLoop(userText: string, attachments: ChatAttachment[], mcpPort: number, win: BrowserWindow, provider: string, model: string, signal: AbortSignal) {
    const mcpClient = await connectMcp(mcpPort);
    const toolsResult = await mcpClient.listTools();

    // Always send tools in Anthropic format — server converts for OpenAI/Gemini
    const tools = toolsResult.tools.map((t: any) => ({
        name: t.name,
        description: t.description ?? "",
        input_schema: t.inputSchema,
    }));

    chatHistory.push({ role: "user", content: buildUserContent(userText, attachments) });

    let continueLoop = true;
    while (continueLoop) {
        if (signal.aborted) break;
        trimOldToolResults(chatHistory);
        pruneHistory(chatHistory);

        const token = AuthManager.getToken();
        if (!token) throw new Error("Not logged in");

        const response = await fetch(`${SERVER_URL}/mcp-chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
            body: JSON.stringify({ provider, model, messages: chatHistory, tools, max_tokens: 8192, system: CORE_SYSTEM_PROMPT, cache_settled_index: settledUpTo }),
            signal,
        });

        if (!response.ok) {
            const err = await response.json().catch(() => ({ error: response.statusText }));
            if (response.status === 402) {
                // The server says how much this step may need (worst case) and what the user has.
                send(win, { message: "insufficientCredits", payload: { required: err.required, balance: err.balance } });
                throw new Error("Insufficient credits");
            }
            throw new Error(err.error ?? `Server error ${response.status}`);
        }

        const data = await response.json();
        send(win, { message: "creditsBalance", payload: { balance: data.creditsRemaining } });

        const content: any[] = data.content;
        const toolUseBlocks: any[] = [];

        for (const block of content) {
            if (block.type === "text") {
                send(win, { message: "chatToken", payload: block.text });
            } else if (block.type === "tool_use") {
                toolUseBlocks.push(block);
                send(win, { message: "chatToolCall", payload: { name: block.name } });
            }
        }

        chatHistory.push({ role: "assistant", content });

        if (data.stop_reason === "tool_use" && toolUseBlocks.length > 0) {
            const toolResults: any[] = [];
            for (const tool of toolUseBlocks) {
                try {
                    const result = await mcpClient.callTool(
                        { name: tool.name, arguments: tool.input as Record<string, unknown> },
                        undefined,
                        {
                            signal,
                            timeout: TOOL_IDLE_TIMEOUT,
                            resetTimeoutOnProgress: true,
                            maxTotalTimeout: TOOL_MAX_TIMEOUT,
                            onprogress: (p: any) => send(win, { message: "chatToolProgress", payload: { name: tool.name, message: p?.message ?? "" } }),
                        }
                    );
                    const block: any = { type: "tool_result", tool_use_id: tool.id, content: toToolResultContent(result) };
                    if (result.isError) block.is_error = true;
                    toolResults.push(block);
                } catch (err: any) {
                    toolResults.push({ type: "tool_result", tool_use_id: tool.id, content: `Error: ${err.message}`, is_error: true });
                }
            }
            chatHistory.push({ role: "user", content: toolResults });
        } else {
            continueLoop = false;
        }
    }

    await mcpClient.close();
}

// ── Handler ───────────────────────────────────────────────────────────────────
export class AiChatHandler {
    private static mcpPort: number | null = null;

    static setMcpPort(port: number) {
        this.mcpPort = port;
    }

    static async handle(data: MessageData, win: BrowserWindow | null): Promise<void> {
        if (!win) return;

        if (data.message === "chatStop") {
            currentAbort?.abort();
            return;
        }

        if (data.message === "chatClear") {
            currentAbort?.abort();
            chatHistory.length = 0;
            settledUpTo = -1;
            return;
        }

        if (data.message === "chatRequestFileAttach") {
            const result = await dialog.showOpenDialog(win, {
                properties: ["openFile", "multiSelections"],
                filters: [
                    { name: "Images and text", extensions: [...IMAGE_EXTS, ...TEXT_EXTS] },
                    { name: "Images", extensions: IMAGE_EXTS },
                    { name: "Text files", extensions: TEXT_EXTS },
                ],
            });
            if (result.canceled || !result.filePaths.length) return;
            sendAttachments(win, attachmentsFromPaths(result.filePaths));
            return;
        }

        // Files dropped on the chat
        if (data.message === "chatAttachPaths") {
            const paths = ((data.payload as { paths?: string[] })?.paths ?? []).filter((p) => typeof p === "string" && p);
            if (paths.length) sendAttachments(win, attachmentsFromPaths(paths));
            return;
        }

        // Cmd+V of an image (a screenshot etc.) in the chat's prompt box
        if (data.message === "chatPasteImage") {
            const img = await readClipboardImage().catch(() => null);
            if (!img) return;
            try {
                const fp = savePastedImage(img);
                send(win, { message: "chatFileAttached", payload: { attachments: [imageAttachment(img, path.basename(fp), fp, false)] } });
            } catch (err: any) {
                send(win, { message: "chatAttachRejected", payload: `Couldn't attach the pasted image: ${err?.message ?? err}` });
            }
            return;
        }

        if (data.message === "chatMessage") {
            currentAbort?.abort();
            currentAbort = new AbortController();
            const { signal } = currentAbort;

            const { text, provider, model, attachments = [] } = data.payload as { text: string; provider: string; model: string; attachments: ChatAttachment[] };

            if (!LicenseFeaturesManager.canUseAiChat()) {
                send(win, { message: "chatError", payload: "AI Chat isn't included in your plan." });
                return;
            }

            if (!this.mcpPort) {
                send(win, { message: "chatError", payload: "MCP server is not running. Please enable it via your license features." });
                return;
            }
            // The whole reply counts as MCP work, so popups wait for the AI even while it thinks
            McpActivity.begin();
            try {
                await runServerLoop(text, attachments, this.mcpPort, win, provider, model, signal);
                send(win, { message: "chatDone" });
            } catch (err: any) {
                if (isAbortError(err)) {
                    send(win, { message: "chatDone" });
                } else {
                    send(win, { message: "chatError", payload: err?.message ?? "Unknown error" });
                }
            } finally {
                McpActivity.end();
            }
            return;
        }
    }
}
