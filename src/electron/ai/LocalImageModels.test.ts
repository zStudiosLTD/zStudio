/** @jest-environment node */
jest.mock("electron", () => require("../../test-utils/mocks/electron"));

import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { nativeImage } from "electron";
import {
  guessFamily, findCompanions, modelFromFile, validateModel, buildArgs, parseProgress, snapSize, sizeForSource,
  getLocalModels, upsertLocalModel, removeLocalModel, getUsableLocalModels, localModelsForRenderer,
  generateLocalImage, generateFromPanel, cancelLocalGeneration, describeProgress, isLocalModelId, LocalImageModel,
  resolveImageModelId, panelStrengthToLocal,
} from "./LocalImageModels";
import { userDataDir } from "../../test-utils/mocks/electron";

let tmp: string;
const touch = (rel: string) => {
  const f = path.join(tmp, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, "");
  return f;
};

// A ComfyUI-style models/ folder like the one people download into.
const zImageLayout = () => ({
  main: touch("models/unet/z_image_turbo-Q8_0.gguf"),
  bf16: touch("models/diffusion_models/z_image_turbo_bf16.safetensors"),
  llmGguf: touch("models/text_encoders/Qwen3-4B-Q8_0.gguf"),
  llmSt: touch("models/text_encoders/qwen_3_4b.safetensors"),
  vae: touch("models/vae/ae.safetensors"),
});

