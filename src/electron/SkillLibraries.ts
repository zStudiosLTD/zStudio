import { app } from "electron";
import * as fs from "fs";
import * as path from "path";

// User-supplied AI skill libraries (e.g. "how we structure a slot machine").
// zStudio ships none of this — users connect folders or single .md files from disk,
// and their skills are merged into the MCP get_zstudio_docs index (see AiSkills.ts).
//
// The list of connected paths lives in userData/zstudio_skill_libraries.json. A path
// that no longer exists is kept in the file (the drive may come back) but is hidden
// from the dialog and ignored by the AI until it does.

export interface UserSkill {
    name: string;
    description: string;
    body: string;
    file: string;
}

export interface SkillLibrary {
    path: string;
    name: string;
    kind: "folder" | "file";
    skills: UserSkill[];
    warnings: string[];
}

const MAX_FILES = 200;
const MAX_DEPTH = 6;
const MAX_DESCRIPTION = 150;
// ~6K tokens. Larger files are cut so one oversized doc can't flood the AI's context.
export const MAX_SKILL_CHARS = 24_000;

function storePath(): string {
    return path.join(app.getPath("userData"), "zstudio_skill_libraries.json");
}

/** Every path the user has connected, including ones that are currently missing. */
export function getLibraryPaths(): string[] {
    try {
        const json = JSON.parse(fs.readFileSync(storePath(), "utf-8"));
        return Array.isArray(json.libraries) ? json.libraries.filter((p: any) => typeof p === "string") : [];
    } catch {
        return [];
    }
}

function savePaths(paths: string[]): void {
    fs.writeFileSync(storePath(), JSON.stringify({ libraries: paths }, null, 2), "utf-8");
}

/** Connects a folder or .md file. Returns an error message, or null on success. */
export function addLibrary(p: string): string | null {
    const abs = path.resolve(p);
    if (!fs.existsSync(abs)) return "That path does not exist.";
    const stat = fs.statSync(abs);
    if (stat.isFile() && path.extname(abs).toLowerCase() !== ".md") return "Skill files must be Markdown (.md).";
    const paths = getLibraryPaths();
    if (paths.includes(abs)) return "That library is already connected.";
    const lib = scanLibrary(abs);
    if (lib && lib.skills.length === 0) return "No .md skill files were found there.";
    savePaths([...paths, abs]);
    return null;
}

export function removeLibrary(p: string): void {
    savePaths(getLibraryPaths().filter((x) => x !== p));
}

/** Connected libraries whose path currently exists, scanned for skills. */
export function getConnectedLibraries(): SkillLibrary[] {
    return getLibraryPaths()
        .map((p) => scanLibrary(p))
        .filter((l): l is SkillLibrary => l !== null);
}

export function scanLibrary(p: string): SkillLibrary | null {
    if (!fs.existsSync(p)) return null;
    const stat = fs.statSync(p);
    const warnings: string[] = [];
    const files = stat.isDirectory() ? findMarkdown(p, warnings) : [p];
    const skills: UserSkill[] = [];
    for (const f of files) {
        try {
            skills.push(parseSkillFile(f));
        } catch (e: any) {
            warnings.push(`${path.basename(f)}: ${e?.message ?? e}`);
        }
    }
    return {
        path: p,
        name: slug(path.basename(p, stat.isFile() ? ".md" : "")) || "library",
        kind: stat.isDirectory() ? "folder" : "file",
        skills,
        warnings,
    };
}

