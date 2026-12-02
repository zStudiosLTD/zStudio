import { z } from "zod";
import { RegisterAction } from "../ToolHost";
import { ActionTool } from "../ToolNames";

/** Actions: skew, masks, filters, align/distribute, copying properties between elements. */
export function registerLayoutActions(action: RegisterAction) {

    action(ActionTool.SET_SKEW,
        {
            description: "Set the skew (shear) of an element along both axes.",
            inputSchema: {
                name: z.string(),
                skewX: z.number().describe("Skew on the X axis in radians"),
                skewY: z.number().describe("Skew on the Y axis in radians"),
            },
        }
    );

    action(ActionTool.SET_MASK,
        {
            description: "Apply a mask to an element using a sibling element, or remove the current mask.",
            inputSchema: {
                name: z.string().describe("Element to mask"),
                maskName: z.string().optional().describe("Name of the sibling to use as mask; omit or 'none' to remove the mask"),
            },
        }
    );

    // ── Filters ───────────────────────────────────────────────────────────

    action(ActionTool.SET_DROP_SHADOW,
        {
            description: "Add, update, or remove a drop-shadow filter on an element.",
            inputSchema: {
                name: z.string(),
                enabled: z.boolean().optional().describe("Pass false to remove the filter"),
                alpha: z.number().min(0).max(1).optional().describe("Shadow opacity"),
                color: z.number().optional().describe("Shadow color as integer e.g. 0 for black"),
                angle: z.number().min(0).max(360).optional().describe("Shadow angle in degrees"),
                blur: z.number().min(0).optional().describe("Shadow blur amount"),
                distance: z.number().min(0).optional().describe("Shadow distance from element"),
            },
        }
    );

    action(ActionTool.SET_BLUR_FILTER,
        {
            description: "Add, update, or remove a blur filter on an element.",
            inputSchema: {
                name: z.string(),
                enabled: z.boolean().optional().describe("Pass false to remove the filter"),
                blur: z.number().min(0).max(100).optional().describe("Blur strength (0–100)"),
            },
        }
    );

    action(ActionTool.SET_COLOR_MATRIX_FILTER,
        {
            description: "Add, update, or remove a color-matrix filter on an element. Supports saturation adjustment.",
            inputSchema: {
                name: z.string(),
                enabled: z.boolean().optional().describe("Pass false to remove the filter"),
                saturation: z.number().min(0).max(2).optional().describe("Saturation level: 0 = grayscale, 1 = normal, 2 = vivid"),
            },
        }
    );

    // ── Align / Distribute / Copy properties ──────────────────────────────

    action(ActionTool.ALIGN_ELEMENTS,
        {
            description: "Align elements by edge or axis (left, center-x, right, top, center-y, bottom). Omit names to use current selection.",
            inputSchema: {
                alignment: z.enum(["left", "center-x", "right", "top", "center-y", "bottom"]).describe("Which edge or axis to align to"),
                names: z.array(z.string()).optional().describe("Element names to align. If omitted, uses the current editor selection."),
            },
        }
    );

    action(ActionTool.DISTRIBUTE_ELEMENTS,
        {
            description: "Evenly space elements along horizontal or vertical axis. Requires ≥3 elements. Omit names to use current selection.",
            inputSchema: {
                axis: z.enum(["horizontal", "vertical"]).describe("'horizontal' = even spacing in X; 'vertical' = even spacing in Y"),
                names: z.array(z.string()).optional().describe("Element names to distribute. If omitted, uses the current editor selection."),
            },
        }
    );

    action(ActionTool.COPY_PROPERTIES,
        {
            description: "Copy one element's transform (position, scale, rotation, alpha, pivot) onto others, or a text's style onto other texts: the bottom panel's Copy/Paste Properties.",
            inputSchema: {
                from: z.string(),
                to: z.array(z.string()).min(1),
            },
        }
    );
}
