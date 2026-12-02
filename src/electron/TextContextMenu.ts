import { BrowserWindow, ContextMenuParams, Menu, MenuItemConstructorOptions, WebContents } from "electron";

/** How many spelling suggestions to offer (the OS spellchecker can return more). */
const MAX_SUGGESTIONS = 6;

export interface TextMenuActions {
    replaceMisspelling: (word: string) => void;
    addToDictionary: (word: string) => void;
}

/**
 * The right-click menu for text: spelling suggestions for a misspelled word (from the OS
 * spellchecker that already underlines it), then the usual edit commands. Returns [] when
 * there's nothing to offer (not in a text field and no text selected), so no menu shows.
 */
export function buildTextContextMenuTemplate(
    params: Pick<ContextMenuParams, "isEditable" | "misspelledWord" | "dictionarySuggestions" | "selectionText">,
    actions: TextMenuActions,
): MenuItemConstructorOptions[] {
    const items: MenuItemConstructorOptions[] = [];
    if (params.isEditable && params.misspelledWord) {
        const suggestions = (params.dictionarySuggestions ?? []).slice(0, MAX_SUGGESTIONS);
        if (suggestions.length) {
            for (const s of suggestions) items.push({ label: s, click: () => actions.replaceMisspelling(s) });
        } else {
            items.push({ label: "No suggestions", enabled: false });
        }
        items.push({ type: "separator" });
        items.push({ label: "Add to Dictionary", click: () => actions.addToDictionary(params.misspelledWord) });
        items.push({ type: "separator" });
    }
    if (params.isEditable) {
        items.push(
            { role: "undo" }, { role: "redo" }, { type: "separator" },
            { role: "cut" }, { role: "copy" }, { role: "paste" }, { type: "separator" },
            { role: "selectAll" },
        );
    } else if (params.selectionText?.trim()) {
        items.push({ role: "copy" });
    }
    return items;
}

/** Shows the text menu on right-click in text fields (and on selected text). The renderer
 *  lets these right-clicks through; every other right-click stays with the editor.
 *  Attach it to every page that has text fields: each scene tab is a <webview> with its own
 *  web contents, and right-clicks inside it are reported there, not on the main window. */
export function attachTextContextMenu(contents: WebContents): void {
    contents.on("context-menu", (_event, params) => {
        const template = buildTextContextMenuTemplate(params, {
            replaceMisspelling: (word) => contents.replaceMisspelling(word),
            addToDictionary: (word) => contents.session.addWordToSpellCheckerDictionary(word),
        });
        if (!template.length) return;
        const win = BrowserWindow.fromWebContents(contents.hostWebContents ?? contents) ?? undefined;
        Menu.buildFromTemplate(template).popup(win ? { window: win } : {});
    });
}

/** Adds the text menu to every scene tab (<webview>) as it is created. */
export function attachTextContextMenuToWebviews(electronApp: { on: (event: "web-contents-created", listener: (e: unknown, contents: WebContents) => void) => unknown }): void {
    electronApp.on("web-contents-created", (_event, contents) => {
        if (contents.getType() === "webview") attachTextContextMenu(contents);
    });
}
