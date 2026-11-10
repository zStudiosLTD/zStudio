---
name: naming
description: Naming conventions — never leave auto-generated instance_xxxx names.
---

## Naming Conventions (CRITICAL — Never Leave Auto-Generated Names)

**Every element must have a meaningful, descriptive name before the session ends.** Auto-generated names (`instance_xxxx`, `Templatexxxx`) are placeholders only — they must always be replaced.

### Deriving a good name

1. **Inspect the asset**: look at the image filename, the visual content, or the role the element plays in the scene.
2. **Check the image name**: if an image file is `button_spin_normal.png`, the wrapper template should be named `SpinBTNUpStateTemplate` and the instance `upState`.
3. **Check the visual content**: if an image clearly shows a progress bar background, name it `ProgressBarBGTemplate` / instance `barBG`.
4. **Use the scene role**: a container grouping all reel elements → `ReelsContainerTemplate` / `reelArea`. A dialog overlay → `SettingsPopupTemplate` / `settingsPopup`.
5. **Only leave auto-generated names** when there is genuinely no information to derive a name from (e.g., a utility wrapper with no visual identity and no apparent purpose yet).

### Naming format

| Name type | Format | Example |
|-----------|--------|---------|
| Template name | PascalCase, noun phrase, ends with `Template` | `SpinBTNUpStateTemplate`, `LoadingScreenTemplate` |
| Instance name | camelCase, no "Template" suffix | `spinBtn`, `loadingScreen`, `header`, `progressBar` |

### Tools

- `rename_element("instance_xxxx", "spinBtn")` — renames the instance
- `rename_template("spinBtn", "SpinBTNTemplate")` — renames the template; accepts **either** the current template name (from `list_elements`/`get_element`) **or** the instance name (the tool will look up the template automatically)
- `get_element("name")` — returns `templateName`, `path`, `width`, and `height`

### Workflow — BOTH names must be set for every asset

Name elements as you create them: `import_image`, `import_spine`, `create_container`, `create_text` and `wrap_elements` take `name` and `templateName` (`duplicate_element` takes `newName`; it shares its source's template), and return the final names. Example:

`import_image("/art/spin.png", name="spinBtn", templateName="SpinBTNTemplate")`

Use `rename_element` / `rename_template` only for elements that already exist. **Both names are mandatory for every element.** A scene where templates still read `Template7xyz` is broken — the runtime developer cannot identify assets by template name, and the library panel is unreadable.
