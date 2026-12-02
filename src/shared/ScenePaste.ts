import { SceneData } from "../Interfaces";

/** Reuses destination definitions and excludes source metadata for colliding templates. */
export function prepareScenePaste(
  source: SceneData,
  duplicateTemplateNames: string[],
  destination: SceneData
): SceneData {
  const duplicates = new Set(duplicateTemplateNames);
  const sourceTemplateNames = Object.keys(source.templates ?? {});
  const templates = { ...source.templates };

  for (const templateName of duplicates) {
    const destinationTemplate = destination.templates?.[templateName];
    if (!destinationTemplate) {
      throw new Error(`Could not find destination data for duplicate template "${templateName}"`);
    }
    templates[templateName] = destinationTemplate;
  }

  const animTracks = Object.fromEntries(
    Object.entries(source.animTracks ?? {}).filter(([trackName, frames]) => {
      const parentTemplate = frames[0]?.parentTemplate
        ?? sourceTemplateNames
          .filter((name) => trackName.endsWith(`_${name}`))
          .sort((a, b) => b.length - a.length)[0];
      return !parentTemplate || !duplicates.has(parentTemplate);
    })
  );
  const cuePoints = Object.fromEntries(
    Object.entries(source.cuePoints ?? {}).filter(([name]) => !duplicates.has(name))
  );
  const ragDolls = source.ragDolls
    ? Object.fromEntries(Object.entries(source.ragDolls).filter(([name]) => !duplicates.has(name)))
    : undefined;

  return {
    ...source,
    templates,
    animTracks,
    cuePoints,
    ragDolls,
  };
}
