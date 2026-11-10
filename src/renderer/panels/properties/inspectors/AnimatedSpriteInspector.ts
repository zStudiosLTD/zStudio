import * as PIXI from "pixi.js";
import { AnimatedSpriteController } from "../../../entities/AnimatedSpriteController";
import { HierarchyManager } from "../../../HierarchyManager";
import { AssetsMap } from "../../../utils/AssetsMap";
import { ComponentSpacing, ComponentUtils } from "../../../utils/ComponenetUtils";
import { StyleUtils } from "../../../utils/StyleUtils";
import { BaseInspector } from "../../BaseInspector";
import { GlobalEventDispatcher } from "../../../GlobalEventDispatcher";
import { Model } from "../../../Model";
import { Updatables } from "../../../utils/Updatables";
import { MessageData } from "../../../../electron/PostMessageTypes";

const THUMB_W = 40;
const THUMB_H = 40;
const THUMB_GAP = 4;
const THUMB_COLS = 4;

export class AnimatedSpriteInspector extends BaseInspector {

    private _currentAsc: AnimatedSpriteController | null = null;
    private _playBtnLabel: PIXI.Text | null = null;
    private _selectedFrameIndex: number = -1;
    private _hasExplicitSelection: boolean = false;
    private _frameBgGraphics: PIXI.Graphics[] = [];
    private _backBtn: PIXI.Container | null = null;
    private _fwdBtn: PIXI.Container | null = null;

    constructor() {
        super();
        Updatables.addUpdateAble(this);
    }

    /** Runs every game-loop tick — syncs play button label and frame highlight. */
    update(_dt: number): void {
        if (!this.view?.visible || !this._currentAsc) return;

        if (this._playBtnLabel) {
            this._playBtnLabel.text = this._currentAsc.isPlaying() ? "■ Stop" : "▶ Play";
        }

        if (this._currentAsc.isPlaying()) {
            const currentFrame = this._currentAsc.getCurrentFrame();
            if (currentFrame !== this._selectedFrameIndex) {
                const prev = this._selectedFrameIndex;
                this._selectedFrameIndex = currentFrame;
                this._updateFrameHighlight(prev, currentFrame);
            }
        }
    }

