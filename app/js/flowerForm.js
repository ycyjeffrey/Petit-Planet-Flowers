// The dialog for adding or editing one flower, including its formulas.

import { deleteFlower, saveFlower } from "./api.js";
import { byId, escapeHtml, podHtml, raritySwatchHtml } from "./html.js";
import { showNotice } from "./notice.js";
import {
    cleanSpaces,
    createId,
    findFlower,
    findFlowerByName,
    fullName,
    isSameText,
    normalize,
    reloadData,
    state,
} from "./state.js";

const EMPTY_FORMULA = ["", ""];

let draft = null; // the flower being edited; its id is "" until it is first saved
let openSlot = null; // the parent being chosen: { formulaIndex, parentIndex }
let isSaving = false;

// ---------- Opening ----------

export function openNewFlowerForm(picture = "") {
    openFlowerForm({
        id: "",
        colorName: "",
        species: "",
        rarityId: state.rarities[0].id,
        picture,
        addedAt: 0,
        formulas: [],
    });
}

export function openFlowerForm(flower) {
    draft = structuredClone(flower);
    if (!draft.formulas.length) draft.formulas.push([...EMPTY_FORMULA]);
    openSlot = null;

    byId("flower-dialog-title").textContent = draft.id ? "Edit flower" : "Add flower";
    byId("color-name").value = draft.colorName;
    byId("species").value = draft.species;
    byId("delete-flower").hidden = !draft.id;
    showError("");
    showSaving(false);
    renderRarityChoices();
    renderPicture();
    renderFormulas();

    byId("flower-dialog").showModal();
    byId("color-name").focus();
}

export function isFlowerFormOpen() {
    return byId("flower-dialog").open;
}

export function setFlowerFormPicture(picture) {
    if (!draft) return;
    draft.picture = picture;
    renderPicture();
}

// ---------- Drawing ----------

function showError(message) {
    byId("flower-error").textContent = message;
}

function showSaving(saving) {
    isSaving = saving;
    byId("save-flower").disabled = saving;
    byId("save-flower").textContent = saving ? "Saving…" : "Save flower";
}

function renderPicture() {
    const label = draft.picture ? "Change picture" : "Drop, paste or choose a picture";
    byId("flower-picture").innerHTML = podHtml(draft.picture ? draft : null) + label;
}

function renderRarityChoices() {
    byId("rarity-choices").innerHTML = state.rarities
        .map((rarity) => {
            const checked = rarity.id === draft.rarityId ? "checked" : "";
            return `
                <label>
                    <input type="radio" name="rarity" value="${escapeHtml(rarity.id)}" ${checked}>
                    ${raritySwatchHtml(rarity)}${escapeHtml(rarity.name)}
                </label>`;
        })
        .join("");
}

function renderFormulas() {
    byId("formulas").innerHTML = draft.formulas.map(formulaHtml).join("");
    byId("add-formula").hidden = !draft.formulas.every(isComplete);
    if (openSlot) renderParentOptions();
}

function isComplete(formula) {
    return formula.every(Boolean);
}

function isHalfFilled(formula) {
    return formula.some(Boolean) && !isComplete(formula);
}

function formulaHtml(formula, formulaIndex) {
    const slots = formula.map((parentId, parentIndex) =>
        parentSlotHtml(parentId, formulaIndex, parentIndex),
    );
    const canClear = formula.some(Boolean) || draft.formulas.length > 1;
    const clearButton = `<button type="button" class="text-button" data-clear-formula="${formulaIndex}">Clear</button>`;
    const chooser = `
        <div class="parent-chooser">
            <input id="parent-search" placeholder="Find a flower" aria-label="Find a parent flower" autocomplete="off">
            <ul id="parent-options"></ul>
        </div>`;

    return `
        <div class="formula">
            ${slots.join(`<span class="plus-sign">+</span>`)}
            ${canClear ? clearButton : ""}
        </div>
        ${openSlot?.formulaIndex === formulaIndex ? chooser : ""}`;
}

function parentSlotHtml(parentId, formulaIndex, parentIndex) {
    const parent = findFlower(parentId);
    return `
        <button
            type="button"
            class="parent-slot"
            data-formula-index="${formulaIndex}"
            data-parent-index="${parentIndex}"
            aria-expanded="${isOpenSlot(formulaIndex, parentIndex)}"
        >
            ${podHtml(parent)}${parent ? escapeHtml(fullName(parent)) : "Choose flower"}
        </button>`;
}

function isOpenSlot(formulaIndex, parentIndex) {
    return openSlot?.formulaIndex === formulaIndex && openSlot.parentIndex === parentIndex;
}

/**
 * Lists the flowers that can be a parent, with the same species first. The flower being edited is
 * listed too, because some flowers can be bred from themselves.
 */
