// The short message at the bottom of the page.

import { byId } from "./html.js";

const SHOW_FOR_MS = 4500;
const SHOW_WITH_UNDO_FOR_MS = 9000;

let hideTimer;

export function hideNotice() {
    byId("notice").hidden = true;
}

/** Shows a message. Pass onUndo to add an Undo button. */
export function showNotice(message, onUndo) {
    const notice = byId("notice");
    notice.textContent = message;
    notice.hidden = false;

    if (onUndo) {
        const undoButton = document.createElement("button");
        undoButton.textContent = "Undo";
        undoButton.addEventListener("click", () => {
            hideNotice();
            onUndo();
        });
        notice.append(undoButton);
    }

    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideNotice, onUndo ? SHOW_WITH_UNDO_FOR_MS : SHOW_FOR_MS);
}