    checkRender(
        target: PIXI.Container | null,
        y: number,
        inputCallback: Function,
        inputBlurCallback: Function
    ): number {
        let topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();

        const ascFromTop = topAsset ? AnimatedSpriteController.getFromContainer(topAsset) : null;
        if (AnimatedSpriteController.isAnimatedSprite(target!) || ascFromTop) {
            const editContainer = AnimatedSpriteController.isAnimatedSprite(target!) ? target! : topAsset;
            y = this.buildEditingUI(y, editContainer, inputCallback, inputBlurCallback);
            return y;
        }


        this._currentAsc = null;
        this._playBtnLabel = null;
        this._frameBgGraphics = [];
        this.view.visible = false;
        return y;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // EDITING UI
    // ─────────────────────────────────────────────────────────────────────────
    private buildEditingUI(
        startY: number,
        container: PIXI.Container,
        inputCallback: Function,
        inputBlurCallback: Function
    ): number {
        this.view.y = startY;
        this.removeAllListenersRecursive(this.view);
        this.view.visible = true;

        let asc: AnimatedSpriteController | null = null;
        if (AnimatedSpriteController.isAnimatedSprite(container)) {
            const ctrl = AssetsMap.get(container);
            asc = ctrl instanceof AnimatedSpriteController ? ctrl : null;
        } else {
            asc = AnimatedSpriteController.getFromContainer(container);
        }
        if (!asc) { this.view.visible = false; return startY; }

        // Reset selection when switching to a different animated sprite
        if (this._currentAsc !== asc) {
            this._selectedFrameIndex = -1;
            this._hasExplicitSelection = false;
        }
        this._currentAsc = asc;
        this._frameBgGraphics = [];

        // Clamp selected index to valid range after removals/additions (don't clamp -1)
        const frameCount = asc.getFrameCount();
        if (this._selectedFrameIndex >= frameCount) {
            if (frameCount > 0) {
                this._selectedFrameIndex = frameCount - 1;
            } else {
                this._selectedFrameIndex = -1;
                this._hasExplicitSelection = false;
            }
        }

        let _y = 0;

        ComponentUtils.createLabel(this.view, "Animated Sprite", _y, true);
        _y += ComponentSpacing.LABEL_SPACE;

        // ── Frame grid ─────────────────────────────────────────────────────────
        const MAX_GRID_HEIGHT = 300;
        const SCROLL_BAR_W = 6;
        const GRID_W = THUMB_COLS * (THUMB_W + THUMB_GAP);
        const gridStartY = _y;

        const gridContainer = new PIXI.Container();

        for (let i = 0; i < frameCount; i++) {
            const col = i % THUMB_COLS;
            const row = Math.floor(i / THUMB_COLS);
            const bx = col * (THUMB_W + THUMB_GAP);
            const by = row * (THUMB_H + THUMB_GAP);

            const bg = new PIXI.Graphics();
            bg.x = bx;
            bg.y = by;
            this._drawFrameBorder(bg, i === this._selectedFrameIndex, 0, 0);
            bg.interactive = true;
            bg.hitArea = new PIXI.Rectangle(0, 0, THUMB_W, THUMB_H);

            const idx = i; // capture for closure
            bg.on("pointerdown", () => {
                const prev = this._selectedFrameIndex;
                this._selectedFrameIndex = idx;
                asc.stop();
                asc.gotoFrame(idx);
                this._updateFrameHighlight(prev, idx);
                if (!this._hasExplicitSelection) {
                    this._hasExplicitSelection = true;
                    if (this._backBtn) this._backBtn.visible = true;
                    if (this._fwdBtn) this._fwdBtn.visible = true;
                }
            });
            gridContainer.addChild(bg);
            this._frameBgGraphics.push(bg);

            // Thumbnail (child of bg so it moves with it)
            const texture = asc.frameTextures[i];
            if (texture && texture !== PIXI.Texture.EMPTY) {
                const thumb = new PIXI.Sprite(texture);
                const scale = Math.min((THUMB_W - 4) / texture.width, (THUMB_H - 4) / texture.height);
                thumb.scale.set(scale);
                thumb.x = (THUMB_W - thumb.width) / 2;
                thumb.y = (THUMB_H - thumb.height) / 2;
                bg.addChild(thumb);
            }

            // Frame index label (child of bg)
            const numLbl = new PIXI.Text(String(i), { fontSize: 8, fill: 0x888888 });
            numLbl.x = 2;
            numLbl.y = 2;
            bg.addChild(numLbl);
        }

        const gridRows = Math.max(1, Math.ceil(frameCount / THUMB_COLS));
        const gridTotalH = gridRows * (THUMB_H + THUMB_GAP);
        const gridVisibleH = Math.min(gridTotalH, MAX_GRID_HEIGHT);
        const needsScroll = gridTotalH > MAX_GRID_HEIGHT;

        // Scroll wrapper — clips gridContainer to gridVisibleH
        const scrollWrapper = new PIXI.Container();
        scrollWrapper.y = _y;
        scrollWrapper.addChild(gridContainer);
        this.view.addChild(scrollWrapper);

        const clipRect = new PIXI.Graphics();
        clipRect.beginFill(0xffffff, 1);
        clipRect.drawRect(0, 0, GRID_W, gridVisibleH);
        clipRect.endFill();
        scrollWrapper.addChild(clipRect);
        scrollWrapper.mask = clipRect;

        _y += gridVisibleH + 4;

        if (needsScroll) {
            const maxScroll = gridTotalH - MAX_GRID_HEIGHT;
            let scrollY = 0;
            const thumbH = Math.max(20, (MAX_GRID_HEIGHT / gridTotalH) * MAX_GRID_HEIGHT);
            const thumbMaxTravel = Math.max(1, MAX_GRID_HEIGHT - thumbH);

            // Track
            const sbTrack = new PIXI.Graphics();
            sbTrack.beginFill(StyleUtils.PanelOutlineColor, 0.25);
            sbTrack.drawRoundedRect(0, 0, SCROLL_BAR_W, MAX_GRID_HEIGHT, 3);
            sbTrack.endFill();
            sbTrack.x = GRID_W + 4;
            sbTrack.y = gridStartY;
            this.view.addChild(sbTrack);

            // Thumb
            const sbThumb = new PIXI.Graphics();
            sbThumb.beginFill(StyleUtils.AccentColor, 0.6);
            sbThumb.drawRoundedRect(0, 0, SCROLL_BAR_W, thumbH, 3);
            sbThumb.endFill();
            sbThumb.x = GRID_W + 4;
            sbThumb.y = gridStartY;
            sbThumb.interactive = true;
            this.view.addChild(sbThumb);

            const updateScroll = (newY: number) => {
                scrollY = Math.max(0, Math.min(maxScroll, newY));
                gridContainer.y = -scrollY;
                sbThumb.y = gridStartY + (scrollY / maxScroll) * thumbMaxTravel;
            };

            // Thumb drag
            let isDragging = false;
            let dragStartGlobalY = 0;
            let dragStartScrollY = 0;

            sbThumb.on("pointerdown", (ev: PIXI.FederatedPointerEvent) => {
                isDragging = true;
                dragStartGlobalY = ev.globalY;
                dragStartScrollY = scrollY;
                ev.stopPropagation();
            });
            this.view.interactive = true;
            this.view.on("pointermove", (ev: PIXI.FederatedPointerEvent) => {
                if (!isDragging) return;
                const delta = ev.globalY - dragStartGlobalY;
                updateScroll(dragStartScrollY + (delta / thumbMaxTravel) * maxScroll);
            });
            this.view.on("pointerup", () => { isDragging = false; });
            this.view.on("pointerupoutside", () => { isDragging = false; });

            // Wheel scroll — cover visible grid area; children (bg cells) still win for clicks
            scrollWrapper.interactive = true;
            scrollWrapper.hitArea = new PIXI.Rectangle(0, 0, GRID_W, gridVisibleH);
            scrollWrapper.on("wheel", (ev: any) => {
                updateScroll(scrollY + ev.deltaY * 0.3);
                ev.stopPropagation();
            });
        }

        // ── Play / Stop toggle ─────────────────────────────────────────────────
        const { container: toggleBtn, label: playLabel } = this._makeButton(
            asc.isPlaying() ? "■ Stop" : "▶ Play",
            0, _y, 120, 22, StyleUtils.AnchorColor
        );
        this._playBtnLabel = playLabel;
        toggleBtn.on("pointerdown", (ev: PIXI.FederatedPointerEvent) => {
            ev.stopPropagation();
            if (asc.isPlaying()) {
                asc.stop();
                asc.gotoFrame(this._selectedFrameIndex);
            } else {
                asc.play();
            }
        });
        this.view.addChild(toggleBtn);
        _y += 22 + 8;

        // ── FPS ───────────────────────────────────────────────────────────────
        ComponentUtils.createInputField(
            this.view, "FPS", _y, asc.fps.toString(),
            () => {},
            (val: string) => {
                const n = parseFloat(val);
                if (!isNaN(n) && n > 0) { asc.setFps(n); inputCallback(); }
            },
            () => { inputBlurCallback(); },
            (delta: number) => {
                const n = Math.max(1, asc.fps + delta);
                asc.setFps(n);
                inputCallback();
            }, true
        );
        _y += ComponentSpacing.INPUT_SPACE;

        // ── Add / Remove frames ───────────────────────────────────────────────
        const { container: addBtn } = this._makeButton("+ Add Frames", 0, _y, 86, 26, StyleUtils.AnchorColor);
        addBtn.on("pointerdown", (ev: PIXI.FederatedPointerEvent) => {
            ev.stopPropagation();
            const msg: MessageData = { message: "openAnimatedSpriteFrameDialog", payload: { mode: "append" } };
            Model.getInstance().electron.fromBrowser(msg);
        });
        this.view.addChild(addBtn);

        const { container: removeBtn } = this._makeButton("− Remove", 92, _y, 86, 26, StyleUtils.RedColor);
        removeBtn.on("pointerdown", (ev: PIXI.FederatedPointerEvent) => {
            ev.stopPropagation();
            asc.removeFrame(this._selectedFrameIndex);
            GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
            GlobalEventDispatcher.getInstance().dispatchEvent("SELECTION_CHANGED");
        });
        this.view.addChild(removeBtn);

        _y += 26 + 4;

        const { container: backBtn } = this._makeButton("← Back", 0, _y, 86, 26, StyleUtils.DefaultColor);
        backBtn.visible = this._hasExplicitSelection;
        backBtn.on("pointerdown", (ev: PIXI.FederatedPointerEvent) => {
            ev.stopPropagation();
            const from = this._selectedFrameIndex;
            const to = from - 1;
            if (to < 0) return;
            asc.moveFrame(from, to);
            this._selectedFrameIndex = to;
            GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
            GlobalEventDispatcher.getInstance().dispatchEvent("SELECTION_CHANGED");
        });
        this.view.addChild(backBtn);
        this._backBtn = backBtn;

        const { container: fwdBtn } = this._makeButton("Fwd →", 92, _y, 86, 26, StyleUtils.DefaultColor);
        fwdBtn.visible = this._hasExplicitSelection;
        fwdBtn.on("pointerdown", (ev: PIXI.FederatedPointerEvent) => {
            ev.stopPropagation();
            const from = this._selectedFrameIndex;
            const to = from + 1;
            if (to >= asc.getFrameCount()) return;
            asc.moveFrame(from, to);
            this._selectedFrameIndex = to;
            GlobalEventDispatcher.getInstance().dispatchEvent("FORCE_RENDER");
            GlobalEventDispatcher.getInstance().dispatchEvent("SELECTION_CHANGED");
        });
        this.view.addChild(fwdBtn);
        this._fwdBtn = fwdBtn;

        _y += 26 + 10;

        let obj1 = ComponentUtils.createToggle(this.view, "Loop", _y, asc.loop, (val: boolean) => {
            asc.setLoop(val); inputCallback();
        });

        let obj2 = ComponentUtils.createToggle(this.view, "Play On Start", _y, asc.playOnStart, (val: boolean) => {
            asc.setPlayOnStart(val); inputCallback();
        });
        let X_SPACE = 80;
        obj2.label.x += X_SPACE;
        obj2.toggle.view.x += X_SPACE;
        _y += ComponentSpacing.BUTTON_SPACE;

        return startY + _y;
    }


    // ─────────────────────────────────────────────────────────────────────────
    // Helpers
    // ─────────────────────────────────────────────────────────────────────────
    private _drawFrameBorder(g: PIXI.Graphics, selected: boolean, bx: number, by: number): void {
        g.clear();
        g.lineStyle(selected ? 2 : 1, selected ? StyleUtils.AccentColor : StyleUtils.PanelOutlineColor, 1);
        g.beginFill(StyleUtils.PanelBGColor, 1);
        g.drawRect(bx, by, THUMB_W, THUMB_H);
        g.endFill();
    }

    private _updateFrameHighlight(oldIdx: number, newIdx: number): void {
        if (oldIdx >= 0) {
            const bgOld = this._frameBgGraphics[oldIdx];
            if (bgOld) this._drawFrameBorder(bgOld, false, 0, 0);
        }
        if (newIdx >= 0) {
            const bgNew = this._frameBgGraphics[newIdx];
            if (bgNew) this._drawFrameBorder(bgNew, true, 0, 0);
        }
    }

    private _makeButton(
        label: string, x: number, y: number, w: number, h: number, color: number
    ): { container: PIXI.Container; label: PIXI.Text } {
        const g = new PIXI.Graphics();

        const drawNormal = () => {
            g.clear();
            g.lineStyle(1, color, 0.8);
            g.beginFill(StyleUtils.PanelBGColor, 0.8);
            g.drawRoundedRect(x, y, w, h, 4);
            g.endFill();
        };
        const drawHover = () => {
            g.clear();
            g.lineStyle(1, color, 1);
            g.beginFill(color, 0.2);
            g.drawRoundedRect(x, y, w, h, 4);
            g.endFill();
        };

        drawNormal();

        const t = new PIXI.Text(label, { fontSize: 10, fill: color, wordWrap: false });
        t.x = x + (w - t.width) / 2;
        t.y = y + (h - t.height) / 2;
        const c = new PIXI.Container();
        c.addChild(g);
        c.addChild(t);
        c.interactive = true;
        c.cursor = "pointer";
        c.on("pointerover", drawHover);
        c.on("pointerout", drawNormal);
        return { container: c, label: t };
    }
}
