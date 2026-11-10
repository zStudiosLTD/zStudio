import { InstanceData, SceneData } from "../Interfaces";

// Keeps a pasted component from clashing with what's already in the scene. Runs in the
// renderer, the only process that can see the scene's templates and siblings.

/** Gives the component's templates a number no template in the scene is using. */
export function makeTemplatesUnique(data: SceneData, templateExists: (name: string) => boolean): void {
  const names = Object.keys(data.templates);
  let num = 1;
  while (names.some((name) => templateExists(`${name}_${num}`))) num++;
  renameTemplates(data, num);
}

/** The first free name out of `base`, `base2`, `base3`... */
export function uniqueInstanceName(base: string, isTaken: (name: string) => boolean): string {
  let name = base;
  for (let n = 2; isTaken(name); n++) name = `${base}${n}`;
  return name;
}

/** Renames what the component puts on its stage so nothing clashes with the paste location or each other. */
export function makeStageInstanceNamesUnique(data: SceneData, isTaken: (name: string) => boolean): void {
  const used = new Set<string>();
  for (const child of (data.stage?.children ?? []) as InstanceData[]) {
    if (!child.instanceName) continue;
    child.instanceName = uniqueInstanceName(child.instanceName, (name) => used.has(name) || isTaken(name));
    used.add(child.instanceName);
  }
}

export function renameTemplates(data: SceneData, num: number): void {
  renameTemplateReferences(data, num);
  for (const k of Object.keys(data.templates)) {
    const obj = data.templates[k];
    for (let i = 0; i < obj.children.length; i++) {
      let asset = obj.children[i];
      if (asset.type !== "textField") {
        asset.name = asset.name + "_" + num;//name is actually the class...
      }
    }
    data.templates[k + "_" + num] = obj;
    delete data.templates[k];
  }
  if (data.stage) {
    for (let i = 0; i < data.stage.children.length; i++) {
      let asset = data.stage.children[i];
      if (asset.type !== "textField") {
        asset.name = asset.name + "_" + num;//name is actually the class...
      }
    }
  }
}

/** Animations, cue points and ragdolls find their template by name, so they follow the rename. */
function renameTemplateReferences(data: SceneData, num: number): void {
  const known = Object.keys(data.templates);
  const renamed = (name: string) => (known.includes(name) ? name + "_" + num : name);
  const renameKeys = <T>(record: Record<string, T>): Record<string, T> =>
    Object.fromEntries(Object.entries(record).map(([k, v]) => [renamed(k), v]));

  data.cuePoints = renameKeys(data.cuePoints ?? {});
  if (data.ragDolls) data.ragDolls = renameKeys(data.ragDolls);
  if (!data.animTracks) return;

  const tracks: NonNullable<SceneData["animTracks"]> = {};
  for (const [key, frames] of Object.entries(data.animTracks)) {
    // Keys are "<child>_<template>". Both can contain underscores, so match the longest template.
    const template = known.filter((t) => key.endsWith("_" + t)).sort((a, b) => b.length - a.length)[0];
    if (!template) {
      tracks[key] = frames;
      continue;
    }
    const childName = key.slice(0, key.length - template.length - 1);
    tracks[`${key}_${num}`] = frames.map((f) => ({ ...f, chilName: childName, parentTemplate: renamed(template) }));
  }
  data.animTracks = tracks;
}
