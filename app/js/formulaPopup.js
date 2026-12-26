// The popup that shows a flower's parents while the pointer is on it.

import { byId, escapeHtml, podHtml } from "./html.js";
import { fullName, knownFormulas } from "./state.js";

const HIDE_DELAY_MS = 220; // long enough to move the pointer from the flower into the popup
const GAP_TO_FLOWER = 14;
const MARGIN_TO_WINDOW = 12;

let hideTimer;

/** findFlowerButton(id) returns a flower's button in the list, so that the parents can be ringed. */
export function showFormulaPopup(flower, flowerButton, findFlowerButton) {
    hideFormulaPopup();
    const formulas = knownFormulas(flower);
    if (!formulas.length) return;

    byId("formula-popup").innerHTML = formulas.map(formulaHtml).join("");
    placePopup(flowerButton);
    byId("formula-popup").classList.add("is-visible");

    for (const parent of formulas.flat()) {
        findFlowerButton(parent.id)?.classList.add("is-parent");
    }
}

export function hideFormulaPopup() {
    clearTimeout(hideTimer);
    byId("formula-popup").classList.remove("is-visible");
    document
        .querySelectorAll(".is-parent")
        .forEach((button) => button.classList.remove("is-parent"));
}

export function hideFormulaPopupSoon() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideFormulaPopup, HIDE_DELAY_MS);
}

function formulaHtml(parents) {
    const parentButtons = parents.map(
        (parent) => `
            <button tabindex="-1" data-parent-id="${escapeHtml(parent.id)}">
                ${podHtml(parent)}${escapeHtml(fullName(parent))}
            </button>`,
    );
    return `<div>${parentButtons.join(`<span class="plus-sign">+</span>`)}</div>`;
}

/** Puts the popup above the flower, or below it when there is no room above. */
function placePopup(flowerButton) {
    const popup = byId("formula-popup");
    const flower = flowerButton.getBoundingClientRect();
    const flowerCenter = flower.left + flower.width / 2;

    const furthestLeft = window.innerWidth - popup.offsetWidth - MARGIN_TO_WINDOW;
    const centeredLeft = flowerCenter - popup.offsetWidth / 2;
    const left = Math.max(MARGIN_TO_WINDOW, Math.min(furthestLeft, centeredLeft));

    const topWhenAbove = flower.top - popup.offsetHeight - GAP_TO_FLOWER;
    const fitsAbove = topWhenAbove > 8;

    popup.classList.toggle("is-below", !fitsAbove);
    popup.style.left = `${left}px`;
    popup.style.top = `${fitsAbove ? topWhenAbove : flower.bottom + GAP_TO_FLOWER}px`;
    popup.style.setProperty("--arrow-left", `${flowerCenter - left}px`);
}

export function setUpFormulaPopup({ onParentClick }) {
    const popup = byId("formula-popup");
    popup.addEventListener("mouseenter", () => clearTimeout(hideTimer));
    popup.addEventListener("mouseleave", hideFormulaPopupSoon);
    popup.addEventListener("click", (event) => {
        const button = event.target.closest("[data-parent-id]");
        if (button) onParentClick(button.dataset.parentId);
    });
    window.addEventListener("scroll", hideFormulaPopup, { passive: true });
    window.addEventListener("keydown", (event) => {
        if (event.key === "Escape") hideFormulaPopup();
    });
}
