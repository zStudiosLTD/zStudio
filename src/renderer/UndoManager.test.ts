import "../test-utils/load-renderer";
import { UndoManager, UndoTaskType, UndoTask, UndoTaskNames } from "./UndoManager";
import { GlobalEventDispatcher } from "./GlobalEventDispatcher";
import { Model } from "./Model";
import { AssetsMap } from "./utils/AssetsMap";
import { TemplatesManager } from "./utils/TemplatesManager";
import { OrientationProps } from "./utils/OrientationUtils";
import { TimeLineAsset } from "./TimelineAsset";
import { makeContainer, makeControllerStub, setupModel, resetModel } from "../test-utils";
import { Interactions } from "./Interactions";
import { UIUtils } from "./utils/UIUtils";

const orientations = (x: number) =>
  new Map([["landscape", Object.assign(new OrientationProps(), { x })]]);

const task = (type: string, data: any): UndoTask => ({ type, timestamp: 0, data });

// Flush curreFrameTasks into a batch on the undo stack.
const commitFrame = () => UndoManager.update(10);

const events = () => {
  const seen: string[] = [];
  const names = ["TASK_ADDED", "TASK_REMOVED", "FORCE_RENDER", "DISPLAY_UNDO_NOTIFICATION", "UNDO_TIMELINE_CHANGE"];
  const handlers = names.map((n) => [n, () => seen.push(n)] as const);
  handlers.forEach(([n, h]) => GlobalEventDispatcher.getInstance().addEventListener(n, h));
  return {
    seen,
    off: () => handlers.forEach(([n, h]) => GlobalEventDispatcher.getInstance().removeEventListener(n, h)),
  };
};

