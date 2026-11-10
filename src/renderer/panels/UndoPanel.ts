import { GlobalEventDispatcher } from "../GlobalEventDispatcher";
import { UndoManager, UndoTask, UndoTaskNames, UndoTaskType } from "../UndoManager";
import { ComponentSpacing, ComponentUtils } from "../utils/ComponenetUtils";
import { StyleUtils } from "../utils/StyleUtils";
import { Panel } from "./Panel";

export class UndoPanel extends Panel {

    private renderBinded: any = this.render.bind(this);

    constructor(panelName: string) {
        super(panelName);

        GlobalEventDispatcher.getInstance().addEventListener("TASK_ADDED", this.renderBinded);
        GlobalEventDispatcher.getInstance().addEventListener("TASK_REMOVED", this.renderBinded);

        /*
                
        */
    }

    private render(): void {
        // Destroy old children to release GPU text textures before rebuilding.
        const oldChildren = [...this.contents.children];
        this.contents.removeChildren();
        for (const child of oldChildren) {
            if (!child.destroyed) (child as any).destroy();
        }
        let y = 0;
        let allTasks = UndoManager.tasks;
        for (let i = allTasks.length - 1; i >= 0; i--) {
            let frameTasks = allTasks[i];
            let str = "";
            let typesMap: any = {};
            for (let j = 0; j < frameTasks.length; j++) {
                let task: UndoTask | undefined = frameTasks[j];
                let type = task.type as UndoTaskType;

                let text = UndoTaskNames.get(type);
                if (text) {
                    if (!typesMap[type]) {
                        typesMap[type] = 0;
                        str += text + ", ";
                    }
                    typesMap[type]++;

                }
            }
            ComponentUtils.createStaticField(this.contents, "actions:", y, str, StyleUtils.styleSelected);
            y += ComponentSpacing.LABEL_SPACE * 0.6;

        }

    }

    public override destroy(): void {
        GlobalEventDispatcher.getInstance().removeEventListener("TASK_ADDED", this.renderBinded);
        GlobalEventDispatcher.getInstance().removeEventListener("TASK_REMOVED", this.renderBinded);
        super.destroy();
    }
}