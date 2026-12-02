import { RegisterAction, ToolHost } from "../ToolHost";
import { registerLayoutActions } from "./LayoutActions";
import { registerLibraryActions } from "./LibraryActions";
import { registerMediaActions } from "./MediaActions";
import { registerSceneActions } from "./SceneActions";
import { registerTextActions } from "./TextActions";
import { registerTimelineActions } from "./TimelineActions";

/** Actions: not advertised; the AI asks for them through run_action / describe_actions (see ActionTool). */
export function registerActionTools(action: RegisterAction, host: ToolHost) {
    registerSceneActions(action, host);
    registerLayoutActions(action);
    registerTimelineActions(action, host);
    registerTextActions(action, host);
    registerMediaActions(action, host);
    registerLibraryActions(action, host);
}
