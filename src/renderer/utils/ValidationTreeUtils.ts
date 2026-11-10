import * as PIXI from "pixi.js";
import { ValidationNode } from "../../Interfaces";
import { AssetsMap } from "./AssetsMap";
import { BaseController } from "../entities/BaseController";
import { ContainerController } from "../entities/ContainerController";
import { SpineController } from "../entities/SpineController";

//walks the live scene tree, keeping only ContainerController instances flagged "used in code".
//non-qualifying nodes are skipped but still recursed into, so a qualifying descendant nests
//directly under its nearest qualifying ancestor (or the root list).
export class ValidationTreeUtils {

  static buildValidationTree(root: PIXI.Container): ValidationNode[] {
    return this.walkChildren(root);
  }

  private static walkChildren(container: PIXI.Container): ValidationNode[] {
    let nodes: ValidationNode[] = [];
    let children = container.children as PIXI.Container[];
    for (let i = 0; i < children.length; i++) {
      let child = children[i];
      let controller: BaseController | undefined = AssetsMap.get(child);
      if (controller instanceof ContainerController && controller.getUsedInCode() && child.name) {
        const node: ValidationNode = {
          id: child.name,
          type: controller.type,
          children: this.walkChildren(child)
        };
        const { animations, skins } = this.collectSpineData(child);
        if (animations.length) node.animations = animations;
        if (skins.length) node.skins = skins;
        nodes.push(node);
      }
      else {
        nodes.push(...this.walkChildren(child));
      }
    }
    return nodes;
  }

  // Union of animation/skin names from any Spine descendants under `container`, stopping
  // at (not into) a nested qualifying ContainerController — that node collects its own.
  private static collectSpineData(container: PIXI.Container): { animations: string[]; skins: string[] } {
    const animations = new Set<string>();
    const skins = new Set<string>();
    const visit = (c: PIXI.Container) => {
      for (const child of c.children as PIXI.Container[]) {
        const controller: BaseController | undefined = AssetsMap.get(child);
        if (controller instanceof ContainerController && controller.getUsedInCode() && child.name) {
          continue;
        }
        if (controller instanceof SpineController) {
          controller.getAnimations().forEach(a => animations.add(a));
          controller.getSkinNames().forEach(s => skins.add(s));
        }
        visit(child);
      }
    };
    visit(container);
    return { animations: [...animations], skins: [...skins] };
  }
}
