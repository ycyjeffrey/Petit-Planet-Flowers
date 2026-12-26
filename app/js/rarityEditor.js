// The dialog for renaming, recoloring, adding and removing rarities.

import { saveRarities } from "./api.js";
import { byId, escapeHtml, hexOrFallback, raritySwatchHtml } from "./html.js";
import { cleanSpaces, countFlowers, createId, reloadData, state } from "./state.js";

const NEW_RARITY_COLOR = "#b79ad6";

let draftRarities = [];

function render() {
    byId("rarity-rows").innerHTML = draftRarities.map(rowHtml).join("");
}

function rowHtml(rarity, index) {
    const colorInput = `<input type="color" name="c" value="${hexOrFallback(rarity.c)}" aria-label="Tint">`;
    const usedBy = state.flowers.filter((flower) => flower.rarityId === rarity.id).length;
    const removeButton = `<button type="button" class="text-button" data-remove>Remove</button>`;
    return `
        <div class="rarity-row" data-index="${index}">
            ${rarity.c === "rainbow" ? raritySwatchHtml(rarity) : colorInput}
            <input name="name" value="${escapeHtml(rarity.name)}" aria-label="Name" autocomplete="off">
            ${usedBy ? `<span>${countFlowers(usedBy)}</span>` : removeButton}
        </div>`;
}

function openEditor() {
    draftRarities = structuredClone(state.rarities);
    byId("rarity-error").textContent = "";
    render();
    byId("rarity-dialog").showModal();
}

function addRarity() {
    draftRarities.push({ id: createId(), name: "", c: NEW_RARITY_COLOR });
    render();
    byId("rarity-rows").lastElementChild.querySelector("[name=name]").focus();
}

async function submitEditor() {
    const rarities = draftRarities.map((rarity) => ({ ...rarity, name: cleanSpaces(rarity.name) }));
    if (!rarities.length || rarities.some((rarity) => !rarity.name)) {
        byId("rarity-error").textContent = "Every rarity needs a name.";
        return;
    }
    try {
        await saveRarities(rarities);
        await reloadData();
        byId("rarity-dialog").close();
    } catch (error) {
        byId("rarity-error").textContent = error.message;
    }
}

export function setUpRarityEditor() {
    const dialog = byId("rarity-dialog");
    const rows = byId("rarity-rows");
    const indexOf = (element) => Number(element.closest("[data-index]").dataset.index);

    byId("edit-rarities").addEventListener("click", openEditor);
    byId("add-rarity").addEventListener("click", addRarity);
    byId("cancel-rarities").addEventListener("click", () => dialog.close());
    dialog.addEventListener("submit", (event) => {
        event.preventDefault();
        submitEditor();
    });

    rows.addEventListener("input", (event) => {
        draftRarities[indexOf(event.target)][event.target.name] = event.target.value; // name or c
    });
    rows.addEventListener("click", (event) => {
        if (!event.target.matches("[data-remove]")) return;
        draftRarities.splice(indexOf(event.target), 1);
        render();
    });
}
