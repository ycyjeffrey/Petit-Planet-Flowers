// Builds the pieces of HTML that several parts of the page use.

import { state } from "./state.js";

const FALLBACK_COLOR = "#c9c9c2";

export function byId(id) {
    return document.getElementById(id);
}

/** Makes text safe to place inside HTML. */
export function escapeHtml(text) {
    return String(text ?? "").replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
}

export function hexOrFallback(color) {
    return /^#[0-9a-f]{6}$/i.test(color) ? color : FALLBACK_COLOR;
}

/** A CSS background that is one plain color. */
function tintOf(color) {
    const hex = hexOrFallback(color);
    return `linear-gradient(${hex}, ${hex})`;
}

function rarityTint(rarityId) {
    return tintOf(state.rarities.find((rarity) => rarity.id === rarityId)?.c);
}

export function raritySwatchHtml(rarity) {
    return `<i class="rarity-swatch" style="--tint: ${tintOf(rarity.c)}"></i>`;
}

/** The small badge that marks a flower with a formula: one dot per parent, in its rarity's color. */
export function formulaBadgeHtml(parents) {
    const dots = parents.map((parent) => `<i style="--tint: ${rarityTint(parent.rarityId)}"></i>`);
    return `<span class="formula-badge">${dots.join("")}</span>`;
}

/** A flower on its rounded base. Without a flower, an empty outline. */
export function podHtml(flower, badgeHtml = "") {
    if (!flower) return `<span class="pod empty"></span>`;
    const picture = flower.picture ? `<img src="${flower.picture}" alt="">` : "";
    return `<span class="pod" style="--tint: ${rarityTint(flower.rarityId)}">${picture}${badgeHtml}</span>`;
}
