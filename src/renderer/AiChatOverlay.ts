import { PanelsManager } from "./PanelsManager";
import { pathOf } from "./utils/FilePaths";
import { MessageData } from "../electron/PostMessageTypes";
import { Model } from "./Model";

const WIDTH = 360;

type ChatMenuModel = { value: string; label: string; provider: string };

// The server decides which chat models are offered (/mcp-chat/models), so changing models
// needs no app release. This list is only used until prices load, or if the server is
// unreachable or too old to send a menu.
const FALLBACK_MODELS: ChatMenuModel[] = [
    { label: "Haiku (fast · simple edits)", value: "claude-haiku-5-5", provider: "claude" },
    { label: "Sonnet (balanced)",           value: "claude-sonnet-5-5", provider: "claude" },
    { label: "Opus (powerful)",             value: "claude-opus-5-5", provider: "claude" },
];
// Sonnet by default: Haiku is fine for one-step edits but gets multi-step layout wrong
// (misreads structure, edits shared templates) and ends up costing more in redo.
const FALLBACK_DEFAULT_MODEL = "claude-sonnet-5-5";
const MODEL_STORAGE_KEY = "zstudio.aiChat.model";

function offeredModels(): ChatMenuModel[] {
    const fromServer = Model.getInstance().aiPrices?.chatModels;
    return fromServer && fromServer.length ? fromServer : FALLBACK_MODELS;
}

function defaultModel(): string {
    const models = offeredModels();
    const serverDefault = Model.getInstance().aiPrices?.chatDefaultModelId;
    for (const id of [serverDefault, FALLBACK_DEFAULT_MODEL]) {
        if (id && models.some(m => m.value === id)) return id;
    }
    return models[0].value;
}

/** The user's last pick; checked against the offered models when the menu is built. */
function loadSavedModel(): string {
    try {
        const saved = localStorage.getItem(MODEL_STORAGE_KEY);
        if (saved) return saved;
    } catch { /* storage unavailable */ }
    return FALLBACK_DEFAULT_MODEL;
}

export class AiChatOverlay {
    private static instance: AiChatOverlay | null = null;

    private el: HTMLDivElement;
    private messagesEl: HTMLDivElement;
    private promptEl: HTMLTextAreaElement;
    private sendBtn: HTMLButtonElement;
    private modelSelect: HTMLSelectElement;
    private progressBar: HTMLDivElement;
    private statusLine: HTMLDivElement;
    private stopBtn: HTMLButtonElement;
    private attachmentsEl: HTMLDivElement;
    private creditsEl: HTMLSpanElement;
    private lockedEl: HTMLDivElement;
    private thinking = false;
    private model = loadSavedModel();
    private visible = false;
    // True after a click inside the chat, until a click elsewhere — the chat's message
    // list isn't focusable, so this is how Cmd+A knows the user is "in" the chat.
    private chatActive = false;
    private attachments: Array<{ name: string; mimeType: string; data: string; isImage: boolean; path?: string }> = [];

    static getInstance(): AiChatOverlay {
        if (!this.instance) this.instance = new AiChatOverlay();
        return this.instance;
    }

    private constructor() {
        this.injectStyles();
        this.el = this.buildDOM();
        document.body.appendChild(this.el);

        // cache refs
        this.messagesEl    = this.el.querySelector("#aic-messages")!;
        this.promptEl      = this.el.querySelector("#aic-prompt")!;
        this.sendBtn       = this.el.querySelector("#aic-send")!;
        this.progressBar   = this.el.querySelector("#aic-progress")!;
        this.statusLine    = this.el.querySelector("#aic-status")!;
        this.stopBtn       = this.el.querySelector("#aic-stop")!;
        this.modelSelect   = this.el.querySelector("#aic-model")!;
        this.attachmentsEl = this.el.querySelector("#aic-attachments")!;
        this.creditsEl     = this.el.querySelector("#aic-credits")!;
        this.lockedEl      = this.el.querySelector("#aic-locked")!;

        this.wireEvents();
    }

