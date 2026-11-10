import * as PIXI from "pixi.js";
import { Model } from "./Model";
import { ExportType } from "../Interfaces";
import { StyleUtils } from "./utils/StyleUtils";
export class SaveMsgWindow {

    private static view: PIXI.Container | null = null;
    public static show(exportObj: ExportType): void {

        let model = Model.getInstance();

        SaveMsgWindow.view = new PIXI.Container();
        let message = "SAVING...";
        if (exportObj.exportAtlas) {
            message = "EXPORTING SCENE...";
        }
        const style = new PIXI.TextStyle({
            fontFamily: "Arial",
            fontSize: 40,
            fill: "#ffffff",
            align: "center"
        });
        const text = new PIXI.Text(message, style);
        text.anchor.set(0.5);
        text.x = window.innerWidth / 2;
        text.y = window.innerHeight / 2;

        const background = new PIXI.Graphics();
        background.beginFill(StyleUtils.Black, 0.8);
        background.drawRect(0, 0, window.innerWidth, window.innerHeight);
        background.endFill();

        SaveMsgWindow.view!.addChild(background);
        SaveMsgWindow.view!.addChild(text);
        model.stage!.addChild(SaveMsgWindow.view!);

    }

    public static hide(): void {
        SaveMsgWindow.view?.removeFromParent();
        SaveMsgWindow.view = null;
    }
}