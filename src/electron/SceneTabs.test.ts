import { SceneTab, SceneTabGuard, activeScene, isReadOnlyCall, isTabList, resolveSceneTab } from "./SceneTabs";
import { rendererRequests } from "../test-utils/mcpSources";

const tab = (id: number, name: string, extra: Partial<SceneTab> = {}): SceneTab =>
  ({ id, name, path: `/proj/${name}.json`, type: "scene", unsaved: false, active: false, ...extra });

const welcome: SceneTab = { id: 1, name: "Welcome", path: null, type: "welcome", unsaved: false, active: false };

describe("isReadOnlyCall", () => {
  it.each(["get_context", "list_elements", "get_element", "capture_scene", "image_paths", "focus_on_item"])("%s is a read", (n) =>
    expect(isReadOnlyCall(n)).toBe(true));
  it.each(["set_transform", "delete_element", "undo", "import_image", "select_element", "save_scene"])("%s is an edit", (n) =>
    expect(isReadOnlyCall(n)).toBe(false));

  it("every get_/list_ request a tool sends the renderer is a read", () => {
    const reads = [...rendererRequests()].filter((n) => /^(get_|list_)/.test(n));
    expect(reads.length).toBeGreaterThan(10);
    expect(reads.filter((n) => !isReadOnlyCall(n))).toEqual([]);
  });
});

describe("isTabList", () => {
  it("accepts the host's tab list and rejects anything else", () => {
    expect(isTabList([tab(2, "a")])).toBe(true);
    expect(isTabList([])).toBe(true);
    expect(isTabList({ echo: "host:list_tabs" })).toBe(false);
    expect(isTabList([{ name: "x" }])).toBe(false);
  });
});

describe("activeScene", () => {
  it("ignores a Welcome tab in front", () => {
    expect(activeScene([{ ...welcome, active: true }, tab(2, "a")])).toBeNull();
    expect(activeScene([welcome, tab(2, "a", { active: true })])?.id).toBe(2);
  });
});

describe("resolveSceneTab", () => {
  const tabs = [welcome, tab(2, "lobby"), tab(3, "reels.json", { path: "/proj/reels.json" }), tab(4, "New Scene", { path: null, unsaved: true }), tab(5, "New Scene", { path: null })];

  it("finds by id, path, file name, name without extension, and ignores case and a trailing *", () => {
    expect((resolveSceneTab(tabs, "2") as any).tab.id).toBe(2);
    expect((resolveSceneTab(tabs, 3) as any).tab.id).toBe(3);
    expect((resolveSceneTab(tabs, "/proj/lobby.json") as any).tab.id).toBe(2);
    expect((resolveSceneTab(tabs, "lobby.json") as any).tab.id).toBe(2);
    expect((resolveSceneTab(tabs, "REELS") as any).tab.id).toBe(3);
    expect((resolveSceneTab(tabs, "lobby*") as any).tab.id).toBe(2);
  });

  it("reports ambiguity and lists the ids", () => {
    const r: any = resolveSceneTab(tabs, "New Scene");
    expect(r.error).toMatch(/matches 2 open scenes/);
    expect(r.error).toMatch(/4: "New Scene" \(never saved\)/);
  });

  it("never matches the Welcome tab, and says how to open files", () => {
    expect((resolveSceneTab(tabs, "Welcome") as any).error).toMatch(/load_scene/);
    expect((resolveSceneTab([welcome], "x") as any).error).toMatch(/No scene is open/);
  });
});

describe("SceneTabGuard", () => {
  const front = (id: number, all = [tab(2, "lobby"), tab(3, "reels")]) => all.map((t) => ({ ...t, active: t.id === id }));

  it("adopts the scene in front on the first call, then allows edits there", () => {
    const g = new SceneTabGuard();
    expect(g.check("s", front(2), false).ok).toBe(true);
    expect(g.current("s")).toBe(2);
    expect(g.check("s", front(2), false).ok).toBe(true);
  });

  it("adopts on a first read too, so a switch before the first edit is caught", () => {
    const g = new SceneTabGuard();
    g.check("s", front(2), true);
    expect(g.check("s", front(3), false).ok).toBe(false);
  });

  it("refuses an edit after the user switches tabs, naming both scenes and how to continue", () => {
    const g = new SceneTabGuard();
    g.check("s", front(2), false);
    const r: any = g.check("s", front(3), false);
    expect(r.ok).toBe(false);
    expect(r.code).toBe("SCENE_CHANGED");
    expect(r.activeScene.id).toBe(3);
    expect(r.previousScene.id).toBe(2);
    expect(r.error).toMatch(/Nothing was changed/);
    expect(r.error).toMatch(/switch_scene\("3"\)/);
    expect(r.error).toMatch(/switch_scene\("2"\)/);
  });

  it("still allows reads in the other scene", () => {
    const g = new SceneTabGuard();
    g.check("s", front(2), false);
    expect(g.check("s", front(3), true).ok).toBe(true);
    expect(g.current("s")).toBe(2);
  });

  it("explains when the scene it was working in was closed", () => {
    const g = new SceneTabGuard();
    g.check("s", front(2), false);
    const r: any = g.check("s", [tab(3, "reels", { active: true })], false);
    expect(r.previousScene).toBeNull();
    expect(r.error).toMatch(/was closed/);
  });

  it("adopt() accepts the new scene; sessions are independent; forget() starts over", () => {
    const g = new SceneTabGuard();
    g.check("a", front(2), false);
    g.check("b", front(2), false);
    g.adopt("a", 3);
    expect(g.check("a", front(3), false).ok).toBe(true);
    expect(g.check("b", front(3), false).ok).toBe(false);
    g.forget("b");
    expect(g.check("b", front(3), false).ok).toBe(true);
  });

  it("lets the call through when no scene is in front (the host reports that itself)", () => {
    const g = new SceneTabGuard();
    g.check("s", front(2), false);
    expect(g.check("s", [{ ...welcome, active: true }, tab(2, "lobby")], false).ok).toBe(true);
  });
});
