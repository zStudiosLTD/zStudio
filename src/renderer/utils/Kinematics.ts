import { ContainerController } from "../entities/ContainerController";
import { SelectionManager } from "../entities/SelectionManager";
import { HierarchyManager } from "../HierarchyManager";
import { AssetsMap } from "./AssetsMap";
import * as PIXI from "pixi.js";
import { BonesMap } from "./BonesMap";
import { BoneController } from "../entities/BoneController";

export class Kinematics {

    private static map: Map<BoneController, boolean> = new Map<BoneController, boolean>();

    public static update() {
        let bonesMap = BonesMap.getMap();
        if(bonesMap.size == 0)
        {
            return;
        }
        let topAsset: PIXI.Container = HierarchyManager.getInstance().getTop();
        if (topAsset) {
            let topAssetController = AssetsMap.get(topAsset) as ContainerController;
            if (topAssetController && topAssetController.type === "animation") {
                let dragTargets: PIXI.Container[] = SelectionManager.getInstance().getDragTargets();
                if (dragTargets.length === 1) {
                    let dragTarget = dragTargets[0];
                    if (dragTarget.parent == topAsset) {
                        let controller = BonesMap.get(dragTarget) as BoneController;
                        if (controller) {
                            this.map.clear();
                            this.drillUp(controller);
                        }
                    }
                }
            }
        }
    }

    private static drillUp(draggedBone: BoneController) {
        let current = draggedBone;
        this.map.set(current, true);
        let rootBone: BoneController = current;

        while (current.getParentBone()) {
            const parent = current.getParentBone()!;
            const parentView = parent.getView();
            const children = parent.getChildBones();

            let totalWeight = 0;
            let targetRot = 0;
            let avgPullX = 0;
            let avgPullY = 0;

            for (const child of children) {
                const childView = child.getView();
                const dx = childView.x - parentView.x;
                const dy = childView.y - parentView.y;
                const logicalAngle = Math.atan2(dy, dx);
                const distance = Math.sqrt(dx * dx + dy * dy);

                if (child.angleOffset === undefined) {
                    child.angleOffset = logicalAngle - parentView.rotation;
                }

                // --- FIXED ANGLE LOGIC ---
                let desiredRotation = logicalAngle - child.angleOffset;

                // Normalize angle relative to current parent rotation to prevent flipping
                let diff = desiredRotation - parentView.rotation;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;

                const weight = this.map.has(child) ? 1.0 : 5.0; // Increase anchor weight significantly

                targetRot += (parentView.rotation + diff) * weight;
                // -------------------------

                const pull = distance - child.getBoneLength();
                avgPullX += (Math.cos(logicalAngle) * pull) * weight;
                avgPullY += (Math.sin(logicalAngle) * pull) * weight;

                totalWeight += weight;
            }

            parentView.rotation = targetRot / totalWeight;
            parentView.x += avgPullX / totalWeight;
            parentView.y += avgPullY / totalWeight;

            this.map.set(parent, true);
            current = parent;
            rootBone = parent;
        }
        this.drillDown(draggedBone);
        this.drillDown(rootBone);
    }

    private static drillDown(current: BoneController) {
        let parentView = current.getView();
        let childBones: BoneController[] = current.getChildBones();
        if (childBones) {
            for (let i = 0; i < childBones.length; i++) {
                let c: BoneController = childBones[i];
                if (this.map.get(c)) {
                    continue; // Skip already visited bones to prevent cycles
                }
                this.map.set(c, true);
                let childView = c.getView();

                // 2. Calculate the Relative Angle (The "Bend")
                // We want to know: "At what angle does this child live relative to the parent's rotation?"
                if (c.relativeAngleToParentBone === undefined) {
                    // This is the angle of the line connecting parent to child
                    const dx = childView.x - parentView.x;
                    const dy = childView.y - parentView.y;
                    const absoluteAngleToChild = Math.atan2(dy, dx);

                    // Subtract parent rotation to get the local/relative offset
                    c.relativeAngleToParentBone = absoluteAngleToChild - parentView.rotation;
                }

                // 3. Calculate the new absolute angle to the child
                // The child moves because the parent rotated, but it keeps its "bend"
                const finalAngle = parentView.rotation + c.relativeAngleToParentBone;

                // 4. Update child position based on the parent's position + bone length at the correct angle
                childView.x = parentView.x + Math.cos(finalAngle) * c.getBoneLength();
                childView.y = parentView.y + Math.sin(finalAngle) * c.getBoneLength();

                // 5. Update child rotation (Optional)
                // If the parent rotates 10 degrees, the child should also rotate 10 degrees to stay 'rigid'
                if (c.rotationOffset === undefined) {
                    c.rotationOffset = childView.rotation - parentView.rotation;
                }
                childView.rotation = parentView.rotation + c.rotationOffset;

                // Recursively update the rest of the limb
                this.drillDown(c);

            }
        }
    }
}