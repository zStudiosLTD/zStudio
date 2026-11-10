import { app } from "electron";
import * as fs from "fs";
import * as path from "path";
import { FileUtils } from "./FileUtils";

// The user's own components (Components → Add/Remove…). Nothing is copied or shipped: the
// paths live in userData/zstudio_user_components.json and the files stay where they are.
//
// A source is a placements.json-style scene file, a scene folder, or a folder of scene
// folders (laid out like assets/zStudioComponents). A source that is missing or corrupt
// stays in the list so the user can remove it (a drive may come back), but only valid
// components reach the Components menu.

const SCENE_FILE = "placements.json";

export interface UserComponent {
    name: string;
    filePath: string;
}

export interface ComponentSource {
    path: string;
    name: string;
    status: "ok" | "missing" | "invalid";
    components: UserComponent[];
    /** Subfolders that hold a placements.json we can't use. */
    invalidFolders: string[];
}

function storePath(): string {
    return path.join(app.getPath("userData"), "zstudio_user_components.json");
}

export function getSourcePaths(): string[] {
    try {
        const json = JSON.parse(fs.readFileSync(storePath(), "utf-8"));
        return Array.isArray(json.sources) ? json.sources.filter((p: any) => typeof p === "string") : [];
    } catch {
        return [];
    }
}

function saveSourcePaths(paths: string[]): void {
    fs.writeFileSync(storePath(), JSON.stringify({ sources: paths }, null, 2), "utf-8");
    cachedComponents = null;
}

/**
 * FileUtils.isValidSceneFile, plus what pasting relies on: every template has a children
 * list, and the stage has something on it (a scene with an empty stage pastes nothing).
 */
export function isUsableComponentFile(filePath: string): boolean {
    if (!FileUtils.isValidSceneFile(filePath)) return false;
    try {
        const scene = JSON.parse(fs.readFileSync(filePath, "utf-8"));
        if (!Array.isArray(scene.stage?.children) || scene.stage.children.length === 0) return false;
        return Object.values<any>(scene.templates).every((t) => Array.isArray(t?.children));
    } catch {
        return false;
    }
}

function fileComponentName(filePath: string): string {
    return path.basename(filePath).toLowerCase() === SCENE_FILE
        ? path.basename(path.dirname(filePath))
        : path.basename(filePath, path.extname(filePath));
}

export function scanSource(p: string): ComponentSource {
    const source: ComponentSource = { path: p, name: path.basename(p), status: "invalid", components: [], invalidFolders: [] };
    let stat: fs.Stats;
    try {
        stat = fs.statSync(p);
    } catch {
        return { ...source, status: "missing" };
    }
    const sceneFile = stat.isDirectory() ? path.join(p, SCENE_FILE) : p;
    if (!stat.isDirectory() || fs.existsSync(sceneFile)) {
        const name = fileComponentName(sceneFile);
        return isUsableComponentFile(sceneFile)
            ? { ...source, name, status: "ok", components: [{ name, filePath: sceneFile }] }
            : { ...source, name };
    }

    let entries: fs.Dirent[];
    try {
        entries = fs.readdirSync(p, { withFileTypes: true });
    } catch {
        return source;
    }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
        if (!e.isDirectory() || e.name.startsWith(".")) continue;
        const filePath = path.join(p, e.name, SCENE_FILE);
        if (!fs.existsSync(filePath)) continue;
        if (isUsableComponentFile(filePath)) source.components.push({ name: e.name, filePath });
        else source.invalidFolders.push(e.name);
    }
    return { ...source, status: source.components.length > 0 ? "ok" : "invalid" };
}

/** Every source the user has added, including ones that are missing or corrupt. */
export function getSources(): ComponentSource[] {
    return getSourcePaths().map(scanSource);
}

/** Adds a scene file or folder. Returns an error message, or null on success. */
export function addSource(p: string): string | null {
    const abs = path.resolve(p);
    if (getSourcePaths().includes(abs)) return "That is already in your components.";
    const source = scanSource(abs);
    if (source.status === "missing") return "That path does not exist.";
    if (source.status === "invalid") {
        return `No usable component was found there. It needs a valid zStudio scene (${SCENE_FILE}) with something on its stage.`;
    }
    saveSourcePaths([...getSourcePaths(), abs]);
    return null;
}

export function removeSource(p: string): void {
    saveSourcePaths(getSourcePaths().filter((x) => x !== p));
}

// The menu is rebuilt often (license changes, new tabs) and these files can be large, so
// disk is read once per launch and again whenever the list changes. A click re-checks its file.
let cachedComponents: UserComponent[] | null = null;

export function invalidateUserComponents(): void {
    cachedComponents = null;
}

/** The components for the menu: valid ones only, each file once, with distinct labels. */
export function getUserComponents(): UserComponent[] {
    if (cachedComponents) return cachedComponents;
    const byFile = new Map<string, UserComponent>();
    for (const source of getSources()) {
        for (const c of source.components) if (!byFile.has(c.filePath)) byFile.set(c.filePath, c);
    }
    const components = [...byFile.values()];
    const count = (name: string) => components.filter((c) => c.name === name).length;
    cachedComponents = components
        .map((c) => {
            if (count(c.name) === 1) return c;
            const folder = path.basename(c.filePath).toLowerCase() === SCENE_FILE ? path.dirname(c.filePath) : c.filePath;
            return { ...c, name: `${c.name} (${path.basename(path.dirname(folder))})` };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
    return cachedComponents;
}
