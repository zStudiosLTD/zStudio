import * as PIXI from "pixi.js";
import { Button } from "@pixi/ui";
import { MyColorPicker } from "../components/MyColorPicker";
import { MyDropDown } from "../components/MyDropDown";
import { MyRadioBtn } from "../components/MyRadioBtn";
import { MySlider } from "../components/MySlider";
import TextInput from "../components/text-input";
import { BaseController } from "../entities/BaseController";
import { SelectionManager } from "../entities/SelectionManager";
import { MouseEvents } from "../Events";
import { Model } from "../Model";
import { AlignObj } from "../panels/properties/PropertiesPanel";
import { InputHandler } from "./InputHandler";
import { DefaultTheme, StyleUtils, TextInputObj } from "./StyleUtils";
import { DebugUtils } from "../../DebugUtils";
import { ToolTip } from "../components/ToolTip";
import { GradientSlider } from "../components/GradientSlider";
import { SectionButton } from "../components/SectionButton";
const math = require("mathjs");

export enum ComponentSpacing {
  LABEL_SPACE = 30,
  INPUT_SPACE = 60,
  DROPDOWN_SPACE = 40,
  SLIDER_SPACE = 65,
  TOGGLE_SPACE = 30,
  SECTION_SPACE = 30,
  COLOR_PICKER_SPACE = 40,
  NINE_SLICE_BUTTONS_SPACE = 80,
  BUTTON_SPACE = 40,
}

export class ComponentUtils {


  static colorPicker: MyColorPicker = new MyColorPicker();

  /**
   * Returns a small (14×14) PIXI.Graphics icon for a named panel's title bar.
   * Returns null for panel names that have no specific icon.
   */
  static createPanelIcon(panelName: string): PIXI.Graphics | null {
    const g = new PIXI.Graphics();
    const c = StyleUtils.MutedTextColor;
    const name = panelName.toLowerCase();

    if (name === "hierarchy") {
      // Tree / indented list
      g.beginFill(c);
      g.drawRect(0, 0, 14, 2.5);           // root row
      g.drawRect(4, 5, 10, 2.5);           // child row
      g.drawRect(4, 10, 10, 2.5);          // child row
      g.endFill();
      g.lineStyle(1.5, c, 0.7);
      g.moveTo(1.5, 2.5); g.lineTo(1.5, 12.5);   // vertical connector
      g.moveTo(1.5,  6.25); g.lineTo(4,  6.25);   // branch 1
      g.moveTo(1.5, 11.25); g.lineTo(4, 11.25);   // branch 2

    } else if (name === "attributes") {
      // Two property sliders
      g.lineStyle(1.5, c);
      g.drawRoundedRect(0, 1, 14, 4, 2);   // slider track 1
      g.drawRoundedRect(0, 9, 14, 4, 2);   // slider track 2
      g.beginFill(c);
      g.drawCircle(5, 3, 2.5);             // knob 1
      g.drawCircle(9, 11, 2.5);            // knob 2
      g.endFill();

    } else if (name === "templates") {
      // Folder
      g.beginFill(c, 0.25);
      g.lineStyle(1.5, c);
      g.drawRoundedRect(0, 4, 14, 10, 1.5);
      g.endFill();
      g.beginFill(c, 0.25);
      g.lineStyle(1.5, c);
      // folder tab
      g.moveTo(0, 4); g.lineTo(0, 2); g.lineTo(6, 2); g.lineTo(7.5, 4);
      g.endFill();

    } else if (name === "animation") {
      // Film-strip / play icon
      g.beginFill(c);
      // Play triangle
      g.moveTo(2, 1); g.lineTo(13, 7); g.lineTo(2, 13); g.closePath();
      g.endFill();

    } else if (name.includes("hot keys") || name.includes("interactions")) {
      // Keyboard key
      g.lineStyle(1.5, c);
      g.drawRoundedRect(0, 2, 14, 10, 2);
      g.beginFill(c);
      g.drawRoundedRect(2,  4.5, 3, 3, 1);
      g.drawRoundedRect(6,  4.5, 3, 3, 1);
      g.drawRoundedRect(2,  8.5, 2.5, 2, 1);
      g.drawRoundedRect(5.5, 8.5, 4, 2, 1);
      g.drawRoundedRect(10.5,  4.5, 1.5, 3, 1);
      g.endFill();

    } else if (name === "about") {
      // Info circle
      g.lineStyle(1.5, c);
      g.drawCircle(7, 7, 6);
      g.beginFill(c);
      g.drawCircle(7, 3.5, 1.2);           // dot above 'i'
      g.drawRect(5.5, 5.5, 3, 5);          // stem of 'i'
      g.endFill();

    } else if (name === "undo") {
      // Curved undo arrow
      g.lineStyle(2, c);
      g.arc(8, 8, 5, Math.PI * 1.1, Math.PI * 0.0, true);
      g.beginFill(c);
      g.moveTo(2,  4); g.lineTo(6, 1); g.lineTo(6, 7); g.closePath();
      g.endFill();

    } else if (name === "resolution") {
      // Screen / display
      g.lineStyle(1.5, c);
      g.drawRoundedRect(0, 1, 14, 10, 1.5);
      g.beginFill(c);
      g.drawRect(5, 11, 4, 2);             // stand
      g.drawRect(3, 13, 8, 1.5);           // base
      g.endFill();

    } else if (name === "ai") {
      // Three connected nodes (neural)
      g.beginFill(c);
      g.drawCircle(2, 7, 2);               // left node
      g.drawCircle(12, 3, 2);              // top-right node
      g.drawCircle(12, 11, 2);             // bottom-right node
      g.endFill();
      g.lineStyle(1.5, c);
      g.moveTo(4, 7);   g.lineTo(10,  3);
      g.moveTo(4, 7);   g.lineTo(10, 11);
      g.moveTo(10, 3);  g.lineTo(10, 11);

    } else if (name === "rename template") {
      // Pencil
      g.beginFill(c);
      g.moveTo(10, 0); g.lineTo(14, 4); g.lineTo(4, 14); g.lineTo(0, 14); g.lineTo(0, 10); g.closePath();
      g.endFill();
      g.beginFill(0x000000);
      g.drawRect(-0.5, 10.5, 5, 1.5);     // eraser separator
      g.endFill();

    } else if (name === "bottom panel") {
      // Stacked bars (timeline-like)
      g.beginFill(c);
      g.drawRoundedRect(0, 1,  14, 2.5, 1);
      g.drawRoundedRect(0, 6,  10, 2.5, 1);
      g.drawRoundedRect(0, 11,  7, 2.5, 1);
      g.endFill();

    } else {
      return null; // no icon for this panel name
    }

    return g;
  }

