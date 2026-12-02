import { z } from "zod";
import { ANIMATION_TIMEOUT, imageResult, RegisterAction, relay, ToolHost } from "../ToolHost";
import { ActionTool } from "../ToolNames";

const REST_FROM = z.string().optional().describe("Template whose frame 0 is the rest pose, e.g. the original this one was copied from (default: itself)");
const HIERARCHY = z.string().optional().describe('Fixes to the bone tree, as a JSON object string of child to parent, e.g. {"forearm":"upperArm"}');

/** Actions: timeline length/frames/fps, cue points, bones, and character-animation checks. */
export function registerTimelineActions(action: RegisterAction, host: ToolHost) {

    // ── Timeline ──────────────────────────────────────────────────────────

    action(ActionTool.GET_FRAME,
        { description: "Return the current playhead frame and the timeline length.", inputSchema: {} }
    );

    action(ActionTool.GET_TIMELINE_INFO,
        { description: "Return the timeline length (number of frames), its min/max, the last keyframe in the current container, the current frame and fps.", inputSchema: {} }
    );

    action(ActionTool.SET_TIMELINE_LENGTH,
        {
            description: "Set how many frames the timeline shows (clamped to 100-799). Must be longer than the last keyframe. set_keyframe and add_frame grow it automatically when needed.",
            inputSchema: { frames: z.number().int().min(1).describe("Number of frames") },
        }
    );

    action(ActionTool.DELETE_KEYFRAME,
        {
            description: "Delete the keyframe at a specific frame for an element.",
            inputSchema: { name: z.string(), frame: z.number().int().min(0) },
        }
    );

    action(ActionTool.SET_FPS,
        {
            description: "Set the animation frame rate.",
            inputSchema: { fps: z.number().min(1).max(120) },
        }
    );

    action(ActionTool.ADD_FRAME,
        {
            description: "Insert an empty frame at the given position, shifting later keyframes forward. Applies to all elements if name omitted.",
            inputSchema: { frame: z.number().int().min(0).describe("Frame position to insert at"), name: z.string().optional().describe("Element name to target (omit to apply to all)") },
        }
    );

    action(ActionTool.REMOVE_FRAME,
        {
            description: "Remove the frame at the given position, shifting later keyframes back. Cannot remove frame 0. Applies to all elements if name omitted.",
            inputSchema: { frame: z.number().int().min(1).describe("Frame position to remove (must be ≥ 1)"), name: z.string().optional().describe("Element name to target (omit to apply to all)") },
        }
    );

    // ── Cue points ────────────────────────────────────────────────────────

    action(ActionTool.ADD_CUE_POINT,
        {
            description: "Add a named cue point (event marker) at a frame.",
            inputSchema: { frame: z.number().int().min(0), label: z.string() },
        }
    );

    action(ActionTool.DELETE_CUE_POINT,
        {
            description: "Remove the cue point at a frame.",
            inputSchema: { frame: z.number().int().min(0) },
        }
    );

    action(ActionTool.LIST_CUE_POINTS,
        { description: "List all cue points in the current animation.", inputSchema: {} }
    );

    // ── Bones / IK ────────────────────────────────────────────────────────

    action(ActionTool.GET_BONE_TREE,
        { description: "Return the full bone hierarchy with parent/child relationships, positions, and constraints.", inputSchema: {} }
    );

    action(ActionTool.SET_PARENT_BONE,
        {
            description: "Assign or change the parent bone of an element. Use 'none' to detach.",
            inputSchema: {
                childName: z.string(),
                parentName: z.string().describe("Parent bone name, or 'none' to detach"),
            },
        }
    );

    action(ActionTool.SET_BONE_CONSTRAINT,
        {
            description: "Set the min/max rotation constraints on a joint (radians, relative to parent bone rotation).",
            inputSchema: {
                boneName: z.string(),
                minAngle: z.number().describe("Min angle in radians e.g. -1.57 for -90°"),
                maxAngle: z.number().describe("Max angle in radians e.g.  1.57 for +90°"),
            },
        }
    );

    // ── Character animation (skill character-animation) ───────────────────

    action(ActionTool.RIG_CHARACTER,
        {
            description: "Show the bone tree animate_character will use for a character (which part hangs off which), worked out from its art in the rest pose, with its IK chains (e.g. foot: thigh > shin > foot). Check it once per character; it changes nothing.",
            inputSchema: {
                name: z.string().describe("Character instance or template name"),
                root: z.string().optional().describe("Root part (default: body/torso/hips/pelvis, else the largest)"),
                hierarchy: HIERARCHY,
                restFrom: REST_FROM,
            },
        }
    );

    action(ActionTool.CHECK_ANIMATION,
        {
            description: "Measure a character animation as the editor plays it: joint detachment (px) on every frame, rotation spikes, and the loop seam. Works on hand-made animations too.",
            inputSchema: {
                name: z.string().describe("Character instance or template name"),
                loop: z.boolean().optional().default(false).describe("Also check that the last frame flows into the first"),
                restFrom: REST_FROM,
                hierarchy: HIERARCHY,
            },
        },
        relay(host, ActionTool.CHECK_ANIMATION, ANIMATION_TIMEOUT)
    );

    action(ActionTool.PREVIEW_ANIMATION,
        {
            description: "Return one image: a contact sheet of the character at several frames, with red lines where joints come apart. COSTLY like capture_scene: use it to judge a new animation, not after every edit.",
            inputSchema: {
                name: z.string().describe("Character instance or template name"),
                frames: z.array(z.number().int().min(0)).optional().describe("Frames to show (default: evenly spaced)"),
                count: z.number().int().min(1).max(24).optional().default(8).describe("How many evenly spaced frames, when frames is omitted"),
                tile: z.number().int().min(64).max(320).optional().default(160).describe("Tile size in px"),
                joints: z.boolean().optional().default(true).describe("Mark detached joints"),
                restFrom: REST_FROM,
            },
        },
        async (p) => imageResult(await host.call(ActionTool.PREVIEW_ANIMATION, p, ANIMATION_TIMEOUT))
    );
}
