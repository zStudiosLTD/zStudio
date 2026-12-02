/** @jest-environment node */
import * as fs from "fs";
import * as path from "path";
import { makeStageInstanceNamesUnique, makeTemplatesUnique, renameTemplates, uniqueInstanceName } from "./ComponentNames";

const example = (name: string) =>
  JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "assets", "examples", name, "placements.json"), "utf-8"));

describe("renameTemplates", () => {
  it("renames templates and what refers to them", () => {
    const data: any = {
      templates: { Hero: { children: [{ type: "asset", name: "Arm", instanceName: "arm" }, { type: "textField", name: "label" }] }, Arm: { children: [] } },
      stage: { children: [{ type: "asset", name: "Hero", instanceName: "hero" }] },
    };
    renameTemplates(data, 3);

    expect(Object.keys(data.templates).sort()).toEqual(["Arm_3", "Hero_3"]);
    expect(data.templates.Hero_3.children[0]).toMatchObject({ name: "Arm_3", instanceName: "arm" });
    expect(data.templates.Hero_3.children[1].name).toBe("label");
    expect(data.stage.children[0]).toMatchObject({ name: "Hero_3", instanceName: "hero" });
  });

  it("keeps animations attached to the renamed template", () => {
    const data: any = {
      templates: { Hero: { children: [] } },
      stage: { children: [] },
      animTracks: { arm_Hero: [{ chilName: "arm", parentTemplate: "Hero", keyFrame: true }] },
    };
    renameTemplates(data, 3);
    expect(data.animTracks).toEqual({ arm_Hero_3: [{ chilName: "arm", parentTemplate: "Hero_3", keyFrame: true }] });
  });

  it("matches the longest template when names contain underscores", () => {
    const data: any = {
      templates: { Hero: { children: [] }, big_Hero: { children: [] } },
      stage: { children: [] },
      animTracks: { arm_big_Hero: [{ chilName: "wrong", parentTemplate: "wrong" }] },
    };
    renameTemplates(data, 1);
    expect(data.animTracks.arm_big_Hero_1[0]).toMatchObject({ chilName: "arm", parentTemplate: "big_Hero_1" });
  });

  it("keeps cue points and ragdolls attached too, and tolerates scenes without them", () => {
    const data: any = {
      templates: { Hero: { children: [] } },
      stage: { children: [] },
      cuePoints: { Hero: { 5: "hit" } },
      ragDolls: { Hero: { arm: null } },
    };
    renameTemplates(data, 2);
    expect(data.cuePoints).toEqual({ Hero_2: { 5: "hit" } });
    expect(data.ragDolls).toEqual({ Hero_2: { arm: null } });

    const bare: any = { templates: {}, stage: { children: [] } };
    renameTemplates(bare, 2);
    expect(bare.cuePoints).toEqual({});
  });

  it.each(["robot", "spaceShooter", "wildWest"])("leaves every track in the %s example pointing at a real template", (name) => {
    const data = example(name);
    const trackCount = Object.keys(data.animTracks).length;
    expect(trackCount).toBeGreaterThan(0);

    renameTemplates(data, 7);

    expect(Object.keys(data.animTracks)).toHaveLength(trackCount);
    for (const frames of Object.values<any[]>(data.animTracks)) {
      expect(Object.keys(data.templates)).toContain(frames[0].parentTemplate);
    }
  });
});

describe("makeTemplatesUnique", () => {
  const scene = (): any => ({
    templates: { Btn: { children: [] }, Label: { children: [] } },
    stage: { children: [{ type: "asset", name: "Btn", instanceName: "btn" }] },
  });

  it("uses 1 when nothing clashes", () => {
    const data = scene();
    makeTemplatesUnique(data, () => false);
    expect(Object.keys(data.templates).sort()).toEqual(["Btn_1", "Label_1"]);
    expect(data.stage.children[0].name).toBe("Btn_1");
  });

  it("skips numbers already in the scene, such as ones reopened from a saved file", () => {
    const inScene = new Set(["Btn_1", "Btn_2"]);
    const data = scene();
    makeTemplatesUnique(data, (name) => inScene.has(name));
    expect(Object.keys(data.templates).sort()).toEqual(["Btn_3", "Label_3"]);
  });

  it("moves every template on when only one of them clashes, so they share a number", () => {
    const data = scene();
    makeTemplatesUnique(data, (name) => name === "Label_1");
    expect(Object.keys(data.templates).sort()).toEqual(["Btn_2", "Label_2"]);
  });
});

describe("instance names", () => {
  it("keeps a free name and numbers a taken one", () => {
    expect(uniqueInstanceName("btn", () => false)).toBe("btn");
    expect(uniqueInstanceName("btn", (n) => n === "btn")).toBe("btn2");
    expect(uniqueInstanceName("btn", (n) => ["btn", "btn2", "btn3"].includes(n))).toBe("btn4");
  });

  it("checks everything on the component stage against the location and against each other", () => {
    const data: any = {
      templates: {},
      stage: { children: [{ instanceName: "a" }, { instanceName: "a" }, { instanceName: "b" }, {}] },
    };
    makeStageInstanceNamesUnique(data, (n) => n === "b");
    expect(data.stage.children.map((c: any) => c.instanceName)).toEqual(["a", "a2", "b2", undefined]);
  });
});
