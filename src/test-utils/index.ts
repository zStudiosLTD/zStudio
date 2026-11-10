// Barrel for the test harness. Import from here in specs:
//
//   import { makeContainer, setupModel, makeControllerStub } from "../../test-utils";
//
// See fragility-map roadmap Phase 0: this is the shared infrastructure that
// unblocks testing anything coupled to Model / PIXI / controllers.
export * from "./pixi";
export * from "./model";
export * from "./controller";
 