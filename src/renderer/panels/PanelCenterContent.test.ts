import "../../test-utils/load-renderer";
import * as PIXI from "pixi.js";
import { Panel } from "./Panel";
import { Model } from "../Model";
import { setupModel, resetModel } from "../../test-utils";

/** A form-style panel holding one block of content of a given width. */
class FormPanel extends Panel {
  block = new PIXI.Graphics();
  constructor() {
    super("TestForm", false, false);
    this.centerContent = true;
    this.contents.addChild(this.block);
    this.setContentWidth(100);
  }
  setContentWidth(w: number) {
    this.block.clear().beginFill(0xffffff).drawRect(10, 30, w, 40).endFill();
  }
  get contentsX() { return this.contents.x; }
  fit(allowGrow = true) { return this.fitContentWidth(allowGrow); }
}

const PAD = Panel.CONTENT_PADDING;

describe("Panel centerContent", () => {
  let panel: FormPanel;
  beforeEach(() => {
    const model = setupModel();
    (model as any).renderer = { width: 2000, height: 1000 };
    panel = new FormPanel();
    panel.setBGSize(300, 400);
    panel.fit(); // first check only records the width
  });
  afterEach(() => resetModel());

  it("centers content narrower than the panel", () => {
    // block spans local x 10..110 → its left edge sits at (300 - 100) / 2
    expect(panel.contentsX + 10).toBe(100);
  });

  it("stays centered when the panel is resized", () => {
    panel.setBGSize(500, 400);
    panel.fit(false);
    expect(panel.contentsX + 10).toBe(200);
  });

  it("widens the panel when the content grows wider than it", () => {
    panel.setContentWidth(400);
    expect(panel.fit()).toBe(true);
    expect(panel.bgW).toBe(400 + PAD * 2);
    expect(panel.contentsX + 10).toBe(PAD);
  });

  it("lets the user make it narrower again: no re-widening while content is unchanged", () => {
    panel.setContentWidth(400);
    panel.fit();
    panel.setBGSize(250, 400);
    expect(panel.fit()).toBe(false);
    expect(panel.bgW).toBe(250);
  });

  it("does not widen while the user is dragging the edge", () => {
    panel.setContentWidth(400);
    expect(panel.fit(false)).toBe(false);
    expect(panel.bgW).toBe(300);
  });

  it("never widens on the first check, so a saved narrow width is kept", () => {
    const fresh = new FormPanel();
    fresh.setContentWidth(400);
    fresh.setBGSize(200, 400);
    expect(fresh.fit()).toBe(false);
    expect(fresh.bgW).toBe(200);
  });

  it("keeps a widened panel on screen", () => {
    (Model.getInstance() as any).renderer = { width: 600, height: 1000 };
    panel.view.x = 400;
    panel.setContentWidth(400);
    panel.fit();
    expect(panel.view.x + panel.bgW).toBeLessThanOrEqual(600);
  });
});
