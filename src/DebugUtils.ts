export class DebugUtils {

    static LOG: boolean = true;
    static WARN: boolean = true;
    static ERROR: boolean = true;

    static log(...args: any[]): void {
        if (!DebugUtils.LOG) return;
        // Disable automatically when running as a packaged release (renderer context only)
        if (typeof window !== 'undefined') {
            const model = (window as any).Model;
            if (model && model.isReleaseVersion) return;
        }
        console.log(...args);
    }

    static warn(...args: any[]): void {
        if (DebugUtils.WARN) {
            console.warn(...args);
        }
    }

    static error(...args: any[]): void {
        if (DebugUtils.ERROR) {
            console.error(...args);
        }
    }
}