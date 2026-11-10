// MCP's save_scene runs the normal save, but an agent can't click the "Operation Summary"
// change confirmation or the native Save dialog. While an MCP save is pending, the save
// path skips both — it writes straight away, collects the change list, and reports the
// outcome here so the tool can return it.

export interface SceneChanges {
    removed: string[];
    added: string[];
}

export interface McpSaveOutcome {
    ok: boolean;
    path?: string;
    error?: string;
    changes?: SceneChanges;
}

export class McpSaveTracker {
    private static resolver: ((o: McpSaveOutcome) => void) | null = null;
    /** Where to write placements.json instead of the scene's current file (or the Save dialog). */
    static targetPath: string | null = null;
    static changes: SceneChanges | null = null;

    static get active(): boolean {
        return this.resolver !== null;
    }

    static begin(targetPath: string | null, timeoutMs: number): Promise<McpSaveOutcome> {
        this.targetPath = targetPath;
        this.changes = null;
        return new Promise((resolve) => {
            const timer = setTimeout(() => this.finish({ ok: false, error: "Timed out waiting for the save to finish." }), timeoutMs);
            this.resolver = (o) => { clearTimeout(timer); resolve(o); };
        });
    }

    static finish(outcome: McpSaveOutcome): void {
        const resolve = this.resolver;
        if (!resolve) return;
        const changes = this.changes;
        this.resolver = null;
        this.targetPath = null;
        this.changes = null;
        resolve(outcome.ok ? { ...outcome, changes: changes ?? { removed: [], added: [] } } : outcome);
    }
}
