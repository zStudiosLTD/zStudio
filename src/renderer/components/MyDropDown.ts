
import { StyleUtils } from "../utils/StyleUtils";

export class MyDropDown {

    private select: HTMLSelectElement | null = null;
    private customContainer: HTMLDivElement | null = null;
    private outsideClickHandler: ((e: MouseEvent) => void) | null = null;
    private callback: Function | null = null;
    private previewCallback: Function | null = null;
    private cancelCallback: Function | null = null;
    private customList: boolean = false;
    private options: string[] = [];
    private onChangeBound: Function = this.onChange.bind(this);
    private isFont: boolean = false;
    private currentValue: string = "";
    private leftElementBuilder: ((opt: string) => HTMLElement) | null = null;
    //btn: Button | null = null;
    constructor(
        currentValue: string,
        options: string[],
        callback: Function,
        previewCallback?: Function,
        cancelCallback?: Function,
        customList?: boolean,
        isFont?: boolean,
        leftElementBuilder?: (opt: string) => HTMLElement
    ) {
        this.currentValue = currentValue;
        this.options = options;
        this.callback = callback;
        this.previewCallback = previewCallback || null;
        this.cancelCallback = cancelCallback || null;
        this.customList = customList || false;
        this.isFont = isFont || false;
        this.leftElementBuilder = leftElementBuilder || null;

        if (!this.customList) {
            this.select = document.createElement("select");
            this.select.style.position = "absolute";
            this.select.style.opacity = "0"; // Hide until needed
            document.body.appendChild(this.select);
        }
    }

    removeAllListeners() {
        if (this.select) {
            this.select.style.pointerEvents = "none";
            this.select!.removeEventListener("change", this.onChangeBound as any);
        }
    }

    destroy() {
        // Clean up custom font-preview dropdown
        if (this.customContainer) {
            if (this.outsideClickHandler) {
                document.removeEventListener("mousedown", this.outsideClickHandler);
                this.outsideClickHandler = null;
            }
            this.customContainer.remove();
            this.customContainer = null;
            return;
        }
        if (!this.select) return;
        this.select.style.pointerEvents = "none"; // Prevent ghost clicks
        this.select.removeEventListener("change", this.onChangeBound as any);
        this.select.remove();
        this.select = null;
    }

    onChange(event: any) {
        this.select!.removeEventListener("change", this.onChangeBound as any);
        const value = event.target.value;
        this.currentValue = value;
        //DebugUtils.log("Selected value: ", value);
        this.callback!(value);
    }

    public show(x: number, y: number): void {
        if (this.customList) {
            this.showCustomList(x, y);
        } else {
            this.showNative(x, y);
        }
    }

    private showCustomList(x: number, y: number): void {
        this.customContainer = document.createElement("div");
        const container = this.customContainer;
        container.style.position = "fixed";
        container.style.left = `${x}px`;
        container.style.top = `${y}px`;
        container.style.background = StyleUtils.HtmlTheme.surfaceOverlay;
        container.style.border = `1px solid ${StyleUtils.HtmlTheme.border}`;
        container.style.borderRadius = "6px";
        container.style.maxHeight = "320px";
        container.style.overflowY = "auto";
        container.style.zIndex = "99999";
        container.style.minWidth = "200px";
        container.style.boxShadow = `0 8px 24px rgba(0,0,0,0.7), 0 0 0 1px ${StyleUtils.HtmlTheme.accentSoftBg}`;
        container.style.padding = "4px 0";

        // Prevent wheel events from reaching the panel scroll handler while
        // the dropdown is open. stopPropagation keeps the event local so the
        // container itself can still scroll its own list.
        container.addEventListener("wheel", (e: WheelEvent) => {
            e.stopPropagation();
        });

        this.options.forEach((opt) => {
            const item = document.createElement("div");
            item.style.display = "flex";
            item.style.alignItems = "center";
            item.style.gap = "8px";
            item.style.padding = "6px 14px";
            item.style.cursor = "pointer";
            item.style.whiteSpace = "nowrap";
            item.style.userSelect = "none";

            if (this.leftElementBuilder) {
                item.appendChild(this.leftElementBuilder(opt));
            }

            const textSpan = document.createElement("span");
            textSpan.textContent = opt + (opt === this.currentValue ? " ✓" : "");
            if (this.isFont) {
                textSpan.style.fontFamily = opt;
            } else {
                textSpan.style.fontFamily = "Arial";
            }
            textSpan.style.fontSize = "13px";
            textSpan.style.color = opt === this.currentValue ? StyleUtils.HtmlTheme.accentLighter : StyleUtils.HtmlTheme.text;
            item.appendChild(textSpan);

            item.addEventListener("mouseenter", () => {
                item.style.background = StyleUtils.HtmlTheme.accentSoftBg;
                if (this.previewCallback) this.previewCallback(opt);
            });
            item.addEventListener("mouseleave", () => {
                item.style.background = "transparent";
            });
            item.addEventListener("mousedown", (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (e.button !== 0) return; // left-click only
                this.currentValue = opt;
                // Remove outside-click handler before calling callback so it
                // doesn't fire the cancelCallback after a confirmed selection.
                if (this.outsideClickHandler) {
                    document.removeEventListener("mousedown", this.outsideClickHandler);
                    this.outsideClickHandler = null;
                }
                this.callback!(opt);
                this.destroy();
            });
            container.appendChild(item);
        });

        document.body.appendChild(container);

        // Scroll to currently selected option
        const selectedIndex = this.options.indexOf(this.currentValue);
        if (selectedIndex > 4) {
            const itemHeight = 30;
            container.scrollTop = Math.max(0, selectedIndex * itemHeight - 60);
        }

        // Close on outside click, firing cancelCallback
        this.outsideClickHandler = (e: MouseEvent) => {
            if (!container.contains(e.target as Node)) {
                if (this.outsideClickHandler) {
                    document.removeEventListener("mousedown", this.outsideClickHandler);
                    this.outsideClickHandler = null;
                }
                if (this.cancelCallback) this.cancelCallback();
                this.destroy();
            }
        };
        // Delay registration slightly so the triggering pointerdown doesn't close it immediately
        setTimeout(() => {
            if (this.outsideClickHandler) {
                document.addEventListener("mousedown", this.outsideClickHandler);
            }
        }, 150);
    }

    private showNative(x: number, y: number): void {
        //DebugUtils.log("Showing dropdown at", x, y);

        // Reset select state before showing
        this.select!.style.pointerEvents = "auto";
        this.select!.style.left = `${x}px`;
        this.select!.style.top = `${y}px`;
        this.select!.innerHTML = "";

        let placeholder = document.createElement("option");
        placeholder.text = "Select an option";
        placeholder.value = "";
        placeholder.disabled = true;
        placeholder.selected = true;
        this.select!.add(placeholder);

        for (let i = 0; i < this.options.length; i++) {
            let option = document.createElement("option");
            option.value = this.options[i];
            option.text = this.options[i] + (this.options[i] === this.currentValue ? " ✓" : "");
            this.select!.add(option);
        }

        this.select!.removeEventListener("change", this.onChangeBound as any);
        this.select!.addEventListener("change", this.onChangeBound as any);

        this.select!.click(); // Opens dropdown
    }
}