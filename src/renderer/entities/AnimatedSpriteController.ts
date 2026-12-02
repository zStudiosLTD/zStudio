import * as PIXI from 'pixi.js';
import { BaseController } from './BaseController';
import { AssetsMap } from '../utils/AssetsMap';
import { GlobalEventDispatcher } from '../GlobalEventDispatcher';

export class AnimatedSpriteController extends BaseController {

    public framePaths: string[] = [];
    public frameTextures: PIXI.Texture[] = [];
    public fps: number = 12;
    public loop: boolean = true;
    public playOnStart: boolean = false;
    private _sprite: PIXI.AnimatedSprite | null = null;

    constructor(textures: PIXI.Texture[], filePaths: string[], name: string) {
        super();
        this.framePaths = [...filePaths];
        this.frameTextures = [...textures];
        this._buildSprite(name);
    }

    private _buildSprite(name: string): void {
        const frames = this.frameTextures.length > 0 ? this.frameTextures : [PIXI.Texture.EMPTY];
        const sprite = new PIXI.AnimatedSprite(frames);
        sprite.name = name;
        sprite.animationSpeed = this.fps / 60;
        sprite.loop = this.loop;
        sprite.gotoAndStop(0);
        sprite.pivot.set(0, 0);
        sprite.x = 0;
        sprite.y = 0;
        this._sprite = sprite;
        this.setView(sprite);
    }

    public override isVisual(): boolean {
        return true;
    }

    public setFps(fps: number, propagate = true): void {
        this.fps = fps;
        if (this._sprite) this._sprite.animationSpeed = fps / 60;
        if (propagate) GlobalEventDispatcher.getInstance().dispatchEvent("ANIMATED_SPRITE_CHANGED", { asc: this });
    }

    public setLoop(loop: boolean, propagate = true): void {
        this.loop = loop;
        if (this._sprite) this._sprite.loop = loop;
        if (propagate) GlobalEventDispatcher.getInstance().dispatchEvent("ANIMATED_SPRITE_CHANGED", { asc: this });
    }

    public setPlayOnStart(play: boolean, propagate = true): void {
        this.playOnStart = play;
        if (propagate) GlobalEventDispatcher.getInstance().dispatchEvent("ANIMATED_SPRITE_CHANGED", { asc: this });
    }

    public gotoFrame(frame: number): void {
        if (!this._sprite) return;
        const clamped = Math.max(0, Math.min(frame, this.frameTextures.length - 1));
        this._sprite.gotoAndStop(clamped);
    }

    public getCurrentFrame(): number {
        return this._sprite?.currentFrame ?? 0;
    }

    public getFrameCount(): number {
        return this.frameTextures.length;
    }

    public getAnimatedSprite(): PIXI.AnimatedSprite | null {
        return this._sprite;
    }

    /** Replace the entire frame sequence. */
    public replaceFrames(textures: PIXI.Texture[], filePaths: string[], propagate = true): void {
        this.frameTextures = [...textures];
        this.framePaths = [...filePaths];
        if (this._sprite) {
            this._sprite.textures = textures.length > 0 ? textures : [PIXI.Texture.EMPTY];
            this._sprite.gotoAndStop(0);
        }
        if (propagate) GlobalEventDispatcher.getInstance().dispatchEvent("ANIMATED_SPRITE_CHANGED", { asc: this });
    }

    /** Append additional frames to the existing sequence. */
    public addFrames(textures: PIXI.Texture[], filePaths: string[], propagate = true): void {
        this.frameTextures.push(...textures);
        this.framePaths.push(...filePaths);
        if (this._sprite) {
            this._sprite.textures = [...this.frameTextures];
        }
        if (propagate) GlobalEventDispatcher.getInstance().dispatchEvent("ANIMATED_SPRITE_CHANGED", { asc: this });
    }

    /** Move a frame from one index to another. */
    public moveFrame(fromIndex: number, toIndex: number, propagate = true): void {
        if (fromIndex === toIndex) return;
        if (fromIndex < 0 || fromIndex >= this.frameTextures.length) return;
        if (toIndex < 0 || toIndex >= this.frameTextures.length) return;
        const [tex] = this.frameTextures.splice(fromIndex, 1);
        this.frameTextures.splice(toIndex, 0, tex);
        const [path] = this.framePaths.splice(fromIndex, 1);
        this.framePaths.splice(toIndex, 0, path);
        if (this._sprite) {
            this._sprite.textures = [...this.frameTextures];
            this._sprite.gotoAndStop(toIndex);
        }
        if (propagate) GlobalEventDispatcher.getInstance().dispatchEvent("ANIMATED_SPRITE_CHANGED", { asc: this });
    }

    /** Remove a single frame by index. */
    public removeFrame(index: number, propagate = true): void {
        if (index < 0 || index >= this.frameTextures.length) return;
        this.frameTextures.splice(index, 1);
        this.framePaths.splice(index, 1);
        if (this._sprite) {
            this._sprite.textures = this.frameTextures.length > 0 ? [...this.frameTextures] : [PIXI.Texture.EMPTY];
            this._sprite.gotoAndStop(Math.min(index, this.frameTextures.length - 1));
        }
        if (propagate) GlobalEventDispatcher.getInstance().dispatchEvent("ANIMATED_SPRITE_CHANGED", { asc: this });
    }

    public play(): void { this._sprite?.play(); }
    public stop(): void { this._sprite?.stop(); }
    public isPlaying(): boolean { return this._sprite?.playing ?? false; }

    public override setTransformByOrientation(): void {
        // No portrait/landscape split — position is orientation-agnostic like img sprites
    }

    public override rotate(): void {
        // Rotation not supported on AnimatedSprite
    }

    protected override onDoubleClick(_e: any): void {
        // PIXI.AnimatedSprite is a leaf node — drilling into it breaks the inspector
    }


    static isAnimatedSprite(container: PIXI.Container): boolean {
        return container instanceof PIXI.AnimatedSprite;
    }

    /** Finds the AnimatedSpriteController registered as a child of the given wrapper container. */
    static getFromContainer(container: PIXI.Container): AnimatedSpriteController | null {
        const child = container.children.find(c => c instanceof PIXI.AnimatedSprite);
        if (!child) return null;
        const ctrl = AssetsMap.get(child as PIXI.Container);
        return ctrl instanceof AnimatedSpriteController ? ctrl : null;
    }
}
