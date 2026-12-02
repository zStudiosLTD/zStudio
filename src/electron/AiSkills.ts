import { app } from "electron";
import * as fs from "fs";
import * as path from "path";
import { getConnectedLibraries } from "./SkillLibraries";

// AI reference docs as small, independently loadable "mini skills".
//
// Each skill is a markdown file at assets/ai-skills/<area>/<name>.md with frontmatter:
//
//   ---
//   name: buttons
//   description: One line telling the AI when to load it.
//   ---
//
// The MCP get_zstudio_docs tool returns a compact index built from the frontmatter,
// and the AI then loads only the skills the current step needs — instead of a 13K-token
// bundle. Add a skill by dropping a new .md file into the right area folder.
//
// Users can also connect their own skill libraries (Help → AI Skill Libraries); those
// are merged in by loadAllSkills() and listed first in the index.

export interface AiSkill {
    name: string;
    area: string;
    description: string;
    body: string;
    /** Set for skills from a user-connected library (its display name). */
    library?: string;
}

// Index order and headings. Folders not listed here still load, after these.
const AREAS: Record<string, string> = {
    scene: "Scene building",
    buttons: "Buttons",
    components: "Ready-made components",
    animation: "Animation",
    runtime: "Runtime (game code)",
    images: "AI image generation",
    authoring: "Writing skill libraries",
};

let cache: AiSkill[] | null = null;

export function getSkillsDir(): string {
    const base = app.isPackaged
        ? path.join(process.resourcesPath, "app.asar.unpacked", "bin", "assets")
        : path.join(__dirname, "..", "..", "assets");
    return path.join(base, "ai-skills");
}

function parseSkill(file: string, area: string): AiSkill {
    const raw = fs.readFileSync(file, "utf-8");
    const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
    if (!m) throw new Error(`AI skill ${file} is missing frontmatter`);
    const meta: Record<string, string> = {};
    for (const line of m[1].split("\n")) {
        const i = line.indexOf(":");
        if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
    return {
        name: meta.name || path.basename(file, ".md"),
        area,
        description: meta.description ?? "",
        body: m[2].trim(),
    };
}

/** Built-in skills plus skills from the user's connected libraries (rescanned on each call). */
export function loadAllSkills(): AiSkill[] {
    const builtIn = loadSkills();
    const taken = new Set(builtIn.map((s) => s.name));
    const user: AiSkill[] = [];
    for (const lib of getConnectedLibraries()) {
        for (const s of lib.skills) {
            // A clash with a built-in or earlier skill gets the library name as a prefix.
            let name = s.name;
            if (taken.has(name)) name = `${lib.name}/${s.name}`;
            if (taken.has(name)) continue;
            taken.add(name);
            user.push({ name, area: "user", description: s.description, body: s.body, library: lib.name });
        }
    }
    return [...user, ...builtIn];
}

export function loadSkills(dir: string = getSkillsDir()): AiSkill[] {
    if (cache && dir === getSkillsDir()) return cache;
    const skills: AiSkill[] = [];
    if (fs.existsSync(dir)) {
        const areas = fs.readdirSync(dir)
            .filter((a) => fs.statSync(path.join(dir, a)).isDirectory())
            .sort((a, b) => order(a) - order(b) || a.localeCompare(b));
        for (const area of areas) {
            for (const f of fs.readdirSync(path.join(dir, area)).filter((f) => f.endsWith(".md")).sort()) {
                skills.push(parseSkill(path.join(dir, area, f), area));
            }
        }
    }
    if (dir === getSkillsDir()) cache = skills;
    return skills;
}

function order(area: string): number {
    const i = Object.keys(AREAS).indexOf(area);
    return i === -1 ? 999 : i;
}

export function getSkillIndex(skills: AiSkill[] = loadAllSkills()): string {
    const lines = [
        "# zStudio skills",
        "Load only what the current step needs: get_zstudio_docs({ skills: [\"name\", ...] }). Start a session with `session-startup`.",
    ];
    const user = skills.filter((s) => s.library);
    if (user.length) {
        lines.push("", "## The user's own skill libraries", "Project-specific conventions supplied by this user. When one matches the task, load it and follow it — it overrides the general guidance below.");
        let lib = "";
        for (const s of user) {
            if (s.library !== lib) {
                lib = s.library!;
                lines.push(`### ${lib}`);
            }
            lines.push(`- ${s.name}: ${s.description}`);
        }
    }
    let area = "";
    for (const s of skills.filter((s) => !s.library)) {
        if (s.area !== area) {
            area = s.area;
            lines.push("", `## ${AREAS[area] ?? area}`);
        }
        lines.push(`- ${s.name}: ${s.description}`);
    }
    return lines.join("\n");
}

/** Returns the requested skills' text. Unknown names are reported along with the index. */
export function getSkills(names: string[], skills: AiSkill[] = loadAllSkills()): { text: string; unknown: string[] } {
    const byName = new Map(skills.map((s) => [s.name, s]));
    const unknown = names.filter((n) => !byName.has(n));
    const found = names.filter((n) => byName.has(n)).map((n) => byName.get(n)!);
    let text = found.map((s) => `<!-- skill: ${s.name} -->\n${s.body}`).join("\n\n---\n\n");
    if (unknown.length) {
        text += (text ? "\n\n---\n\n" : "") + `Unknown skill(s): ${unknown.join(", ")}.\n\n` + getSkillIndex(skills);
    }
    return { text, unknown };
}

export function getAllSkills(skills: AiSkill[] = loadAllSkills()): string {
    return skills.map((s) => s.body).join("\n\n---\n\n");
}
