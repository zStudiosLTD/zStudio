import * as PIXI from "pixi.js";
import { Model } from "../Model";
import { ColorChanger } from "./ColorChanger";

export interface InputBoxStyle {
  fill: number;
  rounded?: number;
  stroke?: {
    color: number;
    width: number;
  }
}

export type StyleType = "anchor" | "sprite" | "textField" | "btn" | "asset" | "state" | "toggle" | "none" | "slider" | "scrollBar" | "fullScreen" | "animation" | "animatedSprite";

export interface TextInputObj {
  input: {
    fontFamily: string;
    fontSize: string;
    padding: string;
    width: string;
    color: string | number;
    fontWeight?: string;//need to do this
    textAlign: string;//need to do this
    multiline?: boolean;
    height?: string;
  };
  box: {
    default: InputBoxStyle;
    focused: InputBoxStyle;
    disabled: InputBoxStyle;
  };
};

export interface PaletteColors {
  ContainerColor: number;
  TextFieldColor: number;
  SpriteColor: number;
  AnchoredColor: number;
  ButtonColor: number;
  DefaultColor: number;

  SelectionBoxColor: number;
  CrosshairColor: number;

  BrightGreen: number;

  GuideColor: number;
  AssetSizeIndicationColor: number;

  StageColor: number;

  AnchorColor: number;

  PanelOutlineColor: number;
  PanelBGColor: number;
  PanelScrollBarColor: number;
  Black: number;
  PanelTopBarColor: number;


  RedColor: number;
}

/**
 * Design token enum — edit these hex values to retheme the entire PIXI canvas.
 * For HTML pages, edit the matching CSS variables in src/assets/theme.css.
 * The comment on each line shows the corresponding CSS variable name.
 */
export enum DefaultTheme {
  // ── Canvas / scene ────────────────────────────────────────────────────
  StageColor = 0x4A4A4A,          // neutral dark scene background
  SelectionBoxColor = 0xFBBB1A,   // golden — selection handles       [--accent]
  CrosshairColor = 0xFBBB1A,      // golden crosshair                  [--accent]
  GuideColor = 0xFBBB1A,          // golden snap guides                [--accent]
  AssetSizeIndicationColor = 0xFBBB1A,
  AlignmentLineColor = 0xE8E8E8,  // snapping / alignment overlay lines  [--text]
  HoverHighlightColor = 0xFECC44, // hover outline on canvas   [--accent-light]

  // ── Entity type colours ───────────────────────────────────────────────
  ContainerColor = 0xFFE08A,      // soft golden                [--accent-lighter]
  TextFieldColor = 0x60A5FA,      // blue-400 (distinct secondary)
  SpriteColor = 0xFBBB1A,         // golden                     [--amber]
  AnchoredColor = 0x34D399,       // emerald-400                [--green]
  ButtonColor = 0x60A5FA,         // blue-400
  BrightGreen = 0x34D399,         // emerald                    [--green]
  AnchorColor = 0x4ADE80,         // bright green anchors
  SlotDropColor = 0x34D399,       // hierarchy slot drop-target text [--green]

  // ── Panel chrome ──────────────────────────────────────────────────────
  PanelBGColor = 0x242424,        // panel body          [--surface-raised]
  PanelTopBarColor = 0x111111,    // panel title bar     [--topbar]
  PanelOutlineColor = 0x444444,   // panel border        [--border]
  PanelScrollBarColor = 0x3A3A3A, // scrollbar thumb
  ToolTipColor = 0x242424,        // tooltip background  [--surface-raised]
  DarkGrey = 0x444444,            // alias for border    [--border]

  // ── Input fields (box style) ──────────────────────────────────────────
  InputBGColor = 0x1E1E1E,        // input default bg    [--surface-input]
  InputBGFocused = 0x282828,      // input focused bg    [--surface-focus]
  InputBGDisabled = 0x161616,     // input disabled bg   [--surface-disabled]
  InputBorderColor = 0x3D3D3D,    // input default border[--border-input]

