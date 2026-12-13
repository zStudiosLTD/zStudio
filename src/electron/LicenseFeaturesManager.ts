import { BrowserWindow } from "electron";
import { LicenseFeatures } from "../Interfaces";
import { featuresFor } from "../shared/OpenSourceFeatures";
import { ManagedPolicy } from "./ManagedPolicy";

/**
 * Holds which features are available. There are no plans: local features are
 * always on, and cloud features follow the sign-in state (see featuresFor).
 */
export class LicenseFeaturesManager {

    private static signedIn = false;
    private static win: BrowserWindow | null = null;
    static onFeaturesChanged: ((features: LicenseFeatures) => void) | null = null;

    public static setWindow(win: BrowserWindow): void {
        this.win = win;
    }

    /** Call whenever the user signs in or out. Broadcasts the new feature set. */
    static setSignedIn(signedIn: boolean): void {
        // Cloud features need an account; an enterprise policy without cloud never signs in.
        signedIn = signedIn && ManagedPolicy.cloudAllowed();
        this.signedIn = signedIn;
        const features = featuresFor(signedIn);
        this.win?.webContents.send("data-from-main", { message: "licenseFeatures", payload: features } as any);
        this.onFeaturesChanged?.(features);
    }

    static isSignedIn(): boolean {
        return this.signedIn;
    }

    static getLicenseFeatures(): LicenseFeatures {
        return featuresFor(this.signedIn);
    }

    static hasFeature(feature: keyof LicenseFeatures): boolean {
        return !!this.getLicenseFeatures()[feature];
    }

    static getFeatureValue(feature: keyof LicenseFeatures): any {
        return this.getLicenseFeatures()[feature];
    }

    /** Cloud image generation: any signed-in account; the server checks credits. */
    static canUseAiGeneration(): boolean {
        return this.signedIn;
    }

    /** In-app AI chat: same as cloud image generation. External MCP clients are always free. */
    static canUseAiChat(): boolean {
        return this.signedIn;
    }
}