function findMarkdown(dir: string, warnings: string[]): string[] {
    const out: string[] = [];
    const walk = (d: string, depth: number) => {
        if (depth > MAX_DEPTH || out.length >= MAX_FILES) return;
        let entries: fs.Dirent[];
        try {
            entries = fs.readdirSync(d, { withFileTypes: true });
        } catch {
            return;
        }
        for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
            if (e.name.startsWith(".") || e.name === "node_modules") continue;
            const full = path.join(d, e.name);
            if (e.isDirectory()) walk(full, depth + 1);
            // README.md is for humans browsing the library, not a skill.
            else if (e.name.toLowerCase().endsWith(".md") && e.name.toLowerCase() !== "readme.md") {
                if (out.length >= MAX_FILES) {
                    warnings.push(`Only the first ${MAX_FILES} skill files are used.`);
                    return;
                }
                out.push(full);
            }
        }
    };
    walk(dir, 0);
    return out;
}

export function parseSkillFile(file: string): UserSkill {
    const raw = fs.readFileSync(file, "utf-8").replace(/\r\n/g, "\n");
    const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
    const meta: Record<string, string> = {};
    if (m) {
        for (const line of m[1].split("\n")) {
            const i = line.indexOf(":");
            if (i > 0) meta[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^["']|["']$/g, "");
        }
    }
    let body = (m ? m[2] : raw).trim();
    if (!body) throw new Error("file is empty");

    // Claude-style layout: my-skill/SKILL.md takes its name from the folder.
    const base = path.basename(file, ".md");
    const fallbackName = base.toLowerCase() === "skill" ? path.basename(path.dirname(file)) : base;
    const heading = body.match(/^#+\s+(.+)$/m)?.[1];
    const firstLine = body.split("\n").find((l) => l.trim())?.replace(/^#+\s*/, "");

    if (body.length > MAX_SKILL_CHARS) {
        body = body.slice(0, MAX_SKILL_CHARS) + "\n\n…[truncated — this skill file is too long; split it into smaller files]";
    }
    let description = (meta.description || heading || firstLine || "").trim();
    if (description.length > MAX_DESCRIPTION) description = description.slice(0, MAX_DESCRIPTION - 1) + "…";

    return { name: slug(meta.name || fallbackName), description, body, file };
}

function slug(s: string): string {
    return s.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

// ─── Starter library (guidance for users) ───────────────────────────────────

export const STARTER_SKILLS: Record<string, string> = {
    "README.md": `# My zStudio skill library

Each .md file in this folder (and its subfolders) is one skill the zStudio AI can load.
README.md files are ignored. Connect this folder from Help → AI Skill Libraries.

Start every skill with a short header:

    ---
    name: slot-machine-structure
    description: One line saying when the AI should load this skill.
    ---

Keep each skill focused on one topic and under ~1,500 words.
`,
    "slot-machine-structure.md": `---
name: slot-machine-structure
description: Example — the container hierarchy we use for slot machine scenes. Load before building a slot game.
---

# Slot machine structure

Build the scene with this hierarchy (container types in brackets):

- \`slotMachine\` [asset]
  - \`background\` [fullScreen] → background image
  - \`reels\` [asset] → \`reel0\` … \`reel4\` [asset], each holding the symbol strip
  - \`reelFrame\` [asset] → nine-slice frame drawn over the reels
  - \`controlBar\` [asset] → \`spinBtn\` [btn], \`betUpBtn\` [btn], \`betDownBtn\` [btn], \`winLabel\` (text)
- \`symbolLibrary\` [asset, guide] — off-screen, one wrapper per symbol, all the same size

Rules:
1. Reel symbols live only in \`symbolLibrary\`; the runtime clones them into the reels.
2. Every symbol wrapper is exactly 200 × 200.
3. Name everything — never leave \`instance_xxxx\` names.
`,
};

/** Writes the starter files into `dir` (skipping any that already exist). Returns the files written. */
export function writeStarterLibrary(dir: string): string[] {
    fs.mkdirSync(dir, { recursive: true });
    const written: string[] = [];
    for (const [name, content] of Object.entries(STARTER_SKILLS)) {
        const f = path.join(dir, name);
        if (fs.existsSync(f)) continue;
        fs.writeFileSync(f, content, "utf-8");
        written.push(f);
    }
    return written;
}
