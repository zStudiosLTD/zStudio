import * as PIXI from "pixi.js";

export class ColorChanger {
    constructor() {
        //DebugUtils.log("ColorChanger constructor");
    }
    static rgbToHsv(r: number, g: number, b: number) {
        r /= 255, g /= 255, b /= 255;

        let max = Math.max(r, g, b), min = Math.min(r, g, b);
        let h: number = 0;
        let s: number = 0;
        let v: number = max;

        let d = max - min;
        s = max === 0 ? 0 : d / max;

        if (max === min) {
            h = 0; // achromatic
        }
        else {
            switch (max) {
                case r: h = (g - b) / d + (g < b ? 6 : 0); break;
                case g: h = (b - r) / d + 2; break;
                case b: h = (r - g) / d + 4; break;
            }
            h /= 6;
        }

        return [h, s, v];
    }

    static hsvToRgb(h: number, s: number, v: number) {
        let r: number = 0;
        let g: number = 0;
        let b: number = 0;

        let i = Math.floor(h * 6);
        let f = h * 6 - i;
        let p = v * (1 - s);
        let q = v * (1 - f * s);
        let t = v * (1 - (1 - f) * s);

        switch (i % 6) {
            case 0: r = v, g = t, b = p; break;
            case 1: r = q, g = v, b = p; break;
            case 2: r = p, g = v, b = t; break;
            case 3: r = p, g = q, b = v; break;
            case 4: r = t, g = p, b = v; break;
            case 5: r = v, g = p, b = q; break;
        }

        return [Math.round(r * 255), Math.round(g * 255), Math.round(b * 255)];
    }

    // Blends a color toward white by `amount` (0 = unchanged, 1 = pure white).
    static lightenTowardWhite(color: number, amount: number): number {
        const t = Math.max(0, Math.min(1, amount));
        const r = (color >> 16) & 0xFF;
        const g = (color >> 8) & 0xFF;
        const b = color & 0xFF;
        const newR = Math.round(r + (255 - r) * t);
        const newG = Math.round(g + (255 - g) * t);
        const newB = Math.round(b + (255 - b) * t);
        return (newR << 16) | (newG << 8) | newB;
    }

    /** WCAG relative luminance, 0 (black) to 1 (white). */
    static luminance(color: number): number {
        const channel = (c: number) => {
            const s = c / 255;
            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * channel((color >> 16) & 0xFF) + 0.7152 * channel((color >> 8) & 0xFF) + 0.0722 * channel(color & 0xFF);
    }

    /** WCAG contrast ratio between two colors, 1 (none) to 21 (black on white). */
    static contrastRatio(a: number, b: number): number {
        const [hi, lo] = [ColorChanger.luminance(a), ColorChanger.luminance(b)].sort((x, y) => y - x);
        return (hi + 0.05) / (lo + 0.05);
    }

    /**
     * The inverse color, for lines drawn over `color`. Mid-tones invert to almost the same
     * color (0x808080 → 0x7F7F7F), so when the inverse wouldn't stand out, black or white is
     * used instead, whichever contrasts more.
     */
    static contrastingInverse(color: number): number {
        const inverse = 0xFFFFFF ^ (color & 0xFFFFFF);
        if (ColorChanger.contrastRatio(color, inverse) >= ColorChanger.MIN_LINE_CONTRAST) return inverse;
        return ColorChanger.contrastRatio(color, 0x000000) >= ColorChanger.contrastRatio(color, 0xFFFFFF) ? 0x000000 : 0xFFFFFF;
    }

    // WCAG's minimum for graphics against their background.
    static MIN_LINE_CONTRAST = 3;

    static getRandomSimilarColor(baseColor: number, hueVariation = 0.1) {
        // Convert the base color to RGB
        let r = (baseColor >> 16) & 0xFF;
        let g = (baseColor >> 8) & 0xFF;
        let b = baseColor & 0xFF;

        // Convert RGB to HSV
        let [h, s, v] = ColorChanger.rgbToHsv(r, g, b);

        // Randomly adjust the hue within the specified variation
        h += (Math.random() - 0.5) * hueVariation;
        if (h < 0) h += 1;
        if (h > 1) h -= 1;

        // Convert back to RGB
        let [newR, newG, newB] = ColorChanger.hsvToRgb(h, s, v);

        // Return the new color as a hexadecimal value
        return (newR << 16) | (newG << 8) | newB;
    }

    /**
         * Creates a gradient texture with two control points.
         * @param leftColor - The color at the far left (0.0)
         * @param rightColor - The color at the far right (1.0)
         * @param percent1 - First control point (0.0-1.0)
         * @param percent2 - Second control point (0.0-1.0, must be > percent1)
         * @param width - Texture width
         * @returns PIXI.Texture
         */
    static createGradientTexture(leftColor: number, rightColor: number, percent1: number, percent2: number, width: number = 1): PIXI.Texture {
        const data = new Uint8Array(width * 4);
        // Clamp and sort control points
        percent1 = Math.max(0, Math.min(1, percent1));
        percent2 = Math.max(percent1, Math.min(1, percent2));
        const stop1 = Math.round(percent1 * (width - 1));
        const stop2 = Math.round(percent2 * (width - 1));
        for (let i = 0; i < width; i++) {
            let t = 0;
            if (i <= stop1) {
                t = 0;
            } else if (i >= stop2) {
                t = 1;
            } else {
                t = (i - stop1) / (stop2 - stop1);
            }
            const r = Math.round(
                ((1 - t) * ((leftColor >> 16) & 0xff) + t * ((rightColor >> 16) & 0xff))
            );
            const g = Math.round(
                ((1 - t) * ((leftColor >> 8) & 0xff) + t * ((rightColor >> 8) & 0xff))
            );
            const b = Math.round(
                ((1 - t) * (leftColor & 0xff) + t * (rightColor & 0xff))
            );
            data[i * 4 + 0] = r;
            data[i * 4 + 1] = g;
            data[i * 4 + 2] = b;
            data[i * 4 + 3] = 255;
        }
        return PIXI.Texture.fromBuffer(data, width, 1);
    }
}