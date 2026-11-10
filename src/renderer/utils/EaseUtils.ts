//declate funciton signiture in data type
// declare function signiture

export class EaseUtils{

    public static easeTypes: string[] = [
        'none',
        'linear',
        'easeIn',
        'easeOut',
        'easeInOut',
        'bounce',
        'elastic',
        'back',
        'bounceOut',
        'bounceIn',
        'bounceInOut',
        'elasticIn',    
        'elasticOut',
        'elasticInOut',
        'backIn',
        'backOut',
        'backInOut'
    ];

    public static easeIn(currentTime: number, startVal: number, endVal: number, duration: number): number {
        let tt = currentTime / duration;
        return endVal * tt * tt + startVal;
    }

    public static easeOut(currentTime: number, startVal: number, endVal: number, duration: number): number {
        let tt = currentTime / duration;
        return -endVal * tt * (tt - 2) + startVal;
    }
    public static easeInOut(currentTime: number, startVal: number, endVal: number, duration: number): number {
        let tt = currentTime / (duration / 2);
        if (tt < 1) {
            return endVal / 2 * tt * tt + startVal;
        }
        tt--;
        return -endVal / 2 * (tt * (tt - 2) - 1) + startVal;
    }
    public static linear(currentTime: number, startVal: number, endVal: number, duration: number): number {
        return (endVal - startVal) * currentTime / duration + startVal;
    }
    public static bounce(currentTime: number, startVal: number, endVal: number, duration: number): number {
        let tt = currentTime / duration;
        if (tt < (1 / 2.75)) {
            return endVal * (7.5625 * tt * tt) + startVal;
        } else if (tt < (2 / 2.75)) {
            tt -= (1.5 / 2.75);
            return endVal * (7.5625 * tt * tt + .75) + startVal;
        } else if (tt < (2.5 / 2.75)) {
            tt -= (2.25 / 2.75);
            return endVal * (7.5625 * tt * tt + .9375) + startVal;
        } else {
            tt -= (2.625 / 2.75);
            return endVal * (7.5625 * tt * tt + .984375) + startVal;
        }
    }
    public static elastic(currentTime: number, startVal: number, endVal: number, duration: number): number {
        let tt = currentTime / duration;
        let s = 1.70158;
        let p = 0;
        let a = endVal;
        if (tt === 0) {
            return startVal;
        }
        if ((tt /= duration) === 1) {
            return startVal + endVal;
        }
        if (!p) {
            p = duration * .3;
        }
        if (a < Math.abs(endVal)) {
            a = endVal;
            s = p / 4;
        } else {
            s = (p / (2 * Math.PI)) * Math.asin(endVal / a);
        }
        return a * Math.pow(2, -10 * tt) * Math.sin((tt * duration - s) * (2 * Math.PI) / p) + endVal + startVal;
    }
    public static back(currentTime: number, startVal: number, endVal: number, duration: number): number {
        let s = 1.70158;
        let tt = currentTime / duration;
        return endVal * (tt) * tt * ((s + 1) * tt - s) + startVal;
    }
    public static bounceOut(currentTime: number, startVal: number, endVal: number, duration: number): number {
        let tt = currentTime / duration;
        if (tt < (1 / 2.75)) {
            return endVal * (7.5625 * tt * tt) + startVal;
        } else if (tt < (2 / 2.75)) {
            tt -= (1.5 / 2.75);
            return endVal * (7.5625 * tt * tt + .75) + startVal;
        } else if (tt < (2.5 / 2.75)) {
            tt -= (2.25 / 2.75);
            return endVal * (7.5625 * tt * tt + .9375) + startVal;
        } else {
            tt -= (2.625 / 2.75);
            return endVal * (7.5625 * tt * tt + .984375) + startVal;
        }
    }
    public static bounceIn(currentTime: number, startVal: number, endVal: number, duration: number): number {
        return endVal - EaseUtils.bounceOut(duration - currentTime, 0, endVal, duration) + startVal;
    }
    public static bounceInOut(currentTime: number, startVal: number, endVal: number, duration: number): number {
        let tt = currentTime / (duration / 2);
        if (tt < 1) {
            return EaseUtils.bounceIn(currentTime, startVal, endVal / 2, duration);
        }
        return EaseUtils.bounceOut(currentTime - duration, startVal + endVal / 2, endVal / 2, duration);
    }
    public static elasticIn(currentTime: number, startVal: number, endVal: number, duration: number): number {
        let tt = currentTime / duration;
        let s = 1.70158;
        let p = 0;
        let a = endVal;
        if (tt === 0) {
            return startVal;
        }
        if ((tt /= duration) === 1) {
            return startVal + endVal;
        }
        if (!p) {
            p = duration * .3;
        }
        if (a < Math.abs(endVal)) {
            a = endVal;
            s = p / 4;
        } else {
            s = (p / (2 * Math.PI)) * Math.asin(endVal / a);
        }
        return -(a * Math.pow(2, 10 * --tt) * Math.sin((tt * duration - s) * (2 * Math.PI) / p)) + startVal;
    }
    public static elasticOut(currentTime: number, startVal: number, endVal: number, duration: number): number {
        let tt = currentTime / duration;
        let s = 1.70158;
        let p = 0;
        let a = endVal;
        if (tt === 0) {
            return startVal;
        }
        if ((tt /= duration) === 1) {
            return startVal + endVal;
        }
        if (!p) {
            p = duration * .3;
        }
        if (a < Math.abs(endVal)) {
            a = endVal;
            s = p / 4;
        } else {
            s = (p / (2 * Math.PI)) * Math.asin(endVal / a);
        }
        return a * Math.pow(2, -10 * tt) * Math.sin((tt * duration - s) * (2 * Math.PI) / p) + endVal + startVal;
    }
    public static elasticInOut(currentTime: number, startVal: number, endVal: number, duration: number): number {
        let tt = currentTime / (duration / 2);
        let s = 1.70158;
        let p = 0;
        let a = endVal;
        if (tt === 0) {
            return startVal;
        }
        if ((tt /= duration / 2) === 2) {
            return startVal + endVal;
        }
        if (!p) {
            p = duration * (.3 * 1.5);
        }
        if (a < Math.abs(endVal)) {
            a = endVal;
            s = p / 4;
        } else {
            s = (p / (2 * Math.PI)) * Math.asin(endVal / a);
        }
        if (tt < 1) {
            return -.5 * (a * Math.pow(2, 10 * --tt) * Math.sin((tt * duration - s) * (2 * Math.PI) / p)) + startVal;
        }
        return a * Math.pow(2, -10 * --tt) * Math.sin((tt * duration - s) * (2 * Math.PI) / p) * .5 + endVal + startVal;
    }
    public static backIn(currentTime: number, startVal: number, endVal: number, duration: number): number {
        let s = 1.70158;
        let tt = currentTime / duration;
        return endVal * (tt) * tt * ((s + 1) * tt - s) + startVal;
    }
    public static backOut(currentTime: number, startVal: number, endVal: number, duration: number): number {
        let s = 1.70158;
        let tt = currentTime / duration;
        return endVal * ((tt = tt - 1) * tt * ((s + 1) * tt + s) + 1) + startVal;
    }
    public static backInOut(currentTime: number, startVal: number, endVal: number, duration: number): number {
        let s = 1.70158;
        let tt = currentTime / (duration / 2);
        if (tt < 1) {
            return endVal / 2 * (tt * tt * (((s *= (1.525)) + 1) * tt - s)) + startVal;
        }
        return endVal / 2 * ((tt -= 2) * tt * (((s *= (1.525)) + 1) * tt + s) + 2) + startVal;
    }

    
    public static createCurveCanvas(easeType: string, width: number = 44, height: number = 26): HTMLCanvasElement {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.style.flexShrink = "0";
        const ctx = canvas.getContext("2d")!;

        ctx.fillStyle = "#1a1a1a";
        ctx.fillRect(0, 0, width, height);

        const pad = 3;
        const drawW = width - pad * 2;
        const drawH = height - pad * 2;

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width, height);
        ctx.clip();