    // ── Public API ────────────────────────────────────────────────────────────

    /** Cmd+A while the user is working in the chat: select its text, not the scene's elements. */
    static tryHandleSelectAll(): boolean {
        return this.instance?.handleSelectAll() ?? false;
    }

    private handleSelectAll(): boolean {
        if (!this.visible) return false;
        const active = document.activeElement as HTMLElement | null;
        const focusInside = !!active && this.el.contains(active);
        if (!focusInside && !this.chatActive) return false;
        if (active instanceof HTMLTextAreaElement || active instanceof HTMLInputElement) {
            active.select();
            return true;
        }
        const range = document.createRange();
        range.selectNodeContents(this.messagesEl);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
        return true;
    }

    show() {
        const model = Model.getInstance();
        if (!model.loggedIn) return;
        this.visible = true;
        this.el.classList.add("aic-open");
        const hasAccess = PanelsManager.canUseAiChat(model.licenseFeatures);
        this.lockedEl.style.display = hasAccess ? "none" : "flex";
        if (hasAccess) {
            model.electron?.fromBrowser({ message: "getCreditsBalance" } as MessageData);
        }
    }

    hide() {
        this.chatActive = false;
        this.visible = false;
        this.el.classList.remove("aic-open");
    }

    toggle() {
        this.visible ? this.hide() : this.show();
    }

    appendToken(token: string) {
        this._ensureAssistantBubble().textContent += token;
        this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
    }

    appendToolCall(name: string) {
        const div = document.createElement("div");
        div.className = "aic-msg aic-tool";
        div.textContent = `⚙ ${name}`;
        this.messagesEl.appendChild(div);
        this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
        this.statusLine.textContent = `Running: ${name}`;
    }

    /** Heartbeat from a long tool (e.g. "Generating image… 40%"): show it in the status line. */
    onToolProgress(name: string, message: string) {
        this.statusLine.textContent = message ? `${name}: ${message}` : `Running: ${name}`;
    }

    onDone() {
        this.thinking = false;
        this._setSendState(false);
        this.statusLine.textContent = "";
    }

    onError(msg: string) {
        this.thinking = false;
        this._setSendState(false);
        this.statusLine.textContent = "";
        const div = document.createElement("div");
        div.className = "aic-msg aic-error";
        div.textContent = `⚠ ${msg}`;
        this.messagesEl.appendChild(div);
        this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
    }

    updateCredits(balance: number) {
        this.creditsEl.textContent = `${balance} credits`;
    }

    onInsufficientCredits(info?: { required?: number; balance?: number }) {
        this._setSendState(false);
        this.statusLine.textContent = "";
        const div = document.createElement("div");
        div.className = "aic-msg aic-error aic-insufficient";
        // Before each step the server reserves enough for the worst case, so a user with a few
        // credits left can be refused even though a typical step costs less.
        const msg = typeof info?.required === "number" && typeof info?.balance === "number" && info.balance > 0
            ? `Not enough credits for this step: it can use up to ${info.required} and you have ${info.balance}. Try a lighter model or a new chat.`
            : "Out of credits.";
        div.innerHTML = `⚠ ${msg} <button class="aic-btn-buy">Buy Credits</button>`;
        div.querySelector(".aic-btn-buy")!.addEventListener("click", () => {
            Model.getInstance().electron?.fromBrowser({ message: "buyCredits" } as MessageData);
        });
        this.messagesEl.appendChild(div);
        this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
    }

    // ── Private helpers ───────────────────────────────────────────────────────

    private _ensureAssistantBubble(): HTMLDivElement {
        const last = this.messagesEl.lastElementChild as HTMLDivElement | null;
        if (last && last.classList.contains("aic-assistant")) return last;
        const div = document.createElement("div");
        div.className = "aic-msg aic-assistant";
        this.messagesEl.appendChild(div);
        return div;
    }

    private _setSendState(busy: boolean) {
        this.thinking = busy;
        this.sendBtn.textContent = busy ? "Thinking…" : "Send";
        this.sendBtn.disabled = busy;
        this.stopBtn.style.display = busy ? "inline-block" : "none";
        this.progressBar.classList.toggle("aic-progress-active", busy);
    }

