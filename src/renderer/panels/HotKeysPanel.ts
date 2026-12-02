import { Model } from "../Model";
import { ComponentSpacing, ComponentUtils } from "../utils/ComponenetUtils";
import { StyleUtils } from "../utils/StyleUtils";
import { Panel } from "./Panel";
import * as PIXI from "pixi.js";

export class HotKeysPanel extends Panel {
    constructor(title: string) {
        super(title, false);
        let y = 10;
        let model = Model.getInstance();
        let labelSpace = ComponentSpacing.LABEL_SPACE;
        let hotkeysContent = Model.getHotkeysContent();
        for (let k in hotkeysContent) {
            ComponentUtils.createStaticField(this.contents, k, y, "", StyleUtils.styleSelected);
            y += labelSpace;
            let obj = hotkeysContent[k];
            for (let kk in obj) {
                let texts: PIXI.Text[] = ComponentUtils.createStaticField(this.contents, kk, y, obj[kk], StyleUtils.styleSelected);
                for (let text of texts) {
                    text.x += 20;
                }
                y += labelSpace;
            }
        }
        ComponentUtils.createStaticField(this.contents, "", y, "", StyleUtils.styleSelected);
        y += labelSpace;

        this.setBGSize(500, 500);
        this.view.x = (model.renderer!.width - this.view.width) / 2;
        this.view.y = (model.renderer!.height - this.view.height) / 2;
    }
}