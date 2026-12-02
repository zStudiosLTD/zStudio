import "../../test-utils/load-renderer";
import * as PIXI from "pixi.js";
import { TemplatesManager } from "./TemplatesManager";
import { UIUtils } from "./UIUtils";
import { AssetsMap } from "./AssetsMap";
import { ContainerController } from "../entities/ContainerController";
import { SelectionManager } from "../entities/SelectionManager";
import { AssetHolderController, Orientation } from "../AssetHolderController";
import { GlobalEventDispatcher } from "../GlobalEventDispatcher";
import { HierarchyManager } from "../HierarchyManager";
import { Interactions } from "../Interactions";
import { Model } from "../Model";
import { PanelsManager } from "../PanelsManager";
import { UndoManager } from "../UndoManager";
import { McpRenderer } from "../McpRenderer";
import { setupModel, resetModel } from "../../test-utils";

// A core promise of zStudio: all instances of a template are the same thing, so a change to
// a child in one instance appears in every other. These tests build real controllers and make
// the same calls the editor does, then check the OTHER instances actually changed.
//
//   main ─┬─ cardA (Card) ─┬─ icon (Icon)     Card has three instances
//         ├─ cardB (Card) ─┼─ title (Title)
//         ├─ cardC (Card) ─┘
//         └─ other (Other) ── icon (OtherIcon)   same child name, unrelated template