    private _initModelOptions() {
        const step = Model.getInstance().aiPrices?.chatStep ?? {};
        const models = offeredModels();
        // A saved pick the server no longer offers (retired model): use the current default.
        if (!models.some(m => m.value === this.model)) this.model = defaultModel();
        this.modelSelect.innerHTML = models.map(m => {
            const credits = step[m.value];
            const label = typeof credits === "number" ? `${m.label} · ~${credits} credits/step` : m.label;
            return `<option value="${m.value}"${m.value === this.model ? " selected" : ""}>${label}</option>`;
        }).join("");
    }

    /** Re-label the model list once live prices arrive from the server. */
    updatePrices() {
        this._initModelOptions();
    }

    private wireEvents() {
        // track whether the user is working in the chat (for Cmd+A)
        this.el.addEventListener("mousedown", () => { this.chatActive = true; }, true);
        window.addEventListener("mousedown", (e) => {
            if (!this.el.contains(e.target as Node)) this.chatActive = false;
        }, true);

        // close button
        this.el.querySelector("#aic-close")!.addEventListener("click", () => this.hide());

        // upgrade button inside locked overlay
        this.lockedEl.querySelector(".aic-locked-upgrade")!.addEventListener("click", () => {
            Model.getInstance().electron?.fromBrowser({ message: "open_site", payload: "https://zstudiosltd.com/pricing" } as MessageData);
        });

        // new chat button — clears server-side history and wipes the message display
        this.el.querySelector("#aic-new-chat")!.addEventListener("click", () => {
            Model.getInstance().electron?.fromBrowser({ message: "chatClear" } as MessageData);
            this.messagesEl.innerHTML = "";
            this._setSendState(false);
            this.statusLine.textContent = "";
        });

        // stop button
        this.stopBtn.addEventListener("click", () => {
            Model.getInstance().electron?.fromBrowser({ message: "chatStop" } as MessageData);
        });

        // populate model dropdown on init
        this._initModelOptions();

        // model change
        this.modelSelect.addEventListener("change", () => {
            this.model = this.modelSelect.value;
            try { localStorage.setItem(MODEL_STORAGE_KEY, this.model); } catch { /* storage unavailable */ }
        });

        // examples popup
        const examplesBtn = this.el.querySelector("#aic-examples")!;
        const examplesPopup = this.el.querySelector("#aic-examples-popup") as HTMLElement;
        examplesBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            examplesPopup.style.display = examplesPopup.style.display === "none" ? "block" : "none";
        });
        examplesPopup.querySelectorAll("li").forEach((li) => {
            li.addEventListener("click", () => {
                this.promptEl.value = li.textContent ?? "";
                this.promptEl.focus();
                examplesPopup.style.display = "none";
            });
        });
        this.el.addEventListener("click", () => {
            examplesPopup.style.display = "none";
        });
        examplesPopup.addEventListener("click", (e) => e.stopPropagation());

        // attach button
        this.el.querySelector("#aic-attach")!.addEventListener("click", () => {
            Model.getInstance().electron?.fromBrowser({ message: "chatRequestFileAttach" } as MessageData);
        });

        // Drop files on the chat to attach them. Stop the event here so the app's own
        // window-level drop handler doesn't also import them into the scene.
        this.el.addEventListener("dragover", (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.el.classList.add("aic-drop-target");
        });
        this.el.addEventListener("dragleave", (e) => {
            if (!this.el.contains(e.relatedTarget as Node)) this.el.classList.remove("aic-drop-target");
        });
        this.el.addEventListener("drop", (e) => {
            e.preventDefault();
            e.stopPropagation();
            this.el.classList.remove("aic-drop-target");
            const paths = Array.from(e.dataTransfer?.files ?? []).map((f) => pathOf(f)).filter(Boolean);
            if (paths.length) Model.getInstance().electron?.fromBrowser({ message: "chatAttachPaths", payload: { paths } } as MessageData);
        });

        // Paste: a copied file (Finder) is attached like a dropped one; a copied image (a
        // screenshot) is saved and attached; plain text pastes as usual.
        this.promptEl.addEventListener("paste", (e) => {
            const cd = e.clipboardData;
            if (!cd) return;
            const paths = Array.from(cd.files ?? []).map((f) => pathOf(f)).filter(Boolean);
            if (paths.length) {
                e.preventDefault();
                Model.getInstance().electron?.fromBrowser({ message: "chatAttachPaths", payload: { paths } } as MessageData);
                return;
            }
            if (Array.from(cd.items ?? []).some((it) => it.kind === "file" && it.type.startsWith("image/"))) {
                e.preventDefault();
                Model.getInstance().electron?.fromBrowser({ message: "chatPasteImage" } as MessageData);
            }
        });

        // send message — button
        this.sendBtn.addEventListener("click", () => this._send());

        // Enter = send, Shift+Enter = newline. stopPropagation blocks the app's
        // keydown listeners (InputHandler) from seeing Enter and triggering
        // canvas actions (e.g. timeline play) while the textarea is focused.
        this.promptEl.addEventListener("keydown", (e) => {
            e.stopPropagation();
            if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                this._send();
            }
        });

        // Mark input as focused so isInputFocused() guards in the app fire
        this.promptEl.addEventListener("focus", () => { Model.getInstance().setInputFocused("AiChat", true); });
        this.promptEl.addEventListener("blur",  () => { Model.getInstance().setInputFocused("AiChat", false); });

        // stop canvas wheel zoom when hovering the overlay
        this.el.addEventListener("wheel", (e) => e.stopPropagation());
        this.el.addEventListener("mousedown", (e) => e.stopPropagation());
    }

    /** Files that couldn't be attached: say so in the status line, without touching the conversation. */
    onAttachRejected(msg: string) {
        this.statusLine.textContent = msg;
        setTimeout(() => { if (this.statusLine.textContent === msg) this.statusLine.textContent = ""; }, 6000);
    }

    onFileAttached(attachments: Array<{ name: string; mimeType: string; data: string; isImage: boolean; path?: string }>) {
        this.attachments.push(...attachments);
        this._renderAttachments();
    }

    private _renderAttachments() {
        this.attachmentsEl.innerHTML = "";
        for (let i = 0; i < this.attachments.length; i++) {
            const att = this.attachments[i];
            const chip = document.createElement("div");
            chip.className = "aic-attachment-chip";
            if (att.isImage) {
                const img = document.createElement("img");
                img.className = "aic-attachment-img";
                img.src = `data:${att.mimeType};base64,${att.data}`;
                chip.appendChild(img);
            }
            const label = document.createElement("span");
            label.textContent = att.name;
            if (att.path) label.title = att.path;
            chip.appendChild(label);
            const removeBtn = document.createElement("button");
            removeBtn.className = "aic-attachment-remove";
            removeBtn.textContent = "✕";
            removeBtn.addEventListener("click", () => {
                this.attachments.splice(i, 1);
                this._renderAttachments();
            });
            chip.appendChild(removeBtn);
            this.attachmentsEl.appendChild(chip);
        }
        this.attachmentsEl.style.display = this.attachments.length ? "flex" : "none";
    }

    private _send() {
        const text = this.promptEl.value.trim();
        if (!text || this.thinking) return;

        const userDiv = document.createElement("div");
        userDiv.className = "aic-msg aic-user";
        userDiv.textContent = text;
        this.messagesEl.appendChild(userDiv);
        this.messagesEl.scrollTop = this.messagesEl.scrollHeight;

        this.promptEl.value = "";
        this._setSendState(true);

        const attachments = [...this.attachments];
        this.attachments = [];
        this._renderAttachments();

        Model.getInstance().electron!.fromBrowser({ message: "chatMessage", payload: { text, provider: offeredModels().find(m => m.value === this.model)?.provider ?? "claude", model: this.model, attachments } } as MessageData);
    }

    // ── DOM construction ──────────────────────────────────────────────────────

    private buildDOM(): HTMLDivElement {
        const el = document.createElement("div");
        el.id = "ai-chat-overlay";

        el.innerHTML = `
            <div id="aic-progress" class="aic-progress"><div class="aic-progress-bar"></div></div>
            <div class="aic-header">
                <span class="aic-title">AI Chat</span>
                <span id="aic-credits" class="aic-credits-badge" title="Same credits as AI image generation">—</span>
                <button id="aic-new-chat" class="aic-btn aic-btn-sm" title="Clear conversation history and start fresh">New Chat</button>
                <button id="aic-examples" class="aic-btn aic-btn-sm aic-btn-info" title="Example prompts">i</button>
                <button id="aic-close" class="aic-close-btn">✕</button>
            </div>
            <div id="aic-locked" class="aic-locked" style="display:none">
                <div class="aic-locked-icon">🔒</div>
                <div class="aic-locked-title">zStudio Cloud</div>
                <div class="aic-locked-body">AI Chat runs on zStudio Cloud and uses credits. Sign in and add credits to use it, or connect your own AI through the MCP server for free.</div>
                <button class="aic-btn aic-btn-primary aic-locked-upgrade">Get credits</button>
            </div>
            <div id="aic-examples-popup" class="aic-examples-popup" style="display:none">
                <div class="aic-examples-title">Example prompts <span class="aic-examples-hint">(click to use)</span></div>
                <ul class="aic-examples-list">
                    <li>Set instance names to all assets in the scene that currently have a random name.</li>
                    <li>Set template names to all assets in the Library.</li>
                    <li>Create a valid button using AI image generation in the style of a space pixel art game.</li>
                    <li>Position assets in the scene according to the attached reference image.</li>
                    <li>Build a scene according to the provided images in the attached folder.</li>
                </ul>
            </div>

            <div class="aic-section">
                <label class="aic-label">Model</label>
                <select id="aic-model" class="aic-select"></select>
            </div>

            <div id="aic-messages" class="aic-messages"></div>

            <div id="aic-status" class="aic-status"></div>

            <div class="aic-compose">
                <div id="aic-attachments" class="aic-attachments" style="display:none"></div>
                <textarea id="aic-prompt" class="aic-textarea" placeholder="Ask… (Enter to send, Shift+Enter for newline)"></textarea>
                <div class="aic-compose-row">
                    <button id="aic-attach" class="aic-btn aic-btn-sm" title="Attach file or image"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg></button>
                    <button id="aic-send" class="aic-btn aic-btn-primary">Send</button>
                    <button id="aic-stop" class="aic-btn aic-btn-stop" style="display:none">■ Stop</button>
                </div>
            </div>
        `;

        return el;
    }

    private injectStyles() {
        if (document.getElementById("aic-styles")) return;
        const style = document.createElement("style");
        style.id = "aic-styles";
        style.textContent = `
            @keyframes aic-slide {
                0%   { transform: translateX(-100%); }
                100% { transform: translateX(100%); }
            }
            .aic-progress {
                height: 2px;
                background: #111;
                overflow: hidden;
                flex-shrink: 0;
            }
            .aic-progress-bar {
                height: 100%;
                width: 40%;
                background: #3a7cda;
                transform: translateX(-100%);
            }
            .aic-progress-active .aic-progress-bar {
                animation: aic-slide 1.2s ease-in-out infinite;
            }
            .aic-status {
                min-height: 18px;
                padding: 2px 14px;
                font-size: 11px;
                color: #8d8;
                background: #181818;
                border-top: 1px solid #222;
                flex-shrink: 0;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
            }
            #ai-chat-overlay {
                position: fixed;
                top: 0;
                right: 0;
                width: ${WIDTH}px;
                height: 100vh;
                background: #1c1c1c;
                border-left: 1px solid #333;
                display: flex;
                flex-direction: column;
                z-index: 9999;
                transform: translateX(100%);
                transition: transform 0.25s cubic-bezier(0.4, 0, 0.2, 1);
                font-family: Arial, sans-serif;
                font-size: 13px;
                color: #ddd;
                box-sizing: border-box;
                pointer-events: none;
            }
            #ai-chat-overlay.aic-open {
                transform: translateX(0);
                pointer-events: all;
            }
            .aic-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                padding: 10px 14px;
                background: #252525;
                border-bottom: 1px solid #333;
                flex-shrink: 0;
            }
            .aic-title {
                font-size: 14px;
                font-weight: bold;
                color: #fff;
            }
            .aic-close-btn {
                background: none;
                border: none;
                color: #888;
                font-size: 16px;
                cursor: pointer;
                padding: 2px 6px;
                border-radius: 4px;
            }
            .aic-close-btn:hover { background: #3a3a3a; color: #fff; }

            .aic-section {
                padding: 8px 14px;
                display: flex;
                align-items: center;
                gap: 8px;
                flex-shrink: 0;
                border-bottom: 1px solid #2a2a2a;
            }
            .aic-label {
                color: #aaa;
                white-space: nowrap;
                font-size: 12px;
                min-width: 60px;
            }
            .aic-select {
                flex: 1;
                background: #2a2a2a;
                border: 1px solid #444;
                color: #ddd;
                padding: 4px 6px;
                border-radius: 4px;
                font-size: 12px;
            }
            .aic-input {
                flex: 1;
                background: #2a2a2a;
                border: 1px solid #444;
                color: #ddd;
                padding: 4px 6px;
                border-radius: 4px;
                font-size: 12px;
                min-width: 0;
            }
            .aic-btn {
                background: #3a3a3a;
                border: 1px solid #555;
                color: #ddd;
                padding: 5px 12px;
                border-radius: 4px;
                cursor: pointer;
                font-size: 12px;
                white-space: nowrap;
                flex-shrink: 0;
            }
            .aic-btn:hover { background: #4a4a4a; }
            .aic-btn:disabled { opacity: 0.5; cursor: default; }
            .aic-btn-sm { padding: 4px 10px; }
            .aic-btn-primary {
                background: #2a5caa;
                border-color: #3a7cda;
                color: #fff;
            }
            .aic-btn-primary:hover:not(:disabled) { background: #3a6cba; }

            .aic-messages {
                flex: 1;
                overflow-y: auto;
                padding: 10px 14px;
                display: flex;
                flex-direction: column;
                gap: 6px;
            }
            .aic-messages::-webkit-scrollbar { width: 4px; }
            .aic-messages::-webkit-scrollbar-track { background: #1c1c1c; }
            .aic-messages::-webkit-scrollbar-thumb { background: #444; border-radius: 2px; }

            .aic-msg {
                padding: 7px 10px;
                border-radius: 6px;
                line-height: 1.45;
                font-size: 12px;
                white-space: pre-wrap;
                word-break: break-word;
            }
            .aic-user {
                background: #2a3a50;
                color: #cde;
                align-self: flex-end;
                max-width: 85%;
            }
            .aic-assistant {
                background: #252525;
                color: #9cf;
                align-self: flex-start;
                max-width: 95%;
            }
            .aic-tool {
                background: #1e2e1e;
                color: #8d8;
                font-size: 11px;
                padding: 4px 8px;
                border-radius: 4px;
            }
            .aic-error {
                background: #2e1e1e;
                color: #f88;
                font-size: 12px;
            }

            .aic-compose {
                display: flex;
                flex-direction: column;
                gap: 6px;
                padding: 10px 14px;
                border-top: 1px solid #333;
                flex-shrink: 0;
            }
            .aic-compose-row {
                display: flex;
                gap: 6px;
            }
            .aic-btn-stop {
                background: #5a2a2a;
                border-color: #8a4a4a;
                color: #f88;
            }
            .aic-btn-stop:hover { background: #6a3a3a; }
            .aic-textarea {
                width: 100%;
                height: 80px;
                background: #2a2a2a;
                border: 1px solid #444;
                color: #ddd;
                padding: 8px;
                border-radius: 4px;
                font-size: 12px;
                resize: none;
                box-sizing: border-box;
                font-family: Arial, sans-serif;
                line-height: 1.4;
            }
            .aic-textarea:focus, .aic-input:focus, .aic-select:focus {
                outline: none;
                border-color: #3a7cda;
            }
            .aic-attachments {
                display: flex;
                flex-wrap: wrap;
                gap: 5px;
                padding-bottom: 4px;
            }
            .aic-drop-target {
                outline: 2px dashed var(--accent, #FBBB1A);
                outline-offset: -4px;
            }
            .aic-attachment-chip {
                display: flex;
                align-items: center;
                gap: 4px;
                background: #2a3a50;
                border: 1px solid #3a5a80;
                border-radius: 4px;
                padding: 3px 6px;
                font-size: 11px;
                color: #cde;
                max-width: 140px;
            }
            .aic-attachment-img {
                width: 24px;
                height: 24px;
                object-fit: cover;
                border-radius: 2px;
                flex-shrink: 0;
            }
            .aic-attachment-chip span {
                overflow: hidden;
                text-overflow: ellipsis;
                white-space: nowrap;
                max-width: 80px;
            }
            .aic-attachment-remove {
                background: none;
                border: none;
                color: #888;
                cursor: pointer;
                padding: 0 2px;
                font-size: 10px;
                flex-shrink: 0;
                line-height: 1;
            }
            .aic-attachment-remove:hover { color: #f88; }
            .aic-credits-badge {
                font-size: 11px;
                color: #f0a830;
                background: #2a2010;
                border: 1px solid #5a4010;
                border-radius: 10px;
                padding: 2px 8px;
                white-space: nowrap;
                margin-right: 2px;
            }
            .aic-locked {
                position: absolute;
                inset: 0;
                background: rgba(20,20,20,0.96);
                z-index: 10002;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                gap: 12px;
                padding: 32px 24px;
                text-align: center;
            }
            .aic-locked-icon { font-size: 36px; }
            .aic-locked-title { font-size: 16px; font-weight: bold; color: #fff; }
            .aic-locked-body { font-size: 13px; color: #aaa; line-height: 1.5; }
            .aic-locked-upgrade { margin-top: 8px; padding: 8px 20px; font-size: 13px; }
            .aic-insufficient { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
            .aic-btn-buy {
                background: #2a5caa; border: 1px solid #3a7cda; color: #fff;
                padding: 3px 10px; border-radius: 4px; cursor: pointer; font-size: 11px;
            }
            .aic-btn-buy:hover { background: #3a6cba; }
            .aic-btn-info {
                width: 22px;
                height: 22px;
                padding: 0;
                border-radius: 50%;
                font-style: italic;
                font-weight: bold;
                font-size: 13px;
                line-height: 1;
                background: #2a2a2a;
                border-color: #555;
            }
            .aic-examples-popup {
                position: absolute;
                top: 44px;
                right: 44px;
                width: 280px;
                background: #252525;
                border: 1px solid #444;
                border-radius: 6px;
                box-shadow: 0 4px 16px rgba(0,0,0,0.5);
                z-index: 10001;
                padding: 10px 12px;
            }
            .aic-examples-title {
                font-size: 12px;
                font-weight: bold;
                color: #ddd;
                margin-bottom: 8px;
            }
            .aic-examples-hint {
                font-weight: normal;
                color: #777;
                font-size: 11px;
            }
            .aic-examples-list {
                list-style: none;
                margin: 0;
                padding: 0;
                display: flex;
                flex-direction: column;
                gap: 4px;
            }
            .aic-examples-list li {
                padding: 7px 9px;
                border-radius: 4px;
                font-size: 12px;
                color: #bbb;
                cursor: pointer;
                background: #1e1e1e;
                border: 1px solid #333;
                line-height: 1.4;
            }
            .aic-examples-list li:hover {
                background: #2a3a50;
                color: #cde;
                border-color: #3a5a80;
            }
        `;
        document.head.appendChild(style);
    }
}
