import * as PIXI from "pixi.js";
import { TextStyleFontWeight, TextStyleLineJoin } from "pixi.js";
import { BitmapTextGradientData, FillType, TextController, TextType } from "../../../entities/TextController";
import { GlobalEventDispatcher } from "../../../GlobalEventDispatcher";
import { Model } from "../../../Model";
import { ComponentSpacing, ComponentUtils } from "../../../utils/ComponenetUtils";
import { BaseInspector } from "../../BaseInspector";
import { UIUtils } from "../../../utils/UIUtils";
import TextInput from "../../../components/text-input";
import { AssetsMap } from "../../../utils/AssetsMap";
import { DebugUtils } from "../../../../DebugUtils";
import { MouseEvents } from "../../../Events";
import { LoaderUtils } from "../../../utils/LoaderUtils";
import { MessageData } from "../../../../electron/PostMessageTypes";
import { PanelsManager } from "../../../PanelsManager";
import { FileDragManager } from "../../../utils/FileDragManager";
import { DropShadowFilter } from "@pixi/filter-drop-shadow";
import { SelectionManager } from "../../../entities/SelectionManager";
import { DefaultFontStyleUndoData, TextStyleUndoData, UndoManager, UndoTaskType } from "../../../UndoManager";
import { StyleUtils } from "../../../utils/StyleUtils";

export class TextInspectorPanel extends BaseInspector {

  // Override to remove any dynamically created HTML input elements
  removeAllListenersRecursive(container: PIXI.Container): void {
    super.removeAllListenersRecursive(container);
    // Remove any lingering HTML input elements created for file uploads
    const inputs = document.querySelectorAll('input[type="file"]');
    inputs.forEach((input) => {
      if (input.parentNode) {
        input.parentNode.removeChild(input);
      }
    });
  }


  checkRender(txt: PIXI.Container | null, y: number, inputCallback: Function, blurCallback: Function): number {
    y = this.buildUI(
      y,
      txt,
      inputCallback,
      blurCallback
    );
    return y;
  }

