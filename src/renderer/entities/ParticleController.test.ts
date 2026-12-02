import "../../test-utils/load-renderer";
import { EmitterConfigV3, PropertyList, PropertyNode } from "@pixi/particle-emitter";
import { ParticleController, sanitizeParticleEmitterConfig } from "./ParticleController";

describe("sanitizeParticleEmitterConfig", () => {
  const configWithAlpha = (alpha: any): EmitterConfigV3 => {
    const config = ParticleController.getDefaultParticleConfig();
    config.behaviors.push({ type: "alpha", config: { alpha } } as any);
    return config;
  };

  it.each([
    ["one-point lists", { list: [{ time: 0, value: 0.5 }] }],
    ["one-point stepped lists", { list: [{ time: 0, value: 0.5 }], isStepped: true }],
    ["equal two-point lists", { list: [{ time: 0, value: 1 }, { time: 1, value: 1 }] }],
    ["legacy equal start/end values", { start: 1, end: 1 }],
  ])("keeps the emitter interpolator valid for %s", (_description, alpha) => {
    const source = configWithAlpha(alpha);
    const sanitized = sanitizeParticleEmitterConfig(source);
    const property = (sanitized.behaviors.find((behavior) => behavior.type === "alpha")!.config as any).alpha;
    const list = new PropertyList<number>();
    list.reset(PropertyNode.createList(property));

    expect(() => list.interpolate(0.5)).not.toThrow();
    expect(source.behaviors.find((behavior) => behavior.type === "alpha")!.config).toEqual({ alpha });
  });
});
