export class Updatables {
    static updatables = new Map<any, boolean>();
    static fpsInterval: number = 0;
    static then: number = 0;
    static now: number = 0;
    static elapsed: number = 0;
    static startTime: number = 0;
    /** Increments once per tick; lets per-frame caches (e.g. hit-area bounds) know when to refresh. */
    static frame: number = 0;

    static init(fps: number) {
        this.fpsInterval = 1000 / fps;
        this.then = Date.now();
        this.startTime = this.then;
    }

    static addUpdateAble(mc: any) {
        Updatables.updatables.set(mc, true);
    }

    static update(dt:number) {
        Updatables.frame++;
        //this.now = Date.now();
        //this.elapsed = this.now - this.then;

        //if (this.elapsed > this.fpsInterval) {
            //this.then = this.now - (this.elapsed % this.fpsInterval);

        for (const [key] of Updatables.updatables) {
            (key as any).update(dt);
        }
        //}
    }

    static removeUpdateAble(mc: any) {
        Updatables.updatables.delete(mc);
    }
}

