import "../test-utils/load-renderer";
import { MainMsgReceiver } from "./MainMsgReceiver";
import { Model } from "./Model";
import { setupModel, resetModel } from "../test-utils";

// Regression: a new scene asks for the local model list while it is still loading, so the
// reply usually arrives before the shell marks the tab active. MainMsgReceiver drops most
// messages for inactive tabs — the local model list must not be one of them.
describe("local image model list delivery", () => {
  const list = [{ id: "local:abc", name: "Z-Image", family: "z-image" }];

  beforeEach(() => setupModel());
  afterEach(() => {
    Model.getInstance().localImageModels = [];
    resetModel();
  });

  it("is accepted before the tab is marked active", async () => {
    const model = Model.getInstance();
    (model as any).activeWindow = null;
    jest.spyOn(console, "error").mockImplementation(() => {});
    await MainMsgReceiver.receive({ message: "localImageModels", payload: list });
    expect(model.localImageModels).toEqual(list);
    jest.restoreAllMocks();
  });

  it("an empty payload clears the list", async () => {
    const model = Model.getInstance();
    model.localImageModels = list as any;
    await MainMsgReceiver.receive({ message: "localImageModels", payload: undefined });
    expect(model.localImageModels).toEqual([]);
  });
});