  // ── Accent ────────────────────────────────────────────────────────────
  AccentColor = 0xFBBB1A,         // primary golden      [--accent]
  AccentHoverColor = 0xE5A800,    // button hover        [--accent-hover]
  AccentLightColor = 0xFECC44,    // headings, logo      [--accent-light]

  // ── Text ──────────────────────────────────────────────────────────────
  DefaultColor = 0xF8F8F8,        // near-white (icon tints, bright text)
  TextColor = 0xE8E8E8,           // primary body text   [--text]
  MutedTextColor = 0xAAAAAA,      // secondary text      [--text-muted]
  SubtleTextColor = 0x888888,     // captions            [--text-subtle]
  FaintTextColor = 0x666666,      // footer, metadata    [--text-faint]
  HeadingColor = 0xFECC44,        // panel headings      [--accent-light]
  SectionHeaderColor = 0xA8C4D8,  // collapsible section header text
  DividerColor = 0x444444,        // horizontal section divider line
  LinkColor = 0xFBBB1A,           // link / interactive text

  // ── Icon tints ────────────────────────────────────────────────────────
  IconTintNormal = 0xE8E8E8,      // icon default state  [--text]
  IconTintHover = 0xFECC44,       // icon hover state    [--accent-light]
  IconTintPressed = 0xE5A800,     // icon pressed state  [--accent-hover]
  DisabledIconTint = 0x555555,    // icon disabled state

  // ── Button chrome (site palette: a.button) ────────────────────────────
  ButtonBGColor = 0x007ACC,       // site primary button bg  #007acc
  ButtonBGHover = 0x005FA3,       // site button :hover      #005fa3

  // ── Semantic ──────────────────────────────────────────────────────────
  Black = 0x000000,
  RedColor = 0xF43F5E,            // rose-500            [--red]
  TimelinePlaceHeadColor = 0xFBBB1A, // golden           [--amber]
}



export class StyleUtils {

  // ── Canvas / scene ──────────────────────────────────────────────────────
  public static StageColor = DefaultTheme.StageColor;
  public static SelectionBoxColor = DefaultTheme.SelectionBoxColor;
  public static CrosshairColor = DefaultTheme.CrosshairColor;
  public static GuideColor = DefaultTheme.GuideColor;
  public static AssetSizeIndicationColor = DefaultTheme.AssetSizeIndicationColor;
  public static AlignmentLineColor = DefaultTheme.AlignmentLineColor;
  public static HoverHighlightColor = DefaultTheme.HoverHighlightColor;

  // ── Entity type colours ──────────────────────────────────────────────────
  public static ContainerColor = DefaultTheme.ContainerColor;
  public static TextFieldColor = DefaultTheme.TextFieldColor;
  public static SpriteColor = DefaultTheme.SpriteColor;
  public static AnchoredColor = DefaultTheme.AnchoredColor;
  public static ButtonColor = DefaultTheme.ButtonColor;
  public static DefaultColor = DefaultTheme.DefaultColor;
  public static BrightGreen = DefaultTheme.BrightGreen;
  public static AnchorColor = DefaultTheme.AnchorColor;
  public static SlotDropColor = DefaultTheme.SlotDropColor;

  // ── Panel chrome ─────────────────────────────────────────────────────────
  public static PanelBGColor = DefaultTheme.PanelBGColor;
  public static PanelTopBarColor = DefaultTheme.PanelTopBarColor;
  public static PanelOutlineColor = DefaultTheme.PanelOutlineColor;
  public static PanelScrollBarColor = DefaultTheme.PanelScrollBarColor;
  public static ToolTipColor = DefaultTheme.ToolTipColor;
  public static DarkGrey = DefaultTheme.DarkGrey;
  public static Black = DefaultTheme.Black;

  // ── Input fields ─────────────────────────────────────────────────────────
  public static InputBGColor = DefaultTheme.InputBGColor;
  public static InputBGFocused = DefaultTheme.InputBGFocused;
  public static InputBGDisabled = DefaultTheme.InputBGDisabled;
  public static InputBorderColor = DefaultTheme.InputBorderColor;

