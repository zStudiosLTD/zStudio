/** @jest-environment node */
import * as path from "path";
import { isolatedWebPreferences } from "./IsolatedWindow";

it("turns off Node.js, isolates the page, sandboxes it and loads popup-preload.js from bin/", () => {
  const prefs = isolatedWebPreferences();
  expect(prefs).toMatchObject({ nodeIntegration: false, contextIsolation: true, sandbox: true });
  // Compiled to bin/electron/IsolatedWindow.js, with the preload copied to bin/popup-preload.js
  expect(path.relative(path.join(__dirname, ".."), prefs.preload!)).toBe("popup-preload.js");
});
