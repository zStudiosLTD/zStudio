import { BrowserWindow } from "electron";
import { FontList, getFonts } from "font-list";
import { FileUtils } from "./FileUtils";

export class FontRetriever {

    static availableFonts: FontList;
    static defaultFont: string;
    static async getCurrentFonts(win: BrowserWindow) {
        const maxAttempts = 3;
        const timeoutMs = 3000;
        for (let attempts = 0; attempts < maxAttempts; attempts++) {
            try {
                const fonts = await Promise.race([
                    getFonts(),
                    new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Timeout')), timeoutMs))
                ]);
                //DebugUtils.log("Fonts:", fonts);
                if (win) {
                    for (let i = 0; i < fonts.length; i++) {
                        if (fonts[i].indexOf(" ") > 0) {
                            fonts[i] = fonts[i].replace(/"/g, '');
                        }
                    }
                    FontRetriever.availableFonts = fonts;
                    const defaultFontData = await Promise.race([
                        FileUtils.loadDefaultFont(),
                        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Timeout')), timeoutMs))
                    ]);
                    FontRetriever.defaultFont = defaultFontData.fontFamily || "Arial";
                }
                return fonts;
            } catch (error) {
                console.error("Error fetching fonts (attempt " + (attempts + 1) + "):", error);
                if (attempts === maxAttempts - 1) {
                    return [];
                }
            }
        }
    }
}