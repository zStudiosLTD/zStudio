import { DropShadowFilter } from "@pixi/filter-drop-shadow";
import * as PIXI from "pixi.js";
import { AssetType, ContainerController } from "../entities/ContainerController";
import { SpriteController } from "../entities/SpriteController";
import { TextController, TextType } from "../entities/TextController";
import { AnimatedSpriteData, AnimTrackData, BaseAssetData, BitmapFontLocked, InstanceData, NineSliceData, ParticleData, SpineData, SpriteData, TemplateData, TextData, TextInputData } from "../../Interfaces";
import { AnimatedSpriteController } from "../entities/AnimatedSpriteController";
import { Model } from "../Model";
import { TimeLineAsset } from "../TimelineAsset";
import { ControllerObj, TemplatesManager } from "../utils/TemplatesManager";
import { UIUtils } from "../utils/UIUtils";
import { AssetHolderController, Orientation } from "../AssetHolderController";
import { StyleUtils } from "../utils/StyleUtils";
import { OrientationProps, OrientationUtils } from "../utils/OrientationUtils";
import { TextStyleAlign } from "pixi.js";
import { SpineController } from "../entities/SpineController";
import { ParticleController } from "../entities/ParticleController";
import { LoaderUtils } from "../utils/LoaderUtils";
import { upgradeConfig } from "@pixi/particle-emitter";
import * as PIXISpine3 from "@pixi-spine/runtime-3.8";
import * as PIXISpine4 from "@pixi-spine/all-4.0";
import * as PIXISpine3Base from "@pixi-spine/base";
import TextInput from "../components/text-input";
import { MathUtils } from "../utils/MathUtils";
import { AssetsMap } from "../utils/AssetsMap";
import { BonesMap } from "../utils/BonesMap";
import { BoneController } from "../entities/BoneController";
import { SelectionManager } from "../entities/SelectionManager";

export class EditorImport {

  // Track templates currently being loaded to detect circular references
  private static loadingTemplates = new Set<string>();

  static loadRagDolls(ragDolls: Record<string, Record<string, string | null>>) {
    for (var ragDollTemplateName in ragDolls) {
      let ragDoll = ragDolls[ragDollTemplateName];
      let affectedContainers: ContainerController[] = TemplatesManager.getAllControllers(ragDollTemplateName);
      console.log(`Loading ragdoll data for template "${ragDollTemplateName}" with ${Object.keys(ragDoll).length} bones. Affected containers: ${affectedContainers ? affectedContainers.length : 0}`);
      if(affectedContainers)
      {
        for(let i = 0; i < affectedContainers.length; i++){
          let cc = affectedContainers[i];
          let parentView = cc.getView();
          if(parentView){
            for(let childBoneName in ragDoll){
              let parentBoneName = ragDoll[childBoneName];
              let p: PIXI.Container | null = null;
              let c = parentView.getChildByName(childBoneName) as PIXI.Container;
              if(parentBoneName)
              {
                p = parentView.getChildByName(parentBoneName!) as PIXI.Container;
              }
              if(c)
              {
                let childBoneController = BonesMap.get(c);
                if(!childBoneController) {
                  childBoneController = new BoneController(c);
                }
                //console.log(`Setting child bone "${childBoneName}" (${c}) parent to "${parentBoneName}" (${p}) in template "${ragDollTemplateName}"`);

                if(p){
                  let parentBoneController = BonesMap.get(p);
                  if(!parentBoneController){
                    parentBoneController = new BoneController(p);
                  }
                  childBoneController.setParentBone(p);
                }
              }
            }
          }
        }
      }
    }
  }