  static createButtonsGrid(numCols: number, assetsMap: Map<PIXI.Container<PIXI.DisplayObject>, BaseController>, container: PIXI.Container<PIXI.DisplayObject>, btns: AlignObj[], _y: number): PIXI.Container {
    let nineSliceContainer: PIXI.Container = new PIXI.Container();
    container!.addChild(nineSliceContainer);
    nineSliceContainer.y = _y;
    nineSliceContainer.x = 10;
    const columns = numCols; // Number of columns
    const spacing = 2; // Spacing between containers
    for (let i = 0; i < btns.length; i++) {
      let btn = btns[i].view;
      const row = Math.floor(i / columns); // Integer division gives the row
      const col = i % columns; // Modulus gives the column

      // Calculate the X and Y position for the container
      const x = col * (btn!.width + spacing); // Space them out horizontally
      const y = row * (btn!.height + spacing);

      btn!.x = x;
      btn!.y = y;
      nineSliceContainer!.addChild(btn!);
      btn!.interactive = true;
      (btn as any).name = btns[i].name;
      (btn as any).fnctn = btns[i].fnctn;
      btn!.cursor = "pointer";
      btn!.on("pointerdown", () => {
        DebugUtils.log("Button clicked: " + (btn as any).name);
        btn!.tint = StyleUtils.IconTintPressed;
        let dragTargets: PIXI.Container[] =
          SelectionManager.getInstance().getDragTargets();
        (btn as any).fnctn(dragTargets);
      });
      btn!.on("pointerup", () => {
        btn!.tint = StyleUtils.IconTintNormal;
      });
      btn!.on("pointerover", () => {
        Model.overGUI = true;
        btn!.tint = StyleUtils.IconTintHover;
      });
      btn!.on("pointerout", () => {
        Model.overGUI = false;
        btn!.tint = StyleUtils.IconTintNormal;
      });
    }
    return nineSliceContainer;
  }

  static toggleNineSliceButtons(
    nineSliceContainer: PIXI.Container,
    active: boolean
  ): void {
    nineSliceContainer!.alpha = active ? 1 : 0.5;
    nineSliceContainer!.interactive = active;
    let children = nineSliceContainer.children;
    for (let i = 0; i < children.length; i++) {
      let child = children[i] as PIXI.Container;
      if (child) {
        child.interactive = active;
      }
    }
  }

  static createStaticField(
    parent: PIXI.Container,
    label: string,
    y: number,
    val: string,
    textStyle?: PIXI.TextStyle,
    text1Style?: PIXI.TextStyle,
    xOffset: number = 0,
  ): PIXI.Text[] {
    let res: PIXI.Text[] = [];
    let text = new PIXI.Text(label, textStyle || StyleUtils.style);
    text.style = { ...text.style, wordWrap: false, breakWords: false };
    text.resolution = 2; // for sharper text if needed
    text.position.set(10 + xOffset, y);
    parent.addChild(text);
    res.push(text);
    let text1 = null;
    if (val) {
      text1 = new PIXI.Text(label, text1Style || StyleUtils.style);
      text1.style = { ...text1.style, wordWrap: false, breakWords: false };
      text1.resolution = 2; // for sharper text if needed
      text1.position.set(text.x + text.width + 10 + xOffset, y);
      parent.addChild(text1);
      text1.text = val;
      res.push(text1);
    }


    return res;
  }
  static drawPlus(color: number = StyleUtils.DefaultColor) {
    const btnSize = 30;
    const plusBTN = new PIXI.Graphics();
    const plus = new PIXI.Graphics();

    const thickness = 6;
    const size = 20;

    // Store state colors
    const defaultBG = StyleUtils.PanelBGColor;
    const hoverBorder = StyleUtils.DefaultColor;
    const inverseBG = StyleUtils.DefaultColor;
    const inversePlus = StyleUtils.Black;

    // Draw functions
    const drawDefault = () => {
      Model.overGUI = false;
      plusBTN.clear();
      plusBTN.beginFill(defaultBG);
      plusBTN.drawRect(0, 0, btnSize, btnSize);
      plusBTN.endFill();

      drawPlusSymbol(color);
    };

    const drawHover = () => {
      Model.overGUI = true;
      plusBTN.clear();
      plusBTN.lineStyle(2, hoverBorder);
      plusBTN.beginFill(defaultBG);
      plusBTN.drawRect(0, 0, btnSize, btnSize);
      plusBTN.endFill();

      drawPlusSymbol(color);
    };

    const drawIdle = () => {

      plusBTN.clear();
      plusBTN.lineStyle(2, hoverBorder);
      plusBTN.beginFill(defaultBG);
      plusBTN.drawRect(0, 0, btnSize, btnSize);
      plusBTN.endFill();

      drawPlusSymbol(color);
    };

    const drawDown = () => {
      Model.overGUI = true;
      plusBTN.clear();
      plusBTN.beginFill(inverseBG);
      plusBTN.drawRect(0, 0, btnSize, btnSize);
      plusBTN.endFill();

      drawPlusSymbol(inversePlus);
    };

    // Helper to draw the plus symbol
    const drawPlusSymbol = (symbolColor: number) => {
      plus.clear();
      plus.beginFill(symbolColor);

      // Horizontal bar
      plus.drawRect((btnSize - size) / 2, (btnSize - thickness) / 2, size, thickness);
      // Vertical bar
      plus.drawRect((btnSize - thickness) / 2, (btnSize - size) / 2, thickness, size);

      plus.endFill();
    };

    drawDefault();

    plusBTN.addChild(plus);
    plusBTN.interactive = true;
    plusBTN.cursor = "pointer";

    // Event listeners
    plusBTN.on("pointerover", drawHover);
    plusBTN.on("pointerout", drawDefault);
    plusBTN.on("pointerdown", drawDown);
    plusBTN.on("pointerup", drawIdle);

    return plusBTN;
  }

