import "../test-utils/load-renderer";
import * as PIXI from "pixi.js";
import { MainMsgReceiver } from "./MainMsgReceiver";
import { TemplatesManager } from "./utils/TemplatesManager";
import { HierarchyManager } from "./HierarchyManager";
import { Interactions } from "./Interactions";
import { setupModel, resetModel } from "../test-utils";
import { Model } from "./Model";

// A paste sent by an MCP tool (import_spine's Photoshop fallback) must never stop the
// scene on confirm(): it pastes and reports the kept templates instead.
describe("pasteAssetsToClipboard with templates that already exist", () => {
  let fromBrowser: jest.Mock;
  let confirmSpy: jest.SpyInstance;
  let pasteSpy: jest.SpyInstance;

  beforeEach(() => {
    setupModel();
    Model.getInstance().activeWindow = true;
    fromBrowser = jest.fn();
    (window as any).electron = { fromBrowser };
    confirmSpy = jest.spyOn(window, "confirm").mockReturnValue(false);
    jest.spyOn(HierarchyManager.getInstance(), "getTop").mockReturnValue(new PIXI.Container() as any);
    jest.spyOn(TemplatesManager, "exists").mockImplementation((n: string) => n === "coin");
    jest.spyOn(TemplatesManager, "getAllControllers").mockReturnValue([{ getView: () => new PIXI.Container() }] as any);
    jest.spyOn(Interactions, "createJsonCopyOfHierarchy").mockResolvedValue(JSON.stringify({ templates: { coin: { name: "coin", children: [] } }, stage: { children: [] } }));
    pasteSpy = jest.spyOn(TemplatesManager, "pasteFromSceneData").mockReturnValue(false as any);
  });
  afterEach(() => {
    delete (window as any).electron;
    jest.restoreAllMocks();
    Model.getInstance().activeWindow = false;
    resetModel();
  });

  const payload = () => ({ templates: { coin: { name: "coin", children: [] } }, stage: { children: [] } });

  it("from MCP: no confirm, pastes, and reports the kept templates", async () => {
    await MainMsgReceiver.receive({ message: "pasteAssetsToClipboard", payload: payload(), fromMcp: true } as any);
    expect(confirmSpy).not.toHaveBeenCalled();
    expect(pasteSpy).toHaveBeenCalled();
    expect(fromBrowser).toHaveBeenCalledWith({ message: "userNotice", payload: { message: expect.stringMatching(/keeping the templates.*coin/), type: "warning" } });
  });

  it("from the menu: still asks, and a No cancels the paste", async () => {
    await MainMsgReceiver.receive({ message: "pasteAssetsToClipboard", payload: payload() } as any);
    expect(confirmSpy).toHaveBeenCalled();
    expect(pasteSpy).not.toHaveBeenCalled();
  });
});
