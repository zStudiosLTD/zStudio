import "../../test-utils/load-renderer";
import * as PIXI from "pixi.js";
import { TextController, BitmapTextGradientData } from "./TextController";
import TextInput from "../components/text-input";
import { UndoManager, UndoTaskType } from "../UndoManager";
import { AssetsMap } from "../utils/AssetsMap";
import { setupModel, resetModel } from "../../test-utils";

const text = (t = "Hello", style = new PIXI.TextStyle({ fill: 0xff0000, fontSize: 20 })) => new TextController(t, style);

describe("BitmapTextGradientData", () => {
  it("gets and sets colors/percentages within bounds, -1 outside", () => {
    const g = new BitmapTextGradientData();
    g.setColor(1, 0x123456);
    g.setPercentage(0, 0.25);
    g.setColor(5, 1);
    g.setPercentage(-1, 1);
    expect([g.getColor(1), g.getPercentage(0), g.getColor(5), g.getPercentage(-1)]).toEqual([0x123456, 0.25, -1, -1]);
    expect(g.getPercentages()).toEqual([0.25, 1]);
  });
});

describe("TextController", () => {
  beforeEach(() => {
    setupModel();
    UndoManager.tasks = [];
    UndoManager.curreFrameTasks = [];
  });
  afterEach(() => {
    AssetsMap.clear();
    resetModel();
  });

  it("builds a PIXI.Text named 'label' and registers it", () => {
    const c = text("Hi");
    const v = c.getView() as PIXI.Text;
    expect(v).toBeInstanceOf(PIXI.Text);
    expect([v.text, v.name, v.style.fontSize]).toEqual(["Hi", "label", 20]);
    expect(AssetsMap.get(v)).toBe(c);
    expect(c.isVisual()).toBe(true);
  });

  it("copies the style so the caller's style object is not shared", () => {
    const style = new PIXI.TextStyle({ fontSize: 20 });
    const c = text("x", style);
    style.fontSize = 99;
    expect((c.getView() as PIXI.Text).style.fontSize).toBe(20);
  });

  it("detects solid vs gradient fills from the style", () => {
    expect(text().getCurrentFillType()).toBe("solid");
    const grad = new PIXI.TextStyle({ fill: [0xff0000, 0x0000ff], fillGradientStops: [0, 1] });
    const c = text("g", grad);
    expect(c.getCurrentFillType()).toBe("gradient");
    expect(c.getGradientData()!.percentages).toEqual([0, 1]);
  });

  it("refuses to build a bitmap-font text for a font that isn't loaded", () => {
    expect(() => new TextController("x", new PIXI.TextStyle({ fontFamily: "NoSuchFont" }), "bitmapFontLocked")).toThrow(/Bitmap font not loaded/);
  });

  it("isText recognizes Text, BitmapText-like and TextInput", () => {
    expect(TextController.isText(new PIXI.Text("a"))).toBe(true);
    expect(TextController.isText(new TextInput({}) as any)).toBe(true);
    expect(TextController.isText(new PIXI.Container())).toBe(false);
  });

  it("setText updates the text", () => {
    const c = text();
    c.setText("Changed");
    expect((c.getView() as PIXI.Text).text).toBe("Changed");
  });

  it.each([
    ["left", 0],
    ["center", 0.5],
    ["right", 1],
  ] as const)("setTextAlign(%s) aligns and anchors at x=%p", (align, ax) => {
    const c = text();
    c.setTextAlign(align);
    const v = c.getView() as PIXI.Text;
    expect([v.style.align, v.anchor.x, v.anchor.y]).toEqual([align, ax, 0.5]);
  });

  describe("fill and style", () => {
    it("applyFill applies the solid color or the gradient", () => {
      const c = text();
      const v = c.getView() as PIXI.Text;
      c.setSolidColorFill(0x00ff00);
      c.applyFill(false);
      expect(v.style.fill).toBe("#00ff00");
      c.setCurrentFillType("gradient");
      c.setGradientData({ colors: [0x111111, 0x222222], percentages: [0.2, 0.8], fillGradientType: PIXI.TEXT_GRADIENT.LINEAR_VERTICAL });
      c.applyFill(false);
      expect(v.style.fillGradientStops).toEqual([0.2, 0.8]);
      expect((v.style.fill as any[]).length).toBe(2);
    });

    it("setStyle records an undo task with the previous style, and undo restores it", () => {
      const c = text();
      const v = c.getView() as PIXI.Text;
      c.setStyle(new PIXI.TextStyle({ fontSize: 50, fill: 0x0000ff }));
      expect(v.style.fontSize).toBe(50);
      expect(UndoManager.curreFrameTasks[0].type).toBe(UndoTaskType.UNDO_TEXT_STYLE_CHANGE);
      UndoManager.update(10);
      UndoManager.undo();
      expect(v.style.fontSize).toBe(20);
    });

    it("setStyle without recordUndo records nothing", () => {
      text().setStyle(new PIXI.TextStyle({ fontSize: 50 }), false);
      expect(UndoManager.curreFrameTasks).toHaveLength(0);
    });

    it("saveStyleUndo propagates to other template instances via an event", () => {
      const c = text();
      const h = jest.fn();
      const g = require("../GlobalEventDispatcher").GlobalEventDispatcher.getInstance();
      g.addEventListener("PROPOGATE_SAVE_STYLE_UNDO", h);
      c.saveStyleUndo();
      c.saveStyleUndo(false);
      g.removeEventListener("PROPOGATE_SAVE_STYLE_UNDO", h);
      expect(h).toHaveBeenCalledTimes(1);
    });

    it("getProps returns a detached copy of the text style", () => {
      const c = text();
      const props = c.getProps();
      expect(props.type).toBe("textStyle");
      expect(props.data.fontSize).toBe(20);
      expect(props.data).not.toBe((c.getView() as PIXI.Text).style);
    });
  });

  describe("setType", () => {
    it("converts a text field into an input field in place, keeping text, name and parent", () => {
      const parent = new PIXI.Container();
      const c = text("Type here");
      parent.addChild(c.getView()!);
      c.setType("inputField");
      const v = c.getView()!;
      expect(v).toBeInstanceOf(TextInput);
      expect([(v as any).text, v.name, v.parent]).toEqual(["Type here", "label", parent]);
      expect(AssetsMap.get(v)).toBe(c);
    });

    it("converts back from input field to text field", () => {
      const parent = new PIXI.Container();
      const c = text("Round trip");
      parent.addChild(c.getView()!);
      c.setType("inputField");
      c.setType("textField");
      expect(c.getView()).toBeInstanceOf(PIXI.Text);
      expect((c.getView() as PIXI.Text).text).toBe("Round trip");
      expect(parent.children).toEqual([c.getView()]);
    });

    it("keeps its stacking position among siblings", () => {
      const parent = new PIXI.Container();
      const c = text();
      parent.addChild(c.getView()!);
      const above = parent.addChild(new PIXI.Container());
      c.setType("inputField");
      expect(parent.children).toEqual([c.getView(), above]);
    });

    it("is a no-op for the same type", () => {
      const c = text();
      const v = c.getView();
      c.setType("textField");
      expect(c.getView()).toBe(v);
    });
  });

  it("ignores keyboard nudges, drag-moves and resize (text is moved via its container)", () => {
    const c = text();
    const v = c.getView()!;
    c.onRightPressed("ArrowRight");
    c.moveDragTarget();
    c.onResize();
    expect(v.x).toBe(0);
  });
});
