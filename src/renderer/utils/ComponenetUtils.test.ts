import "../../test-utils/load-renderer";
import * as PIXI from "pixi.js";
import { ComponentUtils } from "./ComponenetUtils";
import { makeContainer, setupModel } from "../../test-utils";

describe("ComponentUtils.createColorPicker", () => {
  beforeEach(() => {
    setupModel();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("ignores the color result if its swatch was destroyed while the picker was open", () => {
    let onSelect: Function | undefined;
    jest.spyOn(ComponentUtils.colorPicker, "show").mockImplementation((_x, _y, callback) => {
      onSelect = callback;
    });
    const onChange = jest.fn();
    const parent = makeContainer();
    ComponentUtils.createColorPicker(parent, "Color", 0, 0xffffff, onChange);

    const swatch = parent.children.find((child) => child instanceof PIXI.Graphics) as PIXI.Graphics;
    swatch.emit("pointerdown", {} as any);
    swatch.destroy();

    expect(() => onSelect!("#ff0000")).not.toThrow();
    expect(onChange).toHaveBeenCalledWith(0xff0000);
  });
});
