import * as nodePath from "path";
import { z } from "zod";
import { Components } from "../../Components";
import { addLibrary, getLibraryPaths, removeLibrary } from "../../SkillLibraries";
import { SkillLibrariesWindow } from "../../SkillLibrariesWindow";
import { addSource as addUserComponentSource, getSources as getUserComponentSources, getUserComponents, isUsableComponentFile, removeSource as removeUserComponentSource } from "../../UserComponents";
import { appNotOpen, RegisterAction, toContent, ToolHost } from "../ToolHost";
import { ActionTool, CoreTool } from "../ToolNames";

/** Actions: the user's own components and skill libraries. */
export function registerLibraryActions(action: RegisterAction, host: ToolHost) {

    // ── User components (Components → Add/Remove…) ────────────────────────

    action(ActionTool.LIST_USER_COMPONENTS,
        {
            description: "The user's own components (saved scenes added under Components → Add/Remove…): each source folder or file, whether it's usable, and the components in it.",
            inputSchema: {},
        },
        async () => toContent({ ok: true, data: { sources: getUserComponentSources(), components: getUserComponents() } })
    );

    action(ActionTool.ADD_USER_COMPONENTS,
        {
            description: "Add a component source: a zStudio scene file, a scene folder, or a folder of scene folders. Its components appear in the Components menu and create_user_component.",
            inputSchema: { path: z.string().describe("Absolute path") },
        },
        async ({ path }: { path: string }) => {
            const error = addUserComponentSource(path);
            if (error) return toContent({ ok: false, error });
            host.userComponentsChanged();
            return toContent({ ok: true, data: { components: getUserComponents() } });
        }
    );

    action(ActionTool.REMOVE_USER_COMPONENTS,
        {
            description: "Remove a component source (the files are not touched).",
            inputSchema: { path: z.string().describe("The source path, as list_user_components shows it") },
        },
        async ({ path }: { path: string }) => {
            const known = getUserComponentSources().some((src) => src.path === path);
            if (!known) return toContent({ ok: false, error: `${path} is not one of the user's component sources` });
            removeUserComponentSource(path);
            host.userComponentsChanged();
            return toContent({ ok: true, data: { components: getUserComponents() } });
        }
    );

    action(ActionTool.CREATE_USER_COMPONENT,
        {
            description: "Add one of the user's own components to the current context, like picking it in the Components menu.",
            inputSchema: {
                component: z.string().describe("Component name from list_user_components"),
                name: z.string().optional().describe("Instance name"),
            },
        },
        async ({ component, name }: { component: string; name?: string }) => {
            if (!host.win) return appNotOpen();
            const found = getUserComponents().find((c) => c.name === component);
            if (!found) return toContent({ ok: false, error: `No component named "${component}". Call list_user_components.` });
            if (!isUsableComponentFile(found.filePath)) return toContent({ ok: false, error: `"${component}" is missing or no longer a valid scene: ${found.filePath}` });
            const sceneData = Components.loadFile(found.filePath, host.win);
            if (!sceneData) return toContent({ ok: false, error: `Could not load "${component}"` });
            // The renderer places it the same way as a built-in component
            return toContent(await host.call(CoreTool.CREATE_COMPONENT, { component, sceneData, name }));
        }
    );

    // ── Skill libraries (Help → AI Skill Libraries…) ──────────────────────

    action(ActionTool.LIST_SKILL_LIBRARIES,
        { description: "List the user's connected skill libraries: path, skill names, warnings, and saved paths that are currently missing.", inputSchema: {} },
        async () => {
            const libraries = SkillLibrariesWindow.listForDialog();
            const connected = new Set(libraries.map((l) => l.path));
            return toContent({ ok: true, data: { libraries, missing: getLibraryPaths().filter((p) => !connected.has(p)) } });
        }
    );

    action(ActionTool.ADD_SKILL_LIBRARY,
        {
            description: "Connect a folder of .md skills, or one .md file, as a skill library. Its skills then appear in get_zstudio_docs for every AI session.",
            inputSchema: { path: z.string().describe("Absolute path to a folder or .md file") },
        },
        async ({ path: libPath }: { path: string }) => {
            const error = addLibrary(libPath);
            if (error) return toContent({ ok: false, error });
            SkillLibrariesWindow.refresh();
            const lib = SkillLibrariesWindow.listForDialog().find((l) => l.path === nodePath.resolve(libPath));
            return toContent({ ok: true, data: { name: lib?.name, skills: lib?.skills.map((s) => s.name) ?? [], warnings: lib?.warnings ?? [] } });
        }
    );

    action(ActionTool.REMOVE_SKILL_LIBRARY,
        {
            description: "Disconnect a skill library (its files are not touched).",
            inputSchema: { path: z.string().describe("Path as shown by list_skill_libraries") },
        },
        async ({ path: libPath }: { path: string }) => {
            const abs = nodePath.resolve(libPath);
            if (!getLibraryPaths().includes(abs)) return toContent({ ok: false, error: `Not a connected library: ${abs}` });
            removeLibrary(abs);
            SkillLibrariesWindow.refresh();
            return toContent({ ok: true });
        }
    );
}
