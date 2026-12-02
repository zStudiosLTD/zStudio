import { PanelsManager } from "../../../PanelsManager";
import * as PIXI from "pixi.js";
import { MessageData } from "../../../../electron/PostMessageTypes";
import { Model } from "../../../Model";
import { ComponentSpacing, ComponentUtils } from "../../../utils/ComponenetUtils";
import { StyleUtils } from "../../../utils/StyleUtils";
import { BaseInspector } from "../../BaseInspector";
import TextInput from "../../../components/text-input";

const PANEL_WIDTH = 265;
const INPUT_HEIGHT = 60;
const MSG_LINE_HEIGHT = 18;
const MAX_MSG_WIDTH = 240;
const VISIBLE_MSGS = 8; // lines visible in scroll area

type ChatRole = "user" | "assistant" | "tool" | "error";

interface ChatLine {
    role: ChatRole;
    text: string;
}

export class AiChatInspector extends BaseInspector {

    private thinking: boolean = false;
    private lines: ChatLine[] = [];

    override async init(): Promise<void> {
        await super.init();
    }

    // live PIXI objects rebuilt each render cycle
    private msgContainer: PIXI.Container | null = null;
    private scrollOffset: number = 0;
    private msgAreaHeight: number = 0;

    buildUI(
        startY: number,
        _target: PIXI.Container | null,
        inputCallback: Function,
        inputBlurCallback: Function
    ): number {
        this.view.y = startY;
        this.view.name = "AiChatInspector";
        this.removeAllListenersRecursive(this.view);

        const model = Model.getInstance();

        if (!model.loggedIn || !PanelsManager.canUseAiChat(model.licenseFeatures)) {
            this.view.visible = false;
            return startY;
        }

        this.view.visible = true;

        let _y = 0;

        // ── Section heading ───────────────────────────────────────────────────
        ComponentUtils.createLabel(this.view, "AI Chat", _y, true);
        _y += ComponentSpacing.LABEL_SPACE;

        // ── Message area ──────────────────────────────────────────────────────
        const MSG_AREA_H = MSG_LINE_HEIGHT * VISIBLE_MSGS + 10;
        this.msgAreaHeight = MSG_AREA_H;

        // clipping mask
        const mask = new PIXI.Graphics();
        mask.beginFill(0xffffff);
        mask.drawRect(0, _y, PANEL_WIDTH, MSG_AREA_H);
        mask.endFill();
        this.view.addChild(mask);

        // background
        const msgBg = new PIXI.Graphics();
        msgBg.beginFill(0x1a1a1a);
        msgBg.lineStyle(1, 0x333333);
        msgBg.drawRect(5, _y, PANEL_WIDTH - 10, MSG_AREA_H);
        msgBg.endFill();
        this.view.addChild(msgBg);

        // scrollable sub-container
        const msgContainer = new PIXI.Container();
        msgContainer.y = _y + 4;
        msgContainer.x = 8;
        msgContainer.mask = mask;
        this.view.addChild(msgContainer);
        this.msgContainer = msgContainer;
        this.scrollOffset = 0;
        this._renderMessages();

        // scroll wheel
        msgBg.interactive = true;
        msgBg.on("wheel", (e: any) => {
            this.scrollOffset = Math.max(0, this.scrollOffset + (e.deltaY > 0 ? MSG_LINE_HEIGHT : -MSG_LINE_HEIGHT));
            this._renderMessages();
        });

        _y += MSG_AREA_H + 8;

        // ── Prompt input ──────────────────────────────────────────────────────
        const promptBg = new PIXI.Graphics();
        promptBg.beginFill(0x1a1a1a);
        promptBg.lineStyle(1, 0x333333);
        promptBg.drawRoundedRect(5, _y, PANEL_WIDTH - 10, INPUT_HEIGHT, 4);
        promptBg.endFill();
        this.view.addChild(promptBg);

        const promptInput = new TextInput({
            input: {
                ...StyleUtils.textInputObjComponent.input,
                multiline: true,
            },
            box: StyleUtils.textInputObjComponent.box,
        } as any);
        promptInput.placeholder = "Ask...";
        promptInput.x = 10;
        promptInput.y = _y + 4;
        (promptInput as any).width = PANEL_WIDTH - 20;
        (promptInput as any).height = INPUT_HEIGHT - 8;
        this.view.addChild(promptInput as any);
        promptInput.on("pointerover", () => { Model.overGUI = true; });
        promptInput.on("pointerout", () => { Model.overGUI = false; });
        promptInput.on("focus", () => inputCallback());
        promptInput.on("blur", () => inputBlurCallback());

        _y += INPUT_HEIGHT + 4;

        // ── Send button ───────────────────────────────────────────────────────
        const sendBtn = ComponentUtils.createButton(this.thinking ? "Thinking…" : "Send");
        sendBtn.onPress.connect(() => {
            const text = (promptInput as any).text?.trim() ?? "";
            if (!text || this.thinking) return;
            this.lines.push({ role: "user", text });
            (promptInput as any).text = "";
            this.thinking = true;
            this._renderMessages();
            this.dispatchEvent("RE_RENDER");

            const msg: MessageData = {
                message: "chatMessage",
                payload: { text, provider: "claude" },
            };
            Model.getInstance().electron!.fromBrowser(msg);
        });
        this.view.addChild(sendBtn.view);
        sendBtn.view.x = 10;
        sendBtn.view.y = _y;
        _y += ComponentSpacing.BUTTON_SPACE;

        if (this.thinking) {
            const thinkLabel = ComponentUtils.createLabel(this.view, "Thinking…", _y, false, 11, 0x888888);
            _y += ComponentSpacing.LABEL_SPACE;
        }

        return startY + _y;
    }

