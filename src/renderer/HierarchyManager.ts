import * as PIXI from 'pixi.js';
import { GlobalEventDispatcher } from './GlobalEventDispatcher';

export class HierarchyManager {
    hierarchy: Array<PIXI.Container>;
    static instance: HierarchyManager;

    static getInstance(): HierarchyManager {
        if (!HierarchyManager.instance) {
            HierarchyManager.instance = new HierarchyManager();
        }
        return HierarchyManager.instance;
    }
    constructor() {
        this.hierarchy = [];
    }

    addAsset(container: PIXI.Container) {
        this.hierarchy.push(container);
        //DebugUtils.log("hierarchy:addAsset",this.hierarchy);
    }

    removeAsset(container: PIXI.Container) {
        let index = this.hierarchy.indexOf(container);
        if (index > -1) {
            this.hierarchy.splice(index, 1);
        }
        //DebugUtils.log("hierarchy:removeAsset",this.hierarchy);
    }

    removeAssetAndRedoHierarchy(container: PIXI.Container) {
        //remove all assets from this one forward
        let index = this.hierarchy.indexOf(container);
        if (index > -1) {
            this.hierarchy.splice(index, this.hierarchy.length - index);
        }

    }

    backToTop() {
        if (this.hierarchy.length > 1) {
            while (this.hierarchy.length > 1) {
                this.hierarchy.pop();
            }
            //DebugUtils.log("hierarchy:backToTop", this.hierarchy);
        }
        GlobalEventDispatcher.getInstance().dispatchEvent("DRILL_DOWN");
        //DebugUtils.log("hierarchy:backToTop",this.hierarchy);
    }

    getHierarchy() {
        return this.hierarchy;
    }

    setHierarchy(hierarchy: Array<PIXI.Container>) {
        this.hierarchy = hierarchy;
        //DebugUtils.log("hierarchy:setHierarchy",this.hierarchy);
    }

    getTop() {
        return this.hierarchy[this.hierarchy.length - 1];
    }

    popTop() {
        let top = this.hierarchy.pop();
        //DebugUtils.log("hierarchy:popTop",this.hierarchy);
        return top;
    }

    enterContainer(view: PIXI.Container) {
        const path: PIXI.Container[] = [];
        let current = view;
        while (current.parent) {
            path.push(current);
            current = current.parent as PIXI.Container;
        }
        this.hierarchy = path.reverse();
        GlobalEventDispatcher.getInstance().dispatchEvent("RESET_TO_FRAME_ZERO");
        GlobalEventDispatcher.getInstance().dispatchEvent("DRILL_DOWN");
    }

    getHierarchyForAsset(container: PIXI.Container) {
        let hierarchiy: Array<PIXI.Container> = [];
        let current: PIXI.Container | null = container;
        while (current) {
            hierarchiy.unshift(current);
            current = current.parent as PIXI.Container;
        }
        return hierarchiy;
    }
}