  buildUI(
    startY: number,
    target: PIXI.Container | null,
    inputCallback: Function,
    inputBlurCallback: Function
  ): number {
    this.view.y = startY;
    this.startY = startY;
    let y = 0;
    this.target = target;
    this.view.name = "TextInspectorPanel";
    this.removeAllListenersRecursive(this.view);

    if (!target || !TextController.isText(target)) {
      return startY;
    }
    this.view.visible = true;

    let tf = target as PIXI.Text | TextInput | PIXI.BitmapText;
    let model = Model.getInstance();
    let textController = AssetsMap.get(tf) as TextController;

    if (textController.type !== "bitmapFontLocked") {


      ComponentUtils.createDropdown(
        this.view!,
        "Type",
        ["inputField", "textField", "bitmapText"],
        y,
        textController.type,
        (v: string) => {

          textController.setType(v as TextType);
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: textController.getView()!, recordUndo: false }
          );
          this.dispatchEvent("RE_RENDER", textController.getView());

        }
      );
      y += ComponentSpacing.DROPDOWN_SPACE;
    }

    if (textController.type === "textField" || textController.type === "bitmapText")  // If the type is inputField, we can skip the rest of the properties
    {


      let fnc = (file: File) => {
        if (file.type === "application/json" || file.name.endsWith(".json") === true) {
          //DebugUtils.log("Selected file:", file.name);
          LoaderUtils.loadTextJson(file.path, textController as TextController, (style: PIXI.TextStyle) => {
            GlobalEventDispatcher.getInstance().dispatchEvent(
              "TEXT_PROPERTIES_CHANGED",
              { target: tf!, recordUndo: true }
            );
            this.dispatchEvent("RE_RENDER", target);
          });
        }
      };
      let stopBTN = ComponentUtils.createButton("Load font JSON");
      this.view.addChild(stopBTN.view);
      ComponentUtils.attachToolTip(stopBTN.view, "attributesPanel.laodFontJSON");
      stopBTN.view.x = 10;
      stopBTN.view.y = y;
      stopBTN.view.on(MouseEvents.POINTER_DOWN, () => {

        const input = document.createElement("input");
        input.type = "file"; // Set input type to file
        input.accept = "*.json"; // Specify allowed file types, e.g., "image/*", ".txt", etc.
        input.addEventListener("change", (event) => {
          const target1 = event.target as HTMLInputElement;
          if (target1 && target1.files) {
            const file: File = target1.files[0];
            fnc(file);
          }
        });

        input.click();

      });
      FileDragManager.getInstance().addTarget(stopBTN.view, (files: FileList) => {
        const file = files[0];
        if (file) {
          fnc(file);
        }
      });
      y += ComponentSpacing.BUTTON_SPACE;
      let repoExample = ComponentUtils.createLabel(
        this.view,
        "external text editor",
        y, true, 14
      );
      repoExample.interactive = true;
      repoExample.cursor = 'pointer';
      repoExample.on('pointerdown', () => {
        const dataToSend: MessageData = { message: "open_site", payload: 'https://text-style.pixijs.io/#' };
        model.electron.fromBrowser(dataToSend);
      });
      y += ComponentSpacing.LABEL_SPACE;
      y = this.renderTextSection(y, this.view, tf!, inputCallback, inputBlurCallback);
      y = this.renderFontsSection(y, this.view, tf! as PIXI.Text, inputCallback, inputBlurCallback);
      y = this.renderAnchorSection(y, this.view, tf! as PIXI.Text, inputCallback, inputBlurCallback);
      y = this.renderColorSection(y, this.view, tf! as PIXI.Text, inputCallback, inputBlurCallback);
      
      y = this.renderSpacingSection(y, this.view, tf! as PIXI.Text, inputCallback, inputBlurCallback);
      y = this.wordWrapSection(y, this.view, tf! as PIXI.Text, inputCallback, inputBlurCallback);
      y = this.renderStrokeSection(y, this.view, tf! as PIXI.Text, inputCallback, inputBlurCallback);
      y = this.renderDropShadowSection(y, this.view, tf! as PIXI.Text, inputCallback, inputBlurCallback);

      
    }
    else if (textController.type === "bitmapFontLocked") {
      y += ComponentSpacing.LABEL_SPACE;
      y = this.renderTextSection(y, this.view, tf!, inputCallback, inputBlurCallback);
      y = this.renderBitmpTextAlignmentSection(y, this.view, tf! as PIXI.BitmapText, inputCallback, inputBlurCallback);
      y = this.renderAnchorSection(y, this.view, tf! as PIXI.Text, inputCallback, inputBlurCallback);
      y = this.renderBitmapFontMetricsSection(y, this.view, tf! as PIXI.BitmapText, textController, inputCallback, inputBlurCallback);
    }
    else {
      let tf = target as TextInput;
      /*
        {
        input: {
          fontFamily: 'Arial',
          fontSize: '14px',
          padding: '1px',
          width: '200px',
          color: '#26272E'
        },
        box: {
          default: { fill: 0xE8E9F3, rounded: 2, stroke: { color: 0xCBCEE0, width: 1 } },
          focused: { fill: 0xE1E3EE, rounded: 2, stroke: { color: 0xABAFC6, width: 1 } },
          disabled: { fill: 0xDBDBDB, rounded: 2 }
        }
      }
      */
      y = this.renderBoxWidthSection(y, this.view, tf!, inputCallback, inputBlurCallback);
      y = this.renderInputFontsSection(y, this.view, tf!, inputCallback, inputBlurCallback);
      y = this.renderInputAlignmentSection(y, this.view, tf!, inputCallback, inputBlurCallback);
      y = this.renderBoxSection(y, this.view, tf!, inputCallback, inputBlurCallback);
    }

    return y + startY;

  }

  renderBoxWidthSection(y: number, container: PIXI.Container, tf: TextInput, inputCallback: Function,
    inputBlurCallback: Function): number {

    let model = Model.getInstance();
    let textController = AssetsMap.get(tf) as TextController;
    let inputObj = textController.getInputObj();
    let w = parseInt(inputObj!.input.width, 10);

    // Box Width Section
    ComponentUtils.createLabel(container, "Box Width Section", y, true);
    y += ComponentSpacing.LABEL_SPACE;
    let boxWidthCB = (v: string) => {
      let width = parseInt(v, 10);
      if (!isNaN(width)) {
        inputObj!.input.width = width + "px";
        tf.setInputStyle("width", width + "px");
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    }

    ComponentUtils.createInputField(
      container,
      "Box Width",
      y,
      String(w),
      () => {
        inputCallback();
      },
      (v: string) => {
        boxWidthCB(v);
      },
      (v: string) => {
        boxWidthCB(v);
        inputBlurCallback();
      },
      (delta: number) => {
        w += delta;
        if (w < 1) w = 1;
        inputObj!.input.width = w + "px";
        tf.setInputStyle("width", w + "px");
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }, true
    );
    y += ComponentSpacing.INPUT_SPACE;

    return y;
  }

  renderBoxSection(y: number, container: PIXI.Container, tf: TextInput, inputCallback: Function,
    inputBlurCallback: Function): number {
    // Box Section
    ComponentUtils.createLabel(container, "Box Section", y, true);
    y += ComponentSpacing.LABEL_SPACE;

    ComponentUtils.createDropdown(
      this.view!,
      "State",
      ['DEFAULT', 'FOCUSED', 'DISABLED'],
      y,
      tf.getState(),
      (v: string) => {

        tf.setState(v);
        this.dispatchEvent("RE_RENDER", tf);

      }
    );
    y += ComponentSpacing.DROPDOWN_SPACE;
    let model = Model.getInstance();
    let textController = AssetsMap.get(tf) as TextController;
    let inputObj = textController.getInputObj();
    let box = inputObj!.box;

    if (tf.getState() === 'DEFAULT') {

      ComponentUtils.createColorPicker(
        container,
        "Default Fill",
        y,
        box.default.fill as number,
        (v: number) => {
          box.default.fill = v;
          tf.updateBox(box.default, 'DEFAULT');
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: tf!, recordUndo: false }
          );
        }
      );
      y += ComponentSpacing.COLOR_PICKER_SPACE;
      let boxRoundedCB = (v: string) => {
        box.default.rounded = parseFloat(v);
        tf.updateBox(box.default, 'DEFAULT');
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
      ComponentUtils.createInputField(
        container,
        "Rounded",
        y,
        String(box.default.rounded ?? 0),
        () => {
          inputCallback();
        },
        (v: string) => {
          boxRoundedCB(v);
        },
        (v: string) => {
          boxRoundedCB(v);
          inputBlurCallback();
        }
        , (delta: number) => {
          box.default.rounded = box.default.rounded! + delta;
          if (box.default.rounded! < 0) box.default.rounded = 0;
          tf.updateBox(box.default, 'DEFAULT');
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: tf!, recordUndo: false }
          );
        }, true
      );
      y += ComponentSpacing.INPUT_SPACE;
      // Stroke Section
      ComponentUtils.createLabel(container, "Stroke Section", y, true);
      y += ComponentSpacing.LABEL_SPACE;
      ComponentUtils.createColorPicker(
        container,
        "Default Stroke Color",
        y,
        box.default.stroke?.color as number,
        (v: number) => {
          box.default.stroke = { color: v, width: box.default.stroke?.width || 1 };
          tf.updateBox(box.default, 'DEFAULT');
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: tf!, recordUndo: false }
          );
        }
      );
      y += ComponentSpacing.COLOR_PICKER_SPACE;
      let defaultStrokeWidthCB = (v: string) => {
        box.default.stroke = { color: box.default.stroke?.color || StyleUtils.Black, width: parseFloat(v) };
        tf.updateBox(box.default, 'DEFAULT');
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
      ComponentUtils.createInputField(
        container,
        "Default Stroke Width",
        y,
        String(box.default.stroke?.width ?? 1),
        () => {
          inputCallback();
        },
        (v: string) => {
          defaultStrokeWidthCB(v);
        },
        (v: string) => {
          defaultStrokeWidthCB(v);
          inputBlurCallback();
        },
        (delta: number) => {
          box.default.stroke = { color: box.default.stroke?.color || StyleUtils.Black, width: box.default.stroke?.width! + delta };
          tf.updateBox(box.default, 'DEFAULT');
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: tf!, recordUndo: false }
          );
        }, true
      );
      y += ComponentSpacing.INPUT_SPACE;
    }
    if (tf.getState() === 'FOCUSED') {
      ComponentUtils.createColorPicker(
        container,
        "Focused Fill",
        y,
        box.focused.fill as number,
        (v: number) => {
          box.focused.fill = v;
          tf.updateBox(box.focused, 'FOCUSED');
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: tf!, recordUndo: false }
          );
        }
      );
      y += ComponentSpacing.COLOR_PICKER_SPACE;

      let boxRoundedCB = (v: string) => {
        box.focused.rounded = parseFloat(v);
        tf.updateBox(box.focused, 'FOCUSED');
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }

      ComponentUtils.createInputField(
        container,
        "Rounded",
        y,
        String(box.focused.rounded ?? 0),
        () => {
          inputCallback();
        },
        (v: string) => {
          boxRoundedCB(v);
        },
        (v: string) => {
          boxRoundedCB(v);
          inputBlurCallback();
        }
        , (delta: number) => {
          box.focused.rounded = box.focused.rounded! + delta;
          if (box.focused.rounded! < 0) box.focused.rounded = 0;
          tf.updateBox(box.focused, 'FOCUSED');
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: tf!, recordUndo: false }
          );
        }, true
      );
      y += ComponentSpacing.INPUT_SPACE;

      ComponentUtils.createColorPicker(
        container,
        "Focused Stroke Color",
        y,
        box.focused.stroke?.color as number,
        (v: number) => {
          box.focused.stroke = { color: v, width: box.focused.stroke?.width || 1 };
          tf.updateBox(box.focused, 'FOCUSED');
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: tf!, recordUndo: false }
          );
        }
      );

      y += ComponentSpacing.COLOR_PICKER_SPACE;

      let focusedStrokeWidthCB = (v: string) => {
        box.focused.stroke = { color: box.focused.stroke?.color || StyleUtils.Black, width: parseFloat(v) };
        tf.updateBox(box.focused, 'FOCUSED');
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
      ComponentUtils.createInputField(
        container,
        "Focused Stroke Width",
        y,
        String(box.focused.stroke?.width ?? 1),
        () => {
          inputCallback();
        },
        (v: string) => {
          focusedStrokeWidthCB(v);
        },
        (v: string) => {
          focusedStrokeWidthCB(v);
          inputBlurCallback();
        },
        (delta: number) => {
          box.focused.stroke = { color: box.focused.stroke?.color || StyleUtils.Black, width: box.focused.stroke?.width! + delta };
          tf.updateBox(box.focused, 'FOCUSED');
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: tf!, recordUndo: false }
          );
        }, true
      );

      y += ComponentSpacing.INPUT_SPACE;
    }
    if (tf.getState() === 'DISABLED') {
      ComponentUtils.createColorPicker(
        container,
        "Disabled Fill",
        y,
        box.disabled.fill as number,
        (v: number) => {
          box.disabled.fill = v;
          tf.updateBox(box.disabled, 'DISABLED');
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: tf!, recordUndo: false }
          );
        }
      );
      y += ComponentSpacing.COLOR_PICKER_SPACE;

      let boxRoundedCB = (v: string) => {
        box.disabled.rounded = parseFloat(v);
        tf.updateBox(box.disabled, 'DISABLED');
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }

      ComponentUtils.createInputField(
        container,
        "Rounded",
        y,
        String(box.disabled.rounded ?? 0),
        () => {
          inputCallback();
        },
        (v: string) => {
          boxRoundedCB(v);
        },
        (v: string) => {
          boxRoundedCB(v);
          inputBlurCallback();
        }
        , (delta: number) => {
          box.disabled.rounded = box.disabled.rounded! + delta;
          if (box.disabled.rounded! < 0) box.disabled.rounded = 0;
          tf.updateBox(box.disabled, 'DISABLED');
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: tf!, recordUndo: false }
          );
        }, true
      );
      y += ComponentSpacing.INPUT_SPACE;

      ComponentUtils.createColorPicker(
        container,
        "Disabled Stroke Color",
        y,
        box.disabled.stroke?.color as number,
        (v: number) => {
          box.disabled.stroke = { color: v, width: box.disabled.stroke?.width || 1 };
          tf.updateBox(box.disabled, 'DISABLED');
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: tf!, recordUndo: false }
          );
        }
      );
      y += ComponentSpacing.COLOR_PICKER_SPACE;
      let disabledStrokeWidthCB = (v: string) => {
        box.disabled.stroke = { color: box.disabled.stroke?.color || StyleUtils.Black, width: parseFloat(v) };
        tf.updateBox(box.disabled, 'DISABLED');
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
      ComponentUtils.createInputField(
        container,
        "Disabled Stroke Width",
        y,
        String(box.disabled.stroke?.width ?? 1),
        () => {
          inputCallback();
        },
        (v: string) => {
          disabledStrokeWidthCB(v);
        },
        (v: string) => {
          disabledStrokeWidthCB(v);
          inputBlurCallback();
        },
        (delta: number) => {
          box.disabled.stroke = { color: box.disabled.stroke?.color || StyleUtils.Black, width: box.disabled.stroke?.width! + delta };
          tf.updateBox(box.disabled, 'DISABLED');
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: tf!, recordUndo: false }
          );
        }, true
      );
      y += ComponentSpacing.INPUT_SPACE;
    }

    /*
    ComponentUtils.createSlider(
      container,
      "Disabled Stroke Width",
      0,
      10,
      box.disabled.stroke?.width || 1,
      y,
      false,
      () => { },
      (v: number) => {
        box.disabled.stroke = { color: box.disabled.stroke?.color || 0x000000, width: v };
        tf.updateBox(box.disabled, 'DISABLED');
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    );
    */


    return y;
  }

  renderColorSection(y: number, container: PIXI.Container<PIXI.DisplayObject>, tf: PIXI.Text, inputCallback: Function, inputBlurCallback: Function): number {
    // Color Section
    if (!tf) {
      return y;
    }
    ComponentUtils.createSectionToggle(
      container,
      "Color Section:",
      y,
      Model.PANEL_SECTIONS.textColor,
      (v: boolean) => {

        Model.PANEL_SECTIONS.textColor = v;
        this.dispatchEvent("RE_RENDER", tf);

      }
    );

    y += ComponentSpacing.SECTION_SPACE;
    if (!Model.PANEL_SECTIONS.textColor) {
      return y;
    }
    let textController = AssetsMap.get(tf) as TextController;
    if (!textController) {
      return y;
    }
    ComponentUtils.createDropdown(
      container,
      "Fill Type",
      textController.fillTypes,
      y,
      textController.getCurrentFillType(),
      (value: FillType) => {
        //DebugUtils.log("Selected value: ", value);
        textController.setCurrentFillType(value);
        textController.applyFill();
        this.dispatchEvent("RE_RENDER", tf);
      }
    );
    y += ComponentSpacing.DROPDOWN_SPACE;

    if (textController.getCurrentFillType() === "gradient") {
      let gradientData = textController.getGradientData();
      DebugUtils.log("Gradient Data at creation:", gradientData);
      if (gradientData) {
        ComponentUtils.createGradientSlider(
          container,
          "Gradient Fill",
          0,
          1,
          gradientData?.getPercentage(0)!,
          gradientData?.getPercentage(1)!,
          gradientData?.getColor(0)!,
          gradientData?.getColor(1)!,
          y,
          false,
          (per1: number, per2: number) => {
            gradientData!.setPercentage(0, per1);
            gradientData!.setPercentage(1, per2);
            DebugUtils.log("Changed percentages:", per1, per2);
            textController.applyFill();
            GlobalEventDispatcher.getInstance().dispatchEvent(
              "TEXT_PROPERTIES_CHANGED",
              { target: tf!, recordUndo: false }
            );

          },
          (color: number) => {
            gradientData!.setColor(0, color);
            textController.applyFill();
            GlobalEventDispatcher.getInstance().dispatchEvent(
              "TEXT_PROPERTIES_CHANGED",
              { target: tf!, recordUndo: false }
            );
          },
          (color: number) => {
            gradientData!.setColor(1, color);
            textController.applyFill();
            GlobalEventDispatcher.getInstance().dispatchEvent(
              "TEXT_PROPERTIES_CHANGED",
              { target: tf!, recordUndo: false }
            );
          }
        );
      }
      y += ComponentSpacing.SLIDER_SPACE;
    }
    else {
      ComponentUtils.createColorPicker(
        container,
        "Color",
        y,
        tf!.style.fill as number,
        (v: number) => {
          textController.setSolidColorFill(v);
          textController.applyFill();

          //DebugUtils.log("Selected value: ", v);
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: tf!, recordUndo: false }
          );
        }
      );

      y += ComponentSpacing.COLOR_PICKER_SPACE;
    }







    return y;
  }

  renderInputAlignmentSection(y: number, container: PIXI.Container<PIXI.DisplayObject>, tf: TextInput, inputCallback: Function, inputBlurCallback: Function): number {

    // Alignment Section
    ComponentUtils.createLabel(container, "Alignment Section", y, true);
    y += ComponentSpacing.LABEL_SPACE;
    let textAlign = tf.getInputStyle("textAlign");
    ComponentUtils.createDropdown(
      container,
      "Align",
      ["left", "center", "right"],
      y,
      textAlign.toLowerCase(),
      (v: string) => {
        let controller = AssetsMap.get(tf) as TextController;
        if (controller) {
          controller.setTextAlign(v as PIXI.TextStyleAlign);
        }

        //DebugUtils.log("Selected value: ", v);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
        inputBlurCallback();
      }
    );
    y += ComponentSpacing.DROPDOWN_SPACE;
    return y;
  }

  renderInputFontsSection(y: number, container: PIXI.Container, tf: TextInput, inputCallback: Function,
    inputBlurCallback: Function): number {
    // Font Section
    let model = Model.getInstance();
    let textController = AssetsMap.get(tf) as TextController;
    let inputObj = textController.getInputObj();
    let inpurtFontCB = (val: string) => {
      tf!.text = val;
      tf!.updateTransform();
      textController.updateHitArea(tf);
      GlobalEventDispatcher.getInstance().dispatchEvent(
        "TEXT_PROPERTIES_CHANGED",
        { target: tf!, recordUndo: false }
      );
    }
    ComponentUtils.createInputField(
      container,
      "text:",
      y,
      tf!.text,
      () => {
        inputCallback();
      },
      (val: string) => {
        inpurtFontCB(val);
      },
      (val: string) => {
        inpurtFontCB(val);
        inputBlurCallback();
      }

    );

    y += ComponentSpacing.INPUT_SPACE;


    ComponentUtils.createLabel(container, "Font Section", y, true);

    y += ComponentSpacing.LABEL_SPACE;
    ComponentUtils.createColorPicker(
      container,
      "Color",
      y,
      inputObj!.input.color as number,
      (v: number) => {
        inputObj!.input.color = v;
        DebugUtils.log("Color changed to: ", v);
        tf.setInputStyle("color", '#' + v.toString(16).padStart(6, '0'));
        //DebugUtils.log("Selected value: ", v);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    );

    y += ComponentSpacing.COLOR_PICKER_SPACE;
    let _originalInputFontFamily: string | null = null;
    ComponentUtils.createDropdown(
      container,
      "Font",
      model.systemFonts,
      y,
      inputObj!.input.fontFamily,
      (value: string) => {
        //DebugUtils.log("Selected value: ", value);
        inputObj!.input.fontFamily = value;
        tf.setInputStyle("fontFamily", value);
        _originalInputFontFamily = null;
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      },
      {
        customList: true,
        isFont: true,
        previewCallback: (value: string) => {
          if (_originalInputFontFamily === null) {
            _originalInputFontFamily = inputObj!.input.fontFamily;
          }
          tf.setInputStyle("fontFamily", value);
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: tf!, recordUndo: false }
          );
        },
        cancelCallback: () => {
          if (_originalInputFontFamily !== null) {
            tf.setInputStyle("fontFamily", _originalInputFontFamily);
            inputObj!.input.fontFamily = _originalInputFontFamily;
            _originalInputFontFamily = null;
            GlobalEventDispatcher.getInstance().dispatchEvent(
              "TEXT_PROPERTIES_CHANGED",
              { target: tf!, recordUndo: false }
            );
          }
        }
      }
    );
    y += ComponentSpacing.DROPDOWN_SPACE;

    let fontSize = parseInt(inputObj!.input.fontSize, 10);
    let fontSizeCB = (val: string) => {
      let size = parseInt(val, 10);
      if (!isNaN(size)) {
        inputObj!.input.fontSize = size + "px";
        fontSize = size;
        let model = Model.getInstance();
        let textController = AssetsMap.get(tf) as TextController;
        textController.updateHitArea(tf);
        tf.setInputStyle("fontSize", size + "px");
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    }

    ComponentUtils.createInputField(
      this.view!,
      "Size:",
      y,
      String(fontSize),
      () => {
        inputCallback();
      },
      (val: string) => {
        fontSizeCB(val);
      },
      (val: string) => {
        fontSizeCB(val);
        inputBlurCallback();
      },
      (delta: number) => {
        fontSize += delta;
        if (fontSize < 1) fontSize = 1;
        inputObj!.input.fontSize = fontSize + "px";
        let model = Model.getInstance();
        let textController = AssetsMap.get(tf) as TextController;
        textController.updateHitArea(tf);
        tf.setInputStyle("fontSize", fontSize + "px");
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }, true);


    y += ComponentSpacing.INPUT_SPACE;

    ComponentUtils.createDropdown(
      container,
      "Weight",
      ["Normal", "Bold", "Bolder"],
      y,
      inputObj!.input.fontWeight ?? "Normal",
      (v: string) => {
        inputObj!.input.fontWeight = v;
        tf.setInputStyle("fontWeight", v);
        //DebugUtils.log("Selected value: ", v);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    );
    y += ComponentSpacing.DROPDOWN_SPACE;
    return y;
  }





  renderStrokeSection(y: number, container: PIXI.Container<PIXI.DisplayObject>, tf: PIXI.Text, inputCallback: Function, inputBlurCallback: Function): number {
    // Stroke Section
    ComponentUtils.createSectionToggle(
      container,
      "Stroke Section:",
      y,
      Model.PANEL_SECTIONS.strokeSection,
      (v: boolean) => {

        Model.PANEL_SECTIONS.strokeSection = v;
        this.dispatchEvent("RE_RENDER", tf);

      }
    );

    y += ComponentSpacing.SECTION_SPACE;
    if (!Model.PANEL_SECTIONS.strokeSection) {
      return y;
    }
    ComponentUtils.createColorPicker(
      container,
      "Stroke Color",
      y,
      tf!.style.stroke as number,
      (v: number) => {
        tf!.style.stroke = v;
        //DebugUtils.log("Selected value: ", v);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    );

    y += ComponentSpacing.COLOR_PICKER_SPACE;
    let strokeThicknessCB = (val: string) => {
      let size = parseInt(val, 10);
      if (!isNaN(size)) {
        tf!.style.strokeThickness = size;
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    }

    ComponentUtils.createInputField(
      container,
      "Stroke Thickness",
      y,
      String(tf!.style.strokeThickness ?? 1),
      () => {
        inputCallback();
      },
      (val: string) => {
        strokeThicknessCB(val);
      },
      (val: string) => {
        strokeThicknessCB(val);
        inputBlurCallback();
      },
      (delta: number) => {
        let size = tf!.style.strokeThickness ?? 1;
        size += delta;
        if (size < 0) size = 0;
        tf!.style.strokeThickness = size;
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }, true
    );

    y += ComponentSpacing.INPUT_SPACE;

    ComponentUtils.createDropdown(
      container,
      "Line Join",
      ["miter", "round", "bevel"],
      y,
      tf!.style.lineJoin,
      (v: string) => {
        tf!.style.lineJoin = v as TextStyleLineJoin;
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    );
    y += ComponentSpacing.DROPDOWN_SPACE;

    return y;
  }

  wordWrapSection(y: number, container: PIXI.Container<PIXI.DisplayObject>, tf: PIXI.Text, inputCallback: Function, inputBlurCallback: Function): number {

    // Word Wrap Section
    ComponentUtils.createSectionToggle(
      container,
      "Word Wrap Section:",
      y,
      Model.PANEL_SECTIONS.wordWrap,
      (v: boolean) => {

        Model.PANEL_SECTIONS.wordWrap = v;
        this.dispatchEvent("RE_RENDER", tf);

      }
    );

    y += ComponentSpacing.SECTION_SPACE;
    if (!Model.PANEL_SECTIONS.wordWrap) {
      return y;
    }
    let showeWordWrap: boolean = tf!.style.wordWrap === true;
    ComponentUtils.createToggle(
      container,
      "Word Wrap",
      y,
      showeWordWrap,
      (v: boolean) => {
        tf!.style.wordWrap = v;
        showeWordWrap = v;
        this.dispatchEvent("RE_RENDER", tf);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
        //DebugUtils.log("Selected value: ", v);
      }

    );
    y += ComponentSpacing.TOGGLE_SPACE;
    if (showeWordWrap) {
      let wordWrapWidthCB = (val: string) => {
        let size = parseInt(val, 10);
        if (!isNaN(size)) {
          tf!.style.wordWrapWidth = size;
          let model = Model.getInstance();
          let textController = AssetsMap.get(tf) as TextController;
          textController.updateHitArea(tf);
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: tf!, recordUndo: false }
          );
        }
      }
      ComponentUtils.createInputField(
        container,
        "Word Wrap Width:",
        y,
        String(tf!.style.wordWrapWidth),
        () => {
          inputCallback();
        },
        (val: string) => {
          wordWrapWidthCB(val);
        },
        (val: string) => {
          wordWrapWidthCB(val);
          inputBlurCallback();
        }
        , (delta: number) => {
          let size = tf!.style.wordWrapWidth;
          size += delta;
          if (size < 1) size = 1;
          tf!.style.wordWrapWidth = size;
          let model = Model.getInstance();
          let textController = AssetsMap.get(tf) as TextController;
          textController.updateHitArea(tf);
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: tf!, recordUndo: false }
          );
        }, true
      );
      y += ComponentSpacing.INPUT_SPACE;

      ComponentUtils.createToggle(
        container,
        "Word Breaks",
        y,
        tf!.style.breakWords,
        (v: boolean) => {
          tf!.style.breakWords = v;
          let model = Model.getInstance();
          let textController = AssetsMap.get(tf) as TextController;
          textController.updateHitArea(tf);
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: tf!, recordUndo: false }
          );
          //DebugUtils.log("Selected value: ", v)
        }
      );
      y += ComponentSpacing.TOGGLE_SPACE;
    }
    return y;
  }

  renderSpacingSection(y: number, container: PIXI.Container<PIXI.DisplayObject>, tf: PIXI.Text, inputCallback: Function, inputBlurCallback: Function): number {


    // Spacing Section
    ComponentUtils.createSectionToggle(
      container,
      "Spacing Section:",
      y,
      Model.PANEL_SECTIONS.textSpacing,
      (v: boolean) => {

        Model.PANEL_SECTIONS.textSpacing = v;
        this.dispatchEvent("RE_RENDER", tf);

      }
    );

    y += ComponentSpacing.SECTION_SPACE;
    if (!Model.PANEL_SECTIONS.textSpacing) {
      return y;
    }
    let leadingCB = (val: string) => {
      let size = parseInt(val, 10);
      if (!isNaN(size)) {
        tf!.style.leading = size;
        let model = Model.getInstance();
        let textController = AssetsMap.get(tf) as TextController;
        textController.updateHitArea(tf);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    }

    ComponentUtils.createInputField(
      container,
      "Leading",
      y,
      String(tf!.style.leading),
      () => {
        inputCallback();
      },
      (val: string) => {
        leadingCB(val);
      },
      (val: string) => {
        leadingCB(val);
        inputBlurCallback();
      },
      (delta: number) => {
        let size = tf!.style.leading;
        size += delta;
        if (size < 1) size = 1;
        tf!.style.leading = size;
        let model = Model.getInstance();
        let textController = AssetsMap.get(tf) as TextController;
        textController.updateHitArea(tf);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }, true
    );

    y += ComponentSpacing.INPUT_SPACE;
    let letterSpacingCB = (val: string) => {
      let size = parseInt(val, 10);
      if (!isNaN(size)) {
        tf!.style.letterSpacing = size;
        let model = Model.getInstance();
        let textController = AssetsMap.get(tf) as TextController;
        textController.updateHitArea(tf);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    }
    ComponentUtils.createInputField(
      container,
      "Letter Spacing",
      y,
      String(tf!.style.letterSpacing),
      () => {
        inputCallback();
      },
      (val: string) => {
        letterSpacingCB(val);
      },
      (val: string) => {
        letterSpacingCB(val);
        inputBlurCallback();
      },
      (delta: number) => {
        let size = tf!.style.letterSpacing;
        size += delta;
        if (size < 0) size = 0;
        tf!.style.letterSpacing = size;
        let model = Model.getInstance();
        let textController = AssetsMap.get(tf) as TextController;
        textController.updateHitArea(tf);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }, true
    );
    y += ComponentSpacing.INPUT_SPACE;
    let paddingCB = (val: string) => {
      let size = parseInt(val, 10);
      if (!isNaN(size)) {
        tf!.style.padding = size;
        let model = Model.getInstance();
        let textController = AssetsMap.get(tf) as TextController;
        textController.updateHitArea(tf);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    }
    ComponentUtils.createInputField(
      container,
      "Padding",
      y,
      String(tf!.style.padding),
      () => {
        inputCallback();
      },
      (val: string) => {
        paddingCB(val);
      },
      (val: string) => {
        paddingCB(val);
        inputBlurCallback();
      },

      (delta: number) => {
        let size = tf!.style.padding;
        size += delta;
        if (size < 0) size = 0;
        tf!.style.padding = size;
        let model = Model.getInstance();
        let textController = AssetsMap.get(tf) as TextController;
        textController.updateHitArea(tf);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }, true
    );

    y += ComponentSpacing.INPUT_SPACE;
    let lineHeightCB = (val: string) => {
      let size = parseInt(val, 10);
      if (!isNaN(size)) {
        tf!.style.lineHeight = size;
        let model = Model.getInstance();
        let textController = AssetsMap.get(tf) as TextController;
        textController.updateHitArea(tf);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    }

    //lineHeight
    ComponentUtils.createInputField(
      container,
      "Line Height",
      y,
      String(tf!.style.lineHeight),
      () => {
        inputCallback();
      },
      (val: string) => {
        lineHeightCB(val);
      },
      (val: string) => {
        lineHeightCB(val);
        inputBlurCallback();
      },
      (delta: number) => {
        let size = tf!.style.lineHeight;
        size += delta;
        if (size < 1) size = 1;
        tf!.style.lineHeight = size;
        let model = Model.getInstance();
        let textController = AssetsMap.get(tf) as TextController;
        textController.updateHitArea(tf);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }, true
    );

    y += ComponentSpacing.INPUT_SPACE;


    return y;
  }


  renderBitmpTextAlignmentSection(y: number, container: PIXI.Container<PIXI.DisplayObject>, tf: PIXI.BitmapText, inputCallback: Function, inputBlurCallback: Function): number {

    // Alignment Section
    ComponentUtils.createLabel(container, "Alignment Section", y, true);
    y += ComponentSpacing.LABEL_SPACE;
    ComponentUtils.createDropdown(
      container,
      "Align",
      ["left", "center", "right"],
      y,
      (tf!.align as string).toLowerCase(),
      (v: string) => {
        let controller = AssetsMap.get(tf) as TextController;
        if (controller) {
          controller.setTextAlign(v as PIXI.TextStyleAlign);
        }

        //DebugUtils.log("Selected value: ", v);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    );
    y += ComponentSpacing.DROPDOWN_SPACE;
    return y;
  }

  renderBitmapFontMetricsSection(
    y: number,
    container: PIXI.Container,
    tf: PIXI.BitmapText,
    textController: TextController,
    inputCallback: Function,
    inputBlurCallback: Function
  ): number {
    ComponentUtils.createLabel(container, "Font Metrics", y, true);
    y += ComponentSpacing.LABEL_SPACE;

    const bfd = (textController as any).bitmapFontData;
    const xOffsetDelta   = bfd?.xOffsetDelta   ?? 0;
    const yOffsetDelta   = bfd?.yOffsetDelta   ?? 0;
    const xAdvanceDelta  = bfd?.xAdvanceDelta  ?? 0;
    const lineHeightDelta = bfd?.lineHeightDelta ?? 0;

    const apply = (xO: number, yO: number, xA: number, lH: number) => {
      textController.applyBitmapFontMetrics(xO, yO, xA, lH);
      GlobalEventDispatcher.getInstance().dispatchEvent("TEXT_PROPERTIES_CHANGED", { target: tf, recordUndo: false });
    };

    const getCurrent = () => {
      const d = (textController as any).bitmapFontData;
      return {
        xO: d?.xOffsetDelta   ?? 0,
        yO: d?.yOffsetDelta   ?? 0,
        xA: d?.xAdvanceDelta  ?? 0,
        lH: d?.lineHeightDelta ?? 0,
      };
    };

    // endCallback receives a raw 0-1 handle position from MySlider, not the actual value.
    // We must convert: actual = round(t * (max - min) + min).
    const toActual = (t: number, min: number, max: number) => Math.round(t * (max - min) + min);

    ComponentUtils.createSlider(container, "X Offset:", -50, 50, xOffsetDelta, y, true,
      () => { inputCallback(); },
      (v: number) => { const c = getCurrent(); apply(v, c.yO, c.xA, c.lH); },
      (t: number) => { const v = toActual(t, -50, 50);  const c = getCurrent(); apply(v, c.yO, c.xA, c.lH); inputBlurCallback(); },
      100, true, inputCallback, inputBlurCallback
    );
    y += ComponentSpacing.SLIDER_SPACE;

    ComponentUtils.createSlider(container, "Y Offset:", -50, 50, yOffsetDelta, y, true,
      () => { inputCallback(); },
      (v: number) => { const c = getCurrent(); apply(c.xO, v, c.xA, c.lH); },
      (t: number) => { const v = toActual(t, -50, 50);  const c = getCurrent(); apply(c.xO, v, c.xA, c.lH); inputBlurCallback(); },
      100, true, inputCallback, inputBlurCallback
    );
    y += ComponentSpacing.SLIDER_SPACE;

    ComponentUtils.createSlider(container, "Letter Spacing:", -50, 100, xAdvanceDelta, y, true,
      () => { inputCallback(); },
      (v: number) => { const c = getCurrent(); apply(c.xO, c.yO, v, c.lH); },
      (t: number) => { const v = toActual(t, -50, 100); const c = getCurrent(); apply(c.xO, c.yO, v, c.lH); inputBlurCallback(); },
      100, true, inputCallback, inputBlurCallback
    );
    y += ComponentSpacing.SLIDER_SPACE;

    ComponentUtils.createSlider(container, "Line Height:", -50, 100, lineHeightDelta, y, true,
      () => { inputCallback(); },
      (v: number) => { const c = getCurrent(); apply(c.xO, c.yO, c.xA, v); },
      (t: number) => { const v = toActual(t, -50, 100); const c = getCurrent(); apply(c.xO, c.yO, c.xA, v); inputBlurCallback(); },
      100, true, inputCallback, inputBlurCallback
    );
    y += ComponentSpacing.SLIDER_SPACE;

    return y;
  }


  renderTextSection(y: number, container: PIXI.Container<PIXI.DisplayObject>, tf: PIXI.Text | TextInput | PIXI.BitmapText, inputCallback: Function, inputBlurCallback: Function): number {
    let textCB = (val: string) => {

      let textController = AssetsMap.get(tf) as TextController;
      textController.setText(val);


      tf!.updateTransform();
      GlobalEventDispatcher.getInstance().dispatchEvent(
        "TEXT_PROPERTIES_CHANGED",
        { target: tf!, recordUndo: false }
      );
    }
    ComponentUtils.createInputField(
      container,
      "Text:",
      y,
      tf!.text,
      () => {

        inputCallback();
      },
      (val: string) => {
        textCB(val);
      },
      (val: string) => {
        textCB(val);
        inputBlurCallback();
      }, null
      , false, false, null, StyleUtils.multiLineTextInputObjComponent
    );

    y += ComponentSpacing.INPUT_SPACE * 2;

    y += 10;
    ComponentUtils.createLabel(container, "Important - The number of characters in the text\nfield will determine width at runtime.", y);

    y += ComponentSpacing.LABEL_SPACE + 10;
    return y;
  }

  renderAnchorSection(y: number, container: PIXI.Container, tf: PIXI.Text, inputCallback: Function,
    inputBlurCallback: Function): number {
    let anchorX = tf.anchor.x;
    let anchorXStr = "";
    if (anchorX === 0) {
      anchorXStr = "Left";
    }
    if (anchorX === 0.5) {
      anchorXStr = "Center";
    }
    if (anchorX === 1) {
      anchorXStr = "Right";
    }

    ComponentUtils.createSectionToggle(
      container,
      "Anchor & Align Section:",
      y,
      Model.PANEL_SECTIONS.textAnchors,
      (v: boolean) => {

        Model.PANEL_SECTIONS.textAnchors = v;
        this.dispatchEvent("RE_RENDER", tf);

      }
    );

    y += ComponentSpacing.SECTION_SPACE;
    if (!Model.PANEL_SECTIONS.textAnchors) {
      return y;
    }

    ComponentUtils.createDropdown(
      container,
      "Anchor X",
      ["Left", "Center", "Right"],
      y,
      anchorXStr,
      (v: string) => {
        let anchorX = tf.anchor.x;
        if (v === "Left") {
          anchorX = 0;
        }
        if (v === "Center") {
          anchorX = 0.5;
        }
        if (v === "Right") {
          anchorX = 1;
        }
        let textController = AssetsMap.get(tf) as TextController;
        textController.setAnchor(anchorX, tf.anchor.y);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    );
    y += ComponentSpacing.DROPDOWN_SPACE;


    let anchorY = tf.anchor.y;
    let anchorYStr = "";
    if (anchorY === 0) {
      anchorYStr = "Left";
    }
    if (anchorY === 0.5) {
      anchorYStr = "Center";
    }
    if (anchorY === 1) {
      anchorYStr = "Right";
    }

    ComponentUtils.createDropdown(
      container,
      "Anchor Y",
      ["Top", "Center", "Bottom"],
      y,
      anchorYStr,
      (v: string) => {
        let anchorY = tf.anchor.y;
        if (v === "Top") {
          anchorY = 0;
        }
        if (v === "Center") {
          anchorY = 0.5;
        }
        if (v === "Bottom") {
          anchorY = 1;
        }
        let textController = AssetsMap.get(tf) as TextController;
        textController.setAnchor(tf.anchor.x, anchorY);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    );
    y += ComponentSpacing.DROPDOWN_SPACE;
    // BitmapText stores alignment on .align directly; PIXI.Text uses .style.align
    const currentAlign: string = tf instanceof PIXI.BitmapText
      ? ((tf as PIXI.BitmapText).align as string) ?? "left"
      : ((tf.style?.align as string) ?? "left");

    ComponentUtils.createDropdown(
      container,
      "Align",
      ["left", "center", "right"],
      y,
      currentAlign.toLowerCase(),
      (v: string) => {
        let controller = AssetsMap.get(tf) as TextController;
        if (controller) {
          controller.setTextAlign(v as PIXI.TextStyleAlign);
        }

        //DebugUtils.log("Selected value: ", v);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    );
    y += ComponentSpacing.DROPDOWN_SPACE;
    return y;
  }

  renderFontsSection(y: number, container: PIXI.Container, tf: PIXI.Text, inputCallback: Function,
    inputBlurCallback: Function): number {
    // Font Section


    ComponentUtils.createSectionToggle(
      container,
      "Font Section:",
      y,
      Model.PANEL_SECTIONS.fonts,
      (v: boolean) => {

        Model.PANEL_SECTIONS.fonts = v;
        this.dispatchEvent("RE_RENDER", tf);

      }
    );

    y += ComponentSpacing.SECTION_SPACE;
    if (!Model.PANEL_SECTIONS.fonts) {
      return y;
    }


    let model = Model.getInstance();

    let _originalFontFamily: string | null = null;
    ComponentUtils.createDropdown(
      container,
      "Font",
      model.systemFonts,
      y,
      (tf!.style.fontFamily as string).substring(0, 10),
      (value: string) => {
        let textController = AssetsMap.get(tf) as TextController;
        textController.saveStyleUndo();
        //DebugUtils.log("Selected value: ", value);
        tf!.style.fontFamily = value;
        _originalFontFamily = null;
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      },
      {
        customList: true,
        isFont: true,
        previewCallback: (value: string) => {
          if (_originalFontFamily === null) {
            _originalFontFamily = tf!.style.fontFamily as string;
          }
          tf!.style.fontFamily = value;
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: tf!, recordUndo: false }
          );
        },
        cancelCallback: () => {
          if (_originalFontFamily !== null) {
            tf!.style.fontFamily = _originalFontFamily;
            _originalFontFamily = null;
            GlobalEventDispatcher.getInstance().dispatchEvent(
              "TEXT_PROPERTIES_CHANGED",
              { target: tf!, recordUndo: false }
            );
          }
        }
      }
    );
    y += ComponentSpacing.DROPDOWN_SPACE;
    /*
    ComponentUtils.createSlider(
      container,
      "Size",
      10,
      100,
      tf!.style.fontSize as number,
      y,
      true,
      () => { },
      (v: number) => {
        tf!.style.fontSize = v;
        let model = Model.getInstance();
        let textController = AssetsMap.get(tf) as TextController;
        textController.updateHitArea(tf);
        //DebugUtils.log("Selected value: ", v);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    );
    */
    let sizeCB = (val: string) => {
      let size = parseInt(val, 10);
      if (!isNaN(size)) {
        let textController = AssetsMap.get(tf) as TextController;
        textController.saveStyleUndo();
        tf!.style.fontSize = size;
        textController.updateHitArea(tf);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    }
    ComponentUtils.createInputField(
      this.view!,
      "Size:",
      y,
      String(tf!.style.fontSize),
      () => {
        inputCallback();
      },
      (val: string) => {
        sizeCB(val);
      },
      (val: string) => {
        sizeCB(val);
        inputBlurCallback();
      },
      (delta: number) => {
        let size = tf!.style.fontSize as number;
        size += delta;
        if (size < 1) size = 1;
        let textController = AssetsMap.get(tf) as TextController;
        textController.saveStyleUndo();
        tf!.style.fontSize = size;
        textController.updateHitArea(tf);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }, true
    );

    y += ComponentSpacing.INPUT_SPACE;

    ComponentUtils.createDropdown(
      container,
      "Weight",
      ["Normal", "Bold", "Bolder"],
      y,
      tf!.style.fontWeight,
      (v: string) => {
        let textController = AssetsMap.get(tf) as TextController;
        textController.saveStyleUndo();
        tf!.style.fontWeight = v as TextStyleFontWeight;
        //DebugUtils.log("Selected value: ", v);
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: tf!, recordUndo: false }
        );
      }
    );
    y += ComponentSpacing.DROPDOWN_SPACE;


    let generateFontObj = () => {
        const liveTarget = this.target as PIXI.Text;
        const liveController = AssetsMap.get(liveTarget) as TextController;
        if (!liveTarget || !liveController) return;
        const s = liveTarget.style;
        return {
          fontFamily: s.fontFamily,
          fontSize: s.fontSize,
          fontStyle: s.fontStyle,
          fontVariant: s.fontVariant,
          fontWeight: s.fontWeight,
          fill: s.fill,
          fillGradientType: s.fillGradientType,
          fillGradientStops: (liveController.getCurrentFillType() === "gradient") ? liveController.getGradientData()?.getPercentages() : undefined,
          align: s.align,
          lineJoin: s.lineJoin,
          miterLimit: s.miterLimit,
          stroke: s.stroke,
          strokeThickness: s.strokeThickness,
          leading: s.leading,
          letterSpacing: s.letterSpacing,
          lineHeight: s.lineHeight,
          padding: s.padding,
          textBaseline: s.textBaseline,
          trim: s.trim,
          whiteSpace: s.whiteSpace,
          wordWrap: s.wordWrap,
          wordWrapWidth: s.wordWrapWidth,
          breakWords: s.breakWords,
          dropShadow: s.dropShadow,
          dropShadowAlpha: s.dropShadowAlpha,
          dropShadowAngle: s.dropShadowAngle,
          dropShadowBlur: s.dropShadowBlur,
          dropShadowColor: s.dropShadowColor,
          dropShadowDistance: s.dropShadowDistance,
        };
      };

      let defaultFontBTN = ComponentUtils.createButton("Set Params As Default Font");
      this.view.addChild(defaultFontBTN.view);
      defaultFontBTN.view.x = 10;
      defaultFontBTN.view.y = y;
      defaultFontBTN.view.on(MouseEvents.POINTER_DOWN, () => {
        PanelsManager.getInstance().showPopupMessage("Set new Default Font", "Setting new default font will overwrite the existing default font settings.", () => {

          UndoManager.addFunction({
            type: UndoTaskType.UNDO_DEFAULT_FONT_CAHANGE,
            timestamp: Date.now(),
            data: { defaultFontStyle: JSON.parse(JSON.stringify(Model.defaultFontStyle)) } as DefaultFontStyleUndoData
          });

          Model.defaultFontStyle = generateFontObj();
          const dataToSend: MessageData = { message: "updateDefaultFontData", payload: Model.defaultFontStyle };
          model.electron.fromBrowser(dataToSend);
        }, () => { });

      });
      ComponentUtils.attachToolTip(defaultFontBTN.view, "attributesPanel.defaultFontBTN");
      y += ComponentSpacing.BUTTON_SPACE;

      let copyStyleBTN = ComponentUtils.createButton("Copy Style to Clipboard");
      this.view.addChild(copyStyleBTN.view);
      copyStyleBTN.view.x = 10;
      copyStyleBTN.view.y = y;
      copyStyleBTN.view.on(MouseEvents.POINTER_DOWN, () => {

        let style = generateFontObj();
        navigator.clipboard.writeText(JSON.stringify(style, null, 2));
      });
      y += ComponentSpacing.BUTTON_SPACE;


    return y;
  }

  renderDropShadowSection(y: number, container: PIXI.Container<PIXI.DisplayObject>, target: PIXI.Text, inputCallback: Function, inputBlurCallback: Function): number {

    let renderDropShadow: boolean = target && target!.style.dropShadow === true;

      ComponentUtils.createSectionToggle(
      this.view!,
      "Text Drop Shadow Section:",
      y,
      Model.PANEL_SECTIONS.textDropShadow,
      (v: boolean) => {

        Model.PANEL_SECTIONS.textDropShadow = v;
        this.dispatchEvent("RE_RENDER", target);

      }
    );

    y += ComponentSpacing.SECTION_SPACE;
    if (!Model.PANEL_SECTIONS.textDropShadow) {
      return y;
    }
    // Drop Shadow Section

    ComponentUtils.createToggle(
      container,
      "Drop Shadow",
      y,
      renderDropShadow,
      (v: boolean) => {
        let textController = AssetsMap.get(target) as TextController;
        textController.saveStyleUndo();
        target!.style.dropShadow = v;
        GlobalEventDispatcher.getInstance().dispatchEvent(
          "TEXT_PROPERTIES_CHANGED",
          { target: target, recordUndo: false }
        );
        this.dispatchEvent("RE_RENDER", target);

      }
    );

    y += ComponentSpacing.TOGGLE_SPACE;
    if (renderDropShadow) {
      ComponentUtils.createSlider(
        container,
        "Drop Shadow Alpha",
        0,
        1,
        target!.style.dropShadowAlpha,
        y,
        false,
        () => { },
        (v: number) => {
          let textController = AssetsMap.get(target) as TextController;
          textController.saveStyleUndo();
          target.style.dropShadowAlpha = v;
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: target!, recordUndo: false }
          );
        }, (t: number) => {

        }
      );
      y += ComponentSpacing.SLIDER_SPACE;
      ComponentUtils.createColorPicker(
        container,
        "shadow Color",
        y,
        target.style.dropShadowColor as number,
        (v: number) => {
          let textController = AssetsMap.get(target) as TextController;
          textController.saveStyleUndo();
          target.style.dropShadowColor = v;
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: target!, recordUndo: false }
          );

          //DebugUtils.log("Selected value: ", v);
        }
      );
      y += ComponentSpacing.COLOR_PICKER_SPACE;
      ComponentUtils.createSlider(
        container,
        "Shadow Angle",
        0,
        6.28,
        target.style.dropShadowAngle,
        y,
        false,
        () => { },
        (v: number) => {
          let textController = AssetsMap.get(target) as TextController;
          textController.saveStyleUndo();
          target.style.dropShadowAngle = v;
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: target!, recordUndo: false }
          );

          //DebugUtils.log("Selected value: ", v);
        }, (t: number) => {

        }
      );
      y += ComponentSpacing.SLIDER_SPACE;
      let shadowBlurCB = (val: string) => {
        let num = parseFloat(val);
        if (!isNaN(num)) {
          let textController = AssetsMap.get(target) as TextController;
          textController.saveStyleUndo();
          target.style.dropShadowBlur = num;
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: target!, recordUndo: false }
          );
        }
      }
      ComponentUtils.createInputField(
        container,
        "Shadow Blur",
        y,
        String(target.style.dropShadowBlur),
        inputCallback,
        (v: string) => {
          shadowBlurCB(v);
        },
        (v: string) => {
          shadowBlurCB(v);
          inputBlurCallback();
        },

        (delta: number) => {
          let textController = AssetsMap.get(target) as TextController;
          textController.saveStyleUndo();
          target.style.dropShadowBlur += delta;
          if (target.style.dropShadowBlur < 0) target.style.dropShadowBlur = 0;
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: target!, recordUndo: false }
          );
        },
        true
      );
      y += ComponentSpacing.INPUT_SPACE;

      let shadowDistanceCB = (val: string) => {
        let num = parseFloat(val);
        if (!isNaN(num)) {
          let textController = AssetsMap.get(target) as TextController;
          textController.saveStyleUndo();
          target.style.dropShadowDistance = num;
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: target!, recordUndo: false }
          );
        }
      }

      ComponentUtils.createInputField(
        container,
        "Shadow Distance",
        y,
        String(target.style.dropShadowDistance),
        inputCallback,
        (v: string) => {
          shadowDistanceCB(v);
        },
        (v: string) => {
          shadowDistanceCB(v);
          inputBlurCallback();
        },

        (delta: number) => {
          let textController = AssetsMap.get(target) as TextController;
          textController.saveStyleUndo();
          target.style.dropShadowDistance += delta;
          if (target.style.dropShadowDistance < 0) target.style.dropShadowDistance = 0;
          GlobalEventDispatcher.getInstance().dispatchEvent(
            "TEXT_PROPERTIES_CHANGED",
            { target: target!, recordUndo: false }
          );
        },
        true
      );
      y += ComponentSpacing.INPUT_SPACE;


    }
    return y;
  }

}
