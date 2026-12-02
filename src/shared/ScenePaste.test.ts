import { SceneData } from "../Interfaces";
import { prepareScenePaste } from "./ScenePaste";

describe("prepareScenePaste", () => {
  it("uses destination definitions for duplicate templates and preserves other pasted content", () => {
    const duplicateDefinition = { type: "asset", name: "Shared", children: [] };
    const destinationDefinition = { type: "asset", name: "Shared", children: [{ type: "textField", name: "target" }] };
    const source = {
      stage: { type: "Container", name: "stage", children: [{ type: "asset", name: "Shared" }] },
      templates: {
        Shared: duplicateDefinition,
        NewAsset: { type: "asset", name: "NewAsset", children: [] },
      },
      animTracks: {
        child_Shared: [{ parentTemplate: "Shared" }],
        child_NewAsset: [{ parentTemplate: "NewAsset" }],
      },
      cuePoints: { Shared: { 1: "source" }, NewAsset: { 2: "new" } },
      ragDolls: { Shared: { child: null }, NewAsset: { child: null } },
      fonts: ["SourceFont"],
    } as unknown as SceneData;
    const destination = {
      templates: { Shared: destinationDefinition },
    } as unknown as SceneData;

    const result = prepareScenePaste(source, ["Shared"], destination);

    expect(result.templates.Shared).toBe(destinationDefinition);
    expect(result.templates.NewAsset).toBe(source.templates.NewAsset);
    expect(result.stage).toBe(source.stage);
    expect(result.fonts).toEqual(["SourceFont"]);
    expect(result.animTracks).toEqual({ child_NewAsset: [{ parentTemplate: "NewAsset" }] });
    expect(result.cuePoints).toEqual({ NewAsset: { 2: "new" } });
    expect(result.ragDolls).toEqual({ NewAsset: { child: null } });
    expect(source.templates.Shared).toBe(duplicateDefinition);
  });

  it("finds duplicate animation tracks by their template-name suffix when metadata is missing", () => {
    const source = {
      templates: { "Hero_Main": { type: "asset", name: "Hero_Main", children: [] } },
      animTracks: {
        arm_Hero_Main: [{ currentFrame: 0 }],
        arm_Other: [{ currentFrame: 0 }],
      },
      cuePoints: {},
    } as unknown as SceneData;

    const result = prepareScenePaste(source, ["Hero_Main"], {
      templates: { "Hero_Main": { type: "asset", name: "Hero_Main", children: [] } },
    } as unknown as SceneData);

    expect(result.animTracks).toEqual({ arm_Other: [{ currentFrame: 0 }] });
  });
});