// A stand-in for sd-cli: prints sd.cpp-style progress and writes the output file.
const fakeRunner = (body: string) => {
  const f = path.join(tmp, "fake-sd.sh");
  fs.writeFileSync(f, `#!/bin/sh\n${body}\n`);
  fs.chmodSync(f, 0o755);
  process.env.ZSTUDIO_SD_RUNNER = f;
  return f;
};
const writeOutputScript = `out=""; while [ $# -gt 0 ]; do [ "$1" = "--output" ] && out="$2"; shift; done; printf 'x' > "$out"`;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "zstudio-local-"));
  fs.rmSync(path.join(userDataDir, "zstudio_local_image_models.json"), { force: true });
});
afterEach(() => {
  delete process.env.ZSTUDIO_SD_RUNNER;
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe("family detection", () => {
  it.each([
    ["models/unet/z_image_turbo-Q8_0.gguf", "z-image"],
    ["flux1-dev-Q8_0.gguf", "flux"],
    ["qwen_image_fp8.safetensors", "qwen-image"],
    ["sd_xl_base_1.0.safetensors", "sdxl"],
    ["juggernautXL_v9.safetensors", "sdxl"],
    ["v1-5-pruned-emaonly.safetensors", "sd"],
    ["models/checkpoints/dreamshaper_8.safetensors", "sd"],
    ["mystery.safetensors", "custom"],
  ])("%s → %s", (f, family) => {
    expect(guessFamily(f)).toBe(family);
  });
});

describe("companion files", () => {
  it("finds Z-Image's text encoder and VAE, preferring gguf for a gguf model", () => {
    const l = zImageLayout();
    expect(findCompanions(l.main, "z-image")).toEqual({ llm: l.llmGguf, vae: l.vae });
  });

  it("prefers safetensors companions for a safetensors model", () => {
    const l = zImageLayout();
    expect(findCompanions(l.bf16, "z-image").llm).toBe(l.llmSt);
  });

  it("finds FLUX's clip_l, t5xxl and ae VAE", () => {
    const main = touch("models/diffusion_models/flux1-schnell.safetensors");
    const clip = touch("models/clip/clip_l.safetensors");
    const t5 = touch("models/text_encoders/t5xxl_fp8_e4m3fn.safetensors");
    const vae = touch("models/vae/ae.safetensors");
    expect(findCompanions(main, "flux")).toEqual({ clipL: clip, t5xxl: t5, vae });
  });

  it("looks next to the file when it isn't in a models/ layout", () => {
    const main = touch("downloads/z_image_turbo.gguf");
    const vae = touch("downloads/ae.safetensors");
    expect(findCompanions(main, "z-image")).toEqual({ vae });
  });

  it("single-file checkpoints need no companions", () => {
    expect(findCompanions(touch("models/checkpoints/sd_xl_base.safetensors"), "sdxl")).toEqual({});
  });
});

describe("model configs", () => {
  it("modelFromFile fills in family defaults and companions", () => {
    const l = zImageLayout();
    const m = modelFromFile(l.main);
    expect(m).toMatchObject({
      name: "z image turbo Q8 0",
      family: "z-image",
      files: { diffusionModel: l.main, llm: l.llmGguf, vae: l.vae },
      steps: 8,
      cfgScale: 1,
      defaultSize: 1024,
    });
    expect(validateModel(m)).toEqual([]);
  });

  it("checkpoints use --model, not --diffusion-model", () => {
    const f = touch("models/checkpoints/sd_xl_base.safetensors");
    expect(modelFromFile(f).files).toEqual({ model: f });
  });

  it("reports missing companions and files that disappeared", () => {
    const main = touch("lonely/z_image.gguf");
    const m = modelFromFile(main);
    expect(validateModel(m)).toEqual(["Missing llm file (needed for Z-Image).", "Missing vae file (needed for Z-Image)."]);
    fs.rmSync(main);
    expect(validateModel(m).some((p) => p.includes("not found"))).toBe(true);
  });

  it("stores, lists usable ones only, and removes", () => {
    const good = modelFromFile(zImageLayout().main);
    const broken = modelFromFile(touch("x/flux-dev.gguf"));
    upsertLocalModel(good);
    upsertLocalModel(broken);
    upsertLocalModel({ ...good, name: "Renamed" });
    expect(getLocalModels().map((m) => m.name).sort()).toEqual(["Renamed", "flux dev"]);
    expect(getUsableLocalModels().map((m) => m.id)).toEqual([good.id]);
    removeLocalModel(good.id);
    expect(getLocalModels()).toHaveLength(1);
  });

  it("drops saved models whose main file was deleted, but keeps ones missing only a companion", () => {
    const a = zImageLayout();
    const kept = modelFromFile(a.main);
    const gone = modelFromFile(touch("models/checkpoints/old_sdxl.safetensors"));
    upsertLocalModel(kept);
    upsertLocalModel(gone);
    fs.rmSync(gone.files.model!);
    fs.rmSync(a.vae);
    expect(getLocalModels().map((m) => m.id)).toEqual([kept.id]);
    // pruned from the saved list too, not just hidden
    const saved = JSON.parse(fs.readFileSync(path.join(userDataDir, "zstudio_local_image_models.json"), "utf-8"));
    expect(saved.models.map((m: any) => m.id)).toEqual([kept.id]);
    expect(validateModel(getLocalModels()[0])[0]).toMatch(/vae file not found/);
  });

  it("localModelsForRenderer lists usable models with a local: id, only when a runner exists", () => {
    const m = modelFromFile(zImageLayout().main);
    upsertLocalModel(m);
    process.env.ZSTUDIO_SD_RUNNER = path.join(tmp, "missing-runner");
    expect(localModelsForRenderer()).toEqual([]);
    fakeRunner("exit 0");
    expect(localModelsForRenderer()).toEqual([{ id: `local:${m.id}`, name: m.name, family: "z-image" }]);
    expect(isLocalModelId(`local:${m.id}`)).toBe(true);
    expect(isLocalModelId("b24e16ff")).toBe(false);
  });
});

describe("runner arguments", () => {
  const model = (): LocalImageModel => ({
    id: "x", name: "x", family: "z-image", steps: 8, cfgScale: 1, defaultSize: 1024,
    files: { diffusionModel: "/m/z.gguf", llm: "/m/q.gguf", vae: "/m/ae.safetensors" },
  });

  it("passes every component file with its flag, plus generation settings", () => {
    const a = buildArgs(model(), { prompt: "a gem", width: 500, height: 1000, seed: 3 }, "/out.png");
    expect(a).toEqual([
      "--diffusion-model", "/m/z.gguf", "--llm", "/m/q.gguf", "--vae", "/m/ae.safetensors",
      "--prompt", "a gem", "--width", "496", "--height", "1008", "--steps", "8", "--cfg-scale", "1",
      "--seed", "3", "--output", "/out.png",
    ]);
  });

  it("adds a sampler, negative prompt and image-to-image inputs when given", () => {
    const a = buildArgs({ ...model(), sampler: "euler" }, { prompt: "p", negativePrompt: "blurry", initImage: "/src.png", strength: 2 }, "/o.png");
    expect(a).toEqual(expect.arrayContaining(["--sampling-method", "euler", "--negative-prompt", "blurry", "--init-img", "/src.png", "--strength", "1"]));
  });

  it("uses a random seed by default", () => {
    const seed = (a: string[]) => a[a.indexOf("--seed") + 1];
    expect(seed(buildArgs(model(), { prompt: "p" }, "o"))).not.toBe(seed(buildArgs(model(), { prompt: "p" }, "o")));
  });

  it("snaps sizes to multiples of 16 within 256..2048", () => {
    expect([snapSize(1000, 512), snapSize(undefined, 512), snapSize(50, 512), snapSize(9000, 512)]).toEqual([1008, 512, 256, 2048]);
  });

  it("image-to-image keeps the source's aspect ratio at the model's size", () => {
    expect(sizeForSource(400, 200, 1024)).toEqual({ width: 1024, height: 512 });
    expect(sizeForSource(0, 0, 768)).toEqual({ width: 768, height: 768 });
  });
});

describe("progress parsing (real sd-cli output)", () => {
  it.each([
    ["  |#####          |  34/386 - 569.35MB/s", { phase: "loading", step: 34, total: 386 }],
    ["  |######         |  3/8 - 5.12s/it", { phase: "sampling", step: 3, total: 8 }],
    ["  |######         |  3/8 - 1.70it/s", { phase: "sampling", step: 3, total: 8 }],
    ["[I] decoding 1 latents --- image.cpp:605", { phase: "decoding" }],
    ["[I] loading tensors completed", null],
  ])("%s", (line, expected) => {
    expect(parseProgress(line)).toEqual(expected);
  });

  it("describes progress for the panel", () => {
    expect(describeProgress({ phase: "sampling", step: 3, total: 8 })).toBe("Generating: step 3 of 8");
    expect(describeProgress({ phase: "loading" })).toBe("Loading model…");
  });
});

describe("running a generation", () => {
  const ready = () => {
    const m = modelFromFile(zImageLayout().main);
    upsertLocalModel(m);
    return m;
  };

  it("streams progress and resolves to the output image", async () => {
    fakeRunner(`printf '  |##| 10/386 - 500MB/s\\r'; printf '  |##| 1/2 - 4.0s/it\\r  |##| 2/2 - 4.0s/it\\n'; echo '[I] decoding 1 latents'; ${writeOutputScript}`);
    const progress: string[] = [];
    const out = await generateLocalImage(ready(), { prompt: "p" }, (p) => progress.push(describeProgress(p)));
    expect(fs.existsSync(out)).toBe(true);
    expect(progress).toEqual(["Loading model…", "Generating: step 1 of 2", "Generating: step 2 of 2", "Finishing image…"]);
  });

  it("rejects with the runner's error line", async () => {
    fakeRunner(`echo '[E] failed to allocate memory --- ggml.c:1' >&2; exit 1`);
    await expect(generateLocalImage(ready(), { prompt: "p" })).rejects.toThrow("[E] failed to allocate memory");
  });

  it("refuses to start with missing files or no runner", async () => {
    const broken = modelFromFile(touch("y/z_image.gguf"));
    await expect(generateLocalImage(broken, { prompt: "p" })).rejects.toThrow(/Missing llm/);
    process.env.ZSTUDIO_SD_RUNNER = path.join(tmp, "nope");
    await expect(generateLocalImage(ready(), { prompt: "p" })).rejects.toThrow(/runner is missing/);
  });

  it("runs one generation at a time, and can be cancelled", async () => {
    // exec so the kill hits sleep itself: dash (Linux /bin/sh) would leave it holding the pipes open.
    fakeRunner("exec sleep 5");
    const m = ready();
    const first = generateLocalImage(m, { prompt: "p" });
    await expect(generateLocalImage(m, { prompt: "p" })).rejects.toThrow(/already running/);
    cancelLocalGeneration();
    await expect(first).rejects.toThrow(/cancelled/);
  });

  describe("generateFromPanel", () => {
    // The fake runner records its arguments so we can see what the panel request became.
    const argsFile = () => path.join(tmp, "args.txt");
    const recordArgs = () => fakeRunner(`printf '%s\\n' "$@" > "${argsFile()}"; ${writeOutputScript}`);
    const recorded = () => fs.readFileSync(argsFile(), "utf-8").split("\n");
    const arg = (flag: string) => recorded()[recorded().indexOf(flag) + 1];

    it("text-to-image uses the requested size", async () => {
      recordArgs();
      const m = ready();
      await generateFromPanel(`local:${m.id}`, { prompt: "p", width: 1536, height: 1024 });
      expect([arg("--width"), arg("--height")]).toEqual(["1536", "1024"]);
      expect(recorded()).not.toContain("--init-img");
    });

    it("image-to-image follows the source's aspect and converts initStrength to strength", async () => {
      recordArgs();
      (nativeImage.createFromPath as jest.Mock).mockReturnValueOnce({ getSize: () => ({ width: 300, height: 600 }) });
      const m = ready();
      await generateFromPanel(`local:${m.id}`, { prompt: "p", sourceImagePath: "/src.png", initStrength: 0.25 });
      expect([arg("--width"), arg("--height"), arg("--init-img"), arg("--strength")]).toEqual(["512", "1024", "/src.png", "0.882"]);
    });

    it("initStrength 0 means generate fresh at the source's size (reskin 'ignore source')", async () => {
      recordArgs();
      (nativeImage.createFromPath as jest.Mock).mockReturnValueOnce({ getSize: () => ({ width: 200, height: 100 }) });
      const m = ready();
      await generateFromPanel(`local:${m.id}`, { prompt: "p", sourceImagePath: "/src.png", initStrength: 0 });
      expect(recorded()).not.toContain("--init-img");
      expect(arg("--width")).toBe("1024");
    });

    it("errors for an unknown model", async () => {
      await expect(generateFromPanel("local:gone", { prompt: "p" })).rejects.toThrow(/no longer configured/);
    });
  });
});

describe("resolveImageModelId (plans without cloud generation)", () => {
  it("keeps the requested model when the plan has cloud access", () => {
    expect(resolveImageModelId("leonardo-id", true)).toBe("leonardo-id");
    expect(resolveImageModelId(undefined, true)).toBe("");
  });

  it("always keeps an explicit local model", () => {
    expect(resolveImageModelId("local:abc", false)).toBe("local:abc");
  });

  it("swaps a cloud or missing model for the first usable local model", () => {
    fs.writeFileSync(path.join(tmp, "sd-cli"), "");
    process.env.ZSTUDIO_SD_RUNNER = path.join(tmp, "sd-cli");
    const m = modelFromFile(zImageLayout().main);
    upsertLocalModel(m);
    expect(resolveImageModelId("leonardo-id", false)).toBe(`local:${m.id}`);
    expect(resolveImageModelId(undefined, false)).toBe(`local:${m.id}`);
  });

  it("returns null when there is nothing the plan can use", () => {
    expect(resolveImageModelId("leonardo-id", false)).toBeNull();
  });
});

describe("panelStrengthToLocal", () => {
  // initStrength = 1 - slider; slider 0.1..0.9 → local strength 0.5..0.97
  it.each([
    [0.9, 0.5],   // slider min: keep the source
    [0.35, 0.823], // panel default (influence 0.65): clear reskin, layout kept
    [0.1, 0.97],  // slider max: mostly new
    [0.95, 0.5],  // clamped below
    [0, 0.97],    // clamped above (0 itself is handled as "ignore source" before this)
  ])("initStrength %p → %p", (init, expected) => {
    expect(panelStrengthToLocal(init)).toBe(expected);
  });
});