  // ── Accent ───────────────────────────────────────────────────────────────
  public static AccentColor = DefaultTheme.AccentColor;
  public static AccentHoverColor = DefaultTheme.AccentHoverColor;
  public static AccentLightColor = DefaultTheme.AccentLightColor;

  // ── Text ─────────────────────────────────────────────────────────────────
  public static TextColor = DefaultTheme.TextColor;
  public static MutedTextColor = DefaultTheme.MutedTextColor;
  public static SubtleTextColor = DefaultTheme.SubtleTextColor;
  public static FaintTextColor = DefaultTheme.FaintTextColor;
  public static HeadingColor = DefaultTheme.HeadingColor;
  public static SectionHeaderColor = DefaultTheme.SectionHeaderColor;
  public static DividerColor = DefaultTheme.DividerColor;
  public static LinkColor = DefaultTheme.LinkColor;

  // ── Icon tints ───────────────────────────────────────────────────────────
  public static IconTintNormal = DefaultTheme.IconTintNormal;
  public static IconTintHover = DefaultTheme.IconTintHover;
  public static IconTintPressed = DefaultTheme.IconTintPressed;
  public static DisabledIconTint = DefaultTheme.DisabledIconTint;

  // ── Semantic ─────────────────────────────────────────────────────────────
  public static RedColor = DefaultTheme.RedColor;
  public static TimelinePlaceHeadColor = DefaultTheme.TimelinePlaceHeadColor;

  /**
   * CSS string equivalents of the above PIXI hex values.
   * Use these when setting HTML/DOM inline styles from TypeScript
   * (e.g. in MyDropDown.ts, tooltips, etc.).
   * Maps 1-to-1 with DefaultTheme and with the CSS variables in theme.css.
   */
  public static readonly HtmlTheme = {
    // Surfaces
    bg:               '#0D0D0D',
    surface:          '#1A1A1A',
    surfaceRaised:    '#242424',
    surfaceOverlay:   '#1F1F1F',
    surfaceInput:     '#1E1E1E',
    surfaceFocus:     '#282828',
    surfaceDisabled:  '#161616',
    topbar:           '#111111',
    // Borders
    border:           '#444444',
    borderSubtle:     '#333333',
    borderInput:      '#3D3D3D',
    // Accent — Golden Yellow
    accent:           '#FBBB1A',
    accentHover:      '#E5A800',
    accentLight:      '#FECC44',
    accentLighter:    '#FFE08A',
    accentSoftBg:     'rgba(251,187,26,0.10)',
    accentDimBg:      'rgba(251,187,26,0.06)',
    // Text
    text:             '#E8E8E8',
    textMuted:        '#AAAAAA',
    textSubtle:       '#888888',
    textFaint:        '#666666',
    textDim:          '#5E5E5E',
    textGhost:        '#404040',
    textSelected:     '#FFE08A',
    heading:          '#FECC44',
    link:             '#FBBB1A',
    // Button chrome (site palette: a.button = #007acc)
    buttonBg:         '#007ACC',
    buttonBgHover:    '#005FA3',
    buttonText:       '#FFFFFF',
    // Semantic
    red:              '#F43F5E',
    amber:            '#FBBB1A',
    green:            '#34D399',
    slotDrop:         '#34D399',
    // Icon tints (as CSS color strings)
    iconNormal:       '#E8E8E8',
    iconHover:        '#FECC44',
    iconDisabled:     '#555555',
  } as const;

  private static ReturnColor(color: number): number {
    return color;
  }

  // How much the stage background blends toward white per level of drill-down depth.
  // Kept small so nested templates read as subtly "closer" without the effect
  // overpowering whatever base color the user picked for the scene.
  public static StageDepthTintStep = 0.03;

  // StageColor is the user-facing base color (set via the Scene inspector); this
  // derives the actual color to paint the renderer background with, blending StageColor
  // toward white by an amount that grows with `depth` (0 = at the scene root, no tint).
  public static getDepthTintedStageColor(depth: number): number {
    const amount = Math.max(0, depth) * StyleUtils.StageDepthTintStep;
    return ColorChanger.lightenTowardWhite(StyleUtils.StageColor, amount);
  }


