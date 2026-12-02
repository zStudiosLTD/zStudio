import { GlobalEventDispatcher } from "../GlobalEventDispatcher";
import { HierarchyManager } from "../HierarchyManager";
import { Model } from "../Model";
import { StyleUtils } from "./StyleUtils";

/** Fired after the canvas background changes, so the grid can redraw in a contrasting color. */
export const STAGE_BACKGROUND_CHANGED = "STAGE_BACKGROUND_CHANGED";

/**
 * Paints the canvas background: the user's StageColor, tinted toward white for each level
 * drilled into. Every background change goes through here so the grid lines follow it.
 */
export function applyStageBackground(): void {
    const renderer = Model.getInstance().renderer;
    if (!renderer) return;
    const depth = HierarchyManager.getInstance().getHierarchy().length - 1;
    renderer.background.color = StyleUtils.getDepthTintedStageColor(depth);
    GlobalEventDispatcher.getInstance().dispatchEvent(STAGE_BACKGROUND_CHANGED);
}
