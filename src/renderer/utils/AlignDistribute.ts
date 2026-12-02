import * as PIXI from "pixi.js";
import { BaseController } from "../entities/BaseController";
import { AssetsMap } from "./AssetsMap";

export class AlignDistribute {

    static alignLeft(dragTargets: PIXI.Container[]): void {
        if (dragTargets.length === 0) return;
        const anyParent = dragTargets[0].parent;
        if (anyParent) anyParent.updateTransform();

        let refLeft = Infinity;
        for (const target of dragTargets) {
            const b = target.getBounds();
            if (b.x < refLeft) refLeft = b.x;
        }
        for (const target of dragTargets) {
            const bounds = target.getBounds();
            const delta = refLeft - bounds.x;
            if (Math.abs(delta) < 1e-6) continue;
            const gp = target.getGlobalPosition(new PIXI.Point());
            const newLocal = target.parent ? target.parent.toLocal(new PIXI.Point(gp.x + delta, gp.y)) : new PIXI.Point(gp.x + delta, gp.y);
            const controller = AssetsMap.get(target) as BaseController;
            controller.recordOrientation(true);
            controller.setTransform(newLocal.x, newLocal.y, target.rotation, target.scale.x, target.scale.y, true, true);
        }
    }

    static alignRight(dragTargets: PIXI.Container[]): void {
        if (dragTargets.length === 0) return;
        const anyParent = dragTargets[0].parent;
        if (anyParent) anyParent.updateTransform();

        let refRight = -Infinity;
        for (const target of dragTargets) {
            const b = target.getBounds();
            if (b.x + b.width > refRight) refRight = b.x + b.width;
        }
        for (const target of dragTargets) {
            const bounds = target.getBounds();
            const delta = refRight - (bounds.x + bounds.width);
            if (Math.abs(delta) < 1e-6) continue;
            const gp = target.getGlobalPosition(new PIXI.Point());
            const newLocal = target.parent ? target.parent.toLocal(new PIXI.Point(gp.x + delta, gp.y)) : new PIXI.Point(gp.x + delta, gp.y);
            const controller = AssetsMap.get(target) as BaseController;
            controller.recordOrientation(true);
            controller.setTransform(newLocal.x, newLocal.y, target.rotation, target.scale.x, target.scale.y, true, true);
        }
    }

    static alignTop(dragTargets: PIXI.Container[]): void {
        if (dragTargets.length === 0) return;
        const anyParent = dragTargets[0].parent;
        if (anyParent) anyParent.updateTransform();

        let refTop = Infinity;
        for (const target of dragTargets) {
            const b = target.getBounds();
            if (b.y < refTop) refTop = b.y;
        }
        for (const target of dragTargets) {
            const bounds = target.getBounds();
            const delta = refTop - bounds.y;
            if (Math.abs(delta) < 1e-6) continue;
            const gp = target.getGlobalPosition(new PIXI.Point());
            const newLocal = target.parent ? target.parent.toLocal(new PIXI.Point(gp.x, gp.y + delta)) : new PIXI.Point(gp.x, gp.y + delta);
            const controller = AssetsMap.get(target) as BaseController;
            controller.recordOrientation(true);
            controller.setTransform(newLocal.x, newLocal.y, target.rotation, target.scale.x, target.scale.y, true, true);
        }
    }

    static alignBottom(dragTargets: PIXI.Container[]): void {
        if (dragTargets.length === 0) return;
        const anyParent = dragTargets[0].parent;
        if (anyParent) anyParent.updateTransform();

        let refBottom = -Infinity;
        for (const target of dragTargets) {
            const b = target.getBounds();
            if (b.y + b.height > refBottom) refBottom = b.y + b.height;
        }
        for (const target of dragTargets) {
            const bounds = target.getBounds();
            const delta = refBottom - (bounds.y + bounds.height);
            if (Math.abs(delta) < 1e-6) continue;
            const gp = target.getGlobalPosition(new PIXI.Point());
            const newLocal = target.parent ? target.parent.toLocal(new PIXI.Point(gp.x, gp.y + delta)) : new PIXI.Point(gp.x, gp.y + delta);
            const controller = AssetsMap.get(target) as BaseController;
            controller.recordOrientation(true);
            controller.setTransform(newLocal.x, newLocal.y, target.rotation, target.scale.x, target.scale.y, true, true);
        }
    }

