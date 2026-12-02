/** True for elements where the user types text (the AI chat box, inputs, editable areas):
 *  right-clicks there get the system text menu instead of the editor's. */
export function isTextEntryTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    if (target instanceof HTMLTextAreaElement) return true;
    if (target instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(target.type);
    // isContentEditable also covers children of an editable element (jsdom lacks it, hence the fallback).
    return target.isContentEditable === true || target.closest('[contenteditable=""], [contenteditable="true"]') !== null;
}

const NON_TEXT_INPUTS = new Set(["button", "checkbox", "color", "file", "hidden", "image", "radio", "range", "reset", "submit"]);
