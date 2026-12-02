import { BaseInspector } from "../../BaseInspector";
import { Model } from "../../../Model";
import { SpineController } from "../../../entities/SpineController";
import { ComponentSpacing, ComponentUtils } from "../../../utils/ComponenetUtils";
import { UIUtils } from "../../../utils/UIUtils";
import { MouseEvents } from "../../../Events";
import { MyRadioBtn } from "../../../components/MyRadioBtn";
import * as PIXI from "pixi.js";
import * as PIXISpine3 from "@pixi-spine/runtime-3.8";
import * as PIXISpine4 from "@pixi-spine/all-4.0";
import { AssetsMap } from "../../../utils/AssetsMap";
import { GlobalEventDispatcher } from "../../../GlobalEventDispatcher";

export class SpineInspector extends BaseInspector {

  private isLooping: boolean = false;
  private currentAnimation: string = "";



  checkRender(target: PIXI.Container<PIXI.DisplayObject> | null, y: number, inputCallback: Function,
    inputBlurCallback: Function): number {
    if (SpineController.isSpine(target!)) {
      y = this.buildUI(
        y,
        target as PIXISpine3.Spine | PIXISpine4.Spine,
        inputCallback,
        inputBlurCallback
      );
    }
    return y;
  }


  buildUI(
    startY: number,
    target: PIXISpine3.Spine | PIXISpine4.Spine | null,
    inputCallback: Function,
    inputBlurCallback: Function
  ) {
    this.startY = startY;
    this.view.y = startY;
    let y = 0;
    this.target = target;
    this.view.name = "SpineInspector";

    let model: Model = Model.getInstance();

    this.removeAllListenersRecursive(this.view);
    this.view.y = startY;


    if (SpineController.isSpine(target!)) {
      this.view.visible = true;
      let t: PIXISpine3.Spine | PIXISpine4.Spine = target as PIXISpine3.Spine | PIXISpine4.Spine;
      let spineController: SpineController = AssetsMap.get(t) as SpineController;

      ComponentUtils.createLabel(this.view, "Spine Section", y, true);
      y += ComponentSpacing.LABEL_SPACE;

      const openLocationBtn = ComponentUtils.createButton("Open File Location");
      this.view.addChild(openLocationBtn.view);
      openLocationBtn.view.y = y;
      openLocationBtn.onPress.connect(() => {
        const filePath = spineController.spineData?.spineJson;
        if (!filePath) return;
        model.electron.fromBrowser({ message: "openFileLocation", payload: { filePath } });
      });
      ComponentUtils.attachToolTip(openLocationBtn.view, "attributesPanel.openSpineFileLocation");
      y += ComponentSpacing.BUTTON_SPACE;

      let animations = spineController.getAnimations();
      if (animations.length > 0) {
        ComponentUtils.createLabel(this.view, "Animations:", y, true);
        y += ComponentSpacing.LABEL_SPACE;

        const currentAnim = t.state.getCurrent(0);
        let animName = "Select Animation:";
        if (currentAnim && currentAnim.animation && currentAnim.animation.name) {
          animName = currentAnim.animation.name;
          this.isLooping = currentAnim ? currentAnim.loop : false;
          this.currentAnimation = currentAnim.animation.name;
        }


        ComponentUtils.createDropdown(
          this.view!,
          "Type",
          animations,
          y,
          animName,
          (v: string) => {
            this.currentAnimation = v;
            spineController.setAnimation(this.currentAnimation, this.isLooping, true);
          }
        );
        y += ComponentSpacing.DROPDOWN_SPACE;

        ComponentUtils.createToggle(
          this.view,
          "loop",
          y,
          this.isLooping,
          () => {
            this.isLooping = !this.isLooping;
            spineController.setAnimation(this.currentAnimation, this.isLooping, true);
            
          });
      }
      y += ComponentSpacing.TOGGLE_SPACE;

      //create buttons to play, pause, stop animations
      let stopBTN = ComponentUtils.createButton("Stop Anim");
      this.view.addChild(stopBTN.view);
      stopBTN.view.x = 10;
      stopBTN.view.y = y;
      stopBTN.view.on(MouseEvents.POINTER_DOWN, () => {
        //stop spine animation
        t.state.setEmptyAnimation(0, 0); // Sets empty (no animation) instantly
        t.state.clearTracks();           // Clears any animations after
        t.state.clearListeners();        // Optional: clears listeners
        t.skeleton.setToSetupPose();     // ✅ Reset bones/slots to initial frame
        t.update(0);
      });
      y += ComponentSpacing.BUTTON_SPACE;

      let skinNames = spineController.getSkinNames();
      if (skinNames.length > 0) {
        ComponentUtils.createLabel(this.view, "Skins:", y, true);
        y += ComponentSpacing.LABEL_SPACE;

        let skinDropdown = ComponentUtils.createDropdown(
          this.view,
          "Select Skin",
          skinNames,
          y,
          spineController.spineData?.skin || "- Select Skin -",
          (v: string) => {
            spineController?.setSkin(v, true);
            
          }
        );
        y += ComponentSpacing.DROPDOWN_SPACE;
      }

      ComponentUtils.createToggle(
        this.view,
        "Play On Start",
        y,
        spineController.getPlayOnStartValue(),
        (val: boolean) => {
          spineController.setPlayOnStartValue(val, true);
          
          this.dispatchEvent("RE_RENDER", target);
        }
      );
      let pervY = y;
      y += ComponentSpacing.TOGGLE_SPACE;

      if (spineController.getPlayOnStartValue()) {
        ComponentUtils.createLabel(this.view, "Play On Start Animation:", y, true);
        y += ComponentSpacing.LABEL_SPACE;

        let playOnStartAnimDropdown = ComponentUtils.createDropdown(
          this.view,
          "Select Animation",
          animations,
          y,
          spineController.getPlayOnStartData().animation || "- Select Animation -",
          (v: string) => {
            spineController.setPlayOnStartAnimation(v, true);
            
          }
        );
        y += ComponentSpacing.DROPDOWN_SPACE;

        let a = ComponentUtils.createToggle(
          this.view,
          "Loop",
          pervY,
          spineController.getPlayOnStartData().loop,
          (val: boolean) => {
            spineController.setPlayOnStartLoop(val, true);
            
          }
        );
        a.toggle.view.x += 120;
        a.label.x += 120;

      }

      // ── Slots section (last) ───────────────────────────────────────────────
      const slotNames = spineController.getSlotNames();
      if (slotNames.length > 0) {
        ComponentUtils.createLabel(this.view, "Slots:", y, true);
        y += ComponentSpacing.LABEL_SPACE;

        for (const slotName of slotNames) {
          const attachments = spineController.getSlotAttachments(slotName);
          let attachmentLabel = attachments.length > 0
            ? `${slotName}: ${attachments.map(a => a.name || 'unnamed').join(', ')}`
            : slotName;
            if(attachmentLabel && attachmentLabel.length > 50)
            {
              attachmentLabel = attachmentLabel.substring(0, 47) + '...';
            }
          ComponentUtils.createLabel(this.view, attachmentLabel, y, false);
          y += 18; // tighter spacing for dense slot list
        }
      }

    }





    return startY + y;
  }

}