        ctx.strokeStyle = "#80b4d4";
        ctx.lineWidth = 1.5;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.beginPath();

        const steps = 50;
        for (let i = 0; i <= steps; i++) {
            const t = i / steps;
            const px = pad + t * drawW;
            let val: number;

            if (easeType === "none") {
                val = i < steps ? 0 : 1;
            } else {
                try {
                    const fn = EaseUtils.getEaseFunction(easeType);
                    val = fn(t, 0, 1, 1);
                } catch {
                    val = t;
                }
            }

            // Y flipped: 0 at bottom, 1 at top
            const py = pad + drawH - val * drawH;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }

        ctx.stroke();
        ctx.restore();
        return canvas;
    }

    public static getEaseFunction(easeType: string): Function {
        switch (easeType) {
            case 'linear':
                return EaseUtils.linear;
            case 'easeIn':
                return EaseUtils.easeIn;
            case 'easeOut':
                return EaseUtils.easeOut;
            case 'easeInOut':
                return EaseUtils.easeInOut;
            case 'bounce':
                return EaseUtils.bounce;
            case 'elastic':
                return EaseUtils.elastic;
            case 'back':
                return EaseUtils.back;
            case 'bounceOut':
                return EaseUtils.bounceOut;
            case 'bounceIn':
                return EaseUtils.bounceIn;
            case 'bounceInOut':
                return EaseUtils.bounceInOut;
            case 'elasticIn':
                return EaseUtils.elasticIn;
            case 'elasticOut':
                return EaseUtils.elasticOut;
            case 'elasticInOut':
                return EaseUtils.elasticInOut;
            case 'backIn':
                return EaseUtils.backIn;
            case 'backOut':
                return EaseUtils.backOut;
            case 'backInOut':
                return EaseUtils.backInOut;
            default:
                throw new Error('Invalid ease type');
        }
    }
    
}