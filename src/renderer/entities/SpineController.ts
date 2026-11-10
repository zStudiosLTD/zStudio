import { SpriteController } from "./SpriteController";
import * as PIXI from 'pixi.js';
import { SpineData, SpinePlayOnStart } from "../../Interfaces";
import * as PIXISpine3 from "@pixi-spine/runtime-3.8";
import * as PIXISpine4 from "@pixi-spine/all-4.0";
import * as PIXISpine3Base from "@pixi-spine/base";
import { AssetsMap } from "../utils/AssetsMap";
import { SelectionManager } from "./SelectionManager";
import { GlobalEventDispatcher } from "../GlobalEventDispatcher";


export class SpineController extends SpriteController {
    
    public spineInstance!: PIXISpine3.Spine | PIXISpine4.Spine;
    public name: string | undefined;
    public skeletonData: PIXISpine4.SkeletonData | PIXISpine3.SkeletonData | undefined;
    public spineData: SpineData | undefined;
    public vernum: number;

    private playOnStart: SpinePlayOnStart;


    constructor(texture: PIXI.Texture, skeletonData: PIXISpine4.SkeletonData | PIXISpine3.SkeletonData, vernum: number, name: string, data: SpineData) {
        super(texture, name, data.spineJson, "img");
        this.spineData = data;
        this.vernum = vernum;
        this.name = name;
        this.skeletonData = skeletonData;
        if (vernum === 4) {
            this.spineInstance = new PIXISpine4.Spine(skeletonData as PIXISpine4.SkeletonData);
        }
        else if (vernum === 3) {
            this.spineInstance = new PIXISpine3.Spine(skeletonData as PIXISpine3.SkeletonData);
        }

        this.view = this.spineInstance as unknown as PIXI.Container;
        this.view.name = name;

        this.setView(this.view as PIXI.Container);

        if (this.spineData?.skin) {
            this.setSkin(this.spineData.skin, false);
        }

        this.playOnStart = this.spineData?.playOnStart || { value: false, animation: "", loop: false };

        const startup = this.resolveStartupAnimation();
        if (startup) {
            this.setAnimation(startup.name, startup.loop, false, startup.pause);
        }
    }

    /** Setup-pose bounds smaller than this (in either dimension) are treated as an
     *  authoring placeholder rather than real default art — e.g. a1_wild's skeleton
     *  only sets a 10x10 "placeholder" attachment in its setup pose. */
    private static readonly MIN_SETUP_POSE_SIZE = 20;

    /** Whether the skeleton's raw setup pose (no animation applied) already renders
     *  something visible — some rigs are authored to look complete without any
     *  animation running, others are only meant to be seen through an animation. */
    private hasVisibleSetupPose(): boolean {
        if (!this.spineInstance) return false;
        this.spineInstance.update(0); // force skeleton geometry to build for the setup pose
        const bounds = this.spineInstance.getLocalBounds();
        return bounds.width >= SpineController.MIN_SETUP_POSE_SIZE || bounds.height >= SpineController.MIN_SETUP_POSE_SIZE;
    }

    /**
     * Picks the animation a freshly-loaded spine should open with: the user's saved
     * "Play On Start" choice if one is set and still valid, otherwise "idle", then
     * "static", then whichever animation comes first — unless the setup pose is
     * already visible on its own, in which case the artist-authored pose wins and
     * no animation is forced. Returns null when nothing should be applied.
     */
    private resolveStartupAnimation(): { name: string; loop: boolean; pause: boolean } | null {
        const animations = this.getAnimations();
        if (this.playOnStart.value && this.playOnStart.animation && animations.includes(this.playOnStart.animation)) {
            return { name: this.playOnStart.animation, loop: this.playOnStart.loop, pause: false };
        }
        if (this.hasVisibleSetupPose()) {
            return null;
        }
        const name = this.getDefaultAnimationName();
        return name ? { name, loop: false, pause: true } : null;
    }

    private getDefaultAnimationName(): string {
        const animations = this.getAnimations();
        if (animations.length === 0) return "";
        const idle = animations.find((a) => a.toLowerCase() === "idle");
        if (idle) return idle;
        const staticAnim = animations.find((a) => a.toLowerCase() === "static");
        if (staticAnim) return staticAnim;
        return animations[0];
    }



    public setPlayOnStartValue(play: boolean, propogate:boolean) {
        this.playOnStart.value = play;
        if (propogate) {
            GlobalEventDispatcher.getInstance().dispatchEvent("SPINE_PROPERTIS_CHANGED", {
              controller: this
            });
        }
    }

    public getPlayOnStartValue(): boolean {
        return this.playOnStart.value;
    }

    public getPlayOnStartAnimation(): string {
        return this.playOnStart.animation;
    }

