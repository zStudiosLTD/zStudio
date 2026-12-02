import * as PIXI from "pixi.js"; // Import the 'PIXI' module
import { BitmapFontLocked } from "../../Interfaces";
import { Model } from "../Model";
import { BaseController } from "./BaseController";
import { UIUtils } from "../utils/UIUtils";
import { StyleUtils, TextInputObj } from "../utils/StyleUtils";
import TextInput from "../components/text-input";
import { SelectionManager } from "./SelectionManager";
import { Assets } from "pixi.js";
import { AssetsMap } from "../utils/AssetsMap";
import { UndoManager, UndoTaskType, TextStyleUndoData } from "../UndoManager";
import { GlobalEventDispatcher } from "../GlobalEventDispatcher";

export type TextType = "inputField" | "textField" | "bitmapText" | "bitmapFontLocked";

//let input = new TextInput(Model.inputObj);

export class BitmapTextGradientData {
  public colors: Array<number> = [0xffffff, 0x000000];
  public percentages: Array<number> = [0, 1];
  public fillGradientType: PIXI.TEXT_GRADIENT.LINEAR_VERTICAL | PIXI.TEXT_GRADIENT.LINEAR_HORIZONTAL = PIXI.TEXT_GRADIENT.LINEAR_VERTICAL;

  setPercentage(index: number, value: number): void {
    if (index >= 0 && index < this.percentages.length) {
      if (value === 1) {
        let a = 1;
      }
      this.percentages[index] = value;
    }
  }

  getPercentages(): Array<number> {
    return this.percentages;
  }

  getPercentage(index: number): number {
    if (index >= 0 && index < this.percentages.length) {
      return this.percentages[index];
    }
    return -1;
  }

  setColor(index: number, value: number): void {
    if (index >= 0 && index < this.colors.length) {
      this.colors[index] = value;
    }
  }

  getColor(index: number): number {
    if (index >= 0 && index < this.colors.length) {
      return this.colors[index];
    }
    return -1;
  }

}

export type FillType = "solid" | "gradient";

export class TextController extends BaseController {

  private bitmapFontData: BitmapFontLocked | null = null;
  public fillTypes: Array<string> = ["solid", "gradient"];
  private currFillType: FillType = "solid";
  private btgd: BitmapTextGradientData | null = null;

  private static originalFontMetrics: Map<string, {
    lineHeight: number;
    chars: Map<number, { xOffset: number; yOffset: number; xAdvance: number }>;
  }> = new Map();
  private solidFillColor: number = StyleUtils.DefaultColor;
  public textInputObj: TextInputObj | null = null;
  public type: TextType = "textField"; // Default type is textField
  constructor(txt: string = "New Textfield", style: PIXI.TextStyle = StyleUtils.defaultNewTextItemStyle, type: TextType = "textField") {
    super();

    this.type = type;
    let tf: PIXI.Text | TextInput | PIXI.BitmapText;

    if (type === "textField" || type === "bitmapText") {
      tf = new PIXI.Text(txt, UIUtils.copyStyle(style));
      tf.resolution = 2;
      this.setTextAlign("center");
      if (style.fillGradientStops && style.fillGradientStops.length >= 2 && style.fill && (style.fill as any).length >= 2) {
        this.setGradientData({ percentages: style.fillGradientStops, fillGradientType: style.fillGradientType, colors: style.fill });
        this.setCurrentFillType("gradient");
      }
      else {
        this.setSolidColorFill(style.fill as number);
        this.setCurrentFillType("solid");
      }
    }
    else if (type === "bitmapFontLocked") {
      if (PIXI.BitmapFont.available[style.fontFamily as string]) {
        tf = new PIXI.BitmapText(txt, {
          fontName: style.fontFamily as string
        });
        this.view = tf;
        tf.resolution = 2;
        this.setTextAlign("center");
      } else {
        throw new Error("Bitmap font not loaded: " + style.fontFamily);

      }
    }
    else {
      this.textInputObj = StyleUtils.textInputObj;
      tf = new TextInput(this.textInputObj);
      tf.text = txt;
    }

    tf.name = "label";
    this.view = tf;
    if (!this.view.name) {
      this.view.name = "instance_" + Model.getInstanceCount();
    }
    if (!this.btgd) {
      this.btgd = new BitmapTextGradientData();
      this.btgd.setColor(0, StyleUtils.DefaultColor);
      this.btgd.setColor(1, StyleUtils.Black);
      this.btgd.setPercentage(0, 0.1);
      this.btgd.setPercentage(1, 0.9);
    }



    this.setView(tf);
  }

  public setBitmapFontData(data: BitmapFontLocked): void {
    this.bitmapFontData = data;
    this.captureOriginalFontMetrics(data.fontName);
  }