  static drawMinus() {
    const btnSize = 30;
    const minusBTN = new PIXI.Graphics();
    const minus = new PIXI.Graphics();

    const thickness = 6;
    const size = 20;

    // State colors
    const defaultBG = StyleUtils.PanelBGColor;
    const hoverBorder = StyleUtils.DefaultColor;
    const inverseBG = StyleUtils.DefaultColor;
    const inverseMinus = StyleUtils.Black;
    const defaultMinus = StyleUtils.DefaultColor;

    // Draw functions
    const drawDefault = () => {
      Model.overGUI = false;
      minusBTN.clear();
      minusBTN.beginFill(defaultBG);
      minusBTN.drawRect(0, 0, btnSize, btnSize);
      minusBTN.endFill();

      drawMinusSymbol(defaultMinus);
    };

    const drawHover = () => {
      Model.overGUI = true;
      minusBTN.clear();
      minusBTN.lineStyle(2, hoverBorder);
      minusBTN.beginFill(defaultBG);
      minusBTN.drawRect(0, 0, btnSize, btnSize);
      minusBTN.endFill();

      drawMinusSymbol(defaultMinus);
    };

    const drawIdle = () => {
      minusBTN.clear();
      minusBTN.lineStyle(2, hoverBorder);
      minusBTN.beginFill(defaultBG);
      minusBTN.drawRect(0, 0, btnSize, btnSize);
      minusBTN.endFill();

      drawMinusSymbol(defaultMinus);
    };

    const drawDown = () => {
      Model.overGUI = true;
      minusBTN.clear();
      minusBTN.beginFill(inverseBG);
      minusBTN.drawRect(0, 0, btnSize, btnSize);
      minusBTN.endFill();

      drawMinusSymbol(inverseMinus);
    };

    const drawMinusSymbol = (symbolColor: number) => {
      minus.clear();
      minus.beginFill(symbolColor);
      minus.drawRect((btnSize - size) / 2, (btnSize - thickness) / 2, size, thickness);
      minus.endFill();
    };

    drawDefault();

    minusBTN.addChild(minus);
    minusBTN.interactive = true;
    minusBTN.cursor = "pointer";

    // Interactions
    minusBTN.on("pointerover", drawHover);
    minusBTN.on("pointerout", drawDefault);
    minusBTN.on("pointerdown", drawDown);
    minusBTN.on("pointerup", drawIdle);

    return minusBTN;
  }


  static drawUpArrow(color: number = StyleUtils.DefaultColor) {
    const btnSize = 30;
    const upArrowBTN = new PIXI.Graphics();
    const arrow = new PIXI.Graphics();

    const arrowWidth = 12;
    const arrowHeight = 16;

    // State colors
    const defaultBG = StyleUtils.PanelBGColor;
    const hoverBorder = StyleUtils.DefaultColor;
    const inverseBG = StyleUtils.DefaultColor;
    const inverseArrow = StyleUtils.Black;

    // Draw functions
    const drawDefault = () => {
      Model.overGUI = false;
      upArrowBTN.clear();
      upArrowBTN.beginFill(defaultBG);
      upArrowBTN.drawRect(0, 0, btnSize, btnSize);
      upArrowBTN.endFill();

      drawArrowSymbol(color);
    };

    const drawHover = () => {
      Model.overGUI = true;
      upArrowBTN.clear();
      upArrowBTN.lineStyle(2, hoverBorder);
      upArrowBTN.beginFill(defaultBG);
      upArrowBTN.drawRect(0, 0, btnSize, btnSize);
      upArrowBTN.endFill();

      drawArrowSymbol(color);
    };

    const drawIdle = () => {
      upArrowBTN.clear();
      upArrowBTN.lineStyle(2, hoverBorder);
      upArrowBTN.beginFill(defaultBG);
      upArrowBTN.drawRect(0, 0, btnSize, btnSize);
      upArrowBTN.endFill();

      drawArrowSymbol(color);
    };

    const drawDown = () => {
      Model.overGUI = true;
      upArrowBTN.clear();
      upArrowBTN.beginFill(inverseBG);
      upArrowBTN.drawRect(0, 0, btnSize, btnSize);
      upArrowBTN.endFill();

      drawArrowSymbol(inverseArrow);
    };

    const drawArrowSymbol = (symbolColor: number) => {
      arrow.clear();
      arrow.beginFill(symbolColor);
      const centerX = btnSize / 2;
      const centerY = btnSize / 2;
      const pointX = centerX;
      const pointY = centerY - arrowHeight / 2;
      const baseLeftX = centerX - arrowWidth / 2;
      const baseLeftY = centerY + arrowHeight / 2;
      const baseRightX = centerX + arrowWidth / 2;
      const baseRightY = centerY + arrowHeight / 2;
      arrow.drawPolygon([pointX, pointY, baseLeftX, baseLeftY, baseRightX, baseRightY]);
      arrow.endFill();
    };

    drawDefault();

    upArrowBTN.addChild(arrow);
    upArrowBTN.interactive = true;
    upArrowBTN.cursor = "pointer";

    // Interactions
    upArrowBTN.on("pointerover", drawHover);
    upArrowBTN.on("pointerout", drawDefault);
    upArrowBTN.on("pointerdown", drawDown);
    upArrowBTN.on("pointerup", drawIdle);

    return upArrowBTN;
  }

