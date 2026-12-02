import "../../../test-utils/load-renderer";
import { TimelineSelectionManager } from "./TimelineSelectionManager";
import { TemplatesManager } from "../../utils/TemplatesManager";
import { AssetsMap } from "../../utils/AssetsMap";
import { AssetProps, TimeLineAsset } from "../../TimelineAsset";
import { makeContainer } from "../../../test-utils";

const props = (o: Partial<AssetProps> = {}) => Object.assign(new AssetProps(), o);

// A child layer inside a parent template, with its own timeline registered.
const layer = (templateName: string, childName: string) => {
  const parentView = makeContainer();
  AssetsMap.set(parentView, { templateName } as any);
  const view = makeContainer(childName);
  parentView.addChild(view);
  const controller = { getView: () => view } as any;
  const t = new TimeLineAsset();
  t.setKeyFrame(0, 0, 0, 0, 1, 1, 1, 0, 0, "none", 9);
  t.setKeyFrame(10, 0, 0, 0, 1, 1, 1, 0, 0, "none", 19);
  TemplatesManager.addController(templateName, {} as any);
  TemplatesManager.setChildTimeline(templateName, childName, t);
  return { controller, timeline: t };
};

describe("TimelineSelectionManager", () => {
  const sm = TimelineSelectionManager.getInstance();
  afterEach(() => {
    sm.clearSelection();
    sm.clearClipboard();
    TemplatesManager.get().clear();
    AssetsMap.clear();
  });

  it("is a singleton", () => {
    expect(TimelineSelectionManager.getInstance()).toBe(sm);
  });

  it("adds, de-duplicates, queries and removes keyframes", () => {
    const c = { getView: () => makeContainer() } as any;
    sm.addKeyframe(c, 0, props());
    sm.addKeyframe(c, 0, props());
    sm.addKeyframe(c, 5, props());
    expect(sm.getSelectionCount()).toBe(2);
    expect(sm.isKeyframeSelected(c, 5)).toBe(true);
    sm.removeKeyframe(c, 5);
    expect(sm.isKeyframeSelected(c, 5)).toBe(false);
    expect(sm.getSelectionCount()).toBe(1);
  });

  it("getSelectedKeyframes returns a copy", () => {
    sm.addKeyframe({} as any, 0, props());
    sm.getSelectedKeyframes().pop();
    expect(sm.getSelectionCount()).toBe(1);
  });

  it("getSelectedControllers returns unique controllers", () => {
    const a = {} as any;
    const b = {} as any;
    sm.addKeyframe(a, 0, props());
    sm.addKeyframe(a, 1, props());
    sm.addKeyframe(b, 0, props());
    expect(sm.getSelectedControllers()).toEqual([a, b]);
  });

  it("setEasingForSelection writes the easing into the layer's timeline", () => {
    const { controller, timeline } = layer("hero", "arm");
    sm.addKeyframe(controller, 10, timeline.frames.get(10)!);
    sm.setEasingForSelection("easeIn");
    expect(timeline.frames.get(10)!.easing).toBe("easeIn");
    expect(timeline.frames.get(0)!.easing).toBe("none");
  });

  it("deleteSelectedKeyframes removes the frames and clears the selection", () => {
    const { controller, timeline } = layer("hero", "arm");
    sm.addKeyframe(controller, 10, timeline.frames.get(10)!);
    sm.deleteSelectedKeyframes();
    expect(timeline.frames.has(10)).toBe(false);
    expect(sm.getSelectionCount()).toBe(0);
  });

  it("easing/delete skip keyframes whose view is detached or whose parent has no controller", () => {
    const detached = { getView: () => makeContainer("x") } as any;
    const orphanParent = makeContainer();
    const orphanView = makeContainer("y");
    orphanParent.addChild(orphanView);
    const orphan = { getView: () => orphanView } as any;
    sm.addKeyframe(detached, 0, props());
    sm.addKeyframe(orphan, 0, props());
    expect(() => sm.setEasingForSelection("x")).not.toThrow();
    expect(() => sm.deleteSelectedKeyframes()).not.toThrow();
  });

  describe("copySelection", () => {
    it("returns false with nothing selected", () => {
      expect(sm.copySelection()).toBe(false);
    });

    it("stores keyframes relative to the earliest selected frame", () => {
      const a = { getView: () => makeContainer("arm") } as any;
      const b = { getView: () => makeContainer("leg") } as any;
      sm.addKeyframe(a, 10, props({ x: 5, endFrame: 14, easing: "easeOut" }));
      sm.addKeyframe(b, 20, props({ y: 7, endFrame: 30 }));
      expect(sm.copySelection()).toBe(true);
      expect(sm.getClipboard()).toEqual([
        expect.objectContaining({ layerName: "arm", relativeStart: 0, relativeEnd: 4, x: 5, easing: "easeOut" }),
        expect.objectContaining({ layerName: "leg", relativeStart: 10, relativeEnd: 20, y: 7 }),
      ]);
    });

    it("clearClipboard empties it", () => {
      sm.addKeyframe({ getView: () => makeContainer("a") } as any, 0, props());
      sm.copySelection();
      sm.clearClipboard();
      expect(sm.getClipboard()).toEqual([]);
    });
  });
});