  static loadAnimations(animTracks: Record<string, AnimTrackData[]>) {

    for (var animTrack in animTracks) {
      let tracks = animTracks[animTrack];
      let firstFrame = tracks[0];
      let childName: string = firstFrame.chilName || "";
      let parentTemplate: string = firstFrame.parentTemplate || "";
      let timeline: TimeLineAsset | undefined = TemplatesManager.getChildTimeline(
        parentTemplate,
        childName
      );
      // Fallback: the stored chilName/parentTemplate can be wrong when the
      // template name contains underscores (exporter splits on last '_').
      // Re-derive them by matching the track key against known template names.
      if (!timeline) {
        for (const knownTemplate of TemplatesManager.getAllKeys()) {
          const suffix = "_" + knownTemplate;
          if (animTrack.endsWith(suffix)) {
            const derivedChildName = animTrack.slice(0, animTrack.length - suffix.length);
            const candidate = TemplatesManager.getChildTimeline(knownTemplate, derivedChildName);
            if (candidate) {
              timeline = candidate;
              childName = derivedChildName;
              parentTemplate = knownTemplate;
              break;
            }
          }
        }
      }
      if (timeline) {
        for (let i = 0; i < tracks.length; i++) {
          let track = tracks[i];
          if (track.keyFrame == undefined) {
            continue;
          }

          let x = 0;
          let y = 0;
          let rotation = 0;
          let scaleX = 1;
          let scaleY = 1;
          let alpha = 1;
          let pivotX = 0;
          let pivotY = 0;
          let skewX = 0;
          let skewY = 0;
          let skewExplicit = false;
          let prevKeyFrame = timeline.getPrevKeyFrame(track!.currentFrame!);
          if (prevKeyFrame) {
            x = prevKeyFrame.x;
            y = prevKeyFrame.y;
            rotation = prevKeyFrame.rotation;
            scaleX = prevKeyFrame.scaleX;
            scaleY = prevKeyFrame.scaleY;
            alpha = prevKeyFrame.alpha;
            pivotX = prevKeyFrame.pivotX;
            pivotY = prevKeyFrame.pivotY;
            if (prevKeyFrame.hasExplicitSkew) {
              skewX = prevKeyFrame.skewX;
              skewY = prevKeyFrame.skewY;
              skewExplicit = true;
            }
          }

          if (track.x != undefined) {
            x = track.x;
          }
          if (track.y != undefined) {
            y = track.y;
          }
          if (track.rotation != undefined) {
            rotation = track.rotation;
          }
          if (track.scaleX != undefined) {
            scaleX = track.scaleX;
          }
          if (track.scaleY != undefined) {
            scaleY = track.scaleY;
          }
          if (track.alpha != undefined) {
            alpha = track.alpha;
          }
          if (track.pivotX != undefined) {
            pivotX = track.pivotX;
          }
          if (track.pivotY != undefined) {
            pivotY = track.pivotY;
          }
          if (track.skewX != undefined) {
            skewX = track.skewX;
            skewExplicit = true;
          }
          if (track.skewY != undefined) {
            skewY = track.skewY;
            skewExplicit = true;
          }
          // If no explicit skew anywhere (old file saved before skew existed),
          // default to rotation so that pixi_skew.x = rotation - skewX = 0.
          if (!skewExplicit) {
            skewX = rotation;
            skewY = rotation;
          }

          const kf = timeline.setKeyFrame(
            track.currentFrame!,
            x,
            y,
            rotation,
            scaleX,
            scaleY,
            alpha,
            pivotX,
            pivotY,
            track.easing!,
            -1,
            skewX,
            skewY
          );
          kf.hasExplicitSkew = skewExplicit;
          timeline.setEndFrame(track.currentFrame!, track.endFrame!);

          if(track.currentFrame == 0)
          {
            //set the transfom of the asset to match the first frame of the animation
            let parents = TemplatesManager.getAllControllers(parentTemplate);
            if(parents)
            {
              for(let i = 0; i < parents.length; i++)
              {
                let parent = parents[i];
                let child = parent.getView()!.getChildByName(childName) as PIXI.Container;
                if(child)
                {
                  let controller = AssetsMap.get(child) as ContainerController;
                  child!.x = x;
                  child!.y = y;
                  child!.rotation = rotation;
                  child!.scale.x = scaleX;
                  child!.scale.y = scaleY;
                  child!.alpha = alpha;
                  child!.pivot.x = pivotX;
                  child!.pivot.y = pivotY;
                  child!.skew.y = (skewY || 0) - rotation;
                  child!.skew.x = rotation - (skewX || 0);
                  child!.visible = true;
                  child!.updateTransform();
                  controller.setFrameProps();
                }
              }
            }
          }
        }
      }
    }
  }

