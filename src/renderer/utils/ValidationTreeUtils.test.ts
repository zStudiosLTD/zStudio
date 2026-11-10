import "../../test-utils/load-renderer";
import { ValidationTreeUtils } from "./ValidationTreeUtils";
import { AssetsMap } from "./AssetsMap";
import { ContainerController } from "../entities/ContainerController";
import { SpineController } from "../entities/SpineController";
import { makeContainer } from "../../test-utils";
import * as PIXI from "pixi.js";

// Fakes that pass `instanceof` without running the heavy real constructors.
const container = (parent: PIXI.Container, name: string, usedInCode: boolean, type = "asset") => {
  const view = makeContainer(name);
  parent.addChild(view);
  const c = Object.create(ContainerController.prototype);
  c.getUsedInCode = () => usedInCode;
  c.type = type;
  AssetsMap.set(view, c);
  return view;
};
const spine = (parent: PIXI.Container, animations: string[], skins: string[]) => {
  const view = makeContainer("spine");
  parent.addChild(view);
  const s = Object.create(SpineController.prototype);
  s.getAnimations = () => animations;
  s.getSkinNames = () => skins;
  AssetsMap.set(view, s);
  return view;
};

describe("ValidationTreeUtils.buildValidationTree", () => {
  afterEach(() => AssetsMap.clear());

  it("returns an empty list for an empty scene", () => {
    expect(ValidationTreeUtils.buildValidationTree(makeContainer())).toEqual([]);
  });

  it("includes only containers flagged 'used in code', keeping their nesting", () => {
    const root = makeContainer("root");
    const screen = container(root, "screen", true, "asset");
    container(screen, "btn", true, "btn");
    container(root, "decor", false);
    expect(ValidationTreeUtils.buildValidationTree(root)).toEqual([
      { id: "screen", type: "asset", children: [{ id: "btn", type: "btn", children: [] }] },
    ]);
  });

  it("hoists qualifying descendants of a non-qualifying node to the nearest qualifying ancestor", () => {
    const root = makeContainer("root");
    const wrapper = container(root, "wrapper", false);
    const plain = makeContainer("plain"); // not a controller at all
    wrapper.addChild(plain);
    container(plain, "deep", true);
    expect(ValidationTreeUtils.buildValidationTree(root)).toEqual([{ id: "deep", type: "asset", children: [] }]);
  });

  it("skips qualifying containers without a name", () => {
    const root = makeContainer("root");
    const unnamed = container(root, "", true);
    container(unnamed, "child", true);
    expect(ValidationTreeUtils.buildValidationTree(root).map((n) => n.id)).toEqual(["child"]);
  });

  it("collects the union of Spine animations/skins below a node, stopping at nested qualifying nodes", () => {
    const root = makeContainer("root");
    const hero = container(root, "hero", true);
    spine(hero, ["run", "idle"], ["red"]);
    const holder = makeContainer();
    hero.addChild(holder);
    spine(holder, ["idle", "jump"], ["red", "blue"]);
    const weapon = container(hero, "weapon", true);
    spine(weapon, ["swing"], []);

    const [heroNode] = ValidationTreeUtils.buildValidationTree(root);
    expect(heroNode.animations!.sort()).toEqual(["idle", "jump", "run"]);
    expect(heroNode.skins!.sort()).toEqual(["blue", "red"]);
    const weaponNode = heroNode.children.find((c) => c.id === "weapon")!;
    expect(weaponNode.animations).toEqual(["swing"]);
    expect(weaponNode.skins).toBeUndefined();
  });

  it("omits animations/skins keys when there is no Spine content", () => {
    const root = makeContainer();
    container(root, "a", true);
    expect(ValidationTreeUtils.buildValidationTree(root)[0]).not.toHaveProperty("animations");
  });
});
