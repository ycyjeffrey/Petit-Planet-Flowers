// The data every part of the page shares, and small helpers for reading it.

import { fetchData } from "./api.js";

const DEFAULT_RARITIES = [
    { id: "normal", name: "Normal", c: "#c9c9c2" },
    { id: "blue", name: "Blue", c: "#8fc0c8" },
    { id: "golden", name: "Golden", c: "#efb93a" },
    { id: "rainbow", name: "Rainbow", c: "rainbow" },
];

export const state = {
    isLoaded: false,
    flowers: [],
    rarities: DEFAULT_RARITIES, // "c" is the color: a hex code or "rainbow"
};

const listeners = [];

/** Calls the listener each time the data has been reloaded. */
export function onDataChange(listener) {
    listeners.push(listener);
}

export async function reloadData() {
    const { flowers, rarities } = await fetchData();
    state.flowers = flowers;
    state.rarities = rarities?.length ? rarities : DEFAULT_RARITIES;
    state.isLoaded = true;
    listeners.forEach((listener) => listener());
}

export function findFlower(id) {
    return state.flowers.find((flower) => flower.id === id);
}

/** For example "Blush Amaryllis". */
export function fullName(flower) {
    return cleanSpaces(`${flower.colorName} ${flower.species}`);
}

export function findFlowerByName(name) {
    return state.flowers.find((flower) => isSameText(fullName(flower), name));
}

/** The formulas whose two parents are both still in the dictionary, as pairs of flowers. */
export function knownFormulas(flower) {
    return flower.formulas
        .map((parentIds) => parentIds.map(findFlower))
        .filter((parents) => parents.every(Boolean));
}

export function createId() {
    const time = Date.now().toString(36);
    const random = Math.random().toString(36).slice(2, 7);
    return `f${time}${random}`;
}

// ---------- Text ----------

export function cleanSpaces(text) {
    return text.trim().replace(/\s+/g, " ");
}

/** Makes text comparable, so that "lily " and "Lily" count as the same. */
export function normalize(text) {
    return cleanSpaces(text).toLowerCase();
}

export function isSameText(first, second) {
    return normalize(first) === normalize(second);
}

export function countFlowers(count) {
    return count === 1 ? "1 flower" : `${count} flowers`;
}
