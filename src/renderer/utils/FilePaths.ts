/**
 * Absolute path on disk of a File that was dropped, pasted or picked, or "" when it has
 * none (an image copied from a browser, a screenshot).
 *
 * Electron 32 removed the non-standard `File.path`. The supported way is
 * `webUtils.getPathForFile(file)`, which the preload exposes as
 * `window.electron.getPathForFile` (webUtils only exists in the preload/main side).
 * Call it while handling the drop/paste/change event, with the original File object.
 */
export function pathOf(file: File | null | undefined): string {
    if (!file) return "";
    try {
        return (window as any).electron?.getPathForFile?.(file) || "";
    } catch {
        return ""; // not a real File (e.g. synthesized): no path
    }
}
