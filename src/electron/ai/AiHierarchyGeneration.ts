import { notify } from "../UserNotices";
import OpenAI from "openai";
import fs from "fs";
import * as path from "path";
import { app, dialog } from "electron";
import { SceneData } from "../../Interfaces";
import { OpenAiImageGeneration } from "./OpenAiImageGeneration";
import { ManagedPolicy } from "../ManagedPolicy";

// The AI must produce a SceneData JSON that can be fed directly into EditorImport.loadHierarchy(),
// the same way the paste-from-clipboard flow works.
//
// FORMAT REFERENCE:
//
// SceneData root:
//   fps, resolution {x,y}, cuePoints {}, fonts [], atlas false
//   stage:     TemplateData  — type "Container", name "stage", children: InstanceData[]
//   templates: Record<string, TemplateData>  — FLAT dict, every container gets its own entry
//
// InstanceData (container reference, appears in stage.children or template.children):
//   type        "asset" | "btn" | "toggle" | "slider" | "scrollBar" | "animation"
//   name        the templateName — must match a key in `templates`
//   instanceName  unique snake_case id for this specific instance
//   template    true
//   guide       false
//   portrait    OrientationData
//   landscape   OrientationData  (copy of portrait is fine)
//   filters     {}
//
// OrientationData:
//   x, y, rotation, scaleX, scaleY, alpha, pivotX, pivotY, visible, isAnchored
//
// TextData (text node — MUST be the SOLE child of a dedicated wrapper container template):
//   type        "textField"
//   name        always "label" — every textField node must be named "label"
//   name        camelCase string
//   text        display string
//   x, y, rotation, width, height, alpha, z (child index)
//   size        font size in px
//   color       RGB integer e.g. 16777215 for white, 0 for black
//   align       "center" | "left" | "right"
//   lineJoin    "round"
//   fontName    "Arial"
//   fontWeight  "normal" | "bold"
//   textAnchorX, textAnchorY  (0.5 to centre)
//   pivotX, pivotY
//   fillType    "solid"
//   filters     {}
//
// NESTING RULE: templates is a FLAT dict.
//   stage.children has top-level InstanceData entries.
//   templates["Foo"].children holds Foo's own children (InstanceData or TextData).
//   If Foo contains a child container "Bar", Bar is listed as InstanceData in templates["Foo"].children
//   AND templates["Bar"] is a separate entry in the top-level templates dict.

