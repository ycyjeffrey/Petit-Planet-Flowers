// The dialog for naming the flowers that were found in screenshots.

import { saveFlower } from "./api.js";
import { collectNewFlowers } from "./foundFlowers.js";
import { byId, escapeHtml, podHtml } from "./html.js";
import { showNotice } from "./notice.js";
import {
    cleanSpaces,
    countFlowers,
    createId,
    fullName,
    normalize,
    reloadData,
    state,
} from "./state.js";

let rows = []; // one per species, as described in foundFlowers.js
let isSaving = false;
let hasWarnedAboutNames = false;

/** Opens the dialog for the flowers of one or more screenshots. problem is shown at the top. */
export async function openScreenshotDialog(foundRows, problem = "") {
    const found = await collectNewFlowers(foundRows);
    if (!found.rows.length) {
        showNotice(`${countFlowers(found.recordedCount)} found, already recorded. ${problem}`);
        return;
    }

    rows = found.rows;
    hasWarnedAboutNames = false;
    render(describeLeftOut(found), problem);
    byId("screenshot-dialog").showModal();
}

function describeLeftOut({ recordedCount, repeatedCount }) {
    const sentences = [];
    if (recordedCount) sentences.push(`Left out ${recordedCount} already recorded.`);
    if (repeatedCount) sentences.push(`Joined ${repeatedCount} that appeared twice.`);
    return sentences.join(" ");
}

// ---------- Drawing ----------

function render(leftOut, problem) {
    showCount();
    byId("screenshot-left-out").textContent = leftOut;
    byId("screenshot-problem").textContent = problem;
    byId("screenshot-rows").innerHTML = rows.map(rowHtml).join("");
    showError("");
    showSaving(false);
}

function showCount() {
    const count = countRemaining();
    byId("screenshot-title").textContent =
        `${count} new ${count === 1 ? "flower" : "flowers"} found`;
}

function countRemaining() {
    return rows.flatMap((row) => row.flowers).filter((found) => !found.isRemoved).length;
}

function rowHtml(row, rowIndex) {
    return `
        <div class="screenshot-row" data-row-index="${rowIndex}">
            <label class="field">
                Species
                <input name="species" list="species-suggestions" value="${escapeHtml(row.species)}" autocomplete="off">
            </label>
            <ul>${row.flowers.map(foundFlowerHtml).join("")}</ul>
        </div>`;
}

function foundFlowerHtml(flower, flowerIndex) {
    const options = state.rarities.map((rarity) => {
        const selected = rarity.id === flower.rarityId ? "selected" : "";
        return `<option value="${escapeHtml(rarity.id)}" ${selected}>${escapeHtml(rarity.name)}</option>`;
    });
    return `
        <li data-flower-index="${flowerIndex}">
            <button type="button" class="remove-found" data-remove aria-label="Remove this flower" title="Remove">×</button>
            <div class="found-flower">${podHtml(flower)}</div>
            <input name="colorName" placeholder="Color name" aria-label="Color name" autocomplete="off">
            <select name="rarityId" aria-label="Rarity">${options.join("")}</select>
        </li>`;
}

function showError(message) {
    byId("screenshot-error").textContent = message;
}

function showSaving(saving) {
    isSaving = saving;
    byId("save-screenshot").disabled = saving;
    byId("save-screenshot").textContent = saving ? "Saving…" : "Save named flowers";
}

// ---------- Saving ----------

/**
 * Pairs each named flower with its row, leaving out removed ones and those saved before an earlier
 * attempt failed.
 */
function listNamedFlowers() {
    return rows.flatMap((row, rowIndex) =>
        row.flowers
            .filter((found) => cleanSpaces(found.colorName) && !found.isSaved && !found.isRemoved)
            .map((found) => ({ found, row, rowIndex })),
    );
}

async function submitDialog() {
    if (isSaving) return;

    const named = listNamedFlowers();
    if (!named.length) return showError("Give at least one flower a color name.");

    const rowWithoutSpecies = named.find(({ row }) => !cleanSpaces(row.species));
    if (rowWithoutSpecies) {
        const { rowIndex } = rowWithoutSpecies;
        document.querySelector(`[data-row-index="${rowIndex}"] [name=species]`).focus();
        return showError("Give that row a species.");
    }

    const usedNames = new Set(state.flowers.map((flower) => normalize(fullName(flower))));
    const newFlowers = named.map(({ found, row }, index) => ({
        id: createId(),
        colorName: cleanSpaces(found.colorName),
        species: cleanSpaces(row.species),
        rarityId: found.rarityId,
        picture: found.picture,
        addedAt: Date.now() + index, // keeps the order of the screenshots
        formulas: [],
    }));
    for (const flower of newFlowers) {
        const name = normalize(fullName(flower));
        if (usedNames.has(name)) {
            return showError(
                `${fullName(flower)} is already in your dictionary, or is named twice here.`,
            );
        }
        usedNames.add(name);
    }

    showSaving(true);
    try {
        for (const [index, flower] of newFlowers.entries()) {
            await saveFlower(flower);
            named[index].found.isSaved = true;
        }
        await reloadData();
        byId("screenshot-dialog").close();
        showNotice(`${countFlowers(newFlowers.length)} saved.`);
    } catch (error) {
        showError(error.message);
    } finally {
        showSaving(false);
    }
}

// ---------- Closing ----------

/** The first try to close warns if names would be lost; the second one closes. */
function closeUnlessNamesWouldBeLost() {
    if (isSaving) return;
    if (listNamedFlowers().length && !hasWarnedAboutNames) {
        hasWarnedAboutNames = true;
        showError("The names you typed are not saved. Cancel again to discard them.");
        return;
    }
    byId("screenshot-dialog").close();
}

// ---------- Events ----------

function handleInput(event) {
    const input = event.target;
    const row = rows[input.closest("[data-row-index]").dataset.rowIndex];
    showError("");
    hasWarnedAboutNames = false;

    if (input.name === "species") {
        row.species = input.value;
        return;
    }
    const item = input.closest("[data-flower-index]");
    const found = row.flowers[item.dataset.flowerIndex];
    found[input.name] = input.value; // colorName or rarityId
    if (input.name === "rarityId") item.querySelector(".found-flower").innerHTML = podHtml(found);
}

/** The "x" on a flower: takes it out of this import. Nothing that is recorded changes. */
function handleClick(event) {
    const button = event.target.closest("[data-remove]");
    if (!button || isSaving) return;
    const item = button.closest("[data-flower-index]");
    const rowElement = button.closest("[data-row-index]");
    rows[rowElement.dataset.rowIndex].flowers[item.dataset.flowerIndex].isRemoved = true;

    if (!countRemaining()) {
        byId("screenshot-dialog").close();
        return;
    }
    item.remove();
    if (!rowElement.querySelector("[data-flower-index]")) rowElement.remove();
    showCount();
    showError("");
}

export function setUpScreenshotDialog() {
    const dialog = byId("screenshot-dialog");
    byId("screenshot-rows").addEventListener("input", handleInput);
    byId("screenshot-rows").addEventListener("click", handleClick);
    byId("cancel-screenshot").addEventListener("click", closeUnlessNamesWouldBeLost);
    dialog.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        closeUnlessNamesWouldBeLost();
    });
    dialog.addEventListener("submit", (event) => {
        event.preventDefault();
        submitDialog();
    });
}