  //orange color

  public static get style(): PIXI.TextStyle {
    let style = new PIXI.TextStyle({
      fontFamily: 'Arial',
      fontSize: 13,
      fill: '#D4D4E8',
      wordWrap: false, breakWords: false,
      lineJoin: 'round',
    });
    return style;
  }

  public static get styleSelected(): PIXI.TextStyle {
    let style = new PIXI.TextStyle({
      fontFamily: 'Arial',
      fontSize: 13,
      fill: '#C4B5FD',
      lineJoin: 'round',
      wordWrap: false, breakWords: false
    });
    return style;
  }

  public static get defaultNewTextItemStyle(): PIXI.TextStyle {
    return new PIXI.TextStyle(Model.defaultFontStyle);
  }

  public static get inputTextStyle(): PIXI.TextStyle {
    return new PIXI.TextStyle(Model.defaultFontStyle);
  }

  public static get multiLineTextInputObjComponent(): TextInputObj {
    return {
      input: {
        fontFamily: 'Arial',
        fontSize: '13px',
        padding: '8px',
        width: '200px',
        color: StyleUtils.HtmlTheme.text,
        textAlign: 'left',
        height: '100px',
        multiline: true,
      },
      box: {
        default:  { fill: DefaultTheme.InputBGColor,    rounded: 8, stroke: { color: DefaultTheme.InputBorderColor, width: 1 } },
        focused:  { fill: DefaultTheme.InputBGFocused,  rounded: 8, stroke: { color: DefaultTheme.AccentColor,      width: 2 } },
        disabled: { fill: DefaultTheme.InputBGDisabled, rounded: 8 }
      }
    }
  }

  public static get textInputObjComponent(): TextInputObj {
    return {
      input: {
        fontFamily: 'Arial',
        fontSize: '13px',
        padding: '8px',
        width: '200px',
        color: StyleUtils.HtmlTheme.text,
        textAlign: 'left',
      },
      box: {
        default:  { fill: DefaultTheme.InputBGColor,    rounded: 8, stroke: { color: DefaultTheme.InputBorderColor, width: 1 } },
        focused:  { fill: DefaultTheme.InputBGFocused,  rounded: 8, stroke: { color: DefaultTheme.AccentColor,      width: 2 } },
        disabled: { fill: DefaultTheme.InputBGDisabled, rounded: 8 }
      }
    }
  }

  public static get textInputObj(): TextInputObj {
    return {
      input: {
        fontFamily: 'Arial',
        fontSize: '13px',
        padding: '8px',
        width: '200px',
        color: StyleUtils.HtmlTheme.text,
        textAlign: 'left',
      },
      box: {
        default:  { fill: DefaultTheme.InputBGColor,    rounded: 8, stroke: { color: DefaultTheme.InputBorderColor, width: 1 } },
        focused:  { fill: DefaultTheme.InputBGFocused,  rounded: 8, stroke: { color: DefaultTheme.AccentColor,      width: 2 } },
        disabled: { fill: DefaultTheme.InputBGDisabled, rounded: 8 }
      }
    }
  }





  public static getStyle(styleType: StyleType): PIXI.TextStyle {

    let styles = {
      btn: StyleUtils.ButtonColor,
      anchor: StyleUtils.AnchoredColor,
      sprite: StyleUtils.SpriteColor,
      textField: StyleUtils.TextFieldColor,
      asset: StyleUtils.ContainerColor,
      state: StyleUtils.SpriteColor,
      toggle: StyleUtils.ButtonColor,
      none: StyleUtils.ContainerColor,
      slider: StyleUtils.SpriteColor,
      scrollBar: StyleUtils.ButtonColor,
      fullScreen: StyleUtils.ContainerColor,
      animation: StyleUtils.ContainerColor,
      animatedSprite: StyleUtils.SpriteColor,
    };


    let style: PIXI.TextStyle = StyleUtils.style;
    if (styles[styleType]) {
      style.fill = styles[styleType];
    }
    return style;
  }
}