  static handleParticle(obj: ParticleData, assetsHolder: PIXI.Container) {
    let model = Model.getInstance();
    PIXI.Assets.load(obj.pngPaths!)
      .then((texture: any) => {
        PIXI.Assets.load(obj.jsonPath)
          .then((particleData: any) => {
            // Upgrade legacy-format particle configs (e.g. from the pixijs.io
            // particle-emitter-editor, or older zStudio saves) to the current
            // "behaviors" format expected by ParticleController. Pass a single
            // path (not the array) when there's only one texture, so it upgrades
            // to "textureSingle" rather than "textureRandom".
            const art = obj.pngPaths!.length === 1 ? obj.pngPaths![0] : obj.pngPaths!;
            const emitterConfig = upgradeConfig(particleData, art);
            let particleController: ParticleController = new ParticleController(
              obj,
              obj.pngPaths!.map(path => PIXI.Texture.from(path)),
              emitterConfig
            );
            const view = particleController.getView();
            if (view) {
              this.safeAddChild(assetsHolder, view);
              // Particle loading is async (two sequential PIXI.Assets.load calls), so it
              // reliably outraces the fixed setTimeout(..., 100) that callers of
              // loadHierarchy (e.g. TemplatesManager's paste/drag-in flow) use to re-enable
              // interactivity. Re-apply listeners here, once the particle actually exists
              // in the tree, so it's clickable immediately instead of only after some
              // unrelated interaction happens to trigger applyListenersOnlyToSelection again.
              SelectionManager.applyListenersOnlyToSelection(assetsHolder);
            } else {
              console.error("Particle controller view is null for:", obj.name);
            }
          }
          )
          .catch((err) => {
            console.error("Failed to load particle data:", err);
          });
      });
  }

  static handleSpine(obj: SpineData, assetsHolder: PIXI.Container, templates: Record<string, TemplateData> = {}) {

    LoaderUtils.loadSpine(obj, async (texture: PIXI.Texture, data: SpineData, skeletonData: PIXISpine4.SkeletonData | PIXISpine3.SkeletonData, vernum: number) => {
      console.log(`🔵 Creating Spine: "${obj.name}"`);
      let sp: SpineController = new SpineController(
        texture,
        skeletonData,
        vernum,
        obj.name,
        data
      );
      let view = sp.getView();
      if (view) {
        let index = assetsHolder.children.length - 1; // Get the index one less than the top
        if (index < 0) index = 0; // Ensure index is not negative, for safety
        this.safeAddChild(assetsHolder, view, index);

        // Restore slot attachments that were saved during export
        if (obj.slotAttachments && obj.slotAttachments.length > 0) {
          console.log(`📎 Loading ${obj.slotAttachments.length} slot attachments for Spine "${obj.name}"...`);
          for (const attachment of obj.slotAttachments) {
            const slotContainer = sp.getSlotContainerByName(attachment.slotName);
            if (!slotContainer) {
              console.warn(`Slot container "${attachment.slotName}" not found in spine "${obj.name}"`);
              continue;
            }
            try {
              await this.loadHierarchy(attachment.assetData, templates, slotContainer);
            } catch (error) {
              console.error(`Error loading slot attachment for slot "${attachment.slotName}":`, error);
            }
          }
        }
      }
    }).catch((error: unknown) => {
      console.error(`Failed to load Spine "${obj.name}" from "${obj.spineJson}":`, error);
      LoaderUtils.alertLoadError(`Error loading Spine "${obj.name}": ${LoaderUtils.getErrorMessage(error)}`);
    });
  }

  /**
   * Safely add a child to a container, with null checks
   */
  private static safeAddChild(container: PIXI.Container, child: PIXI.DisplayObject | null | undefined, index: number = -1): void {
    if (!container) {
      console.error("Cannot add child: container is null");
      return;
    }
    if (!child) {
      console.error("Cannot add child: child is null or undefined");
      return;
    }
    try {
      if (index >= 0) {
        container.addChildAt(child, Math.min(index, container.children.length));
      } else {
        container.addChild(child);
      }
    } catch (error) {
      console.error("Error adding child to container:", error);
    }
  }



