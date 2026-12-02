import { RegisterCore, ToolHost } from "../ToolHost";
import { registerAnimationTools } from "./AnimationTools";
import { registerAssetTools } from "./AssetTools";
import { registerElementTools } from "./ElementTools";
import { registerInspectionTools } from "./InspectionTools";
import { registerPropertyTools } from "./PropertyTools";
import { registerSceneTools } from "./SceneTools";

/** Core tools: advertised to every client, so the AI always has them (see CoreTool). */
export function registerCoreTools(tool: RegisterCore, host: ToolHost) {
    registerInspectionTools(tool, host);
    registerElementTools(tool, host);
    registerPropertyTools(tool);
    registerAnimationTools(tool, host);
    registerSceneTools(tool, host);
    registerAssetTools(tool, host);
}