  private captureOriginalFontMetrics(fontName: string): void {
    if (TextController.originalFontMetrics.has(fontName)) return;
    const font = PIXI.BitmapFont.available[fontName];
    if (!font) return;
    const chars = new Map<number, { xOffset: number; yOffset: number; xAdvance: number }>();
    for (const code in font.chars) {
      const c = (font.chars as any)[code];
      if (c) chars.set(Number(code), { xOffset: c.xOffset, yOffset: c.yOffset, xAdvance: c.xAdvance });
    }
    TextController.originalFontMetrics.set(fontName, { lineHeight: font.lineHeight, chars });
  }

  public applyBitmapFontMetrics(
    xOffsetDelta: number,
    yOffsetDelta: number,
    xAdvanceDelta: number,
    lineHeightDelta: number
  ): void {
    if (!this.bitmapFontData) return;
    const fontName = this.bitmapFontData.fontName;
    const font = PIXI.BitmapFont.available[fontName];
    if (!font) return;
    this.captureOriginalFontMetrics(fontName);
    const originals = TextController.originalFontMetrics.get(fontName)!;
    (font as any).lineHeight = originals.lineHeight + lineHeightDelta;
    for (const code in font.chars) {
      const c = (font.chars as any)[code];
      const orig = originals.chars.get(Number(code));
      if (c && orig) {
        c.xOffset = orig.xOffset + xOffsetDelta;
        c.yOffset = orig.yOffset + yOffsetDelta;
        c.xAdvance = orig.xAdvance + xAdvanceDelta;
      }
    }
    this.bitmapFontData.xOffsetDelta = xOffsetDelta;
    this.bitmapFontData.yOffsetDelta = yOffsetDelta;
    this.bitmapFontData.xAdvanceDelta = xAdvanceDelta;
    this.bitmapFontData.lineHeightDelta = lineHeightDelta;
    // Force BitmapText to re-layout
    const tf = this.view as PIXI.BitmapText;
    if (tf instanceof PIXI.BitmapText) {
      const t = tf.text;
      tf.text = '';
      tf.text = t;
    }
  }

  public getBitmapFontLockedObject(): BitmapFontLocked | null {
    if (this.bitmapFontData) {
      this.bitmapFontData.x = this.view!.x;
      this.bitmapFontData.y = this.view!.y;
    }

    return this.bitmapFontData;
  }

  public setGradientData(data: any): void {
    if (data instanceof BitmapTextGradientData) {
      this.btgd = data;
    }
    else {
      this.btgd = new BitmapTextGradientData();
      this.btgd.colors = data.colors;
      this.btgd.percentages = data.percentages;
      this.btgd.fillGradientType = data.fillGradientType;
    }

  }

  getProps(): any {
    if (this.view instanceof PIXI.Text) {
      // Convert PIXI.Text to TextInput if type is inputField
      let tf = this.view as PIXI.Text;
      let obj = JSON.parse(JSON.stringify(tf.style));
      return { type: "textStyle", data: new PIXI.TextStyle(obj) };
    }
    if (this.view instanceof TextInput) {
      let input = this.view as TextInput;
      //return JSON.parse(JSON.stringify(input.style));
    }
    return null

  }

  override onDownPressed(key: string) { }
  override onUpPressed(key: string) { }
  override onLeftPressed(key: string) { }
  override onRightPressed(key: string) { }


  static isText(obj: PIXI.DisplayObject): boolean {
    return obj instanceof PIXI.Text || obj instanceof TextInput || obj instanceof PIXI.BitmapText;
  }

  public getInputObj(): TextInputObj | null {
    return this.textInputObj;
  }

  public override isVisual(): boolean {
    return true; // SpriteController is always a visual
  }

  public setInputObj(inputObj: TextInputObj): void {
    this.textInputObj = inputObj;
  }

  public setType(type: TextType): void {
    if (this.type === type) {
      return; // No change needed
    }
    this.type = type;
    let parent = this.view ? this.view.parent : null;
    // Re-insert at the same stacking position rather than on top of the siblings.
    const index = parent && this.view ? parent.getChildIndex(this.view) : -1;
    if (this.view instanceof TextInput || type === "inputField") {
      if (this.view) {
        AssetsMap.delete(this.view);
        SelectionManager.getInstance().removeDragTarget(this.view);
        this.view.removeFromParent(); // Reset the view
      }
      if (this.view instanceof PIXI.Text) {
        // Convert PIXI.Text to TextInput if type is inputField
        if (type === "inputField") {

          if (!this.textInputObj) {
            this.textInputObj = StyleUtils.textInputObj;
          }
          const input = new TextInput(this.textInputObj);
          //input.disabled = true;
          input.text = (this.view as PIXI.Text).text;
          input.name = this.view.name;
          this.setView(input);
        }
      } else if (this.view instanceof TextInput) {
        // Convert TextInput to PIXI.Text if type is textField
        if (type === "textField" || type === "bitmapText") {
          const text = new PIXI.Text((this.view as TextInput).text, StyleUtils.inputTextStyle);
          text.resolution = 2;
          text.name = this.view.name;
          this.setTextAlign("center");
          this.setView(text);
        }
      }



      if (parent) {
        if (index >= 0) parent.addChildAt(this.view!, Math.min(index, parent.children.length));
        else parent.addChild(this.view!);
      }
      AssetsMap.set(this.view!, this);
      this.addListeners();
    }

  }

