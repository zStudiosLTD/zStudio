/** @jest-environment node */
jest.mock("electron", () => require("../test-utils/mocks/electron"));

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { dialog, ipcMain, shell, BrowserWindow, clipboard } from "electron";
import {
  addLibrary, removeLibrary, getLibraryPaths, getConnectedLibraries, scanLibrary, parseSkillFile,
  writeStarterLibrary, MAX_SKILL_CHARS,
} from "./SkillLibraries";
import { loadAllSkills, loadSkills, getSkillIndex, getSkills } from "./AiSkills";
import { SkillLibrariesWindow, buildLibraryPrompt } from "./SkillLibrariesWindow";
import { userDataDir } from "../test-utils/mocks/electron";

let tmp: string;
const write = (rel: string, content: string) => {
  const f = path.join(tmp, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, content);
  return f;
};
const skill = (name: string, description: string, body = "# Title\n\nSome guidance.") =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}\n`;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "zstudio-skills-"));
  fs.rmSync(path.join(userDataDir, "zstudio_skill_libraries.json"), { force: true });
  jest.clearAllMocks();
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("skill files", () => {
  it("reads name and description from frontmatter", () => {
    const s = parseSkillFile(write("a.md", skill("Slot Machine Structure", "How we build slots.")));
    expect(s).toMatchObject({ name: "slot-machine-structure", description: "How we build slots." });
    expect(s.body).toBe("# Title\n\nSome guidance.");
  });

  it("falls back to the file name and first heading without frontmatter", () => {
    expect(parseSkillFile(write("win-popup.md", "# Win popup layout\n\nUse a fullScreen dimmer."))).toMatchObject({
      name: "win-popup",
      description: "Win popup layout",
    });
  });

  it("names a SKILL.md after its folder (Claude-style layout)", () => {
    expect(parseSkillFile(write("reel-symbol/SKILL.md", "# Reel symbol")).name).toBe("reel-symbol");
  });

  it("handles Windows line endings and quoted values", () => {
    const s = parseSkillFile(write("w.md", '---\r\nname: "my-skill"\r\ndescription: \'Quoted\'\r\n---\r\nBody'));
    expect([s.name, s.description, s.body]).toEqual(["my-skill", "Quoted", "Body"]);
  });

  it("truncates overly long descriptions and bodies", () => {
    const s = parseSkillFile(write("big.md", skill("big", "d".repeat(400), "x".repeat(MAX_SKILL_CHARS + 500))));
    expect(s.description.length).toBe(150);
    expect(s.body.length).toBeLessThan(MAX_SKILL_CHARS + 200);
    expect(s.body).toContain("truncated");
  });

  it("rejects empty files", () => {
    expect(() => parseSkillFile(write("e.md", "---\nname: x\n---\n   "))).toThrow(/empty/);
  });
});

describe("scanning a library", () => {
  it("finds .md files recursively, skipping README, hidden folders and node_modules", () => {
    write("README.md", "# For humans");
    write("a.md", skill("a", "A"));
    write("popups/b.md", skill("b", "B"));
    write(".git/c.md", skill("c", "C"));
    write("node_modules/d.md", skill("d", "D"));
    write("notes.txt", "ignored");
    const lib = scanLibrary(tmp)!;
    expect(lib.kind).toBe("folder");
    expect(lib.skills.map((s) => s.name)).toEqual(["a", "b"]);
  });

  it("treats a single .md file as a one-skill library", () => {
    const f = write("slots.md", skill("slots", "S"));
    expect(scanLibrary(f)).toMatchObject({ kind: "file", name: "slots", skills: [expect.objectContaining({ name: "slots" })] });
  });

  it("reports unreadable skills as warnings instead of failing", () => {
    write("ok.md", skill("ok", "fine"));
    write("empty.md", "");
    const lib = scanLibrary(tmp)!;
    expect(lib.skills.map((s) => s.name)).toEqual(["ok"]);
    expect(lib.warnings[0]).toMatch(/empty\.md/);
  });

  it("returns null for a missing path", () => {
    expect(scanLibrary(path.join(tmp, "gone"))).toBeNull();
  });
});

describe("connected libraries", () => {
  it("adds, lists and removes libraries", () => {
    write("lib/a.md", skill("a", "A"));
    expect(addLibrary(path.join(tmp, "lib"))).toBeNull();
    expect(getConnectedLibraries().map((l) => l.name)).toEqual(["lib"]);
    removeLibrary(path.join(tmp, "lib"));
    expect(getLibraryPaths()).toEqual([]);
  });

  it.each([
    ["a missing path", () => path.join(tmp, "nope"), /does not exist/],
    ["a non-markdown file", () => write("x.txt", "hi"), /Markdown/],
    ["a folder with no skills", () => (fs.mkdirSync(path.join(tmp, "empty")), path.join(tmp, "empty")), /No \.md/],
  ])("refuses %s", (_l, makePath, msg) => {
    expect(addLibrary(makePath())).toMatch(msg);
    expect(getLibraryPaths()).toEqual([]);
  });

  it("refuses duplicates", () => {
    const f = write("s.md", skill("s", "S"));
    addLibrary(f);
    expect(addLibrary(f)).toMatch(/already connected/);
  });

  it("hides libraries whose path went missing but keeps them for when it returns", () => {
    const dir = path.join(tmp, "usb");
    write("usb/a.md", skill("a", "A"));
    addLibrary(dir);
    fs.renameSync(dir, dir + "-away");
    expect(getConnectedLibraries()).toEqual([]);
    expect(getLibraryPaths()).toEqual([dir]);
    fs.renameSync(dir + "-away", dir);
    expect(getConnectedLibraries()).toHaveLength(1);
  });

  it("picks up edits to connected files without reconnecting", () => {
    const f = write("s.md", skill("s", "Old"));
    addLibrary(f);
    fs.writeFileSync(f, skill("s", "New"));
    expect(getConnectedLibraries()[0].skills[0].description).toBe("New");
  });
});

describe("merged into the AI skill index", () => {
  it("lists the user's skills first, under their library", () => {
    write("studio/slot-machine-structure.md", skill("slot-machine-structure", "Our slot hierarchy."));
    addLibrary(path.join(tmp, "studio"));
    const index = getSkillIndex();
    expect(index).toContain("## The user's own skill libraries");
    expect(index).toContain("### studio");
    expect(index.indexOf("slot-machine-structure")).toBeLessThan(index.indexOf("## Scene building"));
  });

  it("loads a user skill by name", () => {
    write("studio/reels.md", skill("reels", "R", "# Reels\n\nFive reels."));
    addLibrary(path.join(tmp, "studio"));
    expect(getSkills(["reels"]).text).toContain("Five reels.");
  });

  it("prefixes a name that clashes with a built-in skill", () => {
    write("studio/buttons.md", skill("buttons", "Our button rules", "# Ours"));
    addLibrary(path.join(tmp, "studio"));
    const all = loadAllSkills();
    expect(all.find((s) => s.name === "studio/buttons")?.body).toBe("# Ours");
    expect(all.find((s) => s.name === "buttons")?.library).toBeUndefined();
  });

  it("without libraries the index is just the built-ins", () => {
    expect(loadAllSkills()).toHaveLength(loadSkills().length);
    expect(getSkillIndex()).not.toContain("user's own");
  });
});

describe("starter library", () => {
  it("writes an example that connects cleanly and doesn't overwrite existing files", () => {
    const dir = path.join(tmp, "starter");
    expect(writeStarterLibrary(dir).length).toBe(2);
    expect(addLibrary(dir)).toBeNull();
    expect(getConnectedLibraries()[0].skills.map((s) => s.name)).toEqual(["slot-machine-structure"]);
    fs.writeFileSync(path.join(dir, "README.md"), "mine");
    expect(writeStarterLibrary(dir)).toEqual([]);
    expect(fs.readFileSync(path.join(dir, "README.md"), "utf-8")).toBe("mine");
  });
});

describe("SkillLibrariesWindow", () => {
  // ipcMain.handle is a jest.fn in the electron mock. Capture the registered handlers
  // in beforeAll — the file-level beforeEach clears mock call records.
  const handlers = new Map<string, Function>();
  const handler = (channel: string) => handlers.get(channel)!;
  let windowsOpened = 0;

  beforeAll(() => {
    SkillLibrariesWindow.open(null);
    for (const [channel, fn] of (ipcMain.handle as jest.Mock).mock.calls) handlers.set(channel, fn);
    windowsOpened = (BrowserWindow as unknown as jest.Mock).mock.calls.length;
  });

  it("opens one window and registers its handlers once", () => {
    expect(windowsOpened).toBe(1);
    expect([...handlers.keys()]).toHaveLength(7);
    SkillLibrariesWindow.open(null); // already open → focus, no new window or handlers
    expect((BrowserWindow as unknown as jest.Mock).mock.calls.length).toBe(0);
    expect((ipcMain.handle as jest.Mock).mock.calls.length).toBe(0);
  });

  it("add-folder connects the chosen folder and returns the refreshed list", async () => {
    write("lib/a.md", skill("a", "Alpha"));
    (dialog.showOpenDialog as jest.Mock).mockResolvedValue({ canceled: false, filePaths: [path.join(tmp, "lib")] });
    const r = await handler("skill-libraries:add-folder")();
    expect(r.error).toBeNull();
    expect(r.libraries).toEqual([
      { path: path.join(tmp, "lib"), name: "lib", kind: "folder", skills: [{ name: "a", description: "Alpha" }], warnings: [] },
    ]);
  });

  it("reports why a pick was rejected", async () => {
    (dialog.showOpenDialog as jest.Mock).mockResolvedValue({ canceled: false, filePaths: [write("x.txt", "")] });
    expect((await handler("skill-libraries:add-file")()).error).toMatch(/Markdown/);
  });

  it("does nothing when the picker is cancelled", async () => {
    (dialog.showOpenDialog as jest.Mock).mockResolvedValue({ canceled: true, filePaths: [] });
    expect(await handler("skill-libraries:add-folder")()).toEqual({ error: null, libraries: [] });
  });

  it("remove and reveal", async () => {
    const f = write("s.md", skill("s", "S"));
    addLibrary(f);
    expect(await handler("skill-libraries:remove")({}, f)).toEqual([]);
    await handler("skill-libraries:reveal")({}, f);
    expect(shell.showItemInFolder).toHaveBeenCalledWith(f);
  });

  it("copy-prompt puts the library-building prompt on the clipboard", async () => {
    await handler("skill-libraries:copy-prompt")();
    expect(clipboard.writeText).toHaveBeenCalledWith(buildLibraryPrompt());
  });

  it("create-starter scaffolds, connects and reveals the folder", async () => {
    const dir = path.join(tmp, "new-lib");
    (dialog.showOpenDialog as jest.Mock).mockResolvedValue({ canceled: false, filePaths: [dir] });
    const r = await handler("skill-libraries:starter")();
    expect(r.libraries[0].skills[0].name).toBe("slot-machine-structure");
    expect(shell.showItemInFolder).toHaveBeenCalledWith(dir);
  });
});

describe("buildLibraryPrompt", () => {
  it("wraps the built-in skill-library-from-scenes guide with fill-in placeholders", () => {
    const p = buildLibraryPrompt();
    expect(p).toMatch(/^Help me create a zStudio skill library/);
    expect(p).toContain("<FOLDER WITH YOUR SCENES>");
    expect(p).toContain("# Building a skill library from existing scenes");
    expect(p).not.toContain("<!-- skill:");
    expect(p).not.toContain("name: skill-library-from-scenes"); // the skill's own frontmatter is stripped
  });
});
