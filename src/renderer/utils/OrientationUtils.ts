import { Container } from "pixi.js";
import { AssetHolderController, Orientation } from "../AssetHolderController";
import { BaseController } from "../entities/BaseController";
import { Model } from "../Model";
import { AnchorConsts } from "./AnchorUtils";
import { AssetsMap } from "./AssetsMap";

export class OrientationUtils {
    public static getOrientationProps(controller: BaseController, orientation: Orientation, imprint: boolean = true): OrientationProps {
        let model: Model = Model.getInstance();
        let orientationProps: OrientationProps | undefined = controller.orientationProps.get(orientation);
        if (!orientationProps) {
            orientationProps = new OrientationProps();
            if (orientation === "portrait" && imprint) {
                let landscapeProps: OrientationProps | undefined = controller.orientationProps.get("landscape");
                if (landscapeProps) {
                    orientationProps.x = landscapeProps.x;
                    orientationProps.y = landscapeProps.y;
                    orientationProps.rotation = landscapeProps.rotation;
                    orientationProps.scaleX = landscapeProps.scaleX;
                    orientationProps.scaleY = landscapeProps.scaleY;
                    orientationProps.alpha = landscapeProps.alpha;
                    orientationProps.pivotX = landscapeProps.pivotX;
                    orientationProps.pivotY = landscapeProps.pivotY;
                    orientationProps.isAnchored = landscapeProps.isAnchored;
                    orientationProps.anchorType = landscapeProps.anchorType;
                    orientationProps.anchorPercentage = landscapeProps.anchorPercentage;
                    orientationProps.visible = landscapeProps.visible;
                    orientationProps.skewX = landscapeProps.skewX;
                    orientationProps.skewY = landscapeProps.skewY;

                }
            }
            else if (orientation === "landscape" && imprint) {
                let portraitProps: OrientationProps | undefined = controller.orientationProps.get("portrait");
                if (portraitProps) {
                    orientationProps.x = portraitProps.x;
                    orientationProps.y = portraitProps.y;
                    orientationProps.rotation = portraitProps.rotation;
                    orientationProps.scaleX = portraitProps.scaleX;
                    orientationProps.scaleY = portraitProps.scaleY;
                    orientationProps.alpha = portraitProps.alpha;
                    orientationProps.pivotX = portraitProps.pivotX;
                    orientationProps.pivotY = portraitProps.pivotY;
                    orientationProps.isAnchored = portraitProps.isAnchored;
                    orientationProps.anchorType = portraitProps.anchorType;
                    orientationProps.anchorPercentage = portraitProps.anchorPercentage;
                    orientationProps.visible = portraitProps.visible;
                    orientationProps.skewX = portraitProps.skewX;
                    orientationProps.skewY = portraitProps.skewY;
                }
            }
            controller.orientationProps.set(orientation, orientationProps);
        }
        return orientationProps;
    }

    public static copyOrientationPropsRecrsive(controller: BaseController): void {
        let currentProps: OrientationProps | undefined;
        let otherProps: OrientationProps | undefined;


        controller.recordOrientation(false);

        let portrait: OrientationProps | undefined = OrientationUtils.getOrientationProps(controller, Orientation.PORTRAIT);
        let landscape: OrientationProps | undefined = OrientationUtils.getOrientationProps(controller, Orientation.LANDSCAPE);
        let orientation: Orientation = AssetHolderController.getInstance().getOrientation();
        if (orientation === Orientation.PORTRAIT) {
            currentProps = portrait;
            otherProps = landscape;
        }
        else {
            currentProps = landscape;
            otherProps = portrait;
        }

        otherProps!.x = currentProps!.x;
        otherProps!.y = currentProps!.y;
        otherProps!.alpha = currentProps!.alpha;
        otherProps!.rotation = currentProps!.rotation;
        otherProps!.scaleX = currentProps!.scaleX;
        otherProps!.scaleY = currentProps!.scaleY;
        otherProps!.pivotX = currentProps!.pivotX;
        otherProps!.pivotY = currentProps!.pivotY;
        otherProps!.isAnchored = currentProps!.isAnchored;
        otherProps!.anchorType = currentProps!.anchorType;
        otherProps!.anchorPercentage = currentProps!.anchorPercentage;
        otherProps!.width = currentProps.width;
        otherProps.height = currentProps.height;
        otherProps.visible = currentProps.visible;        otherProps.skewX = currentProps.skewX;
        otherProps.skewY = currentProps.skewY;
        controller.copyOrientationToOtherInstances();

        let numChildren = controller.getView()!.children.length;
        for (let i = 0; i < numChildren; i++) {
            let child = controller.getView()!.children[i] as Container;
            let currentController: BaseController | undefined = AssetsMap.get(child);
            if (currentController) {
                OrientationUtils.copyOrientationPropsRecrsive(currentController);
            }
        }
        let view: Container | undefined = controller.getView();
        if (view) {
            controller.setTransform(view.x, view.y, view.rotation, view.scale.x, view.scale.y, true, true);
        }

        ///now we need to go over all the other instances of this controller's parent and set the same properties

    }

