import { z } from "zod";
import { COMPONENT_KINDS, ComponentKind, Components } from "../../Components";
import { appNotOpen, RegisterCore, toContent, ToolHost } from "../ToolHost";
import { CoreTool } from "../ToolNames";

/** Core: creating, removing, grouping and navigating elements and templates. */
export function registerElementTools(tool: RegisterCore, host: ToolHost) {

    // ── Element lifecycle ─────────────────────────────────────────────────

    tool(CoreTool.CREATE_CONTAINER,
        {
            description: "Create a new empty container as a child of the current context. Returns its name, templateName and path.",
            inputSchema: {
                name: z.string().optional().describe("Instance name (auto-generated if omitted)"),
                templateName: z.string().optional().describe("Template name (auto-generated if omitted)"),
                x: z.number().optional().default(0),
                y: z.number().optional().default(0),
            },
        }
    );

    tool(CoreTool.CREATE_TEXT,
        {
            description: "Create a text element as a child of the current context. Cannot be used inside a single-asset container (image/spine/particle). Returns its name, templateName and path.",
            inputSchema: {
                name: z.string().optional(),
                templateName: z.string().optional(),
                text: z.string().default("New Text"),
                x: z.number().optional(),
                y: z.number().optional(),
                fontSize: z.number().optional().default(24),
                color: z.number().optional().default(0xffffff).describe("Fill color as integer e.g. 16777215 for white"),
                align: z.enum(["left", "center", "right"]).optional().default("center"),
            },
        }
    );

    tool(CoreTool.CREATE_COMPONENT,
        {
            description: "Add a ready-made component (all required states/children included) to the current context, like the Components menu. Returns every part with its transforms: components ship with offsets, scales and pivots that suit their stock art. To change its look, load its skill first: component-button, component-toggle, component-slider or component-scroll.",
            inputSchema: {
                component: z.enum(COMPONENT_KINDS),
                name: z.string().optional().describe("Instance name (auto-generated if omitted)"),
            },
        },
        async ({ component, name }: { component: ComponentKind; name?: string }) => {
            if (!host.win) return appNotOpen();
            const sceneData = Components.load(component, host.win);
            if (!sceneData) return toContent({ ok: false, error: `Could not load component "${component}"` });
            return toContent(await host.call(CoreTool.CREATE_COMPONENT, { component, sceneData, name }));
        }
    );

    tool(CoreTool.DELETE_ELEMENT,
        { description: "Delete an element by name. You must be inside the context of its direct parent because it will iterate over its direct children.", inputSchema: { name: z.string() } }
    );

    tool(CoreTool.DUPLICATE_ELEMENT,
        {
            description: "Add another instance of an element's template to the current context (it shares the template — edits to its children change both; use duplicate_template for an independent copy). Returns the copy's name.",
            inputSchema: {
                name: z.string(),
                newName: z.string().optional().describe("Name for the copy (auto-generated if omitted)"),
                x: z.number().optional(),
                y: z.number().optional(),
            },
        }
    );

    tool(CoreTool.DUPLICATE_TEMPLATE,
        {
            description: "Copy an element into a NEW template (like Cmd+D), so its children can be edited without affecting the original. Returns the new name and template.",
            inputSchema: { name: z.string() },
        }
    );

    tool(CoreTool.WRAP_ELEMENTS,
        {
            description: "Group elements into a new container, placed at the bounding-box top-left of the wrapped elements. Returns its name, templateName and path.",
            inputSchema: {
                names: z.array(z.string()).describe("Element names to wrap"),
                name: z.string().optional().describe("Wrapper instance name (auto-generated if omitted)"),
                templateName: z.string().optional().describe("Wrapper template name (auto-generated if omitted)"),
            },
        }
    );

    tool(CoreTool.BREAK_CONTAINER,
        {
            description: "Break (ungroup) a container — removes the container and moves its children up to the current entered-container level.",
            inputSchema: { name: z.string() },
        }
    );

    tool(CoreTool.MOVE_ELEMENT,
        {
            description: "Move an element into a different container (reparent), keeping its on-screen position. Added to every instance of the new parent's template.",
            inputSchema: {
                name: z.string(),
                parent: z.string().describe("Container to move into, or 'root' for the top-level scene"),
            },
        }
    );

    tool(CoreTool.RENAME_ELEMENT,
        {
            description: "Rename an element.",
            inputSchema: { name: z.string().describe("Current name"), newName: z.string().describe("New name") },
        }
    );

    // ── Hierarchy / z-order ───────────────────────────────────────────────

    tool(CoreTool.RAISE_ELEMENT,
        {
            description: "Move an element one step forward in z-order (closer to the viewer).",
            inputSchema: { name: z.string() },
        }
    );

    tool(CoreTool.LOWER_ELEMENT,
        {
            description: "Move an element one step backward in z-order.",
            inputSchema: { name: z.string() },
        }
    );

    tool(CoreTool.ENTER_CONTAINER,
        {
            description: "Navigate into a container to edit its children. Searches the entire scene graph by name — you can enter any descendant directly without navigating step-by-step.",
            inputSchema: { name: z.string() },
        }
    );

    tool(CoreTool.EXIT_CONTAINER,
        { description: "Navigate back up to the top-level scene (stage root). Always exits to the root — NOT just one level up, regardless of nesting depth.", inputSchema: {} }
    );

    // ── Templates (Library panel) / container setup ───────────────────────

    tool(CoreTool.LIST_TEMPLATES,
        { description: "List the scene's templates with their type, instance names and child names.", inputSchema: {} }
    );

    tool(CoreTool.INSTANTIATE_TEMPLATE,
        {
            description: "Place a new instance of an existing template in the current context (Library '+'). If the current context is itself an instance of a shared template, the new instance appears in every instance of it.",
            inputSchema: {
                template: z.string().describe("Template name, or the name of an instance of it"),
                name: z.string().optional().describe("Instance name (auto-generated if omitted)"),
                x: z.number().optional(),
                y: z.number().optional(),
            },
        }
    );

    tool(CoreTool.RENAME_TEMPLATE,
        {
            description: "Rename a template (symbol/prefab). The new name must be unique and not already exist.",
            inputSchema: {
                oldName: z.string().describe("Current template name"),
                newName: z.string().describe("New template name"),
            },
        }
    );

    tool(CoreTool.SET_CONTAINER_TYPE,
        {
            description: "Set container type. btn needs upState/downState/overState/disabledState; toggle: onState/offState; slider: Handle/Track; scrollBar: beed/scrollBar/scrollContent; fullScreen: fills screen; animation: enables timeline.",
            inputSchema: {
                name: z.string().describe("Name of the container element"),
                type: z.enum(["btn", "asset", "state", "toggle", "none", "slider", "scrollBar", "fullScreen", "animation"]).describe("The asset type to assign"),
            },
        }
    );

    tool(CoreTool.SET_ELEMENT_FLAGS,
        {
            description: "Set flags: guide (exported but skipped at runtime, clone-only), editorOnly (stripped from export), locked (unselectable), playOnStart, looping, usedInCode.",
            inputSchema: {
                name: z.string(),
                guide: z.boolean().optional().describe("Exported but skipped at runtime — only reachable via ZContainer.clone(). Use for dynamically-spawned assets."),
                editorOnly: z.boolean().optional().describe("Stripped from export entirely — runtime never sees it. Use only for editor-only helpers, never for assets the game needs."),
                locked: z.boolean().optional().describe("Prevent selection in the editor"),
                playOnStart: z.boolean().optional().describe("Auto-play the element's animation on scene start"),
                looping: z.boolean().optional().describe("Loop the element's animation"),
                usedInCode: z.boolean().optional().describe("Whether game code references this container (default true); false excludes it from scene validation"),
            },
        }
    );
}
