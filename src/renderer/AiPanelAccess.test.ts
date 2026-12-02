import "../test-utils/load-renderer";
import { PanelsManager } from "./PanelsManager";
import { Model } from "./Model";
import { MainMsgReceiver } from "./MainMsgReceiver";
import { Panel } from "./panels/Panel";
import { setupModel, resetModel } from "../test-utils";

// Who may see the AI panel: cloud AI needs a signed-in account (aiGeneration follows
// sign-in, credits are checked by the server); local image models need nothing.
const features = (o: any) => ({ aiGeneration: true, mcpServer: true, ...o });
const localModel = { id: "local:abc", name: "Z-Image", family: "z-image" };

describe("AI panel access", () => {
  beforeEach(() => setupModel());
  afterEach(() => {
    Model.getInstance().localImageModels = [];
    (Model.getInstance() as any).licenseFeatures = undefined;
    resetModel();
  });

  it.each([
    ["signed in", features({}), [], true],
    ["signed out, no local models", features({ aiGeneration: false }), [], false],
    ["signed out, with a local model", features({ aiGeneration: false }), [localModel], true],
    ["no features yet, with a local model", undefined, [localModel], true],
  ])("%s → %p", (_label, f, local, allowed) => {
    const model = Model.getInstance();
    (model as any).licenseFeatures = f;
    model.localImageModels = local as any;
    expect(PanelsManager.isAiPanelAllowed()).toBe(allowed);
  });

  it("AI Chat and cloud models are offered to any signed-in account", () => {
    expect(PanelsManager.canUseAiChat(features({}))).toBe(true);
    expect(PanelsManager.canUseCloudAi(features({}))).toBe(true);
    expect(PanelsManager.canUseAiChat(features({ aiGeneration: false }))).toBe(false);
    expect(PanelsManager.canUseCloudAi(features({ aiGeneration: false }))).toBe(false);
  });
});

describe("AI panel visibility", () => {
  let manager: PanelsManager;
  let panel: Panel;
  const previousInstance = PanelsManager.instance;

  const isDraggable = () => Model.getInstance().panelsMap.has(panel.view);
  const heartbeat = () => manager.syncAiPanelVisibility();
  const loadLayout = (entry: object) =>
    MainMsgReceiver.receive({
      message: "panelPositionsLoaded",
      payload: [{ name: "AI", x: 300, y: 80, width: 285, height: 500, ...entry }],
    } as any);

  beforeEach(() => {
    setupModel();
    const model = Model.getInstance();
    model.activeWindow = true;
    (model as any).licenseFeatures = features({});
    panel = new Panel("AI");
    manager = Object.create(PanelsManager.prototype);
    manager.aiPanel = panel as any;
    PanelsManager.instance = manager;
  });
  afterEach(() => {
    const model = Model.getInstance();
    model.activeWindow = false;
    model.localImageModels = [];
    (model as any).licenseFeatures = undefined;
    PanelsManager.instance = previousInstance;
    resetModel();
  });

  it("stays closed when the license heartbeat fires after the user closed it", () => {
    panel.onXbuttonClick();
    heartbeat();
    expect(panel.view.visible).toBe(false);
  });

  it("is draggable again after reopening from the menu", () => {
    panel.onXbuttonClick();
    expect(isDraggable()).toBe(false);
    panel.show();
    heartbeat();
    expect(panel.view.visible).toBe(true);
    expect(isDraggable()).toBe(true);
  });

  it("is hidden when access is lost and returns, draggable, when it is regained", () => {
    (Model.getInstance() as any).licenseFeatures = features({ aiGeneration: false });
    heartbeat();
    expect(panel.view.visible).toBe(false);

    Model.getInstance().localImageModels = [localModel];
    heartbeat();
    expect(panel.view.visible).toBe(true);
    expect(isDraggable()).toBe(true);
  });

  it("gaining access doesn't reopen a panel the user closed", () => {
    panel.onXbuttonClick();
    (Model.getInstance() as any).licenseFeatures = features({ aiGeneration: false });
    heartbeat();
    Model.getInstance().localImageModels = [localModel];
    heartbeat();
    expect(panel.view.visible).toBe(false);
  });

  it("the saved layout keeps a closed panel closed, whichever arrives first", async () => {
    panel.onXbuttonClick();
    const [saved] = PanelsManager.getPanelLayout();
    expect(saved).toMatchObject({ name: "AI", closedByUser: true });

    panel.closedByUser = false;
    await loadLayout(saved);
    heartbeat();
    expect(panel.view.visible).toBe(false);
  });

  it("a saved visible:false from lacking access doesn't hide it once access exists", async () => {
    await loadLayout({ visible: false });
    expect(panel.view.visible).toBe(true);
    expect(isDraggable()).toBe(true);
  });

  it("Panel Defaults brings a closed panel back draggable", async () => {
    panel.onXbuttonClick();
    await loadLayout({ visible: false });
    expect(panel.view.visible).toBe(true);
    expect(isDraggable()).toBe(true);
  });

  it("restoring any other closed panel to visible also makes it draggable", async () => {
    const other = new Panel("Undo");
    other.onXbuttonClick();
    await MainMsgReceiver.receive({
      message: "panelPositionsLoaded",
      payload: [{ name: "Undo", x: 0, y: 80, width: 200, height: 200, visible: true }],
    } as any);
    expect(other.view.visible).toBe(true);
    expect(Model.getInstance().panelsMap.has(other.view)).toBe(true);
  });
});
