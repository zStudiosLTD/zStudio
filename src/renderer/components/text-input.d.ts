import { Container, Graphics, TextStyle } from 'pixi.js';

export default class TextInput extends Container {
	constructor(styles: any);

	substituteText: boolean;
	placeholder: string;
	disabled: boolean;
	maxLength: number;
	restrict: RegExp | string;
	text: string;
	readonly htmlInput: HTMLInputElement;

	focus(): void;
	blur(): void;
	select(): void;
	setInputStyle(key: string, value: string): void;
	getInputStyle(key: string): string;
	destroy(options?: any): void;
	updateBox(box: InputBoxStyle, state: string): void;
	setState(state: string): void;
	getState(): string;

	private _createDOMInput(): void;
	private _addListeners(): void;
	private _onInputKeyDown(e: KeyboardEvent): void;
	private _onInputInput(e: Event): void;
	private _onInputKeyUp(e: KeyboardEvent): void;
	private _onFocused(): void;
	private _onBlurred(): void;
	private _onAdded(): void;
	private _onRemoved(): void;
	private _setState(state: string): void;
	private _renderInternal(renderer: any): void;
	private _update(): void;
	private _updateBox(): void;
	private _updateSubstitution(): void;
	private _updateDOMInput(): void;
	private _applyRestriction(): void;
	private _needsUpdate(): boolean;
	private _needsNewBoxCache(): boolean;
	private _createSurrogate(): void;
	private _updateSurrogate(): void;
	private _updateSurrogateHitbox(bounds: any): void;
	private _updateSurrogateMask(bounds: any, padding: number[]): void;
	private _destroySurrogate(): void;
	private _onSurrogateFocus(): void;
	private _ensureFocus(): void;
	private _deriveSurrogateStyle(): TextStyle;
	private _deriveSurrogatePadding(): number[];
	private _deriveSurrogateText(): string;
	private _updateFontMetrics(): void;
	private _buildBoxCache(): void;
	private _destroyBoxCache(): void;
	private _hasFocus(): boolean;
	private _setDOMInputVisible(visible: boolean): void;
	private _getCanvasBounds(): any;
	private _getDOMInputBounds(): any;
	private _getDOMRelativeWorldTransform(): any;
	private _pixiMatrixToCSS(m: any): string;
	private _comparePixiMatrices(m1: any, m2: any): boolean;
	private _compareClientRects(r1: any, r2: any): boolean;
}

declare function DefaultBoxGenerator(styles: any): (w: number, h: number, state: string) => Graphics;
