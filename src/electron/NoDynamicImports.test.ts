import * as fs from "fs";
import * as path from "path";

// Production builds compile the main process to V8 bytecode (scripts/compile-bytenode.js),
// where every import() throws ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING. Dev builds aren't
// compiled, so the failure only shows up in packaged apps. Use static imports or require().
const SRC = path.join(__dirname, "..");
const DYNAMIC_IMPORT = /(^|[^\w.$])import\s*\(/;
// `import("x").Type` is erased at compile time, so it's safe.
const TYPE_POSITION = /typeof\s+import\s*\(|(:|<|\bas\b|\||=)\s*import\s*\(\s*["'][^"']+["']\s*\)\.[A-Z]/;

function sourceFiles(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return sourceFiles(full);
        return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts") ? [full] : [];
    });
}

describe("main process code", () => {
    it("has no dynamic import(), which fails in bytecode-compiled builds", () => {
        const files = [path.join(SRC, "main.ts"), ...sourceFiles(path.join(SRC, "electron"))];
        const found = files.flatMap((file) =>
            fs.readFileSync(file, "utf-8").split("\n").flatMap((line, i) => {
                const code = line.trim();
                if (code.startsWith("//") || code.startsWith("*")) return [];
                if (!DYNAMIC_IMPORT.test(code) || TYPE_POSITION.test(code)) return [];
                return [`${path.relative(SRC, file)}:${i + 1}: ${code}`];
            })
        );
        expect(found).toEqual([]);
    });
});
