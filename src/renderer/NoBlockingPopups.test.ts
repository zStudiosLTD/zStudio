import * as fs from "fs";
import * as path from "path";

// alert()/confirm() stop a scene until someone clicks, which jams an AI working over MCP.
// Code that MCP can reach must use userAlert (or ask the main process). Only these files
// may still call them, for messages answering a click in their own panel.
const ALLOWED = new Map<string, number>([
  ["renderer/panels/ai/inspectors/AiImageInspector.ts", 6],
  ["renderer/panels/properties/inspectors/NamesInspector.ts", 1],
  ["renderer/MainMsgReceiver.ts", 2], // update restart prompt; paste confirm (skipped for MCP)
  ["renderer/utils/UserAlerts.ts", 1], // fallback outside Electron
]);

const src = path.join(__dirname, "..");
const files = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return files(p);
    return /\.ts$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [p] : [];
  });

describe("no blocking popups in code MCP can reach", () => {
  it("alert()/confirm()/prompt() only appear where allowed", () => {
    const found = new Map<string, number>();
    for (const f of files(path.join(src, "renderer"))) {
      const code = fs.readFileSync(f, "utf8").split("\n").filter((l) => !/^\s*(\/\/|\*)/.test(l)).join("\n");
      const n = (code.match(/(^|[^.\w])(alert|confirm|prompt)\(|window\.(alert|confirm|prompt)\(/g) ?? []).length;
      if (n) found.set(path.relative(src, f).split(path.sep).join("/"), n);
    }
    expect(Object.fromEntries(found)).toEqual(Object.fromEntries(ALLOWED));
  });

  it("the main process has no showErrorBox (it blocks the whole app)", () => {
    const offenders = files(src).filter((f) => !f.includes(`${path.sep}renderer${path.sep}`) || f.includes("PhotoshopToZStudioConverter"))
      .filter((f) => /dialog\.showErrorBox|showMessageBoxSync/.test(fs.readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