    public setPlayOnStartAnimation(animation: string,  propogate:boolean) {
        this.playOnStart.animation = animation;
        if(propogate)
        {
            GlobalEventDispatcher.getInstance().dispatchEvent("SPINE_PROPERTIS_CHANGED", {
              controller: this
            });
        }
    }


    public getPlayOnStartData(): SpinePlayOnStart {
        return this.playOnStart;
    }

    public setAnimation(animation: string, loop: boolean, propogate:boolean, pause: boolean = false) {
        if (this.spineInstance && animation) {
            const trackEntry = this.spineInstance.state.setAnimation(0, animation, loop);
            if (pause && trackEntry) {
                // freeze on the animation's first frame instead of playing it — just
                // enough to give the pose a real, visible bounding box
                trackEntry.timeScale = 0;
            }

            if (propogate) {
                GlobalEventDispatcher.getInstance().dispatchEvent("SPINE_PROPERTIS_CHANGED", {
                  controller: this
                });
            }
        }
    }

    public getAnimation(): string {
        if (this.spineInstance) {
            const currentAnim = this.spineInstance && this.spineInstance.state && this.spineInstance.state.getCurrent(0);
            return currentAnim ? currentAnim.animation.name : "";
        }
        return "";
    }

    public getIsCurrentAnimationLooping(): boolean {
        if (this.spineInstance) {
            const currentAnim = this.spineInstance && this.spineInstance.state && this.spineInstance.state.getCurrent(0);
            return currentAnim ? currentAnim.loop : false;
        }
        return false;
    }

    public setPlayOnStartLoop(val: boolean, propogate:boolean) {
        this.playOnStart.loop = val;
        if(propogate)
        {
            GlobalEventDispatcher.getInstance().dispatchEvent("SPINE_PROPERTIS_CHANGED", {
              controller: this
            });
        }
    }

    public getPlayOnStartLoop(): boolean {
        return this.playOnStart.loop;
    }

    public getSkin(): string {
        return this.spineData?.skin || "";
    }

    public setSkin(skinName: string, propogate:boolean) {
        if (this.spineInstance) {
            this.spineInstance.skeleton.setSkinByName(skinName);
            this.spineInstance.skeleton.setSlotsToSetupPose();
            this.spineData!.skin = skinName;
            SelectionManager.applyListenersOnlyToSelection();
            if(propogate)
            {
                GlobalEventDispatcher.getInstance().dispatchEvent("SPINE_PROPERTIS_CHANGED", {
                controller: this
                });
            }
            
        }
    }

    static containsSpine(lastEnt: PIXI.Container<PIXI.DisplayObject>): boolean {
        return lastEnt && lastEnt.children.some(child => AssetsMap.get(child as PIXI.Container) instanceof SpineController);
    }

    public override isVisual(): boolean {
        return true; // SpriteController is always a visual
    }

    protected onDoubleClick(e: any): void {
    }

    public static isSpine(obj: PIXI.DisplayObject): boolean {
        return obj instanceof PIXISpine3.Spine || obj instanceof PIXISpine4.Spine;
    }

    public getAnimations(): string[] {
        if (!this.skeletonData) {
            console.warn("Spine data is not available.");
            return [];
        }
        return this.skeletonData.animations.map((anim: any) => anim.name);
    }

    public getSkinNames(): string[] {
        if (!this.skeletonData) {
            console.warn("Spine data is not available.");
            return [];
        }
        return this.skeletonData.skins.map((skin: any) => skin.name);
    }

    // ── Slot attachment API ───────────────────────────────────────────────────

    /** In-memory map of slotName → attached display objects */
    public slotAttachmentsMap: Map<string, PIXI.Container[]> = new Map();

    /** Return all slot names from the skeleton in order. */
    public getSlotNames(): string[] {
        if (!this.spineInstance) return [];
        return (this.spineInstance.skeleton.slots as any[]).map((s: any) => s.data.name as string);
    }

    /** Return the PIXI.Container that corresponds to the named slot, or null. */
    public getSlotContainerByName(slotName: string): PIXI.Container | null {
        if (!this.spineInstance) return null;
        const idx = this.spineInstance.skeleton.findSlotIndex(slotName);
        if (idx < 0) return null;
        return (this.spineInstance as any).slotContainers[idx] as PIXI.Container;
    }

    /**
     * Add `asset` as a child of the named slot container so it follows the
     * skeleton bone during playback.  Returns true on success.
     */
    public attachToSlot(slotName: string, asset: PIXI.Container): boolean {
        const slotContainer = this.getSlotContainerByName(slotName);
        if (!slotContainer) return false;
        slotContainer.addChild(asset);
        if (!this.slotAttachmentsMap.has(slotName)) {
            this.slotAttachmentsMap.set(slotName, []);
        }
        const list = this.slotAttachmentsMap.get(slotName)!;
        if (!list.includes(asset)) list.push(asset);
        return true;
    }

