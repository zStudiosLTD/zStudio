import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { readBuildConfig } from './BuildConfig';
import { ManagedPolicy } from "./ManagedPolicy";

type AnalyticsEvent = { name: string; params: Record<string, any> };

// GA4's own definition of a session ending: 30 minutes without activity.
const SESSION_TIMEOUT_MS = 30 * 60 * 1000;
// GA4 accepts at most 25 events per request.
const MAX_EVENTS_PER_REQUEST = 25;
const MCP_FLUSH_MS = 30_000;

export class Analytics {
    // Not in source control: release builds get these from assets/analytics.json,
    // written by CI from the GA_MEASUREMENT_ID / GA_API_SECRET repository secrets.
    static measurement_id = '';
    static api_secret = '';
    private static configLoaded = false;

    private static get prefsPath(): string {
        return path.join(app.getPath('userData'), 'analytics_prefs.json');
    }

    /** The user's choice (Help → Send Anonymous Usage Statistics). On unless turned off. */
    static isUserEnabled(): boolean {
        // Enterprise policy (policy file or ZSTUDIO_DISABLE_TELEMETRY=1) wins over the user's choice.
        if (!ManagedPolicy.telemetryAllowed()) return false;
        try {
            if (fs.existsSync(this.prefsPath)) {
                return JSON.parse(fs.readFileSync(this.prefsPath, 'utf-8')).enabled !== false;
            }
        } catch { /* unreadable prefs: keep the default */ }
        return true;
    }

    static setUserEnabled(enabled: boolean): void {
        if (!ManagedPolicy.telemetryAllowed()) enabled = false;
        try { fs.writeFileSync(this.prefsPath, JSON.stringify({ enabled }), 'utf-8'); } catch { /* ignore */ }
        if (!enabled) {
            // Drop anything queued so nothing is sent after opting out.
            this.pendingEvents = [];
            if (this.flushTimer) { clearTimeout(this.flushTimer); this.flushTimer = null; }
        }
    }

    /** Off in dev builds, when the user opts out (menu or ZSTUDIO_DISABLE_TELEMETRY=1),
     *  and in builds without CI credentials (forks). */
    private static get enabled(): boolean {
        if (!app.isPackaged) return false;
        if (!this.isUserEnabled()) return false;
        if (!this.configLoaded) {
            this.configLoaded = true;
            const cfg = readBuildConfig<{ measurement_id?: string; api_secret?: string }>('analytics.json');
            this.measurement_id = cfg?.measurement_id ?? '';
            this.api_secret = cfg?.api_secret ?? '';
        }
        return !!this.measurement_id && !!this.api_secret;
    }

    private static sessionId = '';
    private static lastEventAt = 0;
    // AI clients make dozens of MCP calls a minute, so these are sent in batches.
    private static pendingEvents: AnalyticsEvent[] = [];
    private static flushTimer: ReturnType<typeof setTimeout> | null = null;

    /**
     * The fields GA4 needs to count a session and an active user. Engagement is the time
     * since the previous event; after 30 idle minutes a new session starts, so time away
     * from the app isn't counted as engagement.
     */
    private static sessionFields(): { session_id: string; engagement_time_msec: number } {
        const now = Date.now();
        const elapsed = now - this.lastEventAt;
        const isNewSession = !this.sessionId || elapsed > SESSION_TIMEOUT_MS;
        if (isNewSession) this.sessionId = String(Math.floor(now / 1000));
        this.lastEventAt = now;
        return { session_id: this.sessionId, engagement_time_msec: isNewSession ? 1 : Math.max(1, elapsed) };
    }

    private static createEvent(name: string, params: Record<string, any>): AnalyticsEvent {
        return { name, params: { version: app.getVersion(), platform: this.platform, ...this.sessionFields(), ...params } };
    }

