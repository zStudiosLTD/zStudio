import { LicenseFeatures } from "../Interfaces";

/**
 * zStudio is open source (AGPL-3.0) and has no plans or tiers.
 *
 * Everything that runs on the user's machine is always on. The only things
 * that needs an account is cloud AI, because it runs on the zStudio server
 * and is paid for with credits (enforced by the server).
 */
export function featuresFor(signedIn: boolean): LicenseFeatures {
    return {
        watermarkExport: false,
        copyBetweenScenes: true,
        photoshopImporter: true,
        spineImporter: true,
        mcpServer: true,
        validationSupport: true,
        aiGeneration: signedIn,
    };
}