  static handleSprite(obj: SpriteData, assetsHolder: PIXI.Container) {
    let model = Model.getInstance();
    PIXI.Assets.load(obj.filePath!)
      .then((texture: PIXI.Texture) => {
        if (!model.renderer) {
          throw new Error("Renderer is undefined");
        }
        let sp: SpriteController = new SpriteController(
          texture,
          LoaderUtils.getFileNameFromPath(obj.filePath!),
          obj.filePath!,
          obj.type || "img" // Default to "img" if type is not specified
        );
        let view = sp.getView();
        if (view) {
          let index = assetsHolder.children.length - 1; // Get the index one less than the top
          if (index < 0) index = 0; // Ensure index is not negative, for safety
          this.safeAddChild(assetsHolder, view, index);
          if (obj.x != undefined) {
            view.x = obj.x;
          }
          if (obj.y != undefined) {
            view.y = obj.y;
          }
          if (obj.pivotX != undefined) {
            view.pivot.x = obj.pivotX;
          }
          if (obj.pivotY != undefined) {
            view.pivot.y = obj.pivotY;
          }
          this.applyFilters(obj, view);
        }
      })
      .catch((err) => {
        console.error("Failed to load image:", err);
        let missingImg: PIXI.Graphics = UIUtils.drawX(obj.width, obj.height);
        //missingImg.x = obj.x;
        //missingImg.y = obj.y;
        this.safeAddChild(assetsHolder, missingImg);
      });
  }

  static handleContainer(
    obj: InstanceData,
    templates: Record<string, TemplateData>,
    assetsHolder: PIXI.Container
  ) {
    let model = Model.getInstance();

    if (!model.renderer) {
      throw new Error("Renderer is undefined");
    }
    let templateName = "";
    if (obj.name === "") {
      templateName = "Template" + Model.getLinkageCount();
    } else {
      templateName = obj.name;
      //make first letter uppercase
      templateName = templateName.charAt(0).toUpperCase() + templateName.slice(1);
    }

    let container = new PIXI.Container();
    let view = container;
    if (view) {
      this.safeAddChild(assetsHolder, view);
      var _name = obj.instanceName;

      view.name = _name;
      this.applyFilters(obj, view);
      //view.updateTransform();

      let cc = new ContainerController(obj.instanceName, obj.type as AssetType, templateName, container);
      cc.guide = obj.guide || false;
      cc.editorOnly = obj.editorOnly || false;
      cc.isTemplate = true;
      if (obj.playOnStart !== undefined) {
        cc.setPlayOnStartValue(obj.playOnStart);
      }
      if (obj.looping !== undefined) {
        cc.setLoopingValue(obj.looping);
      }
      cc.setUsedInCode(obj.usedInCode !== undefined ? obj.usedInCode : true);
      cc.setOrientationProps(Orientation.PORTRAIT, obj.portrait);
      cc.setOrientationProps(Orientation.LANDSCAPE, obj.landscape);

      let orientation: Orientation = AssetHolderController.getInstance().getOrientation();
      let orientationProps: OrientationProps | undefined = OrientationUtils.getOrientationProps(cc, orientation);

      //if(!cc.parentIsAnimationItem())
      {
        cc.setTransform(
          MathUtils.fixNumber(orientationProps.x),
          MathUtils.fixNumber(orientationProps.y),
          MathUtils.fixNumber(orientationProps.rotation) || 0,
          MathUtils.fixNumber(orientationProps.scaleX) || 1,
          MathUtils.fixNumber(orientationProps.scaleY) || 1, false, false
        );
        cc.setAlpha(orientationProps.alpha, false, false);
        cc.setPivot(
          new PIXI.Point(MathUtils.fixNumber(orientationProps.pivotX), MathUtils.fixNumber(orientationProps.pivotY)));
        cc.setVisible(orientationProps.visible, false, false);
        // Apply Flash skew: skewY is Flash's X-axis angle (PIXI skew.y = skewY - rotation).
        // Flash skewX is the Y-axis angle (PIXI skew.x = rotation - skewX).
        if (orientationProps.skewY !== undefined) {
          view.skew.y = orientationProps.skewY - (orientationProps.rotation || 0);
        } else {
          view.skew.y = 0;
        }
        if (orientationProps.skewX !== undefined) {
          view.skew.x = (orientationProps.rotation || 0) - orientationProps.skewX;
        } else {
          view.skew.x = 0;
        }
      }
      //at this moment the sybling that is masking may not be created yet. so wait. yes it's a hack for now...
      if(obj.mask)
      {
        setTimeout(()=>{
          if(view.parent)
          {
            let sybling = view.parent.getChildByName(obj.mask!);
            if(sybling)
            {
              view.mask = sybling as PIXI.Container;
            }
          }
          
        },500);
      }

      var childTempObj = templates[obj.name];
      if (childTempObj && childTempObj.children) {
        // Check for circular reference
        if (this.loadingTemplates.has(obj.name)) {
          console.error(`🔴 CIRCULAR REFERENCE DETECTED: Template "${obj.name}" is trying to load itself as a child!`);
          console.error("   This creates infinite recursion and null children.");
          console.error("   Skipping recursive child load to prevent crash.");
          return; // Skip loading children to prevent infinite recursion
        }
        
        // Mark this template as currently loading
        this.loadingTemplates.add(obj.name);
        
        try {
          for (let i = 0; i < childTempObj.children.length; i++) {
            let child = childTempObj.children[i];
            
            // Warn about potential circular references in child data
            if (child.name === obj.name && (child as any).template) {
              console.warn(`⚠️ Template "${obj.name}" contains a child with the same template name.`);
              console.warn(`   Child index: ${i}, Child instanceName: ${(child as any).instanceName || '(unnamed)'}`);
              console.warn(`   This may cause issues. Consider renaming the child or parent template.`);
            }
            
            this.loadHierarchy(child, templates, view);
          }
        } finally {
          // Always remove from loading set when done
          this.loadingTemplates.delete(obj.name);
        }
      }
    }
  }

