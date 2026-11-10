import { EventDispatcher } from "../EventDispatcher";

export class MyColorPicker extends EventDispatcher {
    private colorInput: HTMLInputElement | null = null;
    private callback: Function | null = null;
    public init(): void {
        this.colorInput = document.createElement("input");
        this.colorInput.type = "color";
        this.colorInput.style.position = "absolute";
        this.colorInput.style.opacity = "0"; // Hide until needed
        this.colorInput.style.display = "none";
        document.body.appendChild(this.colorInput);
        this.colorInput.addEventListener("input", (event: any) => {
            const value = event.target.value;
            //DebugUtils.log("Color selected: ", value);
            this.callback!(value);

        });
        this.colorInput.addEventListener("blur", () => {
            this.hide();
        });
        //set start color

    }

    public show(x: number, y: number, callback: Function, startColor: string = "#ffffff"): void {
        if (this.colorInput === null) {
            this.init();
        }
        if (this.colorInput !== null) {
            this.callback = callback;
            this.colorInput.style.left = `${x}px`;
            this.colorInput.style.top = `${y}px`;
            this.colorInput.value = startColor;
            this.colorInput.style.display = "block";
            this.colorInput.click();
        }

    }

    public hide(): void {
        this.callback = null;
        if (this.colorInput) {
            this.colorInput.style.display = "none";
        }
    }
}