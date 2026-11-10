import * as PIXI from "pixi.js";
import { FontData } from "./SceneExporter";
import { TextureData } from "./TextureData";
import { Model } from "../Model";

export class ExtraFontData {
	realWidth: number = 0;
	realHeight: number = 0;
	linkage: string = "";
}

export class FontUtils {

	public static getEmbeddedChars(text: string): string {
		let model = Model.getInstance();
		const lettersPattern = /[a-wyzA-WYZ]/g;
		const multiplierPattern = /[0123456789X]/g;
		const currencySymbols = model.serverConfig?.currencySymbols;

		let embeddedChars = "";
		let additionalChars = "";
		let existsCharsPattern: RegExp;

		if (
			text.search(multiplierPattern) !== -1 &&
			text.search(lettersPattern) === -1
		) {
			embeddedChars = "0123456789,.XMKBT ";
			existsCharsPattern = /[0-9,]/g;
			additionalChars = text.replace(existsCharsPattern, "");
			embeddedChars += additionalChars;
		} else if (text.search(lettersPattern) !== -1) {
			embeddedChars =
				"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ,.0123456789!?: ";
			existsCharsPattern = /[a-zA-Z,.0123456789]/g;
			additionalChars = text.replace(existsCharsPattern, "");
			embeddedChars += additionalChars;
		}
		if (currencySymbols) {
			//if the text contains one of the currency symbols, add all currency symbols to the embedded chars
			for (let i = 0; i < currencySymbols.length; i++) {
				if (text.indexOf(currencySymbols[i]) !== -1) {
					for (let j = 0; j < currencySymbols.length; j++) {
						if (embeddedChars.indexOf(currencySymbols[j]) === -1) {
							embeddedChars += currencySymbols[j];
						}
					}
					break;
				}
			}
		}

		return embeddedChars;
	}




	public static createFont(
		textHolder: PIXI.DisplayObject,
		tf: PIXI.Text,
		embeddedChars: string,
		id: string = "",
		uniqueFontName: string = ""
	): FontData | undefined {

		const metrics = tf.getLocalBounds();

		return {
			letterSpacing: tf.style.letterSpacing,
			textFormat: tf.style.clone(),
			filters: tf.filters,
			embeddedChars: embeddedChars,
			lineHeight: tf.style.lineHeight || Math.ceil(metrics.height),
			id: id,
			uniqueFontName: uniqueFontName,
			textureDataArray: [],
			charsAdvance: [],
			extraData: new ExtraFontData()

		};
	}