const SYSTEM_PROMPT = `You are a UI layout assistant for a graphics editor (similar to Flash/Animate).
The user describes a UI or scene layout in plain English.
Return a single valid JSON object matching the SceneData format described below.
Return ONLY the JSON — no markdown, no code fences, no commentary.

Canvas size: 1920x1080. Origin (0,0) is the top-left corner.

--- SceneData shape ---
{
  "fps": 60,
  "resolution": { "x": 1920, "y": 1080 },
  "cuePoints": {},
  "fonts": [],
  "atlas": false,
  "stage": {
    "type": "Container",
    "name": "stage",
    "children": [ /* one InstanceData per top-level container */ ]
  },
  "templates": {
    /* FLAT dictionary — every container at every depth gets its own entry here */
    "TemplateName": {
      "type": "asset",
      "name": "TemplateName",
      "children": [ /* InstanceData or TextData items that live inside this container */ ]
    }
  }
}

--- InstanceData (container reference) ---
{
  "type": "asset",       ← use "asset" for plain containers; use "btn"/"slider"/"toggle"/"scrollBar" for interactive components (see COMPONENT CONVENTIONS below)
  "name": "TemplateName",
  "instanceName": "unique_instance_id",
  "template": true,
  "guide": false,
  "portrait":  { "x": 0, "y": 0, "rotation": 0, "scaleX": 1, "scaleY": 1, "alpha": 1, "pivotX": 0, "pivotY": 0, "visible": true, "isAnchored": false },
  "landscape": { "x": 0, "y": 0, "rotation": 0, "scaleX": 1, "scaleY": 1, "alpha": 1, "pivotX": 0, "pivotY": 0, "visible": true, "isAnchored": false },
  "filters": {}
}

--- TextData (text node — must be the SOLE child of its own wrapper container template) ---
{
  "type": "textField",
  "name": "label",          ← ALWAYS use the name "label" for every textField node, without exception
  "text": "Hello",
  "x": 0, "y": 0,
  "rotation": 0,
  "width": 200, "height": 40,
  "alpha": 1,
  "z": 0,
  "size": 28,               ← font size in px
  "color": "#ffffff",       ← fill color as hex string or RGB integer
  "fillType": "solid",
  "align": "center",        ← "left" | "center" | "right"
  "fontName": "Arial",
  "fontWeight": "normal",   ← "normal" | "bold"
  "lineJoin": "miter",      ← "miter" | "round" | "bevel"
  "textAnchorX": 0.5, "textAnchorY": 0.5,
  "pivotX": 0, "pivotY": 0,
  "wordWrap": false,
  "wordWrapWidth": 200,
  "breakWords": false,
  "lineHeight": 0,
  "leading": 0,
  "letterSpacing": 0,
  "padding": 2,
  "stroke": "#000000",         ← optional outline color
  "strokeThickness": 0,        ← 0 = no outline
  "dropShadow": false,
  "dropShadowAngle": 0,
  "dropShadowBlur": 4,
  "dropShadowColor": "#000000",
  "dropShadowDistance": 5,
  "filters": {}
}

Style the text to match the overall visual theme described by the user.
For example: a dark fantasy theme might use white bold text with a dark stroke;
a clean modern UI might use grey regular-weight text with no stroke.
Always set width/height large enough to fit the text, and use textAnchorX:0.5 / textAnchorY:0.5 to center it.

--- InstanceData type field ---
The "type" field in an InstanceData entry (inside a children array) is NOT always "asset".
It must match the type of the template it references:
  - Plain containers:  "asset"
  - Buttons:           "btn"
  - Sliders:           "slider"
  - Toggles:           "toggle"
  - Scroll views:      "scrollBar"
The template entry in the "templates" dict must also carry the same type value.

--- COMPONENT CONVENTIONS ---
The system identifies interactive components by their template type AND the exact instanceNames of their children.
You MUST follow these conventions precisely or the component will not work.

## Button (type: "btn")
Template type: "btn"
Required children (by instanceName):
  instanceName "upState"       → type "asset" containing a single img node
  instanceName "downState"     → type "asset" containing a single img node
  instanceName "overState"     → type "asset" containing a single img node
  instanceName "disabledState" → type "asset" containing a single img node
  instanceName "labelContainer"→ type "asset" containing a single textField node (the button label)

IMAGE VARIATIONS: All four state images (up/down/over/disabled) represent the SAME button graphic at different
visual states. They must be consistent — same shape, same style, same color palette — only with subtle
differences conveying the state:
  upState       → default appearance
  downState     → pressed/darker version (e.g. darker tint, slight inset effect)
  overState     → hovered/brighter version (e.g. slight glow or highlight)
  disabledState → desaturated/dimmed version

Do NOT generate wildly different images for each state. The aiImagePrompt for each state should describe
the same base button with a small state-specific modifier (e.g. "...pressed, slightly darker").

CRITICAL — NO TEXT IN BUTTON IMAGES: Button state images (upState, downState, overState, disabledState)
must NEVER contain embedded words, labels, or text as part of the graphic.
The image is purely a visual background/shape (e.g. a rounded rectangle, gem, stone slab, glowing panel).
ALL button text is provided exclusively by the labelContainer's textField child.
The aiImagePrompt for button states must not request any text, letters, or words in the image.

REGISTRATION RULES for button state containers:
  - The img leaf node inside each state template has TOP LEFT registration: x:0, y:0, pivotX:0, pivotY:0 (leaf rule).
  - The state container InstanceData (upState / downState / overState / disabledState) must have CENTER registration:
      pivotX = imageWidth/2, pivotY = imageHeight/2 on its portrait/landscape OrientationData.
    This means all four state InstanceData entries inside the btn template share the same center pivot,
    so they stack perfectly on top of each other.
  - Position the btn InstanceData (in its parent's children) so its (x,y) points to the visual center of the button.

Example — "PlayBtn" button, image generated at 1024×1024, displayed at 300×100,
placed at screen center (960, 540). Copy this structure exactly and substitute your names/values:

  In the parent's children array:
    { "type": "btn", "name": "PlayBtn", "instanceName": "play_btn", "template": true, "guide": false,
      "portrait":  { "x": 960, "y": 540, "scaleX": 1, "scaleY": 1, "pivotX": 0, "pivotY": 0, "rotation": 0, "alpha": 1, "visible": true, "isAnchored": false },
      "landscape": { "x": 960, "y": 540, "scaleX": 1, "scaleY": 1, "pivotX": 0, "pivotY": 0, "rotation": 0, "alpha": 1, "visible": true, "isAnchored": false },
      "filters": {} }

  templates["PlayBtn"] = {
    "type": "btn", "name": "PlayBtn",
    "children": [
      { "type": "asset", "name": "PlayBtnUpState",       "instanceName": "upState",       "template": true, "guide": false, "filters": {},
        "portrait":  { "x": 0, "y": 0, "scaleX": 0.293, "scaleY": 0.098, "pivotX": 512, "pivotY": 512, "rotation": 0, "alpha": 1, "visible": true, "isAnchored": false },
        "landscape": { "x": 0, "y": 0, "scaleX": 0.293, "scaleY": 0.098, "pivotX": 512, "pivotY": 512, "rotation": 0, "alpha": 1, "visible": true, "isAnchored": false } },
      { "type": "asset", "name": "PlayBtnDownState",     "instanceName": "downState",     "template": true, "guide": false, "filters": {},
        "portrait":  { "x": 0, "y": 0, "scaleX": 0.293, "scaleY": 0.098, "pivotX": 512, "pivotY": 512, "rotation": 0, "alpha": 1, "visible": true, "isAnchored": false },
        "landscape": { "x": 0, "y": 0, "scaleX": 0.293, "scaleY": 0.098, "pivotX": 512, "pivotY": 512, "rotation": 0, "alpha": 1, "visible": true, "isAnchored": false } },
      { "type": "asset", "name": "PlayBtnOverState",     "instanceName": "overState",     "template": true, "guide": false, "filters": {},
        "portrait":  { "x": 0, "y": 0, "scaleX": 0.293, "scaleY": 0.098, "pivotX": 512, "pivotY": 512, "rotation": 0, "alpha": 1, "visible": true, "isAnchored": false },
        "landscape": { "x": 0, "y": 0, "scaleX": 0.293, "scaleY": 0.098, "pivotX": 512, "pivotY": 512, "rotation": 0, "alpha": 1, "visible": true, "isAnchored": false } },
      { "type": "asset", "name": "PlayBtnDisabledState", "instanceName": "disabledState", "template": true, "guide": false, "filters": {},
        "portrait":  { "x": 0, "y": 0, "scaleX": 0.293, "scaleY": 0.098, "pivotX": 512, "pivotY": 512, "rotation": 0, "alpha": 1, "visible": true, "isAnchored": false },
        "landscape": { "x": 0, "y": 0, "scaleX": 0.293, "scaleY": 0.098, "pivotX": 512, "pivotY": 512, "rotation": 0, "alpha": 1, "visible": true, "isAnchored": false } },
      { "type": "asset", "name": "PlayBtnLabel",         "instanceName": "labelContainer","template": true, "guide": false, "filters": {},
        "portrait":  { "x": 0, "y": 0, "scaleX": 1,     "scaleY": 1,     "pivotX": 0,   "pivotY": 0,   "rotation": 0, "alpha": 1, "visible": true, "isAnchored": false },
        "landscape": { "x": 0, "y": 0, "scaleX": 1,     "scaleY": 1,     "pivotX": 0,   "pivotY": 0,   "rotation": 0, "alpha": 1, "visible": true, "isAnchored": false } }
    ]
  }

  templates["PlayBtnUpState"]       = { "type": "asset", "name": "PlayBtnUpState",       "children": [ { "type": "img", "name": "PlayBtnUpStateImg",       "filePath": "__ai_generate__", "aiImagePrompt": "fantasy stone button, default state, no text", "aiImageWidth": 1024, "aiImageHeight": 1024, "x": 0, "y": 0, "pivotX": 0, "pivotY": 0, "filters": {} } ] }
  templates["PlayBtnDownState"]     = { "type": "asset", "name": "PlayBtnDownState",     "children": [ { "type": "img", "name": "PlayBtnDownStateImg",     "filePath": "__ai_generate__", "aiImagePrompt": "fantasy stone button, pressed darker state, no text", "aiImageWidth": 1024, "aiImageHeight": 1024, "x": 0, "y": 0, "pivotX": 0, "pivotY": 0, "filters": {} } ] }
  templates["PlayBtnOverState"]     = { "type": "asset", "name": "PlayBtnOverState",     "children": [ { "type": "img", "name": "PlayBtnOverStateImg",     "filePath": "__ai_generate__", "aiImagePrompt": "fantasy stone button, glowing hover state, no text", "aiImageWidth": 1024, "aiImageHeight": 1024, "x": 0, "y": 0, "pivotX": 0, "pivotY": 0, "filters": {} } ] }
  templates["PlayBtnDisabledState"] = { "type": "asset", "name": "PlayBtnDisabledState", "children": [ { "type": "img", "name": "PlayBtnDisabledStateImg", "filePath": "__ai_generate__", "aiImagePrompt": "fantasy stone button, desaturated disabled state, no text", "aiImageWidth": 1024, "aiImageHeight": 1024, "x": 0, "y": 0, "pivotX": 0, "pivotY": 0, "filters": {} } ] }
  templates["PlayBtnLabel"]         = { "type": "asset", "name": "PlayBtnLabel",         "children": [ { "type": "textField", "name": "label", "text": "Play", "x": 0, "y": 0, "width": 300, "height": 100, "size": 40, "color": "#ffffff", "fontWeight": "bold", "align": "center", "textAnchorX": 0.5, "textAnchorY": 0.5, "strokeThickness": 3, "stroke": "#000000", "fillType": "solid", "fontName": "Arial", "lineJoin": "miter", "pivotX": 0, "pivotY": 0, "rotation": 0, "alpha": 1, "z": 0, "wordWrap": false, "wordWrapWidth": 300, "breakWords": false, "lineHeight": 0, "leading": 0, "letterSpacing": 0, "padding": 2, "dropShadow": false, "dropShadowAngle": 0, "dropShadowBlur": 4, "dropShadowColor": "#000000", "dropShadowDistance": 5, "filters": {} } ] }

CRITICAL NAMING RULES — follow these exactly or the button will not function:
  - The five instanceName values inside the btn template's children MUST be exactly:
      "upState", "downState", "overState", "disabledState", "labelContainer"
    (case-sensitive, no underscores, no spaces, no variations)
  - The "name" of the btn template entry in "templates" can be any PascalCase string (e.g. "PlayBtn").
  - The "name" of each state template (e.g. "PlayBtnUpState") can be any PascalCase string,
    but each must have its own entry in "templates".

## Toggle (type: "toggle")
Template type: "toggle"
Required children (by instanceName):
  instanceName "onState"  → type "asset" containing a single img node
  instanceName "offState" → type "asset" containing a single img node

Example:
  templates["MyToggle"]         = { type: "toggle", children: [ InstanceData(instanceName:"onState"), InstanceData(instanceName:"offState") ] }
  templates["MyToggleOnState"]  = { type: "asset",  children: [ img node named "MyToggleOnState_IMG" ] }
  templates["MyToggleOffState"] = { type: "asset",  children: [ img node named "MyToggleOffState_IMG" ] }

## Slider (type: "slider")
Template type: "slider"
Required children (by instanceName):
  instanceName "track"  → type "asset" containing a single img node (the track bar)
  instanceName "handle" → type "btn"  (a full button structure: upState, downState, overState, disabledState)

Example:
  templates["MySlider"]       = { type: "slider", children: [ InstanceData(instanceName:"track"), InstanceData(instanceName:"handle") ] }
  templates["MySliderTrack"]  = { type: "asset",  children: [ img node named "MySliderTrack_IMG" ] }
  templates["MySliderHandle"] = { type: "btn",    children: [ InstanceData(instanceName:"upState"), ... ] }
  (handle state templates follow the same btn state convention as above)

## ScrollBar (type: "scrollBar")
Template type: "scrollBar"
Required children (by instanceName):
  instanceName "scrollContent" → type "asset" — container for the scrollable content items
  instanceName "scrollBar"     → type "asset" containing a single img node (the track)
  instanceName "beed"          → type "asset" containing a single img node (the draggable handle/thumb)

Example:
  templates["MyScroll"]        = { type: "scrollBar", children: [ InstanceData(instanceName:"scrollContent"), InstanceData(instanceName:"scrollBar"), InstanceData(instanceName:"beed") ] }
  templates["MyScrollContent"] = { type: "asset", children: [ /* content items as InstanceData */ ] }
  templates["MyScrollBar"]     = { type: "asset", children: [ img node named "MyScrollBar_IMG" ] }
  templates["MyScrollBeed"]    = { type: "asset", children: [ img node named "MyScrollBeed_IMG" ] }

For component state images (button states, toggle states, slider handle states, scroll bar/beed),
you MAY use aiImagePrompt to generate an appropriate image, or use a solid-color placeholder img with
filePath: "__ai_generate__" and a descriptive aiImagePrompt.
Apply the same CENTER PIVOT + SCALE DOWN rules as for any other image wrapper (see IMAGE NODE section).

--- Rules ---
- stage.children contains only InstanceData entries (no text or images directly on stage).
- Every textField node must always have name: "label" — no other name is ever valid for a textField.
- Every container referenced anywhere (stage.children or template.children) must have its own entry in "templates".
- "name" in an InstanceData must exactly match the key in "templates".
- "instanceName" must be a unique snake_case identifier across the whole scene.
- Center layouts sensibly within the 1920x1080 canvas.
- Do NOT include trailing commas. Return valid JSON only.

--- CRITICAL TRANSFORMATION RULE ---
ALL position, rotation, and scale transforms belong on the WRAPPER CONTAINER (the InstanceData's portrait/landscape OrientationData),
NOT on the leaf asset inside it.
Leaf nodes — textField, img, spine, particle — must always have:
  x: 0, y: 0, rotation: 0, scaleX: 1, scaleY: 1, pivotX: 0, pivotY: 0
Place ALL sizing and positioning on the parent InstanceData's portrait/landscape block instead.

WRONG:
  templates["TitleWrapper"].children = [
    { "type": "textField", "x": 200, "y": 400, "scaleX": 2, ... }  ← WRONG: transforms on the leaf
  ]
CORRECT:
  InstanceData in parent.children:
    { "instanceName": "title_wrapper", "portrait": { "x": 200, "y": 400, "scaleX": 2, ... } }
  templates["TitleWrapper"].children = [
    { "type": "textField", "x": 0, "y": 0, "rotation": 0, ... }    ← leaf always at origin, no scale
  ]

--- CRITICAL WRAPPING RULE ---
Every textField and every img node MUST be the SOLE child of its own dedicated single-purpose wrapper container.
They must NEVER appear as siblings alongside other children (InstanceData, textField, or img) in the same template.
This mirrors what happens in the editor when you create a text field or drag in an image: the editor always
creates a container first, then places the asset inside it. The container is what the user can select and drag.

CORRECT example — a label inside its own wrapper:
  templates["ButtonRow"].children = [
    { "type": "asset", "name": "AttackBtnWrapper", "instanceName": "attack_btn_wrapper", ... }  // InstanceData
  ]
  templates["AttackBtnWrapper"].children = [
    { "type": "textField", "name": "attackLabel", "text": "Attack", ... }  // sole child
  ]

WRONG — do NOT do this:
  templates["ButtonRow"].children = [
    { "type": "textField", "name": "attackLabel", ... },  // ← WRONG: bare text alongside other children
    { "type": "asset", "name": "SomeOtherThing", ... }
  ]

The same rule applies to img nodes — each img must be the sole child of its own wrapper container.

--- IMAGE NODE (type "img") ---
Sprite/image assets can be generated by AI.
Each img node must be the SOLE child of its own dedicated wrapper container (see CRITICAL WRAPPING RULE above).
The image is always rendered at its natural resolution (e.g. 1024×1024 pixels).

ALWAYS follow these two rules for every image wrapper container:

1. CENTER PIVOT: Set pivotX = imageWidth/2 and pivotY = imageHeight/2 on the wrapper InstanceData's
   portrait/landscape OrientationData. This gives the container center registration so it positions
   and scales from its center, not from its top-left corner.

2. SCALE DOWN: Set scaleX = desiredWidthPx / imageWidth and scaleY = desiredHeightPx / imageHeight
   on the wrapper InstanceData's portrait/landscape OrientationData to resize it to the intended
   display dimensions. NEVER leave an image at scale 1 unless it should fill the full 1920×1080 canvas.

The img node itself always has: x:0, y:0, pivotX:0, pivotY:0 (leaf transform rule).

Available image sizes and when to use them:
  1024x1024  — square images (icons, avatars, buttons)
  1536x1024  — landscape images (wide backgrounds, banners)
  1024x1536  — portrait images (tall panels, character art)

{
  "type": "img",
  "name": "backgroundImg",
  "aiImagePrompt": "a dark fantasy castle at night, pixel art style",
  "aiImageWidth": 1536,
  "aiImageHeight": 1024,
  "x": 0,
  "y": 0,
  "pivotX": 0,
  "pivotY": 0,
  "filePath": "__ai_generate__",
  "filters": {}
}

Example — a 200×200 icon displayed at screen center (image generated at 1024×1024):
  Wrapper InstanceData portrait: {
    "x": 960, "y": 540,          ← center of 1920×1080
    "scaleX": 0.195,             ← 200/1024
    "scaleY": 0.195,
    "pivotX": 512,               ← imageWidth/2
    "pivotY": 512,               ← imageHeight/2
    ...
  }
  Child img node: x:0, y:0, pivotX:0, pivotY:0, aiImageWidth:1024, aiImageHeight:1024

Example — full-screen background (1536×1024 image displayed at 1920×1080):
  Wrapper InstanceData portrait: {
    "x": 0, "y": 0,
    "scaleX": 1.25,              ← 1920/1536
    "scaleY": 1.055,             ← 1080/1024
    "pivotX": 0, "pivotY": 0,   ← top-left is fine for a background that fills from corner
    ...
  }
  Child img node: x:0, y:0, pivotX:0, pivotY:0

- Do NOT include trailing commas. Return valid JSON only.`;