  static drawDownArrow(color: number = StyleUtils.DefaultColor) {
    const btnSize = 30;
    const downArrowBTN = new PIXI.Graphics();
    const arrow = new PIXI.Graphics();

    const arrowWidth = 12;
    const arrowHeight = 16;

    // State colors
    const defaultBG = StyleUtils.PanelBGColor;
    const hoverBorder = StyleUtils.DefaultColor;
    const inverseBG = StyleUtils.DefaultColor;
    const inverseArrow = StyleUtils.Black;

    // Draw functions
    const drawDefault = () => {
      Model.overGUI = false;
      downArrowBTN.clear();
      downArrowBTN.beginFill(defaultBG);
      downArrowBTN.drawRect(0, 0, btnSize, btnSize);
      downArrowBTN.endFill();

      drawArrowSymbol(color);
    };

    const drawHover = () => {
      Model.overGUI = true;
      downArrowBTN.clear();
      downArrowBTN.lineStyle(2, hoverBorder);
      downArrowBTN.beginFill(defaultBG);
      downArrowBTN.drawRect(0, 0, btnSize, btnSize);
      downArrowBTN.endFill();

      drawArrowSymbol(color);
    };

    const drawIdle = () => {
      downArrowBTN.clear();
      downArrowBTN.lineStyle(2, hoverBorder);
      downArrowBTN.beginFill(defaultBG);
      downArrowBTN.drawRect(0, 0, btnSize, btnSize);
      downArrowBTN.endFill();

      drawArrowSymbol(color);
    };

    const drawDown = () => {
      Model.overGUI = true;
      downArrowBTN.clear();
      downArrowBTN.beginFill(inverseBG);
      downArrowBTN.drawRect(0, 0, btnSize, btnSize);
      downArrowBTN.endFill();

      drawArrowSymbol(inverseArrow);
    };

    const drawArrowSymbol = (symbolColor: number) => {
      arrow.clear();
      arrow.beginFill(symbolColor);
      const centerX = btnSize / 2;
      const centerY = btnSize / 2;
      const pointX = centerX;
      const pointY = centerY + arrowHeight / 2;
      const baseLeftX = centerX - arrowWidth / 2;
      const baseLeftY = centerY - arrowHeight / 2;
      const baseRightX = centerX + arrowWidth / 2;
      const baseRightY = centerY - arrowHeight / 2;
      arrow.drawPolygon([pointX, pointY, baseLeftX, baseLeftY, baseRightX, baseRightY]);
      arrow.endFill();
    };

    drawDefault();

    downArrowBTN.addChild(arrow);
    downArrowBTN.interactive = true;
    downArrowBTN.cursor = "pointer";

    // Interactions
    downArrowBTN.on("pointerover", drawHover);
    downArrowBTN.on("pointerout", drawDefault);
    downArrowBTN.on("pointerdown", drawDown);
    downArrowBTN.on("pointerup", drawIdle);

    return downArrowBTN;
  }

  static createButton(name: string, bgColor: number = DefaultTheme.ButtonBGColor, hoverColor: number = DefaultTheme.ButtonBGHover): Button {
    let style: PIXI.TextStyle = new PIXI.TextStyle({
      fontFamily: 'Arial',
      fontSize: 13,
      fill: StyleUtils.HtmlTheme.text,
      lineJoin: 'round',
    });
    const label = new PIXI.Text(name, style);
    label.style = { ...label.style, wordWrap: false, breakWords: false };
    label.resolution = 2; // for sharper text if needed
    const padding = 20;
    const btnHeight = 25;
    const btnWidth = label.width + padding;

    // Create graphics for the button
    const graphic = new PIXI.Graphics();
    const drawDefault = () => {
      graphic.clear()
        .beginFill(bgColor)
        .drawRoundedRect(0, 0, btnWidth, btnHeight, 5)
        .endFill();
      label.style.fill = StyleUtils.DefaultColor;
      graphic.cursor = "pointer";
      graphic.interactive = true;
    };

    const drawHover = () => {
      graphic.clear()
        .beginFill(hoverColor)
        .drawRoundedRect(0, 0, btnWidth, btnHeight, 5)
        .endFill();
      label.style.fill = StyleUtils.DefaultColor;
      graphic.cursor = "pointer";
      graphic.interactive = true;
    };

    const drawDown = () => {
      graphic.clear()
        .beginFill(hoverColor)
        .drawRoundedRect(0, 0, btnWidth, btnHeight, 5)
        .endFill();
      label.style.fill = StyleUtils.DefaultColor;
      graphic.cursor = "pointer";
      graphic.interactive = true;
    };

    drawDefault(); // initial state

    const btn = new Button(graphic);

    // Center label
    label.anchor.set(0.5);
    label.x = btn.view.width / 2;
    label.y = btn.view.height / 2;
    label.name = "label";

    btn.view.addChild(label);
    btn.view.name = name;
    (btn.view as any).label = label; // Store label for easy access

    // Button interactions
    btn.onHover.connect(() => {
      Model.overGUI = true;
      drawHover()
    });
    btn.onOut.connect(() => {
      Model.overGUI = false;
      drawDefault()
    });
    btn.onDown.connect(() => drawDown());
    btn.onUp.connect(() => drawHover());

    return btn;
  }

