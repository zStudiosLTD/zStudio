import { McpServer as MCP } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { Analytics } from "../Analytics";
import { toPortableSchema } from "./PortableSchema";
import { toContent } from "./ToolHost";
import { CORE_TOOLS, DispatchTool } from "./ToolNames";

/** An action as run_action holds it: the tool's definition plus its wrapped handler. */
export type Action = { description: string; inputSchema: z.ZodRawShape; handler: (args: any, extra: any) => any };

/** Argument spec for describe_actions / run_action errors, from the action's own zod schema. */
function actionSpec(name: string, a: Action) {
    const schema = toPortableSchema(z.toJSONSchema(z.object(a.inputSchema), { io: "input" }));
    return { action: name, description: a.description, args: schema.properties ?? {}, required: schema.required ?? [] };
}

/** Registers run_action and describe_actions, the two core tools that reach every action. */
export function registerDispatchTools(mcp: MCP, actions: Map<string, Action>) {
    const names = [...actions.keys()];

    mcp.registerTool(DispatchTool.RUN_ACTION,
        {
            // Categories, not every name — the list would grow this description with each new action
            description: "Run an editor action that has no tool of its own (skills write them like tools): filters, masks, skew, nine-slice, text styling, sprite replace/trim, Spine, bones, cue points, frames/fps, align/distribute, Spine/particle import, AI images, stage/resolution, selection, skill libraries, and more. describe_actions() lists every action; describe_actions(actions=[...]) gives their arguments.",
            inputSchema: {
                action: z.string().describe("Action name"),
                args: z.string().optional().describe('Arguments as a JSON object string, e.g. {"name":"logo","blur":4}'),
            },
        },
        async ({ action, args }: { action: string; args?: string }, extra: any) => {
            const a = actions.get(action);
            if (!a) {
                // Recorded as run_action: `action` here is free text from the client.
                Analytics.trackMcpToolCalled(DispatchTool.RUN_ACTION, "error");
                const hint = CORE_TOOLS.has(action) ? "It is a regular tool — call it directly." : "Call describe_actions() for the list.";
                return toContent({ ok: false, error: `Unknown action "${action}". ${hint}` });
            }
            let raw: unknown = {};
            if (args?.trim()) {
                try {
                    raw = JSON.parse(args);
                } catch {
                    Analytics.trackMcpToolCalled(action, "error");
                    return toContent({ ok: false, error: "args must be a JSON object string", expected: actionSpec(action, a) });
                }
            }
            // Same validation (and defaults) a regular tool call would get
            const parsed = z.object(a.inputSchema).safeParse(raw);
            if (!parsed.success) {
                const issues = parsed.error.issues.map((i) => `${i.path.join(".") || "args"}: ${i.message}`).join("; ");
                Analytics.trackMcpToolCalled(action, "error");
                return toContent({ ok: false, error: `Invalid args for ${action}: ${issues}`, expected: actionSpec(action, a) });
            }
            return a.handler(parsed.data, extra);
        }
    );

    mcp.registerTool(DispatchTool.DESCRIBE_ACTIONS,
        {
            description: "List the run_action actions with one-line descriptions, or pass names to get their argument schemas.",
            inputSchema: { actions: z.array(z.string()).optional().describe("Action names; omit for the list") },
        },
        async ({ actions: wanted }: { actions?: string[] }) => {
            if (!wanted?.length) {
                return toContent({ ok: true, data: names.map((n) => `${n}: ${actions.get(n)!.description}`) });
            }
            const unknown = wanted.filter((n) => !actions.has(n));
            const data = wanted.filter((n) => actions.has(n)).map((n) => actionSpec(n, actions.get(n)!));
            return toContent({ ok: unknown.length === 0, data, ...(unknown.length ? { error: `Unknown actions: ${unknown.join(", ")}` } : {}) });
        }
    );
}
