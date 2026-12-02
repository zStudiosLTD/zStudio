import { Bone } from "@pixi-spine/runtime-3.8";
import { ContainerController } from "./ContainerController";
import PIXI from "pixi.js";
import { BonesMap } from "../utils/BonesMap";

export class BoneController {
  private parentBone: BoneController | null = null;
  private childBones: BoneController[] = [];
  private boneLength: number = 0;
  private view: PIXI.Container;
  public angleOffset: number | undefined = undefined;
  public relativeAngleToParentBone: number | undefined = undefined;
  public minAngle: number | undefined = undefined;
  public maxAngle: number | undefined = undefined;
  private originalParentBoneAngle: number | undefined = undefined;
  public diffAngle: number | undefined = 0;
  public rotationOffset: number | undefined = undefined;

  constructor(view: PIXI.Container) {
    this.view = view;
    BonesMap.set(view, this);
  }

  public setParentBone(parentBoneView: PIXI.Container | null) {

    if (this.parentBone) {
      this.parentBone.diffAngle = undefined;
      this.parentBone.removeChildBone(this);
    }
    this.angleOffset = undefined;
    //this.relativeAngleToParentBone = undefined;//DO NOT UNCOMMENT. THIS IS WHAT MAKES ROTATING THE PARENT MOVE THE CHILD
    this.originalParentBoneAngle = undefined;
    this.diffAngle = undefined;
    this.rotationOffset = undefined;
    
    this.parentBone = BonesMap.get(parentBoneView!) || null;
    this.boneLength = 0;
    
    if (this.parentBone) {
      this.parentBone.diffAngle = undefined;
      this.originalParentBoneAngle = parentBoneView!.rotation;
      //calculate the length of the bone based on the current position of the parent and the child
      let dx = this.view!.x - this.parentBone.view!.x;
      let dy = this.view!.y - this.parentBone.view!.y;
      this.boneLength = Math.sqrt(dx * dx + dy * dy);
      this.parentBone.addChildBone(this);
    }
  }

  public resetFromRoot(){
    let branchRoot = this.findBranchRoot(this);
    branchRoot.resetChildren();
  }

  private findBranchRoot(bone: BoneController): BoneController {
    let current = bone;
    // Walk up until we hit the Pelvis/TopAsset, 
    // then return the bone just below it.
    while (current.getParentBone() && current.getParentBone()?.getParentBone()) {
        current = current.getParentBone()!;
    }
    return current;
}

  public resetChildren() {
    for (let childBone of this.childBones) {
      childBone.setParentBone(this.view);
      childBone.resetChildren();
    }
  }

  public addChildBone(childBone: BoneController) {
    if (!this.childBones.includes(childBone)) {
      this.childBones.push(childBone);
    }
    //childBone.setParentBone(this.view);
  }

  public removeChildBone(childBone: BoneController) {
    this.childBones = this.childBones.filter(b => b !== childBone);
  }

  public getBoneLength(): number {
    return this.boneLength;
  }

  public getParentBone(): BoneController | null {
    return this.parentBone;
  }

  public getView(): PIXI.Container {
    return this.view;
  }

  public getChildBones(): BoneController[] {
    return this.childBones;
  }

  public getParentBoneAngle(): number | undefined {
    if (this.parentBone) {
      return this.originalParentBoneAngle;
    }
    return undefined;
  }

  public updateChildBones() {
      let childBones = this.getChildBones();
      for (let i = 0; i < childBones.length; i++) {
        let childBone = childBones[i];
        childBone.relativeAngleToParentBone = undefined;
        childBone.setParentBone(this.getView());
      }
  }
  }