describe("UndoManager", () => {
  beforeEach(() => {
    setupModel();
    UndoManager.tasks = [];
    UndoManager.redoTasks = [];
    UndoManager.curreFrameTasks = [];
    UndoManager.currTimestamp = 0;
  });
  afterEach(() => {
    resetModel();
    AssetsMap.clear();
  });

  it("has a human-readable name for every task type", () => {
    for (const t of Object.values(UndoTaskType)) expect(UndoTaskNames.get(t)).toBeTruthy();
  });

  describe("addFunction + update (batching)", () => {
    it("collects tasks within a frame and commits them as one batch once 10 time units pass", () => {
      const a = makeControllerStub();
      const b = makeControllerStub();
      UndoManager.addFunction(task(UndoTaskType.RENAME_ASSET, { controller: a }));
      UndoManager.addFunction(task(UndoTaskType.RENAME_ASSET, { controller: b }));
      UndoManager.update(5);
      expect(UndoManager.tasks).toHaveLength(0);
      UndoManager.update(5);
      expect(UndoManager.tasks).toHaveLength(1);
      expect(UndoManager.tasks[0]).toHaveLength(2);
      expect(UndoManager.curreFrameTasks).toHaveLength(0);
    });

    it("dispatches TASK_ADDED only when something was committed", () => {
      const ev = events();
      commitFrame();
      expect(ev.seen).not.toContain("TASK_ADDED");
      UndoManager.addFunction(task(UndoTaskType.RENAME_ASSET, { controller: makeControllerStub() }));
      commitFrame();
      ev.off();
      expect(ev.seen).toContain("TASK_ADDED");
    });

    it("drops a duplicate (same type + controller) within the same frame", () => {
      const a = makeControllerStub();
      UndoManager.addFunction(task(UndoTaskType.RENAME_ASSET, { controller: a, oldName: "1" }));
      UndoManager.addFunction(task(UndoTaskType.RENAME_ASSET, { controller: a, oldName: "2" }));
      expect(UndoManager.curreFrameTasks).toHaveLength(1);
      expect((UndoManager.curreFrameTasks[0].data as any).oldName).toBe("1");
    });

    it("dedupes controller-less tasks by hierarchy string", () => {
      UndoManager.addFunction(task(UndoTaskType.UNDO_DELETE, { hierarchy: "{}" }));
      UndoManager.addFunction(task(UndoTaskType.UNDO_DELETE, { hierarchy: "{}" }));
      UndoManager.addFunction(task(UndoTaskType.UNDO_DELETE, { hierarchy: "{\"a\":1}" }));
      expect(UndoManager.curreFrameTasks).toHaveLength(2);
    });

    it("skips a RESTORE_TRANSFORM whose previous state equals one already on the stack", () => {
      const a = makeControllerStub();
      UndoManager.addFunction(task(UndoTaskType.RESTORE_TRANSFORM, { controller: a, prevOrientationProps: orientations(1) }));
      commitFrame();
      UndoManager.addFunction(task(UndoTaskType.RESTORE_TRANSFORM, { controller: a, prevOrientationProps: orientations(1) }));
      expect(UndoManager.curreFrameTasks).toHaveLength(0);
      UndoManager.addFunction(task(UndoTaskType.RESTORE_TRANSFORM, { controller: a, prevOrientationProps: orientations(2) }));
      expect(UndoManager.curreFrameTasks).toHaveLength(1);
    });

    it("addToLastQueue appends to the most recent committed batch", () => {
      const a = makeControllerStub();
      UndoManager.addFunction(task(UndoTaskType.RENAME_ASSET, { controller: a }));
      commitFrame();
      UndoManager.addFunction(task(UndoTaskType.UNDO_PASTE, { controller: makeControllerStub() }), true);
      expect(UndoManager.tasks).toHaveLength(1);
      expect(UndoManager.tasks[0]).toHaveLength(2);
    });

    it("addToLastQueue with an empty stack falls back to the current frame", () => {
      UndoManager.addFunction(task(UndoTaskType.UNDO_PASTE, { controller: makeControllerStub() }), true);
      expect(UndoManager.curreFrameTasks).toHaveLength(1);
    });

    it("any new task clears the redo stack", () => {
      UndoManager.redoTasks = [[task(UndoTaskType.RENAME_ASSET, { controller: makeControllerStub() })]];
      UndoManager.addFunction(task(UndoTaskType.RENAME_ASSET, { controller: makeControllerStub() }));
      expect(UndoManager.redoTasks).toHaveLength(0);
    });

    it("caps the undo stack at MAX_UNDO_STACK, dropping the oldest", () => {
      for (let i = 0; i < UndoManager.MAX_UNDO_STACK + 5; i++) {
        UndoManager.addFunction(task(UndoTaskType.RENAME_ASSET, { controller: makeControllerStub(), i }));
        commitFrame();
      }
      expect(UndoManager.tasks).toHaveLength(UndoManager.MAX_UNDO_STACK);
      expect((UndoManager.tasks[0][0].data as any).i).toBe(5);
    });
  });

  describe("undo", () => {
    it("with an empty stack just dispatches TASK_REMOVED + FORCE_RENDER", () => {
      const ev = events();
      UndoManager.undo();
      ev.off();
      expect(ev.seen).toEqual(["TASK_REMOVED", "FORCE_RENDER"]);
    });

    it("runs the handler for each task in the last batch and moves the batch to redo", () => {
      const parent = makeContainer();
      const a = makeContainer("a");
      const b = makeContainer("b");
      parent.addChild(a, b);
      UndoManager.addFunction(
        task(UndoTaskType.UNDO_MOVE_CHILD_TO_INDEX, { controller: makeControllerStub(), parent, child: b, fromIndex: 0 })
      );
      commitFrame();
      const ev = events();
      UndoManager.undo();
      ev.off();
      expect(parent.children).toEqual([b, a]);
      expect(UndoManager.tasks).toHaveLength(0);
      expect(UndoManager.redoTasks).toHaveLength(1);
      expect(ev.seen).toContain("DISPLAY_UNDO_NOTIFICATION");
      expect(ev.seen.slice(-2)).toEqual(["TASK_REMOVED", "FORCE_RENDER"]);
    });

    it("ignores task types with no handler", () => {
      UndoManager.tasks = [[task("notARealType", { controller: makeControllerStub() })]];
      expect(() => UndoManager.undo()).not.toThrow();
      expect(UndoManager.tasks).toHaveLength(0);
    });

    it("waits for async handlers before archiving the batch", async () => {
      const spy = jest.spyOn(UndoManager, "undoWrap").mockResolvedValue(true);
      UndoManager.tasks = [[task(UndoTaskType.UNDO_WRAP, { controller: makeControllerStub() })]];
      UndoManager.undo();
      expect(UndoManager.redoTasks).toHaveLength(0);
      await new Promise((r) => setTimeout(r, 0));
      expect(UndoManager.redoTasks).toHaveLength(1);
      spy.mockRestore();
    });
  });

  describe("redo", () => {
    it("with an empty redo stack only forces a render", () => {
      const ev = events();
      UndoManager.redo();
      ev.off();
      expect(ev.seen).toEqual(["FORCE_RENDER"]);
    });

    it("re-applies a transform and puts it back on the undo stack", () => {
      const ctrl = makeControllerStub({ view: makeContainer("v") }) as any;
      ctrl.setOrientations = jest.fn();
      ctrl.setTransformByOrientation = jest.fn();
      const after = orientations(42);
      UndoManager.redoTasks = [[task(UndoTaskType.RESTORE_TRANSFORM, { controller: ctrl, prevOrientationProps: orientations(0), afterOrientationProps: after })]];
      UndoManager.redo();
      expect(ctrl.setOrientations).toHaveBeenCalledWith(after);
      expect(UndoManager.tasks).toHaveLength(1);
      expect(UndoManager.redoTasks).toHaveLength(0);
    });

    it("leaves non-redoable tasks out of the round trip", () => {
      UndoManager.redoTasks = [[task(UndoTaskType.RENAME_ASSET, { controller: makeControllerStub() })]];
      UndoManager.redo();
      expect(UndoManager.tasks).toHaveLength(0);
      expect(UndoManager.redoTasks).toHaveLength(0);
    });
  });

  describe("handlers", () => {
    it("restoreTransform applies the previous orientation props", () => {
      const ctrl = makeControllerStub() as any;
      ctrl.setOrientations = jest.fn();
      ctrl.setTransformByOrientation = jest.fn();
      const prev = orientations(5);
      expect(UndoManager.restoreTransform({ controller: ctrl, prevOrientationProps: prev, parent: null })).toBe(true);
      expect(ctrl.setOrientations).toHaveBeenCalledWith(prev);
      expect(ctrl.setTransformByOrientation).toHaveBeenCalledWith(false);
    });

    it("restoreTransform re-targets to the live replacement when the original view was detached", () => {
      const oldParent = makeContainer();
      const live = makeContainer("hero");
      oldParent.addChild(live);
      const liveCtrl = makeControllerStub({ view: live }) as any;
      liveCtrl.setOrientations = jest.fn();
      liveCtrl.setTransformByOrientation = jest.fn();
      AssetsMap.set(live, liveCtrl);
      const detachedCtrl = makeControllerStub({ view: makeContainer("hero") }) as any;
      detachedCtrl.setOrientations = jest.fn();
      UndoManager.restoreTransform({ controller: detachedCtrl, prevOrientationProps: orientations(1), parent: oldParent });
      expect(liveCtrl.setOrientations).toHaveBeenCalled();
      expect(detachedCtrl.setOrientations).not.toHaveBeenCalled();
    });

    it("restoreTransform is a no-op without a view", () => {
      const ctrl = { getView: () => undefined } as any;
      expect(UndoManager.restoreTransform({ controller: ctrl, prevOrientationProps: new Map(), parent: null })).toBe(true);
    });

    it("redoRestoreTransform returns false when no after-state was recorded", () => {
      expect(UndoManager.redoRestoreTransform({ controller: makeControllerStub(), prevOrientationProps: new Map(), parent: null })).toBe(false);
    });

    it("undoAnimTransformFrame restores every animated property", () => {
      const ctrl = makeControllerStub() as any;
      ctrl.setTransform = jest.fn();
      ctrl.setAlpha = jest.fn();
      ctrl.setPivot = jest.fn();
      ctrl.setSkew = jest.fn();
      const prev = Object.assign(new (require("./TimelineAsset").AssetProps)(), { x: 1, y: 2, rotation: 3, scaleX: 4, scaleY: 5, alpha: 0.5, pivotX: 6, pivotY: 7 });
      UndoManager.undoAnimTransformFrame({ controller: ctrl, prevAssetProps: prev });
      expect(ctrl.setTransform).toHaveBeenCalledWith(1, 2, 3, 4, 5, false, false);
      expect(ctrl.setAlpha).toHaveBeenCalledWith(0.5, false, false);
      expect(ctrl.setPivot.mock.calls[0][0]).toMatchObject({ x: 6, y: 7 });
      expect(ctrl.setSkew).toHaveBeenCalledWith(0, 0, false, false);
    });

    it("restoreChildTimeline puts the timeline back into the template object", () => {
      const obj: any = { controllers: [], childrenTimelines: new Map(), cuePoints: new Map() };
      const tl = new TimeLineAsset();
      UndoManager.restoreChildTimeline({ controller: makeControllerStub(), obj, childTimelineName: "c", templateName: "t", timeline: tl });
      expect(obj.childrenTimelines.get("c")).toBe(tl);
    });

    it("undoDelete pastes the snapshot back at its index, temporarily rewinding to frame 0", () => {
      const model = Model.getInstance();
      model.currentFrame = 7;
      const frames: number[] = [];
      const spy = jest.spyOn(TemplatesManager, "pasteFromSceneData").mockImplementation(() => {
        frames.push(model.currentFrame);
        return undefined as any;
      });
      const parent = makeContainer();
      UndoManager.undoDelete({ controller: makeControllerStub(), parent, hierarchy: '{"a":1}', index: 3 });
      expect(spy).toHaveBeenCalledWith({ a: 1 }, parent, 3);
      expect(frames).toEqual([0]);
      expect(model.currentFrame).toBe(7);
      spy.mockRestore();
    });

    it("undoPaste keeps the original parent and index if the view is detached during snapshotting", async () => {
      const parent = makeContainer("parent");
      const view = makeContainer("pasted");
      parent.addChild(view);
      const controller = makeControllerStub({ view });
      const data: any = { controller };
      let finishSnapshot!: (hierarchy: string) => void;
      const snapshotSpy = jest.spyOn(Interactions, "createJsonCopyOfHierarchy").mockReturnValue(
        new Promise((resolve) => { finishSnapshot = resolve; })
      );
      const deleteSpy = jest.spyOn(UIUtils, "deleteAsset").mockResolvedValue(undefined);

      try {
        const undo = UndoManager.undoPaste(data);
        parent.removeChild(view);
        finishSnapshot("{}");
        await expect(undo).resolves.toBe(true);

        expect(data.parent).toBe(parent);
        expect(data.index).toBe(0);
      } finally {
        snapshotSpy.mockRestore();
        deleteSpy.mockRestore();
      }
    });

    it("redoUndoPaste needs the snapshot captured by undoPaste", () => {
      expect(UndoManager.redoUndoPaste({})).toBe(false);
      const spy = jest.spyOn(TemplatesManager, "pasteFromSceneData").mockImplementation(() => undefined as any);
      const parent = makeContainer();
      expect(UndoManager.redoUndoPaste({ hierarchy: "{}", parent })).toBe(true);
      expect(spy).toHaveBeenCalledWith({}, parent, -1);
      spy.mockRestore();
    });

    it("undoDefaultFontChange restores the font and notifies main", () => {
      const saved = Model.defaultFontStyle;
      const style = { fontFamily: "Comic Sans" };
      UndoManager.undoDefaultFontChange({ controller: makeControllerStub(), defaultFontStyle: style });
      expect(Model.defaultFontStyle).toBe(style);
      expect(Model.getInstance().electron.fromBrowser).toHaveBeenCalledWith({ message: "updateDefaultFontData", payload: style });
      Model.defaultFontStyle = saved;
    });

    it("renameAsset restores the old name via the live controller", () => {
      const view = makeContainer("new");
      const ctrl = makeControllerStub({ view }) as any;
      ctrl.setName = jest.fn();
      AssetsMap.set(view, ctrl);
      expect(UndoManager.renameAsset({ controller: ctrl, oldName: "old", newName: "new" })).toBe(true);
      expect(ctrl.setName).toHaveBeenCalledWith("old", false, false);
    });

    it("renameAsset returns false without a view", () => {
      expect(UndoManager.renameAsset({ controller: { getView: () => undefined } as any, oldName: "a", newName: "b" })).toBe(false);
    });

    it("restoreTemplateName swaps the names back", () => {
      const spy = jest.spyOn(TemplatesManager, "replaceName").mockImplementation(() => undefined as any);
      UndoManager.restoreTemplateName({ controller: makeControllerStub(), oldTemplateName: "old", newTemplateName: "new" });
      expect(spy).toHaveBeenCalledWith("new", "old", false);
      spy.mockRestore();
    });

    it("undoMoveChildToIndex clamps to the parent's child count", () => {
      const parent = makeContainer();
      const a = makeContainer("a");
      const b = makeContainer("b");
      parent.addChild(a, b);
      UndoManager.undoMoveChildToIndex({ controller: makeControllerStub(), parent, child: a, fromIndex: 99 });
      expect(parent.children).toEqual([b, a]);
    });

    it.each(["undoMoveChildUp", "undoMoveChildDown", "undoMoveChildToIndex"] as const)(
      "%s is a safe no-op on destroyed containers",
      (fn) => {
        const parent = makeContainer();
        const child = makeContainer();
        parent.addChild(child);
        child.destroy();
        expect((UndoManager as any)[fn]({ controller: makeControllerStub(), parent, child, fromIndex: 0 })).toBe(true);
      }
    );

    it("undoTimelineChange broadcasts the snapshot for the timeline panel to apply", () => {
      const handler = jest.fn();
      GlobalEventDispatcher.getInstance().addEventListener("UNDO_TIMELINE_CHANGE", handler);
      const controller = makeControllerStub() as any;
      const obj = new Map();
      UndoManager.undoTimelineChange({ controller, obj });
      GlobalEventDispatcher.getInstance().removeEventListener("UNDO_TIMELINE_CHANGE", handler);
      expect(handler).toHaveBeenCalledWith({ controller, obj });
    });

    it("undoBreak returns early when there are no children", () => {
      expect(UndoManager.undoBreak({ controller: makeControllerStub(), parent: makeContainer(), children: [], parenetTemplate: "", parentController: makeControllerStub() as any })).toBe(true);
    });
  });
});