  static handleNineSlice(obj: NineSliceData, assetsHolder: PIXI.Container) {
    let model = Model.getInstance();
    PIXI.Assets.load(obj.filePath!)
      .then((texture: PIXI.Texture) => {
        if (!model.renderer) {
          throw new Error("Renderer is undefined");
        }
        let sp: SpriteController = new SpriteController(
          texture,
          LoaderUtils.getFileNameFromPath(obj.filePath!),
          obj.filePath!,
          obj.type || "9slice" // Default to "9slice" if type is not specified
        );
        sp.setNineSliceOptions(
          [obj.left,
          obj.top,
          obj.right,
          obj.bottom]
        );
        if (obj.portrait && obj.landscape) {
          sp.setOrientationProps(Orientation.PORTRAIT, obj.portrait);
          sp.setOrientationProps(Orientation.LANDSCAPE, obj.landscape);
        }

        let view = sp.getView();
        if (view) {
          let index = assetsHolder.children.length - 1; // Get the index one less than the top
          if (index < 0) index = 0; // Ensure index is not negative, for safety
          this.safeAddChild(assetsHolder, view, index);
          if (obj.x != undefined) {
            view.x = obj.x;
          }
          if (obj.y != undefined) {
            view.y = obj.y;
          }
          if (obj.pivotX != undefined) {
            view.pivot.x = obj.pivotX;
          }
          if (obj.pivotY != undefined) {
            view.pivot.y = obj.pivotY;
          }
          this.applyFilters(obj, view);
        }
        sp.setTransformByOrientation();
      })
      .catch((err) => {
        console.error("Failed to load image:", err);
        let missingImg: PIXI.Graphics = UIUtils.drawX(obj.width, obj.height);
        //missingImg.x = obj.x;
        //missingImg.y = obj.y;
        this.safeAddChild(assetsHolder, missingImg);
      });
  }

  static async loadHierarchy(obj: BaseAssetData, templates: Record<string, TemplateData>, assetsHolder: PIXI.Container) {
    if (obj.type === "img") {
      this.handleSprite(obj as SpriteData, assetsHolder);
    }
    else if (obj.type === "9slice") {
      this.handleNineSlice(obj as NineSliceData, assetsHolder);
    }
    else if (obj.type === "animatedSprite") {
      await this.handleAnimatedSprite(obj as AnimatedSpriteData, assetsHolder);
    }
    else if (ContainerController.isAssetType(obj.type)) {
      this.handleContainer(obj as InstanceData, templates, assetsHolder);
    } else if (obj.type === "textField" || obj.type === "bitmapText") {
      this.handleText(obj as TextData, assetsHolder);
    }
    else if (obj.type === "bitmapFontLocked") {
      await this.handleBitmapText(obj as BitmapFontLocked, assetsHolder);
    }
    else if (obj.type === "inputField") {
      this.handleInput(obj as TextInputData, assetsHolder);
    }
    else if (obj.type === "spine") {
      this.handleSpine(obj as SpineData, assetsHolder, templates);
    } else if (obj.type === "particle") {
      // Handle particle data
      this.handleParticle(obj as ParticleData, assetsHolder);
    }
  }