describe("template instance propagation", () => {
  let main: PIXI.Container;
  let cardA: PIXI.Container;
  let cardB: PIXI.Container;
  let cardC: PIXI.Container;
  let other: PIXI.Container;
  let consoleError: jest.SpyInstance;
  let expectDrift = false;

  const make =(parent: PIXI.Container, name: string, template: string, type: any = "asset") => {
    const view = new PIXI.Container();
    view.name = name;
    parent.addChild(view);
    new ContainerController(name, type, template, view);
    return view;
  };
  const child = (parent: PIXI.Container, name: string) => parent.getChildByName(name) as PIXI.Container;
  const ctrl = (view: PIXI.Container) => AssetsMap.get(view) as ContainerController;
  const card = (name: string, parent = main) => {
    const view = make(parent, name, "Card");
    make(view, "icon", "Icon");
    make(view, "title", "Title");
    return view;
  };
  const transform = (v: PIXI.Container) => [v.x, v.y, v.rotation, v.scale.x, v.scale.y];
  const contents = (v: PIXI.Container) => v.children.map((c) => c.name).filter((n) => n !== "crosshair");
  const setOrientation = (o: Orientation) => { (AssetHolderController.getInstance() as any).orientation = o; };
  const flush = () => new Promise((r) => setTimeout(r, 0));

  /** A drag as the editor does it: snapshot for undo, then a propagating, undoable move. */
  const drag = (view: PIXI.Container, x: number, y: number, rotation = view.rotation, scale = view.scale.x) => {
    ctrl(view).recordOrientation(true);
    ctrl(view).setTransform(x, y, rotation, scale, scale, true, true);
  };

  beforeAll(() => {
    TemplatesManager.init();
    // The real PanelsManager can't be built headless (its inspectors load textures)
    jest.spyOn(PanelsManager, "getInstance").mockReturnValue(new Proxy({}, { get: () => jest.fn() }) as any);
  });
  afterAll(() => jest.restoreAllMocks());

  beforeEach(() => {
    setupModel();
    expectDrift = false;
    consoleError = jest.spyOn(console, "error").mockImplementation(() => {});
    const model = Model.getInstance();
    (model as any).renderer = { background: { color: 0 }, width: 800, height: 600 };
    model.currentFrame = 0;
    Model.savingInProgress = false;
    setOrientation(Orientation.LANDSCAPE);
    UndoManager.tasks = [];
    UndoManager.redoTasks = [];
    UndoManager.curreFrameTasks = [];
    main = new PIXI.Container();
    main.name = "main";
    new PIXI.Container().addChild(main);
    new ContainerController("main", "none", "Main", main);
    HierarchyManager.getInstance().setHierarchy([main]);
    cardA = card("cardA");
    cardB = card("cardB");
    cardC = card("cardC");
    other = make(main, "other", "Other");
    make(other, "icon", "OtherIcon");
    UndoManager.tasks = [];
    UndoManager.curreFrameTasks = [];
  });

  afterEach(() => {
    // A child-count mismatch makes listeners give up silently, so a test could pass while
    // propagation was skipped: fail any test that hit one without expecting to.
    const errors = consoleError.mock.calls.map((c) => String(c[0]));
    consoleError.mockClear();
    if (!expectDrift) expect(errors).toEqual([]);
    SelectionManager.getInstance().clearDragTargets();
    TemplatesManager.get().clear();
    AssetsMap.clear();
    HierarchyManager.getInstance().setHierarchy([]);
    resetModel();
    jest.restoreAllMocks();
    jest.spyOn(PanelsManager, "getInstance").mockReturnValue(new Proxy({}, { get: () => jest.fn() }) as any);
  });

  describe("moving a child", () => {
    it("applies position, rotation and scale to every other instance", () => {
      drag(child(cardA, "icon"), 40, 60, 0.5, 2);
      for (const c of [cardB, cardC]) expect(transform(child(c, "icon"))).toEqual([40, 60, 0.5, 2, 2]);
    });

    it("works from any instance, not just the first", () => {
      drag(child(cardC, "icon"), 7, 8);
      expect(transform(child(cardA, "icon")).slice(0, 2)).toEqual([7, 8]);
      expect(transform(child(cardB, "icon")).slice(0, 2)).toEqual([7, 8]);
    });

    it("keeps following repeated moves", () => {
      drag(child(cardA, "icon"), 1, 1);
      drag(child(cardB, "icon"), 2, 2);
      drag(child(cardA, "icon"), 3, 3);
      for (const c of [cardA, cardB, cardC]) expect(transform(child(c, "icon")).slice(0, 2)).toEqual([3, 3]);
    });

    it("moves only the matching child", () => {
      child(cardB, "title").position.set(5, 5);
      drag(child(cardA, "icon"), 40, 60);
      expect(transform(child(cardB, "title")).slice(0, 2)).toEqual([5, 5]);
    });

    it("leaves a same-named child of a different template alone", () => {
      drag(child(cardA, "icon"), 40, 60);
      expect(transform(child(other, "icon")).slice(0, 2)).toEqual([0, 0]);
    });

    it("doesn't move the instances themselves", () => {
      cardB.position.set(100, 200);
      drag(child(cardA, "icon"), 40, 60);
      expect(transform(cardB).slice(0, 2)).toEqual([100, 200]);
    });

    it("moving one instance of a template doesn't move the others: its place belongs to its parent", () => {
      drag(cardA, 300, 300);
      expect(transform(cardB).slice(0, 2)).toEqual([0, 0]);
      expect(transform(cardC).slice(0, 2)).toEqual([0, 0]);
    });

    it("carries the pivot across", () => {
      const icon = child(cardA, "icon");
      icon.pivot.set(12, 34);
      ctrl(icon).setTransform(1, 1, 0, 1, 1, true, false);
      for (const c of [cardB, cardC]) expect([child(c, "icon").pivot.x, child(c, "icon").pivot.y]).toEqual([12, 34]);
    });

    it("stays local when propagation is turned off", () => {
      ctrl(child(cardA, "icon")).setTransform(40, 60, 0, 1, 1, false, false);
      expect(transform(child(cardA, "icon")).slice(0, 2)).toEqual([40, 60]);
      expect(transform(child(cardB, "icon")).slice(0, 2)).toEqual([0, 0]);
    });

    it("is ignored while a save is in progress", () => {
      Model.savingInProgress = true;
      const icon = child(cardA, "icon");
      ctrl(icon).setTransform(40, 60, 0, 1, 1, true, false);
      // Dispatched directly too, in case a caller's own check is what stopped it above
      icon.position.set(50, 70);
      GlobalEventDispatcher.getInstance().dispatchEvent("PROPERTIES_CHANGED", { target: icon, recordUndo: false });
      expect(transform(child(cardB, "icon")).slice(0, 2)).toEqual([0, 0]);
    });

    it("marks the scene as having unsaved changes", () => {
      const model = Model.getInstance();
      model.unsavedChanges = false;
      (model.electron.fromBrowser as jest.Mock).mockClear();
      drag(child(cardA, "icon"), 40, 60);
      expect(model.electron.fromBrowser).toHaveBeenCalledWith({ message: "unsaved_changes", payload: true });
    });

    it("does not loop: each other instance updates once per move", () => {
      const spies = [cardB, cardC].map((c) => jest.spyOn(ctrl(child(c, "icon")), "setTransform"));
      ctrl(child(cardA, "icon")).setTransform(40, 60, 0, 1, 1, true, false);
      for (const s of spies) expect(s).toHaveBeenCalledTimes(1);
    });
  });

  describe("moving a child in nested templates", () => {
    // Deck contains a Card; deckA and deckB are instances, and cardA is also a loose Card
    let deckA: PIXI.Container;
    let deckB: PIXI.Container;
    beforeEach(() => {
      deckA = make(main, "deckA", "Deck");
      card("card", deckA);
      deckB = make(main, "deckB", "Deck");
      card("card", deckB);
    });

    it("reaches instances inside other parents", () => {
      drag(child(child(deckA, "card"), "icon"), 11, 22);
      for (const c of [cardA, cardB, child(deckB, "card")]) {
        expect(transform(child(c, "icon")).slice(0, 2)).toEqual([11, 22]);
      }
    });

    it("works from a loose instance into nested ones", () => {
      drag(child(cardA, "icon"), 11, 22);
      for (const d of [deckA, deckB]) expect(transform(child(child(d, "card"), "icon")).slice(0, 2)).toEqual([11, 22]);
    });

    it("moves the nested instance across its parent template, but not loose instances", () => {
      drag(child(deckA, "card"), 50, 50);
      expect(transform(child(deckB, "card")).slice(0, 2)).toEqual([50, 50]);
      expect(transform(cardA).slice(0, 2)).toEqual([0, 0]);
    });
  });

  describe("orientations", () => {
    const stored = (v: PIXI.Container, o: Orientation) => ctrl(v).orientationProps.get(o);

    it("stores the move in the current orientation on every instance", () => {
      setOrientation(Orientation.PORTRAIT);
      drag(child(cardA, "icon"), 40, 60);
      for (const c of [cardB, cardC]) {
        expect(stored(child(c, "icon"), Orientation.PORTRAIT)).toMatchObject({ x: 40, y: 60 });
      }
    });

    it("doesn't touch the other orientation on any instance", () => {
      setOrientation(Orientation.PORTRAIT);
      drag(child(cardA, "icon"), 40, 60);
      for (const c of [cardA, cardB, cardC]) {
        expect(stored(child(c, "icon"), Orientation.LANDSCAPE)).toMatchObject({ x: 0, y: 0 });
      }
    });

    it("copying a layout to the other orientation copies it on every instance", () => {
      drag(child(cardA, "icon"), 40, 60);
      GlobalEventDispatcher.getInstance().dispatchEvent("COPY_ORIENTATION", child(cardA, "icon"));
      for (const c of [cardA, cardB, cardC]) {
        expect(stored(child(c, "icon"), Orientation.PORTRAIT)).toMatchObject({ x: 40, y: 60 });
      }
    });

    it("keeps separate layouts per orientation in every instance", () => {
      drag(child(cardA, "icon"), 1, 1);
      setOrientation(Orientation.PORTRAIT);
      drag(child(cardA, "icon"), 2, 2);
      for (const c of [cardB, cardC]) {
        expect(stored(child(c, "icon"), Orientation.LANDSCAPE)).toMatchObject({ x: 1, y: 1 });
        expect(stored(child(c, "icon"), Orientation.PORTRAIT)).toMatchObject({ x: 2, y: 2 });
      }
    });
  });

  describe("undo", () => {
    const commit = () => UndoManager.update(10);

    it("re-applying the stored transform re-applies it on every instance", () => {
      drag(child(cardA, "icon"), 40, 60);
      for (const c of [cardA, cardB, cardC]) child(c, "icon").position.set(999, 999);
      ctrl(child(cardA, "icon")).setTransformByOrientation(true);
      for (const c of [cardA, cardB, cardC]) expect(transform(child(c, "icon")).slice(0, 2)).toEqual([40, 60]);
    });

    it("taking an undo snapshot takes it on every instance", () => {
      const spies = [cardB, cardC].map((c) => jest.spyOn(ctrl(child(c, "icon")), "recordOrientation"));
      ctrl(child(cardA, "icon")).recordOrientation(true);
      for (const s of spies) expect(s).toHaveBeenCalledWith(false);
    });

    it("restores every instance after a move", () => {
      child(cardA, "icon").position.set(0, 0);
      drag(child(cardA, "icon"), 40, 60);
      commit();
      UndoManager.undo();
      commit();
      for (const c of [cardA, cardB, cardC]) expect(transform(child(c, "icon")).slice(0, 2)).toEqual([0, 0]);
    });

    it("restores every instance to the previous move, not the original", () => {
      drag(child(cardA, "icon"), 10, 10);
      commit();
      drag(child(cardA, "icon"), 40, 60);
      commit();
      UndoManager.undo();
      commit();
      for (const c of [cardA, cardB, cardC]) expect(transform(child(c, "icon")).slice(0, 2)).toEqual([10, 10]);
    });

    it("restores every instance when undoing from a move made in another instance", () => {
      drag(child(cardC, "icon"), 40, 60);
      commit();
      UndoManager.undo();
      commit();
      expect(transform(child(cardA, "icon")).slice(0, 2)).toEqual([0, 0]);
    });
  });

  describe("other child properties", () => {
    it("alpha", () => {
      ctrl(child(cardA, "icon")).setAlpha(0.25, true, false);
      for (const c of [cardB, cardC]) expect(child(c, "icon").alpha).toBe(0.25);
      expect(child(other, "icon").alpha).toBe(1);
    });

    it("visibility", () => {
      ctrl(child(cardA, "icon")).setVisible(false, true, false);
      for (const c of [cardB, cardC]) expect(child(c, "icon").visible).toBe(false);
      expect(child(other, "icon").visible).toBe(true);
    });

    it("type and guide/editor flags, when a change is dispatched", () => {
      const icon = ctrl(child(cardA, "icon"));
      icon.type = "btn";
      icon.guide = true;
      icon.editorOnly = true;
      icon.setTransform(1, 1, 0, 1, 1, true, false);
      for (const c of [cardB, cardC]) {
        expect(ctrl(child(c, "icon"))).toMatchObject({ type: "btn", guide: true, editorOnly: true });
      }
    });

    it("timeline play-on-start and looping", () => {
      const icon = ctrl(child(cardA, "icon"));
      icon.setLoopingValue(true, false);
      icon.setPlayOnStartValue(true, true);
      for (const c of [cardB, cardC]) {
        expect(ctrl(child(c, "icon")).getPlayOnStartValue()).toBe(true);
        expect(ctrl(child(c, "icon")).getLoopingValue()).toBe(true);
      }
    });
  });

  describe("layer order", () => {
    it("the Hierarchy panel's up and down arrows reorder every instance", () => {
      const dispatcher = GlobalEventDispatcher.getInstance();
      dispatcher.dispatchEvent("ITEM_HIERARCHY_CHANGED", { child: child(cardA, "icon"), dir: "up" });
      for (const c of [cardA, cardB, cardC]) expect(contents(c)).toEqual(["title", "icon"]);
      dispatcher.dispatchEvent("ITEM_HIERARCHY_CHANGED", { child: child(cardB, "icon"), dir: "down" });
      for (const c of [cardA, cardB, cardC]) expect(contents(c)).toEqual(["icon", "title"]);
    });

    it("raise and lower reorder every instance", () => {
      Interactions.raiseChildIndex(cardA, [child(cardA, "icon")]);
      for (const c of [cardA, cardB, cardC]) expect(contents(c)).toEqual(["title", "icon"]);
      Interactions.lowerChildIndex(cardB, [child(cardB, "icon")]);
      for (const c of [cardA, cardB, cardC]) expect(contents(c)).toEqual(["icon", "title"]);
    });

    it("reordering via drag reorders every instance", () => {
      make(cardA, "badge", "Badge");
      UIUtils.addAssetToAllTemplateInstances(ctrl(child(cardA, "badge")), -1);
      Interactions.reorderChild(cardA, child(cardA, "badge"), child(cardA, "icon"), false);
      for (const c of [cardA, cardB, cardC]) expect(contents(c)).toEqual(["badge", "icon", "title"]);
    });

    it("leaves a different template's order alone", () => {
      make(other, "extra", "Extra");
      Interactions.raiseChildIndex(cardA, [child(cardA, "icon")]);
      expect(contents(other)).toEqual(["icon", "extra"]);
    });
  });

  describe("changing a template's children", () => {
    it("adding a child adds it to every instance", () => {
      const badge = make(cardA, "badge", "Badge");
      UIUtils.addAssetToAllTemplateInstances(ctrl(badge), -1);
      for (const c of [cardB, cardC]) expect(contents(c)).toEqual(["icon", "title", "badge"]);
      expect(contents(other)).toEqual(["icon"]);
    });

    it("an added child then moves with the others", () => {
      const badge = make(cardA, "badge", "Badge");
      UIUtils.addAssetToAllTemplateInstances(ctrl(badge), -1);
      drag(badge, 9, 9);
      for (const c of [cardB, cardC]) expect(transform(child(c, "badge")).slice(0, 2)).toEqual([9, 9]);
    });

    it("deleting a child removes it from every instance", async () => {
      await UIUtils.deleteAsset(ctrl(child(cardA, "icon")));
      for (const c of [cardA, cardB, cardC]) expect(contents(c)).toEqual(["title"]);
      expect(contents(other)).toEqual(["icon"]);
    });

    it("renaming a child renames it in every instance, and it keeps moving together", () => {
      const icon = child(cardA, "icon");
      icon.name = "logo";
      UIUtils.updateToAllTemplateInstances({ target: icon, oldName: "icon", newName: "logo" });
      for (const c of [cardB, cardC]) expect(contents(c)).toEqual(["logo", "title"]);
      drag(icon, 5, 5);
      for (const c of [cardB, cardC]) expect(transform(child(c, "logo")).slice(0, 2)).toEqual([5, 5]);
    });

    it("moving a child into another container moves it in every instance of the old parent", async () => {
      const dest = make(main, "dest", "Dest");
      const title = child(cardA, "title");
      HierarchyManager.getInstance().setHierarchy([main, cardA]);
      SelectionManager.getInstance().addDragTarget(title);
      GlobalEventDispatcher.getInstance().dispatchEvent("MOVE_ASSET", { assets: [title], newParent: dest });
      await flush();
      await flush();
      expect(contents(dest)).toEqual(["title"]);
      for (const c of [cardA, cardB, cardC]) expect(contents(c)).toEqual(["icon"]);
    });

    it("wrapping children wraps them in every instance, keeping their layout", async () => {
      // Instances differ for a moment while the wrap is applied one at a time
      expectDrift = true;
      drag(child(cardA, "icon"), 40, 60);
      GlobalEventDispatcher.getInstance().dispatchEvent("WRAP_CONTAINER", { topAsset: cardA, dragTargets: [child(cardA, "icon"), child(cardA, "title")] });
      await flush();
      await flush();
      const wrapperName = contents(cardA)[0]!;
      expect(contents(cardA)).toHaveLength(1);
      const icon = child(child(cardA, wrapperName), "icon");
      for (const c of [cardB, cardC]) {
        expect(contents(c)).toEqual([wrapperName]);
        const wrapper = child(c, wrapperName);
        expect(contents(wrapper).sort()).toEqual(["icon", "title"]);
        expect(transform(child(wrapper, "icon"))).toEqual(transform(icon));
      }
    });

    it("wrapping all of a template's children leaves it one child: a new template, shared by every instance", async () => {
      expectDrift = true; // instances differ for a moment while the wrap is applied
      const dTemplate = ctrl(child(cardA, "icon")).templateName;
      const gTemplate = ctrl(child(cardA, "title")).templateName;

      GlobalEventDispatcher.getInstance().dispatchEvent("WRAP_CONTAINER", { topAsset: cardA, dragTargets: [child(cardA, "icon"), child(cardA, "title")] });
      await flush();
      await flush();

      const instances = [cardA, cardB, cardC];
      const wrapperName = contents(cardA)[0]!;
      const newTemplate = ctrl(child(cardA, wrapperName)).templateName;
      expect(["Card", dTemplate, gTemplate]).not.toContain(newTemplate);

      for (const c of instances) {
        // The instance's template now has exactly one child...
        expect(contents(c)).toEqual([wrapperName]);
        // ...of the same new template everywhere...
        const wrapper = child(c, wrapperName);
        expect(ctrl(wrapper).templateName).toBe(newTemplate);
        // ...which holds the original children, still of their own templates
        expect(ctrl(child(wrapper, "icon")).templateName).toBe(dTemplate);
        expect(ctrl(child(wrapper, "title")).templateName).toBe(gTemplate);
      }
      const wrappers = TemplatesManager.getAllControllers(newTemplate).map((w) => w.getView());
      expect(wrappers).toHaveLength(instances.length);
      for (const c of instances) expect(wrappers).toContain(child(c, wrapperName));
      expect(TemplatesManager.getAllControllers("Card")).toHaveLength(instances.length);
    });

    describe("wrap_elements over MCP", () => {
      beforeEach(() => {
        expectDrift = true; // same momentary difference as the editor's wrap
        HierarchyManager.getInstance().setHierarchy([main, cardA]);
      });

      it("wraps in every instance under the requested names", async () => {
        const result = await McpRenderer.handle("wrap_elements", { names: ["icon", "title"], name: "group", templateName: "GroupT" });
        expect(result).toMatchObject({ ok: true, data: { name: "group", templateName: "GroupT", path: "cardA/group" } });
        for (const c of [cardA, cardB, cardC]) {
          expect(contents(c)).toEqual(["group"]);
          expect(contents(child(c, "group")).sort()).toEqual(["icon", "title"]);
          expect(ctrl(child(c, "group")).templateName).toBe("GroupT");
        }
      });

      it("leaves every instance moving together afterwards", async () => {
        await McpRenderer.handle("wrap_elements", { names: ["icon", "title"], name: "group" });
        drag(child(child(cardA, "group"), "icon"), 40, 60);
        for (const c of [cardB, cardC]) expect(transform(child(child(c, "group"), "icon")).slice(0, 2)).toEqual([40, 60]);
        drag(child(cardC, "group"), 5, 6);
        for (const c of [cardA, cardB]) expect(transform(child(c, "group")).slice(0, 2)).toEqual([5, 6]);
      });

      it("wraps only the named children", async () => {
        await McpRenderer.handle("wrap_elements", { names: ["icon"], name: "group" });
        for (const c of [cardA, cardB, cardC]) {
          expect(contents(c).sort()).toEqual(["group", "title"]);
          expect(contents(child(c, "group"))).toEqual(["icon"]);
        }
      });

      it("refuses to wrap a container from inside itself, changing nothing", async () => {
        const result = await McpRenderer.handle("wrap_elements", { names: ["cardA"], name: "group" });
        expect(result.ok).toBe(false);
        expect(result.error).toMatch(/inside itself/);
        expect(contents(main)).toEqual(["cardA", "cardB", "cardC", "other"]);
      });
    });
  });

  describe("instances created later", () => {
    const instantiate = () => Interactions.instantiateTemplate(ctrl(cardA))!.getView()!;

    it("a new instance follows later moves, and leads them too", () => {
      const fresh = instantiate();
      expect(contents(fresh)).toEqual(["icon", "title"]);
      drag(child(cardA, "icon"), 40, 60);
      expect(transform(child(fresh, "icon")).slice(0, 2)).toEqual([40, 60]);
      drag(child(fresh, "icon"), 70, 80);
      for (const c of [cardA, cardB, cardC]) expect(transform(child(c, "icon")).slice(0, 2)).toEqual([70, 80]);
    });

    it("a new instance starts with the template's current layout", () => {
      drag(child(cardA, "icon"), 40, 60);
      expect(transform(child(instantiate(), "icon")).slice(0, 2)).toEqual([40, 60]);
    });

    it("ignores an instantiate request from a destroyed template view", () => {
      const source = ctrl(cardA);
      const controllerCount = TemplatesManager.getAllControllers("Card").length;
      source.getView()!.destroy({ children: true });

      expect(Interactions.instantiateTemplate(source)).toBeNull();
      expect(TemplatesManager.getAllControllers("Card")).toHaveLength(controllerCount);
    });

    it("a deleted instance drops out, and the rest keep moving together", async () => {
      await UIUtils.deleteAsset(ctrl(cardB));
      expect(contents(main)).toEqual(["cardA", "cardC", "other"]);
      expect(TemplatesManager.getAllControllers("Card")).toHaveLength(2);
      drag(child(cardA, "icon"), 40, 60);
      expect(transform(child(cardC, "icon")).slice(0, 2)).toEqual([40, 60]);
      drag(child(cardC, "icon"), 70, 80);
      expect(transform(child(cardA, "icon")).slice(0, 2)).toEqual([70, 80]);
    });
  });

  describe("instances whose children have drifted apart", () => {
    // Listeners compare child counts and skip an instance that differs. Only that instance:
    // the others must still update, wherever it sits in the list.
    const desync = (view: PIXI.Container) => { view.addChild(new PIXI.Container()); };
    beforeEach(() => { expectDrift = true; });

    it("doesn't throw, and reports the mismatch", () => {
      desync(cardB);
      expect(() => drag(child(cardA, "icon"), 40, 60)).not.toThrow();
      expect(console.error).toHaveBeenCalledWith("numChildren != parentChildren.length");
    });

    it("still updates instances listed before the out-of-sync one", () => {
      desync(cardC);
      drag(child(cardA, "icon"), 40, 60);
      expect(transform(child(cardB, "icon")).slice(0, 2)).toEqual([40, 60]);
    });

    it("still updates instances listed after the out-of-sync one", () => {
      desync(cardB);
      drag(child(cardA, "icon"), 40, 60);
      expect(transform(child(cardC, "icon")).slice(0, 2)).toEqual([40, 60]);
    });

    it("skips only the out-of-sync instance itself", () => {
      desync(cardB);
      drag(child(cardA, "icon"), 40, 60);
      expect(transform(child(cardB, "icon")).slice(0, 2)).toEqual([0, 0]);
    });

    it("the same goes for alpha, visibility and timeline flags", () => {
      desync(cardB);
      const icon = ctrl(child(cardA, "icon"));
      icon.setAlpha(0.25, true, false);
      icon.setVisible(false, true, false);
      icon.setLoopingValue(true, false);
      icon.setPlayOnStartValue(true, true);
      const last = child(cardC, "icon");
      expect(last.alpha).toBe(0.25);
      expect(last.visible).toBe(false);
      expect(ctrl(last).getPlayOnStartValue()).toBe(true);
    });
  });
});
