/** @jest-environment node */
import * as fs from "fs";
import * as path from "path";

const componentsDir = path.join(__dirname, "../../assets/zStudioComponents");
const load = (name: string) => JSON.parse(fs.readFileSync(path.join(componentsDir, name, "placements.json"), "utf-8"));

// new art is swapped into these states, so they must not depend on the old art's size
describe("simpleButton component", () => {
  const scene = load("simpleButton");
  const nodes: any[] = scene.templates[scene.stage.children[0].name].children;
  const states = nodes.filter((n) => /State$/.test(n.instanceName));

  it("has the four states and a label", () => {
    expect(nodes.map((n) => n.instanceName).sort()).toEqual(["disabledState", "downState", "labelContainer", "overState", "upState"]);
  });

  it.each(["portrait", "landscape"])("states share one centre in %s", (orientation) => {
    const up = nodes.find((n) => n.instanceName === "upState")[orientation];
    for (const s of states) {
      expect(s[orientation]).toMatchObject({ x: up.x, y: up.y, pivotX: up.x, pivotY: up.y });
    }
    expect(nodes.find((n) => n.instanceName === "labelContainer")[orientation]).toMatchObject({ x: up.x, y: up.y });
  });

  it.each(["portrait", "landscape"])("only downState is scaled in %s", (orientation) => {
    for (const s of states) {
      const expected = s.instanceName === "downState" ? 0.95 : 1;
      expect(s[orientation]).toMatchObject({ scaleX: expected, scaleY: expected });
    }
  });

  it("isn't scaled as a whole, so art shows at its real size", () => {
    const root = scene.stage.children[0];
    for (const o of ["portrait", "landscape"]) expect(root[o]).toMatchObject({ scaleX: 1, scaleY: 1 });
  });

  it("draws upState above the other states", () => {
    const order = nodes.map((n) => n.instanceName);
    for (const s of ["disabledState", "overState", "downState"]) {
      expect(order.indexOf("upState")).toBeGreaterThan(order.indexOf(s));
    }
  });
});

describe("button states in other components", () => {
  const order = (nodes: any[]) => nodes.map((n) => n.instanceName);

  it.each(["complexButton", "slider"])("%s draws upState above the other states", (name) => {
    const scene = load(name);
    const rootNodes: any[] = scene.templates[scene.stage.children[0].name].children;
    const handle = rootNodes.find((n) => n.instanceName === "handle");
    const names = order(handle ? scene.templates[handle.name].children : rootNodes);
    for (const s of ["disabledState", "overState", "downState"]) {
      expect(names.indexOf("upState")).toBeGreaterThan(names.indexOf(s));
    }
  });
});

describe("AI skills on slider part names", () => {
  // The runtime looks these up by exact, lowercase name
  it("match the slider component", () => {
    const scene = load("slider");
    const parts = scene.templates[scene.stage.children[0].name].children.map((n: any) => n.instanceName).sort();
    expect(parts).toEqual(["handle", "track"]);

    const skills = ["scene/container-types.md", "runtime/runtime-containers.md"]
      .map((f) => fs.readFileSync(path.join(__dirname, "../../assets/ai-skills", f), "utf-8"));
    for (const text of skills) {
      expect(text).toContain("`handle`");
      expect(text).toContain("`track`");
      expect(text).not.toMatch(/`(Handle|Track)`/);
    }
  });
});