    /**
     * Detach `asset` from whichever slot `slotContainer` belongs to in this
     * spine instance.  Looks up the slot name by matching the container against
     * the internal slotContainers array so callers don't need to know the name.
     */
    public detachFromSlotContainer(slotContainer: PIXI.Container, asset: PIXI.Container): void {
        const containers: PIXI.Container[] = (this.spineInstance as any).slotContainers;
        if (!containers) return;
        const idx = containers.indexOf(slotContainer as any);
        if (idx < 0) return;
        const slots = this.spineInstance.skeleton.slots as any[];
        if (!slots[idx]) return;
        const slotName = slots[idx].data.name as string;
        this.detachFromSlot(slotName, asset);
    }

    /**
     * If `asset` is currently parented to a spine slot container, find the
     * owning SpineController and call detachFromSlot on it.
     * Returns true when a detach actually occurred.
     */
    public static detachIfInSlot(asset: PIXI.Container): boolean {
        const slotContainer = asset.parent;
        if (!slotContainer) return false;
        const spineView = slotContainer.parent;
        if (!spineView) return false;
        const controller = AssetsMap.get(spineView);
        if (!(controller instanceof SpineController)) return false;
        controller.detachFromSlotContainer(slotContainer, asset);
        return true;
    }

    /** Remove `asset` from the named slot container. */
    public detachFromSlot(slotName: string, asset: PIXI.Container): void {
        const slotContainer = this.getSlotContainerByName(slotName);
        if (slotContainer && slotContainer.children.includes(asset as any)) {
            slotContainer.removeChild(asset);
        }
        const list = this.slotAttachmentsMap.get(slotName);
        if (list) {
            const idx = list.indexOf(asset);
            if (idx >= 0) list.splice(idx, 1);
        }
    }

    /** Return assets currently tracked as attached to this slot.
     *  Falls back to reading slotContainer.children directly so that
     *  assets loaded via EditorImport (which skips the map) are still visible.
     */
    public getSlotAttachments(slotName: string): PIXI.Container[] {
        const slotContainer = this.getSlotContainerByName(slotName);
        if (slotContainer && slotContainer.children.length > 0) {
            return Array.from(slotContainer.children) as PIXI.Container[];
        }
        return this.slotAttachmentsMap.get(slotName) || [];
    }

    protected createSprite(texture: PIXI.Texture, name: string, filePath: string) {

    }

    /**
     * Swaps in freshly-parsed skeleton data (e.g. re-read from disk after the source
     * json/atlas/pngs changed) while keeping this controller's identity, scene position,
     * skin, current animation, and any assets attached to bone slots via attachToSlot.
     * Mirrors the view-swap pattern in SpriteController.setType — the old spine view is
     * detached and a new PIXISpine.Spine instance takes its place.
     */
    public reloadFromDisk(texture: PIXI.Texture, skeletonData: PIXISpine4.SkeletonData | PIXISpine3.SkeletonData, vernum: number): void {
        if (!this.view) return;
        const parent = this.view.parent;
        const name = this.view.name;
        const currentAnim = this.getAnimation();
        const wasLooping = this.getIsCurrentAnimationLooping();
        const slotAttachmentsSnapshot = new Map(this.slotAttachmentsMap);

        AssetsMap.delete(this.view);
        SelectionManager.getInstance().removeDragTarget(this.view);
        this.view.removeFromParent();

        this.texture = texture;
        this.skeletonData = skeletonData;
        this.vernum = vernum;
        if (vernum === 4) {
            this.spineInstance = new PIXISpine4.Spine(skeletonData as PIXISpine4.SkeletonData);
        } else {
            this.spineInstance = new PIXISpine3.Spine(skeletonData as PIXISpine3.SkeletonData);
        }
        this.view = this.spineInstance as unknown as PIXI.Container;
        this.view.name = name;
        this.setView(this.view as PIXI.Container);
        parent?.addChild(this.view);
        this.addListeners();

        if (this.spineData?.skin) {
            this.setSkin(this.spineData.skin, false);
        }
        if (currentAnim) {
            this.spineInstance.state.setAnimation(0, currentAnim, wasLooping);
        } else {
            const startup = this.resolveStartupAnimation();
            if (startup) {
                this.setAnimation(startup.name, startup.loop, false, startup.pause);
            }
        }

        // Re-attach anything the user had parented to a bone slot — the new skeleton
        // has fresh (empty) slot containers.
        this.slotAttachmentsMap = new Map();
        for (const [slotName, assets] of slotAttachmentsSnapshot) {
            for (const asset of assets) {
                this.attachToSlot(slotName, asset);
            }
        }
    }

    public moveDragTarget() { }

    public update(dt: number) {
        this.view!.x = 0;
        this.view!.y = 0;
        this.view!.scale.set(1);
        this.view!.rotation = 0;
        this.view!.pivot.set(0, 0);
        super.update(dt);
    }

    public dragging() { }
}