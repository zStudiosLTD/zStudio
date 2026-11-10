import * as PIXI from 'pixi.js';
import { ExtraFontData } from "./FontUtils";


export class TextureData {
	public static BLEED_RIGHT: number = 1;
	public static BLEED_BOTTOM: number = 2;
	public static BLEED_LEFT: number = 4;
	public static BLEED_TOP: number = 8;
	public static BLEED_BOTTORIGHT: number = TextureData.BLEED_RIGHT + TextureData.BLEED_BOTTOM;
	public static BLEED_ALL: number = TextureData.BLEED_RIGHT + TextureData.BLEED_BOTTOM + TextureData.BLEED_LEFT + TextureData.BLEED_TOP;

	public img: PIXI.Sprite | null = null;
	public parentLikage: string;

	public textureRect: PIXI.Rectangle | null = null;
	public source: string | null = null;
	public extraData: ExtraFontData | null = null;
	public bleedingFlags: number = 0;

	constructor(_img: PIXI.Sprite | null, _parentLikage: string) {
		this.img = _img;
		this.parentLikage = _parentLikage;
	}

}