  static createInputField(
    parent: PIXI.Container,
    label: string,
    y: number,
    initialVal: string,
    focusCallback: Function,
    endCallback: Function,
    blurCallback: Function,
    deltaCallback: Function | null = null,
    numbersOnly: boolean = false,
    listentoAllKeys: boolean = false,
    mask?: PIXI.Graphics | PIXI.Sprite | PIXI.Container | null,
    inputStyle: TextInputObj = StyleUtils.textInputObjComponent,
    dragDeltaIncrement: number = 1
  ): { header: PIXI.Text, input: TextInput } {
    let text = new PIXI.Text(label, StyleUtils.style);
    text.style = { ...text.style, wordWrap: false, breakWords: false };
    text.resolution = 2; // for sharper text if needed
    text.position.set(10, y);
    parent.addChild(text);

    if (numbersOnly) {

      text.cursor = "ew-resize";
      text.on("pointerover", () => {
        Model.overGUI = true;
        text.cursor = "ew-resize";
      });
      text.on("pointerout", () => {
        Model.overGUI = false;
        text.cursor = "pointer";
      });
      let onPointerMove = (e: any) => {
        if (dragging) {
          let delta = (e as MouseEvent).movementX * dragDeltaIncrement;
          if (initialVal !== "--") {
            //get mouse delta x

            let val = parseFloat(initialVal);
            if (isNaN(val)) {
              val = 0;
            }
            val += delta;
            initialVal = val.toString();
            input.text = initialVal;
          }

          if (deltaCallback) {
            deltaCallback(delta);
          }
        }
      }

      let onPointerUp = (e: any) => {
        dragging = false;
        window.removeEventListener(MouseEvents.POINTER_MOVE, onPointerMove);
        window.removeEventListener(MouseEvents.POINTER_UP, onPointerUp);
      }


      let onMouseDown = () => {
        focusCallback();
        dragging = true;
        window.addEventListener(MouseEvents.POINTER_MOVE, onPointerMove);
        window.addEventListener(MouseEvents.POINTER_UP, onPointerUp);
      };

      let dragging = false;
      text.interactive = true;
      text.on(MouseEvents.POINTER_DOWN, onMouseDown);

      (text as any).removeAllListeners = () => {
        text.off(MouseEvents.POINTER_DOWN, onMouseDown);
        window.removeEventListener(MouseEvents.POINTER_MOVE, onPointerMove);
        window.removeEventListener(MouseEvents.POINTER_UP, onPointerUp);
      }
    }

    if (mask) {
      text.mask = mask;
    }

    let input = new TextInput(inputStyle);
    if (numbersOnly) {
      input.restrict = "0-9\\-\\+\\*\\/\\.\\(\\)";
    }
    else {
      //input.restrict = "a-zA-Z0-9/_ "; // Allow letters, numbers, and underscores
    }
    input.text = initialVal;
    input.position.set(text.x, y + text.height + 5);//+ text.width + 5
    parent.addChild(input);
    if (mask) {
      input.mask = mask;
    }
    let lastClickTime = 0;
    //let model = Model.getInstance();
    input.on("focus", () => {
      (input as any).focused = true;
      //DebugUtils.log("input field clicked");
      input.focus();
      let now = Date.now();
      if (now - lastClickTime < 300) {
      } else {
      }
      lastClickTime = now;
      focusCallback();
    });

    input.on("blur", () => {
      (input as any).focused = false;
      let txt = input.text.trim();
      blurCallback(txt);
    });


    const onKeyDown = (key: string) => {
      if (input && (input as any).focused) {
        if (listentoAllKeys) {
          setTimeout(() => {
            let txt = input.text.trim();
            if (numbersOnly && isNaN(parseFloat(txt))) {
              return;
            }
            endCallback(txt);

          }, 10);
        }
        else {
          if (key === Model.KEYS.ENTER) {
            input.blur();
            let txt = input.text.trim();
            if (numbersOnly) {
              if (txt.length === 0 || isNaN(parseFloat(txt))) {
                txt = "0";
              }
              txt = math.evaluate(txt);
              initialVal = txt.toString();

            }
            endCallback(txt);
          }
        }

      }
    };
    InputHandler.getInstance().addEventListener("keyDown", onKeyDown);
    // Clean up the InputHandler listener when this input field is destroyed.
    // removeAllListenersRecursive calls customRemoveAllListeners before destroy().
    (input as any).customRemoveAllListeners = () => {
      InputHandler.getInstance().removeEventListener("keyDown", onKeyDown);
    };
    return { header: text, input: input };
  }

  static createLabel(
    parent: PIXI.Container,
    text: string,
    y: number,
    heading: boolean = false,
    overrideSize: number = 0,
    alternateColor: number | string | null = null,
    wordWrapWidth: number = 0
  ): PIXI.Text {
    //if overrideSize is 0, use default size
    if (overrideSize === 0) {
      overrideSize = 12;
    }
    let size = overrideSize;
    let fill: number | string = StyleUtils.TextColor;
    if (heading) {
      fill = StyleUtils.HeadingColor;
      size += 2;
    }
    if (alternateColor !== null) {
      fill = alternateColor;
    }
    const label = new PIXI.Text(text, { fontSize: size, fill: fill });
    label.style = wordWrapWidth > 0
      ? { ...label.style, wordWrap: true, wordWrapWidth, breakWords: true }
      : { ...label.style, wordWrap: false, breakWords: false };
    label.resolution = 2; // for sharper text if needed
    label.position.set(10, y);
    parent.addChild(label);
    return label;
  }

