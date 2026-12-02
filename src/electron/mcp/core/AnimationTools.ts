import { z } from "zod";
import { ANIMATION_TIMEOUT, RegisterCore, relay, ToolHost } from "../ToolHost";
import { CoreTool } from "../ToolNames";

/** Core: keyframes on the timeline, and character animation from a spec. */
export function registerAnimationTools(tool: RegisterCore, host: ToolHost) {

    tool(CoreTool.SET_FRAME,
        {
            description: "Jump to a specific frame on the timeline.",
            inputSchema: { frame: z.number().int().min(0) },
        }
    );

    tool(CoreTool.SET_KEYFRAME,
        {
            description: "Record a keyframe for an element at a given frame (uses current frame if omitted). Saves the element's current transform and alpha.",
            inputSchema: {
                name: z.string().describe("Element name"),
                frame: z.number().int().min(0).optional().describe("Frame number (current frame if omitted)"),
            },
        }
    );

    tool(CoreTool.LIST_KEYFRAMES,
        {
            description: "List all keyframes for an element.",
            inputSchema: { name: z.string() },
        }
    );

    tool(CoreTool.SET_EASING,
        {
            description: "Set the easing for the keyframe segment containing the given frame. Values: none (hold), linear, easeIn, easeOut, easeInOut.",
            inputSchema: { name: z.string().describe("Element name"), frame: z.number().int().min(0).describe("Any frame within the keyframe segment (the tool finds the preceding keyframe)"), easing: z.enum(["none", "linear", "easeIn", "easeOut", "easeInOut"]) },
        }
    );

    // Skill character-animation
    tool(CoreTool.ANIMATE_CHARACTER,
        {
            description: "Animate a character (an animation container of jointed parts) from a short joint-angle spec. Joints stay attached on every frame; replaces the parts' timelines in one undo step and returns a joint check. Load skill character-animation first.",
            inputSchema: {
                name: z.string().describe("Character instance or template name"),
                spec: z.string().describe("Spec as a JSON object string (skill animation-spec)"),
                tolerance: z.number().min(0).optional().describe("Max px the editor's tween may stray between keyframes (default 1). Keys go only where needed; 0 = a key on every frame"),
            },
        },
        relay(host, CoreTool.ANIMATE_CHARACTER, ANIMATION_TIMEOUT)
    );
}