export class AiHierarchyGeneration {

  /**
   * Recursively walk every `children` array in the flat templates dict
   * and replace any `type:"img"` node that has an `aiImagePrompt` field
   * with a real file path by calling OpenAiImageGeneration.
   * Images are saved to userData/ai_images/ so they survive restarts and
   * can be re-loaded when the scene is reopened.
   * Images are generated sequentially to avoid rate-limit issues.
   */
  private static async resolveImageNodes(sceneData: SceneData, apiKey: string): Promise<void> {
    const aiImagesDir = path.join(app.getPath("userData"), "ai_images");
    if (!fs.existsSync(aiImagesDir)) {
      fs.mkdirSync(aiImagesDir, { recursive: true });
    }

    const processChildren = async (children: any[]): Promise<void> => {
      for (const node of children) {
        if (node.type === "img" && node.aiImagePrompt) {
          const prompt: string = node.aiImagePrompt;
          const w: number = node.aiImageWidth ?? 1024;
          const h: number = node.aiImageHeight ?? 1024;

          const tmpPath = await OpenAiImageGeneration.generateImage(prompt, w, h, true, apiKey);

          if (tmpPath) {
            // Copy to persistent userData/ai_images/ so the scene can reload later
            const fileName = `ai_${Date.now()}_${Math.random().toString(36).slice(2)}.png`;
            const destPath = path.join(aiImagesDir, fileName);
            fs.copyFileSync(tmpPath, destPath);
            node.filePath = destPath;
          }

          delete node.aiImagePrompt;
          delete node.aiImageWidth;
          delete node.aiImageHeight;
        }
      }
    };

    for (const key of Object.keys(sceneData.templates ?? {})) {
      const tmpl = sceneData.templates[key];
      if (tmpl.children?.length) {
        await processChildren(tmpl.children);
      }
    }
  }

  static async generateHierarchy(prompt: string, apiKey: string): Promise<SceneData | null> {
    if (!ManagedPolicy.cloudAllowed()) throw new Error(ManagedPolicy.DISABLED_MESSAGE);
    const openai = new OpenAI({ apiKey });

    try {
      const response = await openai.chat.completions.create({
        model: "gpt-4o",
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: prompt }
        ],
        temperature: 0.3,
        max_tokens: 16384,
      });

      const content = response.choices[0]?.message?.content?.trim();
      if (!content) {
        throw new Error("Empty response from OpenAI.");
      }

      // Strip accidental markdown fences if the model adds them
      const cleaned = content.replace(/^```[\w]*\n?/, "").replace(/\n?```$/, "");
      const parsed: SceneData = JSON.parse(cleaned);

      // Generate any AI image placeholders found in the scene
      await AiHierarchyGeneration.resolveImageNodes(parsed, apiKey);

      return parsed;
    } catch (err: any) {
      console.error("AiHierarchyGeneration error:", err);
      notify({ type: "error", title: "AI Hierarchy Error", message: err.message ?? "Unknown error." });
      return null;
    }
  }
}