  static createDropdown(
    parent: PIXI.Container,
    name: string,
    options: string[],
    y: number,
    initialVal: string | string[],
    callback: Function,
    config?: { previewCallback?: Function; cancelCallback?: Function; customList?: boolean; isFont?: boolean; leftElementBuilder?: (opt: string) => HTMLElement }
  ): PIXI.Container[] {
    let label = this.createLabel(parent, name, y);

    // A plain accent-colored text label reads identically to a section heading (both use
    // HeadingColor), giving no visual cue that this one is clickable. Draw a pill behind it,
    // matching the input-field box style, and append a caret glyph so it reads as a select
    // control instead. label1 stays positioned directly in `parent`'s coordinate space (not
    // nested in a wrapper) because at least one caller (TimelineTopBar's easingDropDownTF)
    // reads the returned label's .x/.width directly to position elements after it.
    const CARET = " ▾"; // ▾
    const PILL_PAD_X = 8;
    const PILL_PAD_Y = 4;

    let pill = new PIXI.Graphics();
    parent.addChild(pill);

    let label1 = this.createLabel(parent, (initialVal as string) + CARET, y, true);
    label1.x = label.x + label.width + 20 + PILL_PAD_X;
    label1.interactive = true;
    label1.cursor = "pointer";

    const drawPill = (hover: boolean) => {
      // Position the pill from label1 on every redraw and draw in pill-local space. Callers
      // may move both after creation (TimelinePanel shifts every top-bar child right to make
      // room for its tool buttons); drawing at label1.x inside an already-shifted pill
      // applied that shift twice, so the pill slid off to the right on the first hover.
      pill.position.set(label1.x - PILL_PAD_X, label1.y - PILL_PAD_Y);
      pill.clear();
      pill.beginFill(hover ? DefaultTheme.InputBGFocused : DefaultTheme.InputBGColor);
      pill.lineStyle(1, hover ? DefaultTheme.AccentColor : DefaultTheme.InputBorderColor);
      pill.drawRoundedRect(
        0,
        0,
        label1.width + PILL_PAD_X * 2,
        label1.height + PILL_PAD_Y * 2,
        6
      );
      pill.endFill();
    };
    drawPill(false);

    // Track the currently open dropdown so it can be destroyed during cleanup
    // even if the user never selected a value (which would otherwise leave the
    // <select> element stranded in document.body).
    let activeDropdown: MyDropDown | null = null;

    // Use this instead of assigning label1.text from outside: it keeps the caret, refits the
    // pill to the new text, and makes the dropdown open with this value selected.
    (label1 as any).setValue = (val: string) => {
      initialVal = val;
      label1.text = val + CARET;
      drawPill(false);
    };

    (label1 as any).customRemoveAllListeners = () => {
      if (activeDropdown) {
        activeDropdown.destroy();
        activeDropdown = null;
      }
    };

    label1!.on(MouseEvents.POINTER_DOWN, () => {
      // Destroy any previously open dropdown before creating a new one
      if (activeDropdown) {
        activeDropdown.destroy();
        activeDropdown = null;
      }
      let globalPosition = label1!.getGlobalPosition();
      activeDropdown = new MyDropDown(
        initialVal as string,
        options,
        (val: string) => {
          initialVal = val;
          label1.text = val + CARET;
          drawPill(false);
          callback(val);
          activeDropdown?.destroy();
          activeDropdown = null;
        },
        config?.previewCallback,
        config?.cancelCallback,
        config?.customList,
        config?.isFont,
        config?.leftElementBuilder
      );
      activeDropdown.show(globalPosition.x, globalPosition.y);
    });
    //add hover effect
    label1!.on(MouseEvents.POINTER_OVER, () => {
      label1!.style.fill = StyleUtils.AccentLightColor;
      drawPill(true);
    });
    label1!.on(MouseEvents.POINTER_OUT, () => {
      label1!.style.fill = StyleUtils.HeadingColor;
      drawPill(false);
    });
    label1!.on(MouseEvents.POINTER_UP_OUTSIDE, () => {
      label1!.style.fill = StyleUtils.HeadingColor;
      drawPill(false);
    });
    if (parent) {
      parent.addChild(label1!);
    }
    return [label, label1];
  }