    private _renderMessages() {
        if (!this.msgContainer) return;
        while (this.msgContainer.children.length > 0) {
            this.msgContainer.removeChildAt(0);
        }

        const totalH = this.lines.length * MSG_LINE_HEIGHT;
        const maxScroll = Math.max(0, totalH - this.msgAreaHeight + 8);
        if (this.scrollOffset > maxScroll) this.scrollOffset = maxScroll;

        let ly = -this.scrollOffset;
        for (const line of this.lines) {
            const color =
                line.role === "user" ? 0xdddddd :
                    line.role === "assistant" ? 0x88ccff :
                        line.role === "tool" ? 0xaaffaa :
                            0xff8888;

            const words = line.text.split(" ");
            let currentLine = "";
            const lineTexts: string[] = [];
            for (const word of words) {
                const test = currentLine ? currentLine + " " + word : word;
                if (test.length * 7 > MAX_MSG_WIDTH && currentLine) {
                    lineTexts.push(currentLine);
                    currentLine = word;
                } else {
                    currentLine = test;
                }
            }
            if (currentLine) lineTexts.push(currentLine);

            for (const lt of lineTexts) {
                const t = new PIXI.Text(lt, { fontSize: 11, fill: color });
                t.resolution = 2;
                t.y = ly;
                this.msgContainer!.addChild(t);
                ly += MSG_LINE_HEIGHT;
            }
        }
    }

    // Called by MainMsgReceiver when a token arrives
    appendToken(token: string) {
        if (this.lines.length === 0 || this.lines[this.lines.length - 1].role !== "assistant") {
            this.lines.push({ role: "assistant", text: "" });
        }
        this.lines[this.lines.length - 1].text += token;
        // auto-scroll to bottom
        this.scrollOffset = Number.MAX_SAFE_INTEGER;
        this._renderMessages();
    }

    appendToolCall(name: string) {
        this.lines.push({ role: "tool", text: `[tool: ${name}]` });
        this.scrollOffset = Number.MAX_SAFE_INTEGER;
        this._renderMessages();
    }

    onDone() {
        this.thinking = false;
        this.dispatchEvent("RE_RENDER");
    }

    onError(msg: string) {
        this.thinking = false;
        this.lines.push({ role: "error", text: `Error: ${msg}` });
        this.scrollOffset = Number.MAX_SAFE_INTEGER;
        this._renderMessages();
        this.dispatchEvent("RE_RENDER");
    }

}
