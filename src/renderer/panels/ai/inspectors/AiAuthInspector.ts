import { PanelsManager } from "../../../PanelsManager";
import * as PIXI from "pixi.js";
import { MessageData } from "../../../../electron/PostMessageTypes";
import { Model } from "../../../Model";
import { ComponentSpacing, ComponentUtils } from "../../../utils/ComponenetUtils";
import { BaseInspector } from "../../BaseInspector";


export class AiAuthInspector extends BaseInspector {

    private resetTexture: PIXI.Texture | null = null;
    private selectedPack: string = "pro";

    async loadAssets(): Promise<void> {
        if (this.resetTexture === null) {
            const resetFile = "./assets/btns/reset.png";
            await PIXI.Assets.load(resetFile);
            this.resetTexture = PIXI.Assets.get(resetFile);
        }
    }

    buildUI(
        startY: number,
        _target: PIXI.Container | null,
        _inputCallback: Function,
        _inputBlurCallback: Function
    ): number {
        this.view.y = startY;
        this.view.name = "AiAuthInspector";
        this.removeAllListenersRecursive(this.view);

        let _y = 0;
        const model = Model.getInstance();
        this.view.visible = true;
        /*
        _y += ComponentSpacing.LABEL_SPACE;
        ComponentUtils.createLabel(this.view!, "Sign In Section", _y, true);
        _y += ComponentSpacing.LABEL_SPACE;
        */

        // Credits only pay for cloud generation — hidden for local-only plans.
        if (model.loggedIn && PanelsManager.canUseCloudAi(model.licenseFeatures)) {
            /*
            const signOutBtn = ComponentUtils.createButton("Sign Out");
            signOutBtn.onPress.connect(() => {
                const msg: MessageData = { message: "logout", payload: null };
                model.electron!.fromBrowser(msg);
            });
            this.view!.addChild(signOutBtn.view);
            signOutBtn.view.y = _y;
            signOutBtn.view.x = 10;

            let userLabel = ComponentUtils.createLabel(this.view!, model.userEmail, _y, false);
            userLabel.pivot.y = userLabel.height/2;
            userLabel.x = signOutBtn.view.x + signOutBtn.view.width + 10;
            userLabel.y = signOutBtn.view.y;
            userLabel.y += signOutBtn.view.height/2;
            //


            _y += ComponentSpacing.BUTTON_SPACE;
            */



            // Small refresh icon + "Refresh" label inline with credits
            const credRefreshIcon = ComponentUtils.createTextureButton(this.resetTexture!, _y, this.view!, () => {
                const msg: MessageData = { message: "getCreditsBalance" };
                model.electron!.fromBrowser(msg);
            });
            ComponentUtils.attachToolTip(credRefreshIcon, "aiPanel.refresh");
            credRefreshIcon.scale.set(0.5);
            credRefreshIcon.x = 10;
            credRefreshIcon.y = _y;

            let creditsLabel = ComponentUtils.createLabel(this.view!, `Credits: ${model.creditBalance}`, _y, false);
            creditsLabel.x = credRefreshIcon.x + credRefreshIcon.width + 6;
            creditsLabel.y += creditsLabel.height / 4;

            _y += ComponentSpacing.DROPDOWN_SPACE;

            // ── Buy Credits card (rounded rect background) ────────────────
            {
                const PAD = 8;
                const cardX = 5;
                const cardY = _y - PAD;
                const cardW = 230;
                const cardH = ComponentSpacing.LABEL_SPACE + ComponentSpacing.BUTTON_SPACE + PAD;
                const card = new PIXI.Graphics();
                card.beginFill(0x2a2a2a, 1);
                card.lineStyle(1, 0x444444, 1);
                card.drawRoundedRect(cardX, cardY, cardW, cardH, 8);
                card.endFill();
                this.view!.addChild(card);
                card.x += 10;

                // Pack selector
                const packs = model.creditPacks;
                if (packs.length > 0) {
                
                    let dropDown = ComponentUtils.createDropdown(
                        this.view!,
                        "Pack",
                        packs.map(p => p.label),
                        _y,
                        packs.find(p => p.id === this.selectedPack)?.label ?? packs[1]?.label ?? packs[0].label,
                        (v: string) => {
                            const found = packs.find(p => p.label === v);
                            if (found) this.selectedPack = found.id;
                        }
                    );
                    dropDown[0].x += 15;
                    dropDown[1].x += 10;
                    ComponentUtils.attachToolTip(dropDown[1], "aiPanel.aiPlan");
                    _y += ComponentSpacing.LABEL_SPACE;
                }

                const buyBtn = ComponentUtils.createButton("Buy Credits");
                ComponentUtils.attachToolTip(buyBtn.view, "aiPanel.buyCredits");
                buyBtn.onPress.connect(() => {
                    const msg: MessageData = { message: "buyCredits", payload: this.selectedPack };
                    model.electron!.fromBrowser(msg);
                });
                this.view!.addChild(buyBtn.view);
                buyBtn.view.y = _y;
                buyBtn.view.x += 20;
                _y += ComponentSpacing.BUTTON_SPACE + PAD;
            }

        } else {
            // ── zStudio Cloud card (shown when logged out or without cloud access) ───────────────
            const PAD = 10;
            const cardX = 5;
            const cardW = 265;

            // Feature list from shared proFeatures.json — same source as welcome screen
            const features = Model.proFeatures.length > 0
                ? Model.proFeatures.map(f => {
                    const owned = Model.isProFeatureOwned(f, model.licenseFeatures);
                    return `${owned ? "✅" : f.icon} ${f.label}${owned ? " (included)" : ""}`;
                })
                : ["☁️ Cloud AI chat & image generation"];

            features.forEach(f => {
                const lbl = ComponentUtils.createLabel(this.view!, f, _y, false);
                lbl.x = cardX + PAD + 4;
                _y += ComponentSpacing.LABEL_SPACE;
            });
            _y += 4;

            const upgradeBtn = ComponentUtils.createButton("Get Cloud AI");
            upgradeBtn.onPress.connect(() => {
                const msg: MessageData = { message: "open_site", payload: "https://zstudiosltd.com/pricing" };
                model.electron!.fromBrowser(msg);
            });
            this.view!.addChild(upgradeBtn.view);
            upgradeBtn.view.x = cardX + PAD;
            upgradeBtn.view.y = _y;
            _y += ComponentSpacing.BUTTON_SPACE;

            // Draw card bg behind everything
            const cardH = _y + PAD * 2;
            const card = new PIXI.Graphics();
            card.beginFill(0x1e2a1e, 1);
            card.lineStyle(1, 0x4a7a4a, 1);
            card.drawRoundedRect(cardX, -PAD, cardW, cardH, 8);
            card.endFill();
            this.view!.addChildAt(card, 0);

            _y += PAD;
        }

        return startY + _y;
    }
}
