jest.mock("electron", () => require("../test-utils/mocks/electron"));

import { BrowserWindow, Menu } from "electron";
import { attachTextContextMenu, attachTextContextMenuToWebviews, buildTextContextMenuTemplate } from "./TextContextMenu";

describe("buildTextContextMenuTemplate", () => {
    const actions = { replaceMisspelling: jest.fn(), addToDictionary: jest.fn() };
    beforeEach(() => jest.clearAllMocks());

    it("offers the spellchecker's suggestions for a misspelled word, then Add to Dictionary and the edit commands", () => {
        const t = buildTextContextMenuTemplate(
            { isEditable: true, misspelledWord: "symbls", dictionarySuggestions: ["symbols", "symbol"], selectionText: "" },
            actions,
        );
        expect(t.slice(0, 2).map((i) => i.label)).toEqual(["symbols", "symbol"]);
        (t[0].click as any)();
        expect(actions.replaceMisspelling).toHaveBeenCalledWith("symbols");
        const add = t.find((i) => i.label === "Add to Dictionary")!;
        (add.click as any)();
        expect(actions.addToDictionary).toHaveBeenCalledWith("symbls");
        expect(t.map((i) => i.role).filter(Boolean)).toEqual(["undo", "redo", "cut", "copy", "paste", "selectAll"]);
    });

    it("says so when there are no suggestions, and caps a long list", () => {
        const none = buildTextContextMenuTemplate({ isEditable: true, misspelledWord: "zStudio", dictionarySuggestions: [], selectionText: "" }, actions);
        expect(none[0]).toMatchObject({ label: "No suggestions", enabled: false });
        const many = buildTextContextMenuTemplate(
            { isEditable: true, misspelledWord: "x", dictionarySuggestions: ["a", "b", "c", "d", "e", "f", "g", "h"], selectionText: "" },
            actions,
        );
        expect(many.filter((i) => i.click && i.label !== "Add to Dictionary")).toHaveLength(6);
    });

    it("a correctly spelled text field gets just the edit commands", () => {
        const t = buildTextContextMenuTemplate({ isEditable: true, misspelledWord: "", dictionarySuggestions: [], selectionText: "" }, actions);
        expect(t[0].role).toBe("undo");
    });

    it("selected text outside a field gets Copy; anything else gets no menu", () => {
        expect(buildTextContextMenuTemplate({ isEditable: false, misspelledWord: "", dictionarySuggestions: [], selectionText: "reel 1" }, actions))
            .toEqual([{ role: "copy" }]);
        expect(buildTextContextMenuTemplate({ isEditable: false, misspelledWord: "", dictionarySuggestions: [], selectionText: "" }, actions))
            .toEqual([]);
    });
});

describe("attachTextContextMenu", () => {
    // A stand-in for a page's web contents: records its context-menu listener.
    const fakeContents = (type = "webview", host: any = { id: "host" }) => {
        const listeners: Record<string, Function> = {};
        return {
            listeners,
            getType: () => type,
            hostWebContents: host,
            on: jest.fn((event: string, fn: Function) => { listeners[event] = fn; }),
            replaceMisspelling: jest.fn(),
            session: { addWordToSpellCheckerDictionary: jest.fn() },
        };
    };
    const popup = jest.fn();
    const window = { id: "main window" };
    beforeEach(() => {
        jest.clearAllMocks();
        (Menu.buildFromTemplate as jest.Mock).mockReturnValue({ popup });
        (BrowserWindow as any).fromWebContents = jest.fn(() => window);
    });
    const rightClick = (contents: any, params: any) =>
        contents.listeners["context-menu"]({}, { isEditable: true, misspelledWord: "", dictionarySuggestions: [], selectionText: "", ...params });

    it("pops the menu over the window that hosts the page", () => {
        const contents = fakeContents();
        attachTextContextMenu(contents as any);
        rightClick(contents, {});
        expect((BrowserWindow as any).fromWebContents).toHaveBeenCalledWith(contents.hostWebContents);
        expect(popup).toHaveBeenCalledWith({ window });
    });

    it("suggestions fix the word in that page; Add to Dictionary uses its session", () => {
        const contents = fakeContents();
        attachTextContextMenu(contents as any);
        rightClick(contents, { misspelledWord: "symbls", dictionarySuggestions: ["symbols"] });
        const template = (Menu.buildFromTemplate as jest.Mock).mock.calls[0][0];
        template.find((i: any) => i.label === "symbols").click();
        expect(contents.replaceMisspelling).toHaveBeenCalledWith("symbols");
        template.find((i: any) => i.label === "Add to Dictionary").click();
        expect(contents.session.addWordToSpellCheckerDictionary).toHaveBeenCalledWith("symbls");
    });

    it("shows nothing where there's nothing to offer", () => {
        const contents = fakeContents();
        attachTextContextMenu(contents as any);
        rightClick(contents, { isEditable: false });
        expect(Menu.buildFromTemplate).not.toHaveBeenCalled();
    });

    it("the main window's own page (no host) uses its own window", () => {
        const contents = fakeContents("window", null);
        attachTextContextMenu(contents as any);
        rightClick(contents, {});
        expect((BrowserWindow as any).fromWebContents).toHaveBeenCalledWith(contents);
    });

    it("every scene tab (<webview>) gets the menu as it is created, other pages don't", () => {
        let created: Function = () => {};
        attachTextContextMenuToWebviews({ on: (_e: string, fn: Function) => { created = fn; } } as any);
        const tab = fakeContents("webview");
        const other = fakeContents("backgroundPage");
        created({}, tab);
        created({}, other);
        expect(tab.on).toHaveBeenCalledWith("context-menu", expect.any(Function));
        expect(other.on).not.toHaveBeenCalled();
    });
});