    static alignHorizontalCenter(dragTargets: PIXI.Container[]): void {
        if (dragTargets.length === 0) return;
        const anyParent = dragTargets[0].parent;
        if (anyParent) anyParent.updateTransform();

        let refMidY = Infinity;
        for (let i = 0; i < dragTargets.length; i++) {
            const b = dragTargets[i].getBounds();
            const midY = b.y + b.height / 2;
            if (midY < refMidY) refMidY = midY;
        }

        for (let i = 0; i < dragTargets.length; i++) {
            const target = dragTargets[i];
            const bounds = target.getBounds();
            const midY = bounds.y + bounds.height / 2;
            const deltaWorld = refMidY - midY;
            if (Math.abs(deltaWorld) < 1e-6) continue;

            const globalPos = target.getGlobalPosition(new PIXI.Point());
            const desiredGlobal = new PIXI.Point(globalPos.x, globalPos.y + deltaWorld);
            const newLocal = target.parent ? target.parent.toLocal(desiredGlobal) : desiredGlobal;

            const controller = AssetsMap.get(target) as BaseController;
            controller.recordOrientation(true);
            controller.setTransform(newLocal.x, newLocal.y, target.rotation, target.scale.x, target.scale.y, true, true);
        }
    }

    static alignVerticalCenter(dragTargets: PIXI.Container[]): void {
        if (dragTargets.length === 0) return;
        const anyParent = dragTargets[0].parent;
        if (anyParent) anyParent.updateTransform();

        let refMidX = Infinity;
        for (let i = 0; i < dragTargets.length; i++) {
            const b = dragTargets[i].getBounds();
            const midX = b.x + b.width / 2;
            if (midX < refMidX) refMidX = midX;
        }

        for (let i = 0; i < dragTargets.length; i++) {
            const target = dragTargets[i];
            const bounds = target.getBounds();
            const midX = bounds.x + bounds.width / 2;
            const deltaWorld = refMidX - midX;
            if (Math.abs(deltaWorld) < 1e-6) continue;

            const globalPos = target.getGlobalPosition(new PIXI.Point());
            const desiredGlobal = new PIXI.Point(globalPos.x + deltaWorld, globalPos.y);
            const newLocal = target.parent ? target.parent.toLocal(desiredGlobal) : desiredGlobal;

            const controller = AssetsMap.get(target) as BaseController;
            controller.recordOrientation(true);
            controller.setTransform(newLocal.x, newLocal.y, target.rotation, target.scale.x, target.scale.y, true, true);
        }
    }

    static distributeHorizontal(dragTargets: PIXI.Container[]): void {
        if (dragTargets.length < 3) return;

        dragTargets = [...dragTargets].sort((a, b) => a.x - b.x);
        const leftX = dragTargets[0].x;
        const rightX = dragTargets[dragTargets.length - 1].x;
        const totalWidth = rightX - leftX;

        for (let i = 1; i < dragTargets.length - 1; i++) {
            const target = dragTargets[i];
            const per = i / (dragTargets.length - 1);
            const newX = leftX + per * totalWidth;

            const controller = AssetsMap.get(target) as BaseController;
            controller.recordOrientation(true);
            controller.setTransform(newX, target.y, target.rotation, target.scale.x, target.scale.y, true, true);
        }
    }

    static distributeVertical(dragTargets: PIXI.Container[]): void {
        if (dragTargets.length < 3) return;

        dragTargets = [...dragTargets].sort((a, b) => a.y - b.y);
        const topY = dragTargets[0].y;
        const bottomY = dragTargets[dragTargets.length - 1].y;
        const totalHeight = bottomY - topY;

        for (let i = 1; i < dragTargets.length - 1; i++) {
            const target = dragTargets[i];
            const per = i / (dragTargets.length - 1);
            const newY = topY + per * totalHeight;

            const controller = AssetsMap.get(target) as BaseController;
            controller.recordOrientation(true);
            controller.setTransform(target.x, newY, target.rotation, target.scale.x, target.scale.y, true, true);
        }
    }
}
