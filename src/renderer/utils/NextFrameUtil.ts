//this class postpones an action to the next frame to avoid strain on the system

export type ActionType = "renderingHierarchy" | "applyingListeners" | "selecting" | "rendering" | "renderingTimeline" | "resetting" | "renderingPath" | "nameChange" | "renderingLibrary";
export class NextFrameUtil {
    static actions: Map<ActionType, boolean> = new Map();


    static scheduleActionForNextFrame(actionType: ActionType, callback: () => void) {
        if (this.actions.has(actionType)) {
            return;
        }
        this.actions.set(actionType, true);
        setTimeout(() => {
            if (this.actions.get(actionType)) {
                callback();
                this.actions.delete(actionType);
            }
        }, 1);
    }
}