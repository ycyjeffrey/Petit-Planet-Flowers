// The main list: flowers grouped by species, with the search box and the rarity filter.

import { openFlowerForm } from "./flowerForm.js";
import {
    hideFormulaPopup,
    hideFormulaPopupSoon,
    setUpFormulaPopup,
    showFormulaPopup,
} from "./formulaPopup.js";
import { byId, escapeHtml, formulaBadgeHtml, podHtml, raritySwatchHtml } from "./html.js";
import { findFlower, fullName, knownFormulas, normalize, state } from "./state.js";

const ALL = "all";
const HIGHLIGHT_FOR_MS = 1800;

let selectedRarityId = ALL;

// ---------- Drawing ----------

export function renderFlowerList() {
    hideFormulaPopup();
    if (!state.rarities.some((rarity) => rarity.id === selectedRarityId)) selectedRarityId = ALL;

    const visibleFlowers = state.flowers.filter(matchesSearchAndFilter);
    const speciesNames = listSpecies();

    byId("flower-count").textContent = state.isLoaded ? state.flowers.length : "";
    byId("rarity-filter").innerHTML = rarityFilterHtml();
    byId("flower-list").innerHTML = speciesNames
        .map((species) => speciesHtml(species, visibleFlowers))
        .join("");
    byId("species-suggestions").innerHTML = speciesNames
        .map((species) => `<option value="${escapeHtml(species)}">`)
        .join("");

    if (state.isLoaded) {
        byId("empty-message").hidden = visibleFlowers.length > 0;
        byId("empty-message").textContent = emptyMessage();
    }
    document.querySelectorAll("[data-needs-data]").forEach((button) => {
        button.disabled = !state.isLoaded;
    });
}

export function showStartupError(message) {
    byId("empty-message").hidden = false;
    byId("empty-message").textContent = message;
}

function matchesSearchAndFilter(flower) {
    const searchText = normalize(byId("search").value);
    const matchesRarity = selectedRarityId === ALL || flower.rarityId === selectedRarityId;
    return matchesRarity && normalize(fullName(flower)).includes(searchText);
}

/** Every species once, in the order they were first added. */
function listSpecies() {
    const names = new Map();
    for (const flower of [...state.flowers].sort(byTimeAdded)) {
        const key = normalize(flower.species);
        if (!names.has(key)) names.set(key, flower.species);
    }
    return [...names.values()];
}

function byTimeAdded(first, second) {
    return first.addedAt - second.addedAt;
}

function byRarityThenTimeAdded(first, second) {
    const rank = (flower) => state.rarities.findIndex((rarity) => rarity.id === flower.rarityId);
    return rank(first) - rank(second) || byTimeAdded(first, second);
}

function speciesHtml(species, visibleFlowers) {
    const flowers = visibleFlowers
        .filter((flower) => normalize(flower.species) === normalize(species))
        .sort(byRarityThenTimeAdded);
    if (!flowers.length) return "";

    return `
        <section>
            <h2>${escapeHtml(species)}</h2>
            <ul>${flowers.map(flowerHtml).join("")}</ul>
        </section>`;
}

function flowerHtml(flower) {
    const formulas = knownFormulas(flower);
    const badge = formulas.length ? formulaBadgeHtml(formulas[0]) : "";
    return `
        <li>
            <button class="flower" data-flower-id="${escapeHtml(flower.id)}" aria-label="${escapeHtml(describe(flower, formulas))}">
                ${podHtml(flower, badge)}
                <b>${escapeHtml(flower.colorName)}</b>
            </button>
        </li>`;
}

/** What a screen reader says for a flower. */
function describe(flower, formulas) {
    const recipes = formulas.map((parents) => parents.map(fullName).join(" and ")).join(", or ");
    return `${fullName(flower)}${recipes ? `, made from ${recipes}` : ""}. Edit`;
}

function rarityFilterHtml() {
    const buttonHtml = (id, name, swatch) => `
        <button data-rarity-id="${escapeHtml(id)}" aria-pressed="${id === selectedRarityId}">
            ${swatch}${escapeHtml(name)}
        </button>`;
    const rarityButtons = state.rarities.map((rarity) =>
        buttonHtml(rarity.id, rarity.name, raritySwatchHtml(rarity)),
    );
    return buttonHtml(ALL, "All", "") + rarityButtons.join("");
}

function emptyMessage() {
    if (!state.flowers.length) {
        return "No flowers yet. Add one, or drop in a screenshot of your in-game index.";
    }
    if (byId("search").value.trim()) return "No recorded flower matches that search.";
    const rarity = state.rarities.find(({ id }) => id === selectedRarityId);
    return `No ${rarity?.name ?? ""} flowers recorded yet.`;
}

// ---------- Actions ----------

/** Clears the filters, then scrolls to a flower and highlights it for a moment. */
function jumpToFlower(id) {
    byId("search").value = "";
    selectedRarityId = ALL;
    renderFlowerList();

    const button = findFlowerButton(id);
    if (!button) return;
    const prefersNoMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    button.scrollIntoView({ block: "center", behavior: prefersNoMotion ? "auto" : "smooth" });
    button.classList.add("is-highlighted");
    setTimeout(() => button.classList.remove("is-highlighted"), HIGHLIGHT_FOR_MS);
}

function findFlowerButton(id) {
    return byId("flower-list").querySelector(`[data-flower-id="${CSS.escape(id)}"]`);
}

function showPopupFor(button) {
    const flower = findFlower(button.dataset.flowerId);
    if (flower) showFormulaPopup(flower, button, findFlowerButton);
}

export function setUpFlowerList() {
    const list = byId("flower-list");

    list.addEventListener("mouseover", (event) => {
        const button = event.target.closest(".flower");
        if (!button) return hideFormulaPopupSoon();
        const isStillInside = button.contains(event.relatedTarget);
        if (!isStillInside) showPopupFor(button);
    });
    list.addEventListener("mouseleave", hideFormulaPopupSoon);

    list.addEventListener("focusin", (event) => {
        if (event.target.matches(".flower:focus-visible")) showPopupFor(event.target);
    });
    list.addEventListener("focusout", hideFormulaPopupSoon);

    list.addEventListener("click", (event) => {
        const button = event.target.closest(".flower");
        if (!button) return;
        hideFormulaPopup();
        openFlowerForm(findFlower(button.dataset.flowerId));
    });

    byId("search").addEventListener("input", renderFlowerList);

    byId("rarity-filter").addEventListener("click", (event) => {
        const button = event.target.closest("button");
        if (!button) return;
        selectedRarityId = button.dataset.rarityId;
        renderFlowerList();
        byId("rarity-filter").querySelector("[aria-pressed=true]").focus();
    });

    setUpFormulaPopup({ onParentClick: jumpToFlower });
}
