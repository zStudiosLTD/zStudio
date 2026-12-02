import { AsyncLocalStorage } from "async_hooks";

/** The MCP request `extra` of the tool call being handled, so call() can send progress
 *  heartbeats without every handler passing it along. */
export const toolCallExtra = new AsyncLocalStorage<any>();

/** Last progress value sent for each request (keyed by its `extra`). */
const progressCounts = new WeakMap<object, number>();
const activeHeartbeats = new WeakSet<object>();

/**
 * While a long job runs, sends MCP progress notifications every few seconds (when the
 * client asked for them) so clients that reset their timeout on progress keep waiting.
 */
export function progressHeartbeat(extra: any, message: () => string): () => void {
    const token = extra?._meta?.progressToken;
    if (token === undefined || typeof extra?.sendNotification !== "function") return () => {};
    // An outer heartbeat (generate_image, reskin) already covers this request
    if (activeHeartbeats.has(extra)) return () => {};
    activeHeartbeats.add(extra);
    const timer = setInterval(() => {
        // Per request, not per heartbeat: progress must keep increasing, and one call can
        // run several heartbeats in a row (generate_image: generation, then the import).
        const n = (progressCounts.get(extra) ?? 0) + 1;
        progressCounts.set(extra, n);
        extra.sendNotification({ method: "notifications/progress", params: { progressToken: token, progress: n, message: message() } }).catch(() => {});
    }, 5000);
    return () => { clearInterval(timer); activeHeartbeats.delete(extra); };
}
