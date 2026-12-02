import { isTextEntryTarget } from "./TextTargets";

// Right-clicks on these get the system text menu (spelling suggestions); every other
// right-click stays with the editor.
describe("isTextEntryTarget", () => {
    const el = (html: string) => {
        const host = document.createElement("div");
        host.innerHTML = html;
        document.body.appendChild(host);
        return host.firstElementChild as HTMLElement;
    };
    afterEach(() => { document.body.innerHTML = ""; });

    it("text areas and text inputs (the AI chat box, attribute fields)", () => {
        expect(isTextEntryTarget(el("<textarea></textarea>"))).toBe(true);
        expect(isTextEntryTarget(el('<input type="text">'))).toBe(true);
        expect(isTextEntryTarget(el("<input>"))).toBe(true);
        expect(isTextEntryTarget(el('<input type="search">'))).toBe(true);
    });

    it("editable areas, including text inside them", () => {
        const editable = el('<div contenteditable="true"><b>bold</b></div>');
        expect(isTextEntryTarget(editable)).toBe(true);
        expect(isTextEntryTarget(editable.querySelector("b"))).toBe(true);
    });

    it("not the stage, buttons, checkboxes or plain text", () => {
        expect(isTextEntryTarget(el("<canvas></canvas>"))).toBe(false);
        expect(isTextEntryTarget(el("<button>Send</button>"))).toBe(false);
        expect(isTextEntryTarget(el('<input type="checkbox">'))).toBe(false);
        expect(isTextEntryTarget(el('<input type="range">'))).toBe(false);
        expect(isTextEntryTarget(el("<div>chat message</div>"))).toBe(false);
        expect(isTextEntryTarget(null)).toBe(false);
        expect(isTextEntryTarget(window)).toBe(false);
    });
});
