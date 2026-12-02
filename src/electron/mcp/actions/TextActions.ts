import { z } from "zod";
import { FileUtils } from "../../FileUtils";
import { IMPORT_OPTIONS, IMPORT_TIMEOUT, ImportOptions, RegisterAction, toContent, ToolHost } from "../ToolHost";
import { ActionTool } from "../ToolNames";

/** Actions: text type, fill/stroke/wrap/shadow, fonts and bitmap fonts. */
export function registerTextActions(action: RegisterAction, host: ToolHost) {

    action(ActionTool.SET_TEXT_TYPE,
        {
            description: "Switch a text element between a normal text field, bitmap text (rendered into a font atlas on export) and an input field (editable at runtime, for forms).",
            inputSchema: {
                name: z.string(),
                type: z.enum(["textField", "bitmapText", "inputField"]),
            },
        }
    );

    action(ActionTool.SET_TEXT_FILL,
        {
            description: "Set text fill. type='solid': pass color as integer. type='gradient': pass gradientColors as [{color, percentage}] stops.",
            inputSchema: {
                name: z.string().describe("Name of the text element"),
                type: z.enum(["solid", "gradient"]).describe("'solid' for flat color, 'gradient' for gradient fill"),
                color: z.number().optional().describe("Hex integer color for solid fill (e.g. 0xff0000)"),
                gradientColors: z.array(z.object({
                    color: z.number().describe("Hex integer color of this gradient stop"),
                    percentage: z.number().describe("Position of this stop (0–100)"),
                })).optional().describe("Gradient color stops for gradient fill"),
            },
        }
    );

    action(ActionTool.SET_TEXT_STROKE,
        {
            description: "Set the stroke (outline) color and/or thickness of a text element. Mirrors the Stroke controls in the Text section of the Properties panel.",
            inputSchema: {
                name: z.string().describe("Name of the text element"),
                color: z.number().optional().describe("Hex integer stroke color (e.g. 0x000000)"),
                thickness: z.number().optional().describe("Stroke thickness in pixels"),
            },
        }
    );

    action(ActionTool.SET_TEXT_WORD_WRAP,
        {
            description: "Enable or disable word wrap on a text element and optionally set its wrap width and break-words behaviour. Mirrors the Word Wrap controls in the Text section of the Properties panel.",
            inputSchema: {
                name: z.string().describe("Name of the text element"),
                enabled: z.boolean().optional().describe("Enable word wrap"),
                width: z.number().optional().describe("Wrap width in pixels"),
                breakWords: z.boolean().optional().describe("Break long words that exceed the wrap width"),
            },
        }
    );

    action(ActionTool.SET_TEXT_DROP_SHADOW,
        {
            description: "Set drop-shadow properties on a text element. Mirrors the Drop Shadow section of the Properties panel. All parameters are optional — only supplied fields are changed.",
            inputSchema: {
                name: z.string().describe("Name of the text element"),
                enabled: z.boolean().optional().describe("Enable or disable the drop shadow"),
                alpha: z.number().optional().describe("Shadow opacity (0–1)"),
                color: z.number().optional().describe("Shadow color as hex integer (e.g. 0x000000)"),
                angle: z.number().optional().describe("Shadow angle in radians"),
                blur: z.number().optional().describe("Shadow blur radius"),
                distance: z.number().optional().describe("Shadow distance in pixels"),
            },
        }
    );

    action(ActionTool.LOAD_TEXT_FONT_JSON,
        {
            description: "Load a PixiJS bitmap-font JSON file onto a text element, replacing its current font style. Equivalent to picking a font JSON file in the Text section of the Properties panel.",
            inputSchema: {
                name: z.string().describe("Name of the text element"),
                path: z.string().describe("Absolute file-system path to the bitmap-font JSON file"),
            },
        }
    );

    action(ActionTool.SET_DEFAULT_FONT,
        {
            description: "Make a text element's style the default for new text fields (Set Params As Default Font). Applies across projects; undoable.",
            inputSchema: { from: z.string().describe("Text element whose style to use") },
        }
    );

    // ── Bitmap fonts ──────────────────────────────────────────────────────

    action(ActionTool.IMPORT_BITMAP_FONT,
        {
            description: "Import a bitmap font (a folder with a .fnt file and its .png) as a text element in the current context. Change its text with set_text_content and its spacing with set_bitmap_font_metrics.",
            inputSchema: {
                folderPath: z.string().describe("Absolute path to the font folder"),
                ...IMPORT_OPTIONS,
            },
        },
        async ({ folderPath, ...opts }: { folderPath: string } & ImportOptions) => {
            const fontData = await FileUtils.checkIfBitmapFontDirectory(folderPath);
            if (!fontData) return toContent({ ok: false, error: "Not a bitmap font folder: it needs a .fnt file and its image." });
            return toContent(await host.call(ActionTool.IMPORT_BITMAP_FONT, { fontData, ...opts }, IMPORT_TIMEOUT));
        }
    );

    action(ActionTool.SET_BITMAP_FONT_METRICS,
        {
            description: "Adjust an imported bitmap font (Text → Font Metrics): pixel offsets added to every character. The .fnt file is not changed. Omitted values stay as they are.",
            inputSchema: {
                name: z.string(),
                xOffset: z.number().optional(),
                yOffset: z.number().optional().describe("Baseline shift"),
                letterSpacing: z.number().optional(),
                lineHeight: z.number().optional(),
            },
        }
    );
}