  public getCurrentFillType(): FillType {
    return this.currFillType;
  }

  public setCurrentFillType(fillType: FillType): void {
    this.currFillType = fillType;

  }

  public getGradientData(): BitmapTextGradientData | null {
    return this.btgd;
  }

  public setSolidColorFill(color: number): void {
    this.solidFillColor = color;
  }

  public getSolidColorFill(): number {
    return this.solidFillColor;
  }

  protected onDoubleClick(e: any): void {
  }

  override dragging() { }
  override rotate() { }
  override onResize() { }
  override moveAxis() { }




  saveStyleUndo(propogate: boolean = true): void {
    if (!(this.view instanceof PIXI.Text)) {
      return;
    }
    let textSprite = this.view as PIXI.Text;
    let styleClone = textSprite.style.clone();
    UndoManager.addFunction({
      type: UndoTaskType.UNDO_TEXT_STYLE_CHANGE,
      timestamp: Date.now(),
      data: { oldStyle: styleClone, controller: this } as TextStyleUndoData
    });
    if (propogate) {
      GlobalEventDispatcher.getInstance().dispatchEvent("PROPOGATE_SAVE_STYLE_UNDO", { controller: this, view: this.view });
    }

  }

  public applyFill(recordUndo: boolean = true): void {
    if (!(this.view instanceof PIXI.Text)) {
      return;
    }
    if (recordUndo) {
      this.saveStyleUndo();
    }
    let textSprite = this.view as PIXI.Text;
    if (this.currFillType === "gradient") {
      textSprite.style.fill = [this.btgd!.getColor(0), this.btgd!.getColor(1)];
      textSprite.style.fillGradientStops = [this.btgd!.getPercentage(0), this.btgd!.getPercentage(1)];
    }
    else {
      textSprite.style.fill = this.solidFillColor;
    }
  }

  public moveDragTarget() { }


  public setStyle(style: PIXI.TextStyle, recordUndo: boolean = true): void {
    if (this.view) {
      if (this.type === "inputField") {
        //let textInput = this.view as TextInput;
        //textInput.style = style;
      }
      else {
        let textSprite = this.view as PIXI.Text;
        if (recordUndo) {
          this.saveStyleUndo();
        }

        textSprite.style = style;

        if (style.fillGradientStops && style.fillGradientStops.length >= 2 && style.fill && (style.fill as any).length >= 2) {
          this.setGradientData({ percentages: style.fillGradientStops, fillGradientType: style.fillGradientType, colors: style.fill });
          this.setCurrentFillType("gradient");
        }
        else {
          this.setSolidColorFill(style.fill as number);
          this.setCurrentFillType("solid");
        }
      }

    }
  }

  public setText(text: string) {
    if (this.view) {
      let textSprite = this.view as PIXI.Text;
      textSprite.text = text;
      this.updateHitArea(textSprite);

      if (this.view instanceof PIXI.BitmapText) {
        this.bitmapFontData!.text = text;
      }
    }
  }

  setTextAlign(align: PIXI.TextStyleAlign): void {
    if (!this.view) {
      return;
    }
    let anchorX = 0;
    let anchorY = 0;
    if (this.view instanceof TextInput) {
      let input = this.view as TextInput;
      input.setInputStyle("textAlign", align);
      this.getInputObj()!.input.textAlign = align;
      return;
    }
    else if (this.view instanceof PIXI.BitmapText) {
      let bt = this.view as PIXI.BitmapText;
      if (align === "left") {
        anchorX = 0;
        anchorY = 0.5;
      }
      else if (align === "center") {
        anchorX = 0.5;
        anchorY = 0.5;

      }
      else if (align === "right") {
        anchorX = 1;
        anchorY = 0.5;
      }
      bt.align = align;
      if (this.bitmapFontData) this.bitmapFontData!.align = align;
    }
    else if ((this.view instanceof PIXI.Text)) {
      let txt = this.view as PIXI.Text;
      if (txt!.style) {
        txt!.style.align = align;
        if (align === "left") {
          anchorX = 0;
          anchorY = 0.5;
        }
        else if (align === "center") {
          anchorX = 0.5;
          anchorY = 0.5;
        }
        else if (align === "right") {
          anchorX = 1;
          anchorY = 0.5;
        }
      }
    }
    this.setAnchor(anchorX, anchorY);

  }

  setAnchor(anchorX: number, anchorY: number): void {
    if (!this.view) {
      return;
    }
    let txt = this.view as PIXI.Text;
    if (txt.anchor) {
      txt.anchor.x = anchorX;
      txt.anchor.y = anchorY;
    }
    if (this.view instanceof PIXI.BitmapText && this.bitmapFontData) {
      this.bitmapFontData.textAnchorX = anchorX;
      this.bitmapFontData.textAnchorY = anchorY;
    }

  }

  override setTransformByOrientation(): void {
  }
  //override drawPivotPoint() {}
}
