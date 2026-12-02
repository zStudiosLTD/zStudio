import { z } from "zod";
import { getAllSkills, getSkillIndex, getSkills } from "../../AiSkills";
import { activeScene, sceneTabsOnly, tabSummary } from "../../SceneTabs";
import { imageResult, RegisterCore, toContent, ToolHost } from "../ToolHost";
import { CoreTool } from "../ToolNames";

/** Core: reading the scene, the editor context and the docs. */
export function registerInspectionTools(tool: RegisterCore, host: ToolHost) {

    tool(CoreTool.GET_SCENE,
        { description: "Return the full current scene as SceneData JSON (templates, hierarchy, animations, cue points). VERY LARGE (often 100K+ chars) — almost never the right call. Use list_elements(parent=…), list_templates and get_element instead.", inputSchema: {} }
    );

    tool(CoreTool.LIST_ELEMENTS,
        {
            description: "List elements: name, path, templateName, type, x, y, w, h (size in parent space; rotation/scale/alpha/visible only when not default; children = child count; instances = how many instances share its template — children added inside any of them appear in all). Pass parent to list just its direct children — much smaller than the whole scene.",
            inputSchema: {
                parent: z.string().optional().describe("Name or path of the container to list, or 'root'. Omit for the whole scene"),
                depth: z.number().int().min(1).optional().describe("Levels below parent to include (default 1 with parent, all without)"),
            },
        }
    );

    tool(CoreTool.GET_ELEMENT,
        {
            description: "Get full details of one element by name (transform, children, bone info).",
            inputSchema: { name: z.string().describe("Element name") },
        }
    );

    tool(CoreTool.GET_GLOBAL_POSITION,
        {
            description: "Get an element's position and bounds in stage coordinates, whatever it is nested in, plus whether it is on screen and actually visible. get_element's x/y are relative to the parent; use this to check where an element really ends up.",
            inputSchema: { name: z.string().describe("Element name or path") },
        }
    );

    tool(CoreTool.CAPTURE_SCENE,
        {
            description: "Return a small image of the stage as it currently looks. COSTLY: call it only when in doubt about a visual result that the data tools can't settle, or when asked. Never call it routinely or after every edit.",
            inputSchema: {
                maxSize: z.number().int().min(128).max(1024).optional().default(512).describe("Longest image side in pixels. Stay small unless the detail can't be judged"),
            },
        },
        async (p) => imageResult(await host.call(CoreTool.CAPTURE_SCENE, p))
    );

    tool(CoreTool.GET_CONTEXT,
        {
            description: "Return the scene in front (name, path, unsaved), current container, hierarchy path and selected elements.",
            inputSchema: {},
        },
        async () => {
            const [ctx, tabs] = await Promise.all([host.call(CoreTool.GET_CONTEXT, {}), host.hostTabs()]);
            if (!tabs || !ctx?.ok) return toContent(ctx);
            const active = activeScene(tabs);
            const others = sceneTabsOnly(tabs).length - (active ? 1 : 0);
            return toContent({ ...ctx, data: { ...ctx.data, scene: active ? tabSummary(active) : null, otherOpenScenes: others } });
        }
    );

    tool(CoreTool.GET_ZSTUDIO_DOCS,
        {
            description: "Load zStudio how-to skills, including the user's own skill libraries (their project conventions — these take priority). Call with no arguments for the index, then load only the 1-3 skills the current step needs.",
            inputSchema: {
                skills: z.array(z.string()).optional().describe("Skill names from the index, e.g. [\"orientation\", \"containers\"]. Omit for the index."),
                section: z.string().optional().describe("Deprecated single-name form of `skills`."),
            },
        },
        async (p) => {
            // Docs go back as plain markdown — JSON-wrapping would escape every newline and quote.
            const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
            const names: string[] = p?.skills?.length ? p.skills : p?.section ? [p.section] : [];
            const cleaned = names.map((n) => n.toLowerCase().trim()).filter((n) => n && n !== "index");
            if (!cleaned.length) return text(getSkillIndex());
            if (cleaned.includes("all")) return text(getAllSkills());
            return text(getSkills(cleaned).text);
        }
    );
}