  static async handleAnimatedSprite(obj: AnimatedSpriteData, parent: PIXI.Container) {
    const textures: PIXI.Texture[] = [];
    for (const fp of obj.framePaths) {
      try {
        textures.push(await PIXI.Assets.load(fp));
      } catch (err) {
        console.warn("[EditorImport] handleAnimatedSprite: skipping frame", fp, err);
      }
    }

    const asc = new AnimatedSpriteController(
      textures.length > 0 ? textures : [],
      obj.framePaths,
      obj.name
    );
    asc.setFps(obj.fps, false);

    // Old format: loop/playOnStart lived on the animatedSprite child.
    // New format: they live on the wrapper instance (parent ContainerController).
    if (obj.loop !== undefined) {
      asc.setLoop(obj.loop, false);
    } else {
      const parentCtrl = AssetsMap.get(parent);
      if (parentCtrl instanceof ContainerController) {
        asc.setLoop(parentCtrl.getLoopingValue() ?? true, false);
      }
    }
    if (obj.playOnStart !== undefined) {
      asc.setPlayOnStart(obj.playOnStart, false);
    } else {
      const parentCtrl = AssetsMap.get(parent);
      if (parentCtrl instanceof ContainerController) {
        asc.setPlayOnStart(parentCtrl.getPlayOnStartValue() ?? false, false);
      }
    }

    const spriteView = asc.getView();
    if (spriteView) {
      parent.addChildAt(spriteView, 0);
      if (obj.x !== undefined) spriteView.x = obj.x;
      if (obj.y !== undefined) spriteView.y = obj.y;
    }
  }

  static loadCuePoints(loadCuePoints: Record<string, Record<number, string>>) {
    let allControllers: Map<string, ControllerObj> = TemplatesManager.get();
    for (let templateName in loadCuePoints) {
      let controllerObj: ControllerObj | undefined = allControllers.get(templateName);
      if (controllerObj) {
        let cuePoints: Map<number, string> = controllerObj.cuePoints || new Map<number, string>();
        let cuePointsData = loadCuePoints[templateName];
        for (let frame in cuePointsData) {
          let frameNumber = parseInt(frame);
          let cuePoint = cuePointsData[frame];
          if (cuePoint && cuePoint.trim() !== "") {
            cuePoints.set(frameNumber, cuePoint);
          }
        }
        controllerObj.cuePoints = cuePoints;
        allControllers.set(templateName, controllerObj);
      }
    }
  }
  /*
  "text": "Text",
  "name": null,
  "template": true,
  "x": -11.5,
  "y": -7.5,
  "rotation": 0,
  "width": 23,
  "height": 15,
  "alpha": 1,
  "z": 1
  */

  static handleInput(obj: TextInputData, assetsHolder: PIXI.Container) {
    let model = Model.getInstance();
    let textController: TextController = new TextController(obj.text, StyleUtils.inputTextStyle, "inputField");

    let input = textController.getView() as TextInput;
    input.text = obj.text;
    input.name = obj.name;
    input.x = MathUtils.fixNumber(obj.x);
    input.y = MathUtils.fixNumber(obj.y);
    this.applyFilters(obj, input);
    this.safeAddChild(assetsHolder, input);
    textController.setInputObj(obj.props);

    for (let prop in obj.props.input) {
      let v = obj.props.input[prop as keyof typeof obj.props.input];
      if (v !== undefined) {
        input.setInputStyle(prop, v as string);
      }
    }

    input.updateBox(obj.props.box.default, 'DEFAULT');
    input.updateBox(obj.props.box.focused, 'FOCUSED');
    input.updateBox(obj.props.box.disabled, 'DISABLED');
  }

