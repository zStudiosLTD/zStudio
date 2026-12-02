import { z } from "zod";
import { RegisterCore } from "../ToolHost";
import { CoreTool } from "../ToolNames";

/** Core: an element's transform, visibility, basic text, and per-orientation layout. */
export function registerPropertyTools(tool: RegisterCore) {

    // ── Transforms ───────────────────────────────────────────────────────

    tool(CoreTool.SET_TRANSFORM,
        {
            description: "Set the position, rotation, and/or scale of an element. Omit any field to leave it unchanged.",
            inputSchema: {
                name: z.string(),
                x: z.number().optional(),
                y: z.number().optional(),
                rotation: z.number().optional().describe("Rotation in radians"),
                scaleX: z.number().optional(),
                scaleY: z.number().optional(),
            },
        }
    );

    tool(CoreTool.SET_SIZE,
        {
            description: "Set an element's rendered width and/or height in pixels (applied as scale). Pass one to keep the aspect ratio.",
            inputSchema: { name: z.string(), width: z.number().min(1).optional(), height: z.number().min(1).optional() },
        }
    );

    tool(CoreTool.SET_ALPHA,
        {
            description: "Set the opacity of an element (0 = invisible, 1 = fully opaque).",
            inputSchema: { name: z.string(), alpha: z.number().min(0).max(1) },
        }
    );

    tool(CoreTool.SET_VISIBILITY,
        {
            description: "Show or hide an element without changing its alpha.",
            inputSchema: { name: z.string(), visible: z.boolean() },
        }
    );

    tool(CoreTool.SET_PIVOT,
        {
            description: "Set the pivot point of an element. Position is auto-compensated to keep the element visually in place.",
            inputSchema: { name: z.string(), pivotX: z.number(), pivotY: z.number() },
        }
    );

    // ── Text ─────────────────────────────────────────────────────────────

    tool(CoreTool.SET_TEXT_CONTENT,
        {
            description: "Change the text string of a text element.",
            inputSchema: { name: z.string(), text: z.string() },
        }
    );

    tool(CoreTool.SET_TEXT_STYLE,
        {
            description: "Change the visual style of a text element. Omit any field to leave it unchanged.",
            inputSchema: {
                name: z.string(),
                fontSize: z.number().optional(),
                color: z.number().optional().describe("Fill color as integer"),
                fontFamily: z.string().optional(),
                fontWeight: z.enum(["normal", "bold"]).optional(),
                align: z.enum(["left", "center", "right"]).optional(),
            },
        }
    );

    // ── Orientation ──────────────────────────────────────────────────────

    tool(CoreTool.GET_ORIENTATION,
        {
            description: "Return current orientation (portrait/landscape) and canvas width/height.",
            inputSchema: {},
        }
    );

    tool(CoreTool.ROTATE_ORIENTATION,
        {
            description: "Toggle between landscape and portrait by swapping canvas width and height.",
            inputSchema: {},
        }
    );

    tool(CoreTool.IMPRINT_ORIENTATION,
        {
            description: "Copy the current orientation's transforms to the other orientation for the named elements — else the selection, else all top-level elements. Call after finishing one orientation to seed a baseline for the other.",
            inputSchema: { names: z.array(z.string()).optional().describe("Elements to imprint, e.g. a button's states from inside it") },
        }
    );

    tool(CoreTool.SET_SCREEN_ANCHOR,
        {
            description: "Anchor an element to the device screen: its current position is stored as a % of screen size, so it tracks screen edges at runtime. Current orientation only; frame 0.",
            inputSchema: { name: z.string(), anchored: z.boolean() },
        }
    );
}