    public static are2SetsOfOrientationsEqual(o1: Map<string, OrientationProps>, o2: Map<string, OrientationProps>): boolean {
        if (!o1 || !o2 || o1.size !== o2.size) {
            return false;
        }
        for (let [key, value] of o1) {
            let otherValue: OrientationProps | undefined = o2.get(key);
            if (!otherValue || JSON.stringify(value) !== JSON.stringify(otherValue)) {
                return false;
            }
        }
        return true;
    }

    public static areOrientationPropsEqual(controller: BaseController): boolean {
        let landscapeProps: OrientationProps | undefined = controller.orientationProps.get("landscape");
        let portraitProps: OrientationProps | undefined = controller.orientationProps.get("portrait");
        if (!landscapeProps || !portraitProps) {
            return false;
        }
        return JSON.stringify(landscapeProps) === JSON.stringify(portraitProps);
    }


    // Copies only the orientations the controller actually has. A missing orientation must
    // stay missing (so getOrientationProps later imprints it from the other one) — filling it
    // with defaults here made undo/duplicate snap the untouched orientation to (0,0).
    public static duplicateOrientationsProps(controller: BaseController): Map<string, OrientationProps> {
        let newOrientationProps: Map<string, OrientationProps> = new Map<string, OrientationProps>();
        for (const key of ["landscape", "portrait"]) {
            const props: OrientationProps | undefined = controller.orientationProps.get(key);
            if (!props) {
                continue;
            }
            const copy: OrientationProps = new OrientationProps();
            copy.x = props.x;
            copy.y = props.y;
            copy.rotation = props.rotation;
            copy.scaleX = props.scaleX;
            copy.scaleY = props.scaleY;
            copy.alpha = props.alpha;
            copy.pivotX = props.pivotX;
            copy.pivotY = props.pivotY;
            copy.width = props.width;
            copy.height = props.height;
            copy.isAnchored = props.isAnchored;
            copy.anchorType = props.anchorType;
            copy.anchorPercentage = props.anchorPercentage;
            copy.visible = props.visible;
            copy.skewX = props.skewX;
            copy.skewY = props.skewY;
            newOrientationProps.set(key, copy);
        }
        return newOrientationProps;
    }
}

export class OrientationProps {
    public x: number = 0;
    public y: number = 0;
    public rotation: number = 0;
    public width?: number;
    public height?: number;
    public scaleX: number = 1;
    public scaleY: number = 1;
    public alpha: number = 1;
    public pivotX: number = 0;
    public pivotY: number = 0;
    public visible: boolean = true;
    public isAnchored: boolean = false;
    public anchorType?: AnchorConsts = AnchorConsts.NONE;
    public anchorPercentage?: { x: number, y: number } = { x: 0, y: 0 };
    public anchorLocalPercentage?: { x: number, y: number } = { x: 0, y: 0 };
    public skewX?: number;
    public skewY?: number;
}