  //has editable range
  static createDynamicSlider(
    parent: PIXI.Container,
    name: string,
    startVal: number,
    endVal: number,
    currentVal: number,
    y: number,
    integersOnly: boolean,
    inputCallback: Function,
    updateCallback: Function,
    inputBlurCallback: Function,
    sliderWidth: number = 110,

  ): void {

    let label = this.createLabel(parent, name, y);
    y += ComponentSpacing.LABEL_SPACE / 2;
    let smallBox = StyleUtils.textInputObjComponent;
    smallBox.input.width = "27px";
    smallBox.input.padding = "4px 4px 4px 4px";

    let preObj = ComponentUtils.createInputField(
      parent,
      "",
      y,
      startVal.toString(),
      inputCallback,
      (v: string) => {
        startVal = parseFloat(v);
        if (isNaN(startVal)) {
          startVal = 0;
        }
        if (startVal >= endVal) {
          startVal = endVal - 1;
        }
        amount = endVal - startVal;

        if (currentVal < 0) {
          currentVal = 0;
        }
        if (currentVal > amount) {
          currentVal = amount;
        }

        let per = currentVal / amount;
        if (per < 0) {
          per = 0;
        }
        if (per > 1) {
          per = 1;
        }
        slider.setHandlePosition(per);
        val.text = currentVal.toString();
        updateCallback(currentVal);
      },
      inputBlurCallback, null, true, false, null, smallBox
    );
    preObj.input.position.set(10, y);
    //now slider
    let amount = endVal - startVal;
    let val = this.createLabel(parent, currentVal.toString(), y);
    let slider: MySlider = new MySlider(sliderWidth, inputCallback, inputBlurCallback);
    slider.setLabel(val);
    slider.setCallback((t: number) => {
      let res = Number(((t * amount) + startVal).toFixed(2));
      if (integersOnly) {
        res = Math.round(res);
      }
      val.text = res.toString();
      updateCallback(res);
    });
    slider.setHandlePosition(currentVal / amount);
    slider.view.position.set(50, y + val.height / 2);
    parent!.addChild(slider.view);
    slider.view.position.set(preObj.input.x + preObj.input.width + 10, y + preObj.input.height / 2);
    //post input
    let postObj = ComponentUtils.createInputField(
      parent,
      "",
      y,
      endVal.toString(),
      inputCallback,
      (v: string) => {
        endVal = parseFloat(v);
        if (isNaN(endVal)) {
          endVal = 100;
        }
        if (endVal <= startVal) {
          endVal = startVal + 1;
        }
        amount = endVal - startVal;
        if (currentVal < 0) {
          currentVal = 0;
        }
        if (currentVal > amount) {
          currentVal = amount;
        }
        let per = currentVal / amount;
        if (per < 0) {
          per = 0;
        }
        if (per > 1) {
          per = 1;
        }
        slider.setHandlePosition(per);
        val.text = currentVal.toString();
        updateCallback(currentVal);
      },
      inputBlurCallback, null, true, false, null, smallBox
    );
    postObj.input.position.set(slider.view.x + slider.view.width + 10, y);
    y += ComponentSpacing.LABEL_SPACE;
    val.y = y;
    val.x = slider.view.x + (slider.view.width / 2) - (val.width / 2);
  }

  static createSlider(
    parent: PIXI.Container,
    name: string,
    min: number,
    max: number,
    initalVal: number,
    y: number,
    intigersOnly: boolean,
    startCallback: Function,
    updateCallback: Function,
    endCallback: Function,
    sliderWidth: number = 150,
    createInputField: boolean = false,
    focusCallback: Function | null = null,
    blurCallback: Function | null = null
  ): { slider: MySlider, label: PIXI.Text, input: TextInput | null } {
    let input: TextInput | null = null;
    sliderWidth = createInputField ? 100 : sliderWidth;
    let label = this.createLabel(parent, name, y);
    y += ComponentSpacing.LABEL_SPACE;
    let amount = max - min;
    let val = this.createLabel(parent, initalVal.toString(), y);
    let slider: MySlider = new MySlider(sliderWidth, startCallback, endCallback);
    slider.setLabel(val);
    slider.setCallback((t: number) => {
      let res = Number(((t * amount) + min).toFixed(2));
      if (intigersOnly) {
        res = Math.round(res);
      }
      val.text = res.toString();
      updateCallback(res);
      if (input) {
        input.text = res.toString();
      }
    });
    slider.setHandlePosition((initalVal - min) / amount);
    slider.view.position.set(50, y + val.height / 2);
    parent!.addChild(slider.view);

    (slider.view as any).removeAllListeners = () => {
      slider.removeAllListeners();
    }

    if (createInputField) {
      let smallBox = StyleUtils.textInputObjComponent;
      smallBox.input.width = "40px";
      smallBox.input.padding = "4px 4px 4px 4px";
      let CB = (v: string) => {
        updateCallback(parseFloat(v));
        let per = (parseFloat(v) - min) / amount;
        if (per < 0) {
          per = 0;
        }
        if (per > 1) {
          per = 1;
        }
        slider.setHandlePosition(per);
        val.text = v;
      }
      let xObj = ComponentUtils.createInputField(
        parent!,
        "",
        y,
        initalVal.toString(),
        //focus callback
        () => {

          focusCallback && focusCallback();
          startCallback && startCallback();
        },
        //end callback
        (v: string) => {
          if (!v) {
            v = "0";
          }
          //if v is a string
          if (typeof v === "string") {
            v = v.trim();
          }
          if (isNaN(parseFloat(v))) {
            v = "0";
          }
          CB(v);

        },
        //blur callback
        (v: string) => {
          if (!v) {
            v = "0";
          }
          if (typeof v === "string") {
            v = v.trim();
          }
          if (isNaN(parseFloat(v))) {
            v = "0";
          }
          CB(v);
          blurCallback && blurCallback();
        },
        //delta callback
        (delta: number) => {

        }, true, false, null, smallBox
      );
      xObj.input.position.set(slider.view.x + slider.view.width + 10, y);
      input = xObj.input;
    }


    return { slider: slider, label: label, input: input };
  }

