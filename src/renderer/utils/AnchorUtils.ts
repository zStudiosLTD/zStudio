import * as PIXI from "pixi.js";
import { AssetHolderController } from "../AssetHolderController";

export interface AnchorObj {
    offsetXPer: number;
    offsetYPer: number;
    name: string;
}

export enum AlignConsts {
    NONE = "",
    HORIZONTAL_ALIGN_TOP = "alignTopHorizontal",
    HORIZONTAL_ALIGN_CENTER = "alignCenterHorizontal",
    HORIZONTAL_ALIGN_BTM = "alignBottomHorizontal",
    VERTICAL_ALIGN_LEFT = "alignLeftVertical",
    VERTICAL_ALIGN_CENTER = "alignCenterVertical",
    VERTICAL_ALIGN_RIGHT = "alignRightVertical",
    DISTRIBUTE_HORIZONTAL = "distributeHorizontal",
    DISTRIBUTE_VERTICAL = "distributeVertical"
}

export enum AnchorConsts {
    NONE = "none",
    TOP_LEFT = "topLeft",
    TOP_RIGHT = "topRight",
    BOTTOM_LEFT = "btmLeft",
    BOTTOM_RIGHT = "btmRight",
    LEFT = "left",
    RIGHT = "right",
    TOP = "top",
    BOTTOM = "btm",
    CENTER = "center"
}

export class AnchorUtils {
    /*
    static checkAnchor(view: PIXI.Container<PIXI.DisplayObject>, anchorProps: AnchorObj, rendererWidth: number, rendererHeight: number) {
        if (!view || !anchorProps) {
            return;
        }
        switch (anchorProps.name) {
         case "topRight":
             AnchorUtils.anchorTopRight(view, anchorProps, rendererWidth, rendererHeight);
             break;
         case "topLeft":
             //AnchorUtils.anchorTopLeft(view, anchorProps, rendererWidth, rendererHeight);
             break;
         case "bottomRight":
             AnchorUtils.anchorBottomRight(view, anchorProps, rendererWidth, rendererHeight);
             break;
         case "bottomLeft":
             AnchorUtils.anchorBottomLeft(view, anchorProps, rendererWidth, rendererHeight);
             break;
         case "right":
             AnchorUtils.anchorRight(view, anchorProps, rendererWidth, rendererHeight);
             break;
         case "left":
             AnchorUtils.anchorLeft(view, anchorProps, rendererWidth, rendererHeight);
             break;
         case "top":     
             AnchorUtils.anchorTop(view, anchorProps, rendererWidth, rendererHeight);
             break;
         case "bottom":
             AnchorUtils.anchorBottom(view, anchorProps, rendererWidth, rendererHeight);
             break;
         case "centre":
            AnchorUtils.anchorCenter(view, anchorProps, rendererWidth, rendererHeight);
            break;
        }
    }*/




    public static anchorLeft(view: PIXI.Container,
        offsetXPer: number,
        offsetYPer: number,
        canvasStage: PIXI.Container,
        rendererWidth: number,
        rendererHeight: number
    ): void {
        if (view) {
            //get absolute position of canvasStage
            const localPoint = new PIXI.Point(0, rendererHeight / 2);
            const canvasAbsolutePosition = canvasStage.toGlobal(localPoint);
            const offsetX = offsetXPer * rendererWidth;
            const offsetY = offsetYPer * rendererHeight;
            const localTarget = view.parent.toLocal(canvasAbsolutePosition);
            view.position.set(localTarget.x + offsetX, localTarget.y + offsetY);
        }
    }


    public static anchorCenter(view: PIXI.Container,
        offsetXPer: number,
        offsetYPer: number,
        canvasStage: PIXI.Container,
        rendererWidth: number,
        rendererHeight: number
    ): void {
        if (view) {
            //get absolute position of canvasStage
            const localPoint = new PIXI.Point(rendererWidth / 2, rendererHeight / 2);
            const canvasAbsolutePosition = canvasStage.toGlobal(localPoint);
            const offsetX = offsetXPer * rendererWidth;
            const offsetY = offsetYPer * rendererHeight;
            const localTarget = view.parent.toLocal(canvasAbsolutePosition);
            view.position.set(localTarget.x + offsetX, localTarget.y + offsetY);
        }
    }

    public static anchorBottomLeft(view: PIXI.Container,
        offsetXPer: number,
        offsetYPer: number,
        canvasStage: PIXI.Container,
        rendererWidth: number,
        rendererHeight: number
    ): void {
        if (view) {
            //get absolute position of canvasStage
            const localPoint = new PIXI.Point(0, rendererHeight);
            const canvasAbsolutePosition = canvasStage.toGlobal(localPoint);
            const offsetX = offsetXPer * rendererWidth;
            const offsetY = offsetYPer * rendererHeight;
            const localTarget = view.parent.toLocal(canvasAbsolutePosition);
            view.position.set(localTarget.x + offsetX, localTarget.y + offsetY);
        }
    }



    public static anchorBottom(view: PIXI.Container,
        offsetXPer: number,
        offsetYPer: number,
        canvasStage: PIXI.Container,
        rendererWidth: number,
        rendererHeight: number
    ): void {
        if (view) {
            //get absolute position of canvasStage
            const localPoint = new PIXI.Point(rendererWidth / 2, rendererHeight);
            const canvasAbsolutePosition = canvasStage.toGlobal(localPoint);
            const offsetX = offsetXPer * rendererWidth;
            const offsetY = offsetYPer * rendererHeight;
            const localTarget = view.parent.toLocal(canvasAbsolutePosition);
            view.position.set(localTarget.x + offsetX, localTarget.y + offsetY);
        }
    }

    public static anchorTopRight(view: PIXI.Container,
        offsetXPer: number,
        offsetYPer: number,
        canvasStage: PIXI.Container,
        rendererWidth: number,
        rendererHeight: number
    ): void {
        if (view) {
            //get absolute position of canvasStage
            const localPoint = new PIXI.Point(rendererWidth, 0);
            const canvasAbsolutePosition = canvasStage.toGlobal(localPoint);
            const offsetX = offsetXPer * rendererWidth;
            const offsetY = offsetYPer * rendererHeight;
            const localTarget = view.parent.toLocal(canvasAbsolutePosition);
            view.position.set(localTarget.x + offsetX, localTarget.y + offsetY);
        }
    }

    public static anchorTop(
        view: PIXI.Container,
        offsetXPer: number,
        offsetYPer: number,
        canvasStage: PIXI.Container,
        rendererWidth: number,
        rendererHeight: number
    ): void {
        if (view) {
            //get absolute position of canvasStage
            const localPoint = new PIXI.Point(rendererWidth / 2, 0);
            const canvasAbsolutePosition = canvasStage.toGlobal(localPoint);
            const offsetX = offsetXPer * rendererWidth;
            const offsetY = offsetYPer * rendererHeight;
            const localTarget = view.parent.toLocal(canvasAbsolutePosition);
            view.position.set(localTarget.x + offsetX, localTarget.y + offsetY);
        }
    }

    public static anchorTopLeft(
        view: PIXI.Container,
        offsetXPer: number,
        offsetYPer: number,
        canvasStage: PIXI.Container,
        rendererWidth: number,
        rendererHeight: number
    ): void {
        if (view) {
            //get absolute position of canvasStage
            let canvasAbsolutePosition = canvasStage.getGlobalPosition(new PIXI.Point());
            const offsetX = offsetXPer * rendererWidth;
            const offsetY = offsetYPer * rendererHeight;
            const localTarget = view.parent.toLocal(canvasAbsolutePosition);
            view.position.set(localTarget.x + offsetX, localTarget.y + offsetY);
        }
    }

    public static getAnchorTopLeftPercentages(view: PIXI.Container): any {
        let assetHolderController = AssetHolderController.getInstance();
        let stageRect: PIXI.Rectangle = assetHolderController.getCanvasBounds();
        let viewAbsPosition: PIXI.Point = view.getGlobalPosition(new PIXI.Point());

        let x: number = viewAbsPosition.x - stageRect.x;
        let y: number = viewAbsPosition.y - stageRect.y;
        let xPer: number = x / stageRect.width;
        let yPer: number = y / stageRect.height;

        return { x: xPer, y: yPer };
    }


    public static anchorBottomRight(view: PIXI.Container,
        offsetXPer: number,
        offsetYPer: number,
        canvasStage: PIXI.Container,
        rendererWidth: number,
        rendererHeight: number
    ): void {
        if (view) {
            //get absolute position of canvasStage
            const localPoint = new PIXI.Point(rendererWidth, rendererHeight);
            const canvasAbsolutePosition = canvasStage.toGlobal(localPoint);
            const offsetX = offsetXPer * rendererWidth;
            const offsetY = offsetYPer * rendererHeight;
            const localTarget = view.parent.toLocal(canvasAbsolutePosition);
            view.position.set(localTarget.x + offsetX, localTarget.y + offsetY);
        }
    }

    public static anchorRight(view: PIXI.Container,
        offsetXPer: number,
        offsetYPer: number,
        canvasStage: PIXI.Container,
        rendererWidth: number,
        rendererHeight: number
    ): void {
        if (view) {
            //get absolute position of canvasStage
            const localPoint = new PIXI.Point(rendererWidth, rendererHeight / 2);
            const canvasAbsolutePosition = canvasStage.toGlobal(localPoint);
            const offsetX = offsetXPer * rendererWidth;
            const offsetY = offsetYPer * rendererHeight;
            const localTarget = view.parent.toLocal(canvasAbsolutePosition);
            view.position.set(localTarget.x + offsetX, localTarget.y + offsetY);
        }
    }
}