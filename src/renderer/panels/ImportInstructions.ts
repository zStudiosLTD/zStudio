import * as PIXI from "pixi.js";
import { Model } from "../Model";
import { Panel } from "./Panel";
import { MessageData } from "../../electron/PostMessageTypes";

const PANEL_WIDTH = 620;
const BODY_WRAP_WIDTH = 580;

export class ImportInstructions extends Panel {
    constructor(panelName: string) {
        super(panelName, false);

        let y = 10;
        y = this.addSection(
            "Spine", y
        );

        y = this.addSection("Photoshop", y
        );

        y = this.addSection("images", y
        );

        y = this.addSection("bitmapFonts", y
        );

        y = this.addSection("pixiParticles", y

        );

        const linkLabel = new PIXI.Text("For issues or more info, see the FlashToZStudio repo:", {
            fontSize: 13,
            fill: 0xaaaaaa,
        });
        linkLabel.resolution = 2;
        linkLabel.position.set(10, y);
        this.contents.addChild(linkLabel);
        y += linkLabel.height + 4;

        const linkText = new PIXI.Text("https://github.com/zStudiosLTD/FlashToZStudio", {
            fontSize: 13,
            fill: 0x4499ff,
        });
        linkText.resolution = 2;
        linkText.position.set(10, y);
        linkText.interactive = true;
        linkText.cursor = "pointer";
        linkText.on("pointerdown", () => {
            const dataToSend: MessageData = { message: "open_site", payload: "https://github.com/zStudiosLTD/FlashToZStudio" };
            model.electron.fromBrowser(dataToSend);
        });
        this.contents.addChild(linkText);
        y += linkText.height + 20;

        const divider = new PIXI.Graphics();
        divider.lineStyle(1, 0x444444, 1);
        divider.moveTo(10, y - 10);
        divider.lineTo(PANEL_WIDTH - 10, y - 10);
        this.contents.addChild(divider);

        const panelHeight = y + 20;
        this.setBGSize(PANEL_WIDTH, panelHeight);

        let model = Model.getInstance();
        this.view.x = (model.renderer!.width - PANEL_WIDTH) / 2;
        this.view.y = (model.renderer!.height - panelHeight) / 2;
    }

    private addSection(key: string, y: number): number {
        
        let title = Model.helpData["importInstructions."+key+".title"];
        let body = Model.helpData["importInstructions."+key+".description"];

        const titleText = new PIXI.Text(title, {
            fontSize: 14,
            fill: 0xffff00,
            fontWeight: "bold",
        });
        titleText.resolution = 2;
        titleText.position.set(10, y);
        this.contents.addChild(titleText);
        y += titleText.height + 6;

        const bodyText = new PIXI.Text(body, {
            fontSize: 13,
            fill: 0xffffff,
            wordWrap: true,
            wordWrapWidth: BODY_WRAP_WIDTH,
        });
        bodyText.resolution = 2;
        bodyText.position.set(10, y);
        this.contents.addChild(bodyText);
        y += bodyText.height + 20;

        const divider = new PIXI.Graphics();
        divider.lineStyle(1, 0x444444, 1);
        divider.moveTo(10, y - 10);
        divider.lineTo(PANEL_WIDTH - 10, y - 10);
        this.contents.addChild(divider);

        return y;
    }
}
