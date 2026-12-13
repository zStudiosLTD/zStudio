// What the inspector drop targets do with a dropped file. Kept out of the inspector
// classes so they can be unit tested without building the inspector UI.
import * as PIXI from "pixi.js";
import { LoaderUtils } from "./LoaderUtils";
import { TextController } from "../entities/TextController";
import { pathOf } from "./FilePaths";

/** Sprite inspector: a file dropped on the image path field replaces the sprite's image. */
export function replaceSpriteImageFromDrop(files: FileList, target: PIXI.Sprite, onDone: () => void): void {
    const file = files[0];
    if (file) {
        const filePath = pathOf(file);
        LoaderUtils.replaceImage(filePath, target, onDone);
    }
}

/** Text inspector: a font-style JSON dropped on (or picked with) "Load font JSON". */
export function loadFontJsonFromFile(file: File, textController: TextController, onLoaded: (style: PIXI.TextStyle) => void): void {
    if (file.type === "application/json" || file.name.endsWith(".json") === true) {
        LoaderUtils.loadTextJson(pathOf(file), textController, onLoaded);
    }
}
