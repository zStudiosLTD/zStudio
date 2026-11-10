import "../../../../test-utils/load-renderer";
import * as PIXI from "pixi.js";
import { PivotInspector } from "./PivotInspector";
import { GlobalEventDispatcher } from "../../../GlobalEventDispatcher";

// PropertiesPanel starts each inspector's init() without waiting for it, so the panel can
// draw before the pivot buttons' textures have loaded.
describe("PivotInspector before its textures have loaded", () => {
  afterEach(() => jest.restoreAllMocks());

  it("draws nothing instead of throwing", () => {
    const target = new PIXI.Container();
    expect(new PivotInspector().buildUI(40, target, jest.fn(), jest.fn())).toBe(40);
  });

  it("asks for a redraw once they have loaded", async () => {
    jest.spyOn(PIXI.Assets, "load").mockResolvedValue(undefined as any);
    jest.spyOn(PIXI.Assets, "get").mockReturnValue(PIXI.Texture.EMPTY as any);
    const dispatch = jest.spyOn(GlobalEventDispatcher.getInstance(), "dispatchEvent");

    const inspector = new PivotInspector();
    expect(dispatch).not.toHaveBeenCalledWith("FORCE_RENDER");
    await inspector.loadAssets();

    expect(dispatch).toHaveBeenCalledWith("FORCE_RENDER");
    expect((inspector as any).pivotBtns.every((b: any) => b.view)).toBe(true);
  });
});