  static async handleBitmapText(obj: BitmapFontLocked, assetsHolder: PIXI.Container) {
    let model = Model.getInstance();
    await LoaderUtils.loadBitmapFont(obj);
    let textController: TextController = new TextController(obj.text, new PIXI.TextStyle({ fontFamily: obj.fontName }), obj.type as TextType);
    let tf: PIXI.BitmapText = textController.getView() as PIXI.BitmapText;
    textController.setBitmapFontData(obj);
    if (obj.xOffsetDelta || obj.yOffsetDelta || obj.xAdvanceDelta || obj.lineHeightDelta) {
      textController.applyBitmapFontMetrics(
        obj.xOffsetDelta ?? 0,
        obj.yOffsetDelta ?? 0,
        obj.xAdvanceDelta ?? 0,
        obj.lineHeightDelta ?? 0
      );
    }

    tf.text = obj.text || "";
    tf.x = MathUtils.fixNumber(obj.x || 0);
    tf.y = MathUtils.fixNumber(obj.y || 0);

    tf.name = obj.name;

    textController.applyFill(false);
    let align = obj.align || "center";
    if (align) {
      textController.setTextAlign(align as TextStyleAlign);
    }
    if (obj.textAnchorX !== undefined && obj.textAnchorY !== undefined) {
      textController.setAnchor(obj.textAnchorX, obj.textAnchorY);
    }
    //tf.width = obj.width;
    //tf.height = obj.height;
    this.safeAddChild(assetsHolder, tf);
  }

  static handleText(obj: TextData, assetsHolder: PIXI.Container) {
    let model = Model.getInstance();

    let textController: TextController = new TextController(obj.text, undefined, obj.type as TextType);
    let tf: PIXI.Text = textController.getView() as PIXI.Text;
    tf.x = MathUtils.fixNumber(obj.x);
    tf.y = MathUtils.fixNumber(obj.y);

    tf.name = obj.name;
    if (obj.size) {
      tf.style.fontSize = obj.size;
    }

    if (obj.fontName) {
      tf.style.fontFamily = obj.fontName;
    }
    if (obj.color || obj.fillType === "solid") {
      textController.setCurrentFillType("solid");
      textController.setSolidColorFill(obj.color as number);
    }
    if (obj.fillType === "gradient" && obj.gradientData) {
      textController.setCurrentFillType("gradient");
      textController.setGradientData(obj.gradientData);
    }

    textController.applyFill(false);

    if (obj.stroke) {
      tf.style.stroke = obj.stroke;
    }
    if (obj.strokeThickness) {
      tf.style.strokeThickness = obj.strokeThickness;
    }
    if (obj.wordWrap) {
      tf.style.wordWrap = obj.wordWrap;
    }
    if (obj.wordWrapWidth) {
      tf.style.wordWrapWidth = obj.wordWrapWidth;
    }
    if (obj.breakWords) {
      tf.style.breakWords = obj.breakWords;
    }
    if (obj.leading) {
      tf.style.leading = obj.leading;
    }
    if (obj.letterSpacing) {
      tf.style.letterSpacing = obj.letterSpacing;
    }
    if (obj.padding) {
      tf.style.padding = obj.padding as number;
    }
    if (obj.fontWeight) {
      tf.style.fontWeight = obj.fontWeight as PIXI.TextStyleFontWeight;
    }

    if (obj.align) {
      textController.setTextAlign(obj.align as TextStyleAlign);
    }

    if (!obj.lineJoin) {
      tf.style.lineJoin = 'round';
    }

    if (obj.lineHeight) {
      tf.style.lineHeight = obj.lineHeight!;
    }

    if (obj.dropShadow) {
      tf.style.dropShadow = obj.dropShadow;
      tf.style.dropShadowAngle = obj.dropShadowAngle!;
      tf.style.dropShadowBlur = obj.dropShadowBlur!;
      tf.style.dropShadowColor = obj.dropShadowColor!;
      tf.style.dropShadowDistance = obj.dropShadowDistance!;
    }

    if (obj.textAnchorX !== undefined && obj.textAnchorY !== undefined) {
      textController.setAnchor(obj.textAnchorX, obj.textAnchorY);
    }

    this.applyFilters(obj, tf);

    //tf.width = obj.width;
    //tf.height = obj.height;
    this.safeAddChild(assetsHolder, tf);
  }

  static applyFilters(obj: any, tf: PIXI.Container) {
    if (obj.filters) {
      for (var k in obj.filters) {
        let filter = obj.filters[k];
        if (filter.type === "dropShadow") {
          let dropShadowFilter = new DropShadowFilter();
          dropShadowFilter.alpha = filter.alpha;
          dropShadowFilter.blur = filter.blur;
          dropShadowFilter.color = filter.color;
          dropShadowFilter.distance = filter.distance;
          dropShadowFilter.resolution = filter.resolution;
          dropShadowFilter.rotation = filter.rotation;
          if (!tf.filters) {
            tf.filters = [];
          }
          tf.filters.push(dropShadowFilter);
        }
      }
    }
  }
}
