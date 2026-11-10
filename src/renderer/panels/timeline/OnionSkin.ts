import * as PIXI from "pixi.js";
import { ContainerController } from "../../entities/ContainerController";
import { TimeLineAsset } from "../../TimelineAsset";
import { TemplatesManager } from "../../utils/TemplatesManager";
import { EaseUtils } from "../../utils/EaseUtils";
import { Timeline } from "./Timeline";

export class OnionSkin {
    public static enabled: boolean = false;
    public static frameCount: number = 10;

    private static ghostContainer: PIXI.Container | null = null;
    private static ghostTextures: PIXI.RenderTexture[] = [];

    public static update(
        parent: PIXI.Container,
        parentController: ContainerController,
        timelines: { txt: PIXI.Text; timeline: Timeline }[],
        currentFrame: number,
        renderer: PIXI.Renderer
    ): void {
        OnionSkin.clear();
        if (!OnionSkin.enabled || timelines.length === 0) return;

        OnionSkin.ghostContainer = new PIXI.Container();
        OnionSkin.ghostContainer.name = "onionSkinGhosts";
        OnionSkin.ghostContainer.interactiveChildren = false;
        parent.addChildAt(OnionSkin.ghostContainer, 0);

        for (let i = 0; i < timelines.length; i++) {
            const timeline = timelines[i].timeline;
            const view = timeline.sc?.getView();
            if (!view || view.destroyed) continue;

            const ts = TemplatesManager.getChildTimeline(
                parentController.templateName,
                view.name!
            );
            if (!ts) continue;

            // Generate the texture once per layer; local content is the same across ghost frames.
            let tex: PIXI.RenderTexture | null = null;
            let localBounds: PIXI.Rectangle | null = null;

            for (let g = 1; g <= OnionSkin.frameCount; g++) {
                const ghostFrame = currentFrame - g;
                if (ghostFrame < 0) continue;

                const ghostProps = OnionSkin.computePropsAtFrame(ts, ghostFrame);
                if (!ghostProps) continue;

                if (!tex) {
                    try {
                        localBounds = view.getLocalBounds(new PIXI.Rectangle());
                        if (localBounds.width <= 0 || localBounds.height <= 0) break;
                        tex = renderer.generateTexture(view);
                        OnionSkin.ghostTextures.push(tex);
                    } catch (_e) {
                        break;
                    }
                }
                if (!tex || !localBounds) break;

                const ghost = new PIXI.Sprite(tex);
                // Texture pixel (0,0) maps to local-space point (localBounds.x, localBounds.y).
                // Shift pivot so the sprite's anchor aligns with the ghost frame's pivot.
                ghost.pivot.set(
                    ghostProps.pivotX - localBounds.x,
                    ghostProps.pivotY - localBounds.y
                );
                ghost.x = ghostProps.x;
                ghost.y = ghostProps.y;
                ghost.rotation = ghostProps.rotation;
                ghost.scale.set(ghostProps.scaleX, ghostProps.scaleY);
                ghost.skew.set(ghostProps.pixiSkewX, ghostProps.pixiSkewY);
                // Alpha decays from ~0.35 (one frame back) to ~0.07 (five frames back).
                const decay = 1 - (g - 1) / OnionSkin.frameCount;
                ghost.alpha = 0.35 * decay;
                ghost.tint = 0x88AAFF;
                ghost.interactive = false;

                OnionSkin.ghostContainer!.addChild(ghost);
            }
        }
    }

    private static computePropsAtFrame(
        ts: TimeLineAsset,
        frame: number
    ): {
        x: number; y: number; rotation: number;
        scaleX: number; scaleY: number; alpha: number;
        pivotX: number; pivotY: number;
        pixiSkewX: number; pixiSkewY: number;
    } | null {
        const prevKF = ts.getPrevKeyFrame(frame);
        if (!prevKF || frame > prevKF.endFrame) return null;

        const nextKF = ts.getNextKeyFrame(frame);
        if (nextKF && nextKF.startFrame !== prevKF.startFrame && prevKF.easing !== "none") {
            // Replicate UIUtils.interpolate math without a PIXI.Container (avoids
            // updateTransform() crash on a detached / parent-less container).
            const easeFn = EaseUtils.getEaseFunction(prevKF.easing);
            const total = nextKF.startFrame - prevKF.startFrame;
            const progress = easeFn((frame - prevKF.startFrame) / total, 0, 1, 1);

            const lerp = (a: number, b: number) => a + (b - a) * progress;

            // Rotation: shortest angular path.
            const normAngle = (a: number) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
            let delta = normAngle(nextKF.rotation) - normAngle(prevKF.rotation);
            if (delta > Math.PI) delta -= Math.PI * 2;
            if (delta < -Math.PI) delta += Math.PI * 2;
            const rot = prevKF.rotation + delta * progress;

            // PIXI skew values decoded from Flash-style storage.
            const startSX = prevKF.rotation - prevKF.skewX;
            const startSY = prevKF.skewY - prevKF.rotation;
            const endSX = nextKF.rotation - nextKF.skewX;
            const endSY = nextKF.skewY - nextKF.rotation;

            return {
                x: lerp(prevKF.x, nextKF.x),
                y: lerp(prevKF.y, nextKF.y),
                rotation: rot,
                scaleX: lerp(prevKF.scaleX, nextKF.scaleX),
                scaleY: lerp(prevKF.scaleY, nextKF.scaleY),
                alpha: lerp(prevKF.alpha, nextKF.alpha),
                pivotX: lerp(prevKF.pivotX, nextKF.pivotX),
                pivotY: lerp(prevKF.pivotY, nextKF.pivotY),
                pixiSkewX: lerp(startSX, endSX),
                pixiSkewY: lerp(startSY, endSY),
            };
        }

        return {
            x: prevKF.x, y: prevKF.y, rotation: prevKF.rotation,
            scaleX: prevKF.scaleX, scaleY: prevKF.scaleY, alpha: prevKF.alpha,
            pivotX: prevKF.pivotX, pivotY: prevKF.pivotY,
            pixiSkewX: prevKF.rotation - (prevKF.skewX || 0),
            pixiSkewY: (prevKF.skewY || 0) - prevKF.rotation,
        };
    }

    public static clear(): void {
        if (OnionSkin.ghostContainer && !OnionSkin.ghostContainer.destroyed) {
            OnionSkin.ghostContainer.removeFromParent();
            // Destroy sprites but not their shared texture (handled below).
            OnionSkin.ghostContainer.destroy({ children: true });
            OnionSkin.ghostContainer = null;
        }
        for (const tex of OnionSkin.ghostTextures) {
            if (tex && !tex.destroyed) tex.destroy(true);
        }
        OnionSkin.ghostTextures = [];
    }
}
