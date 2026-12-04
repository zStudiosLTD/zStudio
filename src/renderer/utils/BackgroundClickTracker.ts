import * as PIXI from "pixi.js";
import { AssetsMap } from "./AssetsMap";

/**
 * Decides when two clicks on empty canvas count as a "go up one level" double-click.
 *
 * A pair counts only if both clicks:
 *  - are left-button presses on empty space (a press on an asset cancels the pair),
 *  - land within MAX_DISTANCE px of each other,
 *  - are real clicks, not drags: a first press that turns into a drag (selection box,
 *    canvas pan) cancels the pair,
 *  - are less than `thresholdMs` apart.
 * After a double-click fires, the pair resets, so a triple-click never goes up twice.
 */
export class BackgroundClickTracker {
  static readonly MAX_DISTANCE = 6;

  private lastDownTime = 0;
  private lastDownX = 0;
  private lastDownY = 0;
  private armed = false;

  /** Call on every canvas mousedown. Returns true when it completes a background double-click. */
  onDown(x: number, y: number, time: number, overAsset: boolean, thresholdMs: number): boolean {
    if (overAsset) {
      this.reset();
      return false;
    }
    const isDouble =
      this.armed &&
      time - this.lastDownTime < thresholdMs &&
      Math.abs(x - this.lastDownX) <= BackgroundClickTracker.MAX_DISTANCE &&
      Math.abs(y - this.lastDownY) <= BackgroundClickTracker.MAX_DISTANCE;
    if (isDouble) {
      this.reset();
      return true;
    }
    this.armed = true;
    this.lastDownTime = time;
    this.lastDownX = x;
    this.lastDownY = y;
    return false;
  }

  /** Call on mouseup: a press that moved too far was a drag, not a click. */
  onUp(x: number, y: number): void {
    if (
      Math.abs(x - this.lastDownX) > BackgroundClickTracker.MAX_DISTANCE ||
      Math.abs(y - this.lastDownY) > BackgroundClickTracker.MAX_DISTANCE
    ) {
      this.reset();
    }
  }

  reset(): void {
    this.armed = false;
    this.lastDownTime = 0;
  }

  /**
   * True if the global point is over one of the scene assets directly inside `top`.
   * Tests each child in its own local space, the same way PIXI hit-tests the asset's
   * hitArea, so it stays correct when the container is rotated, skewed or flipped.
   */
  static isOverChild(top: PIXI.Container | undefined, x: number, y: number): boolean {
    if (!top || top.destroyed) return false;
    const global = new PIXI.Point(x, y);
    for (const child of top.children as PIXI.Container[]) {
      if (!child.visible || child.destroyed) continue;
      if (!AssetsMap.get(child)) continue; // helpers (grid, guides) are not assets
      const local = child.toLocal(global);
      const hitArea = child.hitArea as { contains(x: number, y: number): boolean } | null;
      const hit = hitArea ? hitArea.contains(local.x, local.y) : child.getLocalBounds().contains(local.x, local.y);
      if (hit) return true;
    }
    return false;
  }
}