	public static getFontXMLNode(fontId: string, font: FontData, textureDataArray: TextureData[], taName: string, doc: XMLDocument, taWidth: number, taHeight: number): XMLDocument {
		// BMFont XML structure: <font><info/><common/><pages><page/></pages><chars><char/></chars><kernings><kerning/></kernings></font>
		const fontNode: Element = doc.createElement("font");
		doc.appendChild(fontNode);

		// <info>
		const infoNode: Element = doc.createElement("info");
		const fontName: string = Array.isArray(font.textFormat.fontFamily) ? font.textFormat.fontFamily.join(", ") : font.textFormat.fontFamily;
		const cutIndex: number = fontName.lastIndexOf(" ");
		const style: string = fontName.substr(cutIndex + 1);
		const fontSize = parseInt(font.textFormat.fontSize?.toString()) || 0;
		infoNode.setAttribute("face", fontId);
		infoNode.setAttribute("size", fontSize.toString());
		infoNode.setAttribute("bold", style === "Bold" ? "1" : "0");
		infoNode.setAttribute("italic", style === "Italic" ? "1" : "0");
		infoNode.setAttribute("charset", "");
		infoNode.setAttribute("unicode", "1");
		infoNode.setAttribute("stretchH", "100");
		infoNode.setAttribute("smooth", "1");
		infoNode.setAttribute("aa", "1");
		infoNode.setAttribute("padding", "0,0,0,0");
		infoNode.setAttribute("spacing", "1,1");
		// Optional: family and style
		// infoNode.setAttribute("family", fontName.substr(0, cutIndex));
		// infoNode.setAttribute("style", style);

		// <common>
		const commonNode: Element = doc.createElement("common");
		// Get actual texture size from first TextureData (assume all chars on one page)
		let actualScaleW = taWidth;
		let actualScaleH = taHeight;

		commonNode.setAttribute("lineHeight", font.lineHeight.toString());
		commonNode.setAttribute("base", font.lineHeight.toString());
		commonNode.setAttribute("scaleW", actualScaleW.toString());
		commonNode.setAttribute("scaleH", actualScaleH.toString());
		commonNode.setAttribute("pages", "1");
		commonNode.setAttribute("packed", "0");
		commonNode.setAttribute("alphaChnl", "0");
		commonNode.setAttribute("redChnl", "0");
		commonNode.setAttribute("greenChnl", "0");
		commonNode.setAttribute("blueChnl", "0");

		// <pages><page/></pages>
		const pagesNode: Element = doc.createElement("pages");
		const pageNode: Element = doc.createElement("page");
		pageNode.setAttribute("id", "0");
		pageNode.setAttribute("file", taName);
		pagesNode.appendChild(pageNode);

		// <chars count="N"><char .../></chars>
		const charsNode: Element = doc.createElement("chars");
		charsNode.setAttribute("count", textureDataArray.length.toString());
		// Try to account for stroke width in metrics
		const strokeWidth = (font.textFormat.strokeThickness || 0) * 0.5;
		// Use scaleW/scaleH from commonNode (default 512)
		for (let i = 0; i < textureDataArray.length; ++i) {
			const textureData = textureDataArray[i];
			const charNode = doc.createElement("char");
			const charCode = font.embeddedChars.charCodeAt(i);
			charNode.setAttribute("id", charCode.toString());
			if (textureData.textureRect) {
				// Use original atlas rect for frame
				const x = textureData.textureRect.x;
				const y = textureData.textureRect.y;
				const width = textureData.textureRect.width;
				const height = textureData.textureRect.height;
				charNode.setAttribute("x", x.toString());
				charNode.setAttribute("y", y.toString());
				charNode.setAttribute("width", width.toString());
				charNode.setAttribute("height", height.toString());
			} else {
				charNode.setAttribute("x", "0");
				charNode.setAttribute("y", "0");
				charNode.setAttribute("width", "0");
				charNode.setAttribute("height", "0");
			}
			// xoffset/yoffset: offset by stroke thickness, but not for space
			if (charCode === 32) {
				charNode.setAttribute("xoffset", "0");
				charNode.setAttribute("yoffset", "0");
			} else {
				charNode.setAttribute("xoffset", strokeWidth.toString());
				charNode.setAttribute("yoffset", strokeWidth.toString());
			}
			// xadvance: pure typographic advance + letterSpacing + 70% of stroke width.
			// Full stroke would over-space; ignoring it entirely causes crowding.
			const strokeAdvance = strokeWidth * 0.7;
			let xadvance = font.charsAdvance[i] + font.letterSpacing + (charCode === 32 ? 0 : strokeAdvance);
			if (xadvance < 0) {
				xadvance = 0;
			}
			// For the last character, ensure xadvance is at least width + xoffset
			/*
			if (i === textureDataArray.length - 1 && textureData.textureRect) {
				const minAdvance = textureData.textureRect.width + (charCode !== 32 ? strokeWidth : 0);
				xadvance = Math.min(xadvance, minAdvance);
			}
				*/
			charNode.setAttribute("xadvance", xadvance.toString());
			charNode.setAttribute("page", "0");
			charNode.setAttribute("chnl", "15");
			charsNode.appendChild(charNode);
		}

		// <kernings> (optional, empty for now)
		const kerningsNode: Element = doc.createElement("kernings");
		kerningsNode.setAttribute("count", "0");

		// Append all nodes in correct order
		fontNode.appendChild(infoNode);
		fontNode.appendChild(commonNode);
		fontNode.appendChild(pagesNode);
		fontNode.appendChild(charsNode);
		fontNode.appendChild(kerningsNode);

		// To pretty-print:
		//const xmlString = new XMLSerializer().serializeToString(doc);
		//return FontUtils.prettyPrintXML(xmlString);
		return doc;
	}
}