  static createGradientSlider(
    parent: PIXI.Container,
    name: string,
    min: number,
    max: number,
    initalVal1: number,
    initalVal2: number,
    color1: number,
    color2: number,
    y: number,
    intigersOnly: boolean,
    percentageCallback: Function,
    color1Callback: Function,
    color2Callback: Function,
    sliderWidth: number = 150
  ): GradientSlider {
    this.createLabel(parent, name, y);
    y += ComponentSpacing.LABEL_SPACE;
    let amount = max - min;
    let val1 = this.createLabel(parent, initalVal1.toString(), y);
    let val2 = this.createLabel(parent, initalVal2.toString(), y);
    let slider: GradientSlider = new GradientSlider(sliderWidth, color1, color2, color1Callback, color2Callback);
    slider.setLabel(val1);
    slider.setHandle1Position(initalVal1 / 1);
    slider.setHandle2Position(initalVal2 / 1);
    slider.setPercentageCallback((t: number) => {
      let res1 = Number(((slider.getHandle1tPercent() * amount) + min).toFixed(2));
      let res2 = Number(((slider.getHandle2tPercent() * amount) + min).toFixed(2));
      if (intigersOnly) {
        res1 = Math.round(res1);
        res2 = Math.round(res2);
      }
      initalVal1 = res1;
      initalVal2 = res2;
      val1.text = res1.toString();
      val2.text = res2.toString();
      percentageCallback(res1, res2);
    });

    slider.view.position.set(50, y + val1.height / 2);
    parent!.addChild(slider.view);
    val2.x = slider.view.x + slider.view.width + 10;

    (slider.view as any).removeAllListeners = () => {
      slider.removeAllListeners();
    }

    return slider;
  }

  static createTextureButton(texture: PIXI.Texture<PIXI.Resource> | null, y: number, parent: PIXI.Container, callback: Function): PIXI.Sprite {
    let btn: PIXI.Sprite = new PIXI.Sprite(texture || PIXI.Texture.WHITE);
    btn.position.set(10, y);
    btn.y = y;
    btn.interactive = true;
    btn.on("pointerover", () => {
      btn!.tint = 0xaaaaaa;
    });
    btn.on("pointerout", () => {
      btn!.tint = 0xffffff;
    });
    btn.on("pointerdown", () => {
      callback();
    });
    btn.cursor = "pointer";
    parent!.addChild(btn);

    return btn;
  }

  static createSectionToggle(
    parent: PIXI.Container,
    name: string,
    y: number,
    initialVal: boolean,
    callback: Function
  ): { toggle: SectionButton, label: PIXI.Text } {
    const toggle = new SectionButton({
      x: 15,
      y: y,
      selected: initialVal,
      onChange: (selected) => {
        callback(selected);
      },
    });

    const label = new PIXI.Text(name, {
      fontSize: 12,
      fontWeight: "normal",
      fill: StyleUtils.SectionHeaderColor,
    });
    label.resolution = 2;
    label.position.set(toggle.view.x + 14, y);
    toggle.view.y = y + label.height / 2;

    const divider = new PIXI.Graphics();
    divider.lineStyle(1, StyleUtils.DividerColor, 1);
    divider.moveTo(5, y + label.height + 4);
    divider.lineTo(230, y + label.height + 4);

    parent.addChild(toggle.view, label, divider);
    return { toggle, label };
  }



  static createToggle(
    parent: PIXI.Container,
    name: string,
    y: number,
    initialVal: boolean,
    callback: Function
  ): { toggle: MyRadioBtn, label: PIXI.Text } {
    let label = this.createLabel(parent, name, y);
    label.style.align = "left";
    const toggle = new MyRadioBtn({
      x: 15,
      y: y,
      selected: initialVal,
      onChange: (selected) => {
        //DebugUtils.log("Radio Button Selected:", selected);
        callback(selected);
      },
    });
    (toggle as any).label = label;
    toggle.view.y = y + (label.height / 2);
    label.x = toggle.view.x + (toggle.view.width / 2) + 5;
    parent!.addChild(toggle.view);
    return { toggle: toggle, label: label };
  }

  static createColorPicker(
    parent: PIXI.Container,
    name: string,
    y: number,
    startColor: number | string,
    callback: Function,
    x: number = 0
  ) {
    let label = this.createLabel(parent, name, y);
    label.x += x;
    let colorField = new PIXI.Graphics();
    colorField.beginFill(startColor);
    colorField.drawRect(0, 0, 40, 20);
    colorField.endFill();
    colorField.interactive = true;
    colorField.position.set(label.x + label.width + 10, y);

    if (typeof startColor === "number") {
      startColor = "#" + startColor.toString(16).padStart(6, "0");
    }

    colorField.on(MouseEvents.POINTER_DOWN, () => {
      let model = Model.getInstance();
      this.colorPicker.show(model.mouseX, model.mouseY, (color: string) => {
        let c = parseInt(color.replace("#", ""), 16);
        startColor = color;
        if (!colorField.destroyed && colorField.parent) {
          colorField.clear(); // Remove previous drawing
          colorField.beginFill(c); // Set new color
          colorField.drawRect(0, 0, 40, 20);
          colorField.endFill();
        }
        //DebugUtils.log("color " + color, c);
        callback(c);
        //txt.style.fill = c;
      }, startColor as string);
    });

    parent!.addChild(colorField);
  }

  static attachToolTip(target: PIXI.DisplayObject, text: string,) {
    if (!target) return;
    target.interactive = true;
    //target.removeAllListeners();
    target.on(MouseEvents.POINTER_OVER, () => {
      let model = Model.getInstance();
      const view = ToolTip.createTooltip(text);
      // createTooltip returns undefined when help data isn't loaded yet or this key
      // has no entry — addChild(undefined) would crash inside PIXI (reading child.parent).
      if (!view) {
        return;
      }
      model.stage!.addChild(view);
      ToolTip.hoveringOverTarget = target;
    });
    target.on(MouseEvents.POINTER_OUT, () => {
      if (ToolTip.hoveringOverTarget === target) {
        ToolTip.hoveringOverTarget = null;
      }
    });

    if (!ToolTip.wheelListenerAdded) {
      ToolTip.wheelListenerAdded = true;
      document.addEventListener("wheel", (event: WheelEvent) => {
        ToolTip.hoveringOverTarget = null;
      });
    }

  }

}