function renderParentOptions() {
    const searchText = normalize(byId("parent-search").value);
    const isSameSpecies = (flower) => isSameText(flower.species, draft.species);
    const options = state.flowers
        .filter((flower) => normalize(fullName(flower)).includes(searchText))
        .sort(
            (first, second) =>
                isSameSpecies(second) - isSameSpecies(first) ||
                first.species.localeCompare(second.species) ||
                first.addedAt - second.addedAt,
        );

    const optionHtml = (flower) => `
        <li>
            <button type="button" class="flower" data-choose-parent="${escapeHtml(flower.id)}">
                ${podHtml(flower)}<b>${escapeHtml(fullName(flower))}</b>
            </button>
        </li>`;
    const nothingFound = `
        <li class="full-row">No recorded flower matches. Add the parent as its own flower first.</li>`;
    byId("parent-options").innerHTML = options.map(optionHtml).join("") || nothingFound;
}

// ---------- Editing formulas ----------

function toggleSlot(formulaIndex, parentIndex) {
    openSlot = isOpenSlot(formulaIndex, parentIndex) ? null : { formulaIndex, parentIndex };
    renderFormulas();
    byId("parent-search")?.focus();
}

/** Fills the open slot, then moves on to the other one if that is still empty. */
function chooseParent(parentId) {
    const formula = draft.formulas[openSlot.formulaIndex];
    formula[openSlot.parentIndex] = parentId;

    const emptyIndex = formula.indexOf("");
    openSlot = emptyIndex === -1 ? null : { ...openSlot, parentIndex: emptyIndex };
    showError("");
    renderFormulas();
    byId(openSlot ? "parent-search" : "save-flower").focus();
}

function addFormula() {
    draft.formulas.push([...EMPTY_FORMULA]);
    toggleSlot(draft.formulas.length - 1, 0);
}

function clearFormula(formulaIndex) {
    draft.formulas.splice(formulaIndex, 1);
    if (!draft.formulas.length) draft.formulas.push([...EMPTY_FORMULA]);
    openSlot = null;
    showError("");
    renderFormulas();
}

// ---------- Saving and deleting ----------

async function submitForm() {
    if (isSaving) return;

    const flower = {
        ...draft,
        colorName: cleanSpaces(draft.colorName),
        species: cleanSpaces(draft.species),
    };
    if (!flower.colorName) {
        byId("color-name").focus();
        return showError("Give the flower a color name.");
    }
    if (!flower.species) {
        byId("species").focus();
        return showError("Give the flower a species.");
    }
    const sameName = findFlowerByName(fullName(flower));
    if (sameName && sameName.id !== flower.id) {
        return showError(`${fullName(flower)} is already in your dictionary.`);
    }
    if (flower.formulas.some(isHalfFilled)) {
        return showError("Choose both flowers, or clear that pair.");
    }

    flower.formulas = flower.formulas.filter(isComplete);
    if (!flower.id) {
        flower.id = createId();
        flower.addedAt = Date.now();
    }

    showSaving(true);
    try {
        await saveFlower(flower);
        await reloadData();
        byId("flower-dialog").close();
        showNotice(`${fullName(flower)} saved.`);
    } catch (error) {
        showError(error.message);
    } finally {
        showSaving(false);
    }
}

async function deleteCurrentFlower() {
    const flower = findFlower(draft.id);
    byId("flower-dialog").close();
    try {
        await deleteFlower(flower.id);
        await reloadData();
        showNotice(`${fullName(flower)} deleted.`, () => undoDelete(flower));
    } catch (error) {
        showNotice(error.message);
    }
}

async function undoDelete(flower) {
    try {
        await saveFlower(flower);
        await reloadData();
    } catch (error) {
        showNotice(error.message);
    }
}

// ---------- Events ----------

export function setUpFlowerForm() {
    const dialog = byId("flower-dialog");

    byId("add-flower").addEventListener("click", () => openNewFlowerForm());
    byId("cancel-flower").addEventListener("click", () => dialog.close());
    byId("delete-flower").addEventListener("click", deleteCurrentFlower);
    byId("add-formula").addEventListener("click", addFormula);
    dialog.addEventListener("close", () => (draft = null));
    dialog.addEventListener("submit", (event) => {
        event.preventDefault();
        submitForm();
    });

    byId("color-name").addEventListener("input", (event) => {
        draft.colorName = event.target.value;
        showError("");
    });
    byId("species").addEventListener("input", (event) => {
        draft.species = event.target.value;
        showError("");
    });
    byId("rarity-choices").addEventListener("change", (event) => {
        draft.rarityId = event.target.value;
        renderPicture();
    });

    const formulas = byId("formulas");
    formulas.addEventListener("input", renderParentOptions); // only the parent search is typed in here
    formulas.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" || event.target.id !== "parent-search") return;
        event.preventDefault();
        formulas.querySelector("[data-choose-parent]")?.click();
    });
    formulas.addEventListener("click", (event) => {
        const button = event.target.closest("button");
        if (!button) return;
        const {
            chooseParent: parentId,
            clearFormula: indexToClear,
            formulaIndex,
            parentIndex,
        } = button.dataset;
        if (parentId) chooseParent(parentId);
        else if (indexToClear) clearFormula(Number(indexToClear));
        else toggleSlot(Number(formulaIndex), Number(parentIndex));
    });
}
