import { HierarchyManager } from "./HierarchyManager";
import { GlobalEventDispatcher } from "./GlobalEventDispatcher";
import { makeContainer, makeTree } from "../test-utils";

describe("HierarchyManager", () => {
  let hm: HierarchyManager;
  beforeEach(() => {
    hm = new HierarchyManager();
  });

  it("getInstance returns a singleton", () => {
    expect(HierarchyManager.getInstance()).toBe(HierarchyManager.getInstance());
  });

  it("addAsset pushes onto the stack and getTop returns the last one", () => {
    const a = makeContainer("a");
    const b = makeContainer("b");
    hm.addAsset(a);
    hm.addAsset(b);
    expect(hm.getHierarchy()).toEqual([a, b]);
    expect(hm.getTop()).toBe(b);
  });

  it("getTop is undefined on an empty stack", () => {
    expect(hm.getTop()).toBeUndefined();
  });

  it("removeAsset removes only that container", () => {
    const [a, b, c] = ["a", "b", "c"].map(makeContainer);
    hm.setHierarchy([a, b, c]);
    hm.removeAsset(b);
    expect(hm.getHierarchy()).toEqual([a, c]);
    hm.removeAsset(makeContainer("unknown"));
    expect(hm.getHierarchy()).toEqual([a, c]);
  });

  it("removeAssetAndRedoHierarchy truncates from that container onward", () => {
    const [a, b, c] = ["a", "b", "c"].map(makeContainer);
    hm.setHierarchy([a, b, c]);
    hm.removeAssetAndRedoHierarchy(b);
    expect(hm.getHierarchy()).toEqual([a]);
  });

  it("removeAssetAndRedoHierarchy ignores unknown containers", () => {
    const a = makeContainer("a");
    hm.setHierarchy([a]);
    hm.removeAssetAndRedoHierarchy(makeContainer());
    expect(hm.getHierarchy()).toEqual([a]);
  });

  it("popTop removes and returns the top", () => {
    const [a, b] = ["a", "b"].map(makeContainer);
    hm.setHierarchy([a, b]);
    expect(hm.popTop()).toBe(b);
    expect(hm.getHierarchy()).toEqual([a]);
  });

  it("backToTop keeps only the root and dispatches DRILL_DOWN", () => {
    const listener = jest.fn();
    GlobalEventDispatcher.getInstance().addEventListener("DRILL_DOWN", listener);
    const [a, b, c] = ["a", "b", "c"].map(makeContainer);
    hm.setHierarchy([a, b, c]);
    hm.backToTop();
    GlobalEventDispatcher.getInstance().removeEventListener("DRILL_DOWN", listener);
    expect(hm.getHierarchy()).toEqual([a]);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("enterContainer builds the path from below the stage root down to the view", () => {
    const { byName } = makeTree({
      name: "stage",
      children: [{ name: "holder", children: [{ name: "child", children: [{ name: "leaf" }] }] }],
    });
    const events: string[] = [];
    const onReset = () => events.push("RESET_TO_FRAME_ZERO");
    const onDrill = () => events.push("DRILL_DOWN");
    const g = GlobalEventDispatcher.getInstance();
    g.addEventListener("RESET_TO_FRAME_ZERO", onReset);
    g.addEventListener("DRILL_DOWN", onDrill);

    hm.enterContainer(byName.get("leaf")!);

    g.removeEventListener("RESET_TO_FRAME_ZERO", onReset);
    g.removeEventListener("DRILL_DOWN", onDrill);
    // The parentless root (stage) is not included.
    expect(hm.getHierarchy().map((c) => c.name)).toEqual(["holder", "child", "leaf"]);
    expect(events).toEqual(["RESET_TO_FRAME_ZERO", "DRILL_DOWN"]);
  });

  it("getHierarchyForAsset returns the full ancestor chain including the root", () => {
    const { byName } = makeTree({ name: "root", children: [{ name: "a", children: [{ name: "b" }] }] });
    expect(hm.getHierarchyForAsset(byName.get("b")!).map((c) => c.name)).toEqual(["root", "a", "b"]);
  });
});