    private static getOrCreateClientId(): string {
        const filePath = path.join(app.getPath('userData'), 'analytics_client_id.json');
        try {
            if (fs.existsSync(filePath)) {
                const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
                if (data.client_id) return data.client_id;
            }
        } catch (_) { }
        const client_id = crypto.randomUUID();
        fs.writeFileSync(filePath, JSON.stringify({ client_id }), 'utf-8');
        return client_id;
    }

    private static get platform(): string {
        switch (process.platform) {
            case 'darwin': return 'mac';
            case 'win32':  return 'windows';
            default:       return 'linux';
        }
    }

    private static async sendEvent(name: string, params: Record<string, any> = {}): Promise<void> {
        if (!this.enabled) return;
        await this.post([this.createEvent(name, params)], name);
    }

    private static async post(events: AnalyticsEvent[], label: string): Promise<void> {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        try {
            const client_id = this.getOrCreateClientId();
            const body = { client_id, events };
            await fetch(
                `https://www.google-analytics.com/mp/collect?measurement_id=${this.measurement_id}&api_secret=${this.api_secret}`,
                { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal }
            );
        } catch (err) {
            console.error(`[Analytics] Failed to track ${label}:`, err);
        } finally {
            clearTimeout(timer);
        }
    }

    private static async flushPendingEvents(): Promise<void> {
        if (this.flushTimer) {
            clearTimeout(this.flushTimer);
            this.flushTimer = null;
        }
        const events = this.pendingEvents.splice(0);
        if (events.length) await this.post(events, 'mcp_tool_called');
    }

    /**
     * tool: the name of one of our own MCP tools. Never send arguments or results:
     * they can hold the user's prompts, file paths and scene content.
     */
    static trackMcpToolCalled(tool: string, result: 'ok' | 'error'): void {
        if (!this.enabled) return;
        this.pendingEvents.push(this.createEvent('mcp_tool_called', { tool, result }));
        if (this.pendingEvents.length >= MAX_EVENTS_PER_REQUEST) {
            void this.flushPendingEvents();
        } else if (!this.flushTimer) {
            this.flushTimer = setTimeout(() => void this.flushPendingEvents(), MCP_FLUSH_MS);
            this.flushTimer.unref?.();
        }
    }

    static async trackAppOpen() {
        await this.sendEvent('app_open');
    }

    static async trackNewCanvas() {
        await this.sendEvent('new_canvas');
    }

    static async trackSceneOpened() {
        await this.sendEvent('scene_opened');
    }

    /** save_type: 'save' | 'save_as' | 'save_atlas' | 'test' */
    static async trackSceneSaved(save_type: string) {
        await this.sendEvent('scene_saved', { save_type });
    }

    /** asset_type: 'image' | 'swf' | 'spine' | 'particle' | 'bitmap_font' | 'photoshop' | 'animated_sprite' */
    static async trackAssetImported(asset_type: string) {
        await this.sendEvent('asset_imported', { asset_type });
    }

    /** component_type: 'container' | 'text' | 'particle' | 'simple_button' | 'complex_button' | 'toggle' | 'slider' | 'scroll' */
    static async trackComponentCreated(component_type: string) {
        await this.sendEvent('component_created', { component_type });
    }

    /** category: 'Mobile' | 'Tablet' | 'Desktop' | 'Custom', resolution e.g. '750x1334' */
    static async trackResolutionChanged(category: string, resolution: string) {
        await this.sendEvent('resolution_changed', { category, resolution });
    }

    /** model_id: the AI model used for image generation */
    static async trackAiImageGenerated(model_id: string) {
        await this.sendEvent('ai_image_generated', { model_id });
    }

    static async trackAiHierarchyGenerated() {
        await this.sendEvent('ai_hierarchy_generated');
    }

    /** duration_seconds: total session length */
    static async trackSessionEnd(duration_seconds: number) {
        await Promise.all([this.flushPendingEvents(), this.sendEvent('session_end', { duration_seconds })]);
    }
}