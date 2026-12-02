import { EventDispatcher } from "./EventDispatcher";

export class GlobalEventDispatcher extends EventDispatcher {
    private static instance: GlobalEventDispatcher;

    private constructor() {
        super();
    }

    static getInstance(): GlobalEventDispatcher {
        if (!GlobalEventDispatcher.instance) {
            GlobalEventDispatcher.instance = new GlobalEventDispatcher();
        }
        return GlobalEventDispatcher.instance;
    }
}