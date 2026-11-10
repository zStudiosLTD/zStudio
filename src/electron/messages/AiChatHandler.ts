import { LicenseFeaturesManager } from "../LicenseFeaturesManager";
import { BrowserWindow, dialog, nativeImage } from "electron";
import * as path from "path";
import { MessageData } from "../PostMessageTypes";
import { AuthManager, SERVER_URL } from "../auth/AuthManager";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

export interface ChatAttachment {
    name: string;
    mimeType: string;
    data: string;   // base64 for images, raw text for text files
    isImage: boolean;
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
const CORE_SYSTEM_PROMPT = `You are an AI assistant controlling zStudio, a visual scene editor.

SPEED RULES — follow these exactly or sessions will be very slow:
1. Batch tool calls: always return as many tool_use blocks as possible in one response. Never call one tool, wait, then call the next when both could go in the same response.
2. Startup: call get_context AND get_orientation together in your very first response — one response, two tools.
3. Positioning: call set_transform for ALL elements in one response batch. Do not set one, verify, then set the next.
4. No routine verification: do NOT call get_element after every set_transform. Only verify after wrap_elements or when the user reports something is wrong.
5. Docs: call get_zstudio_docs() once for the skill index, then load only the 1-3 skills the current step needs (e.g. skills: ["orientation", "containers"]). If the index lists the user's own skills that match the task, load and follow them first. Don't reload a skill that is still in the conversation.
6. get_orientation: called once at startup. Do not call it again before each set_transform.
7. get_context: only call when you genuinely don't know which container you're in.
8. Actions: less common operations are not separate tools. When a skill names one that isn't in your tool list (e.g. set_blur_filter(name=…)), call run_action with that action name and its arguments as a JSON string; describe_actions gives its arguments.`;

// ── History (Anthropic canonical format for all providers) ────────────────────
const MAX_HISTORY_PAIRS = 12;
const MAX_TOOL_RESULT_CHARS = 400;
const KEEP_RECENT_TOOL_TURNS = 3;

const chatHistory: any[] = [];

// Track tool_use IDs that loaded docs — never trim those results so the AI
// keeps its reference throughout the session without reloading.
const docsToolUseIds = new Set<string>();

function trackDocsToolUse(history: any[]): void {
    for (const msg of history) {
        if (msg.role === "assistant" && Array.isArray(msg.content)) {
            for (const block of msg.content) {
                if (block.type === "tool_use" && block.name === "get_zstudio_docs") {
                    docsToolUseIds.add(block.id);
                }
            }
        }
    }
}

function trimOldToolResults(history: any[]): void {
    trackDocsToolUse(history);
    const toolResultIdxs: number[] = [];
    for (let i = 0; i < history.length; i++) {
        if (history[i].role === "user" && Array.isArray(history[i].content)) toolResultIdxs.push(i);
    }
    for (const idx of toolResultIdxs.slice(0, -KEEP_RECENT_TOOL_TURNS)) {
        for (const block of history[idx].content) {
            if (typeof block.content === "string" && block.content.length > MAX_TOOL_RESULT_CHARS) {
                // Never trim docs — losing reference forces a costly reload round-trip
                if (docsToolUseIds.has(block.tool_use_id)) continue;
                block.content = block.content.slice(0, MAX_TOOL_RESULT_CHARS) + "…[trimmed]";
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

function pruneHistory(history: any[]): void {
    const max = MAX_HISTORY_PAIRS * 2;
    while (history.length > max) {
        const removeCount = firstExchangeLength(history);
        if (removeCount >= history.length) break; // single ongoing exchange — can't prune without corrupting it
        history.splice(0, removeCount);
    }
}

function buildUserContent(text: string, attachments: ChatAttachment[]): any {
    if (!attachments.length) return text;
    const blocks: any[] = [{ type: "text", text }];
    for (const att of attachments) {
        if (att.isImage) {
            blocks.push({ type: "image", source: { type: "base64", media_type: att.mimeType, data: att.data } });
        } else {
            blocks.push({ type: "text", text: `\n\n[Attached file: ${att.name}]\n\`\`\`\n${att.data}\n\`\`\`` });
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
            body: JSON.stringify({ provider, model, messages: chatHistory, tools, max_tokens: 8192, system: CORE_SYSTEM_PROMPT }),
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
                    const result = await mcpClient.callTool({ name: tool.name, arguments: tool.input as Record<string, unknown> });
                    const text = (result.content as any[]).map((c: any) => c.type === "text" ? c.text : JSON.stringify(c)).join("\n");
                    toolResults.push({ type: "tool_result", tool_use_id: tool.id, content: text });
                } catch (err: any) {
                    toolResults.push({ type: "tool_result", tool_use_id: tool.id, content: `Error: ${err.message}` });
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
            return;
        }

        if (data.message === "chatRequestFileAttach") {
            const result = await dialog.showOpenDialog(win, {
                properties: ["openFile", "multiSelections"],
                filters: [
                    { name: "Images", extensions: ["png", "jpg", "jpeg", "gif", "webp"] },
                ],
            });
            if (result.canceled || !result.filePaths.length) return;

            const MAX_IMAGE_DIM = 1024;

            const attachments: ChatAttachment[] = await Promise.all(result.filePaths.map(async (fp) => {
                const ext = path.extname(fp).toLowerCase().slice(1);
                const name = path.basename(fp);

                const img = nativeImage.createFromPath(fp);
                const { width, height } = img.getSize();
                const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(width, height, 1));
                const sized = scale < 1
                    ? img.resize({ width: Math.round(width * scale), height: Math.round(height * scale) })
                    : img;
                const isJpeg = ext === "jpg" || ext === "jpeg";
                const buf = isJpeg ? sized.toJPEG(85) : sized.toPNG();
                const mimeType = isJpeg ? "image/jpeg" : "image/png";
                return { name, mimeType, data: buf.toString("base64"), isImage: true };
            }));

            send(win, { message: "chatFileAttached", payload: { attachments } });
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
            try {
                await runServerLoop(text, attachments, this.mcpPort, win, provider, model, signal);
                send(win, { message: "chatDone" });
            } catch (err: any) {
                if (isAbortError(err)) {
                    send(win, { message: "chatDone" });
                } else {
                    send(win, { message: "chatError", payload: err?.message ?? "Unknown error" });
                }
            }
            return;
        }
    }
}
