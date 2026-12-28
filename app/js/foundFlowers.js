// Sorts out the flowers found in one or more screenshots: leaves out those that are already
// recorded, and joins screenshots that overlap.

import { fingerprint, isSamePicture } from "./flowerCutter.js";
import { state } from "./state.js";

/**
 * foundRows are the lines of all screenshots, one after another, each a list of { picture, rarityId }.
 *
 * Returns { rows, recordedCount, repeatedCount }. Each row is one species:
 * { species, flowers: [{ picture, rarityId, colorName, isSaved, isRemoved }] }
 */
export async function collectNewFlowers(foundRows) {
    const recorded = await fingerprintRecordedFlowers();
    const collected = []; // every flower taken so far, as { print, row }
    const rows = [];
    let recordedCount = 0;
    let repeatedCount = 0;

    for (const foundRow of foundRows) {
        const prints = await Promise.all(foundRow.map((found) => fingerprint(found.picture)));

        // Overlapping screenshots show the same line twice. One shared flower is enough to join them.
        const sharedRow = prints.map((print) => findMatch(print, collected)?.row).find(Boolean);
        const row = sharedRow ?? { species: "", flowers: [] };
        if (!sharedRow) rows.push(row);

        for (const [index, found] of foundRow.entries()) {
            const print = prints[index];
            const recordedMatch = findMatch(print, recorded);
            if (findMatch(print, collected)) {
                repeatedCount += 1;
                continue;
            }
            collected.push({ print, row });
            if (recordedMatch) {
                recordedCount += 1;
                row.species ||= recordedMatch.flower.species;
                continue;
            }
            row.flowers.push({
                picture: found.picture,
                rarityId: existingRarityId(found.rarityId),
                colorName: "",
                isSaved: false,
                isRemoved: false,
            });
        }
    }

    return { rows: rows.filter((row) => row.flowers.length), recordedCount, repeatedCount };
}

async function fingerprintRecordedFlowers() {
    const recorded = [];
    for (const flower of state.flowers) {
        if (!flower.picture) continue;
        try {
            recorded.push({ flower, print: await fingerprint(flower.picture) });
        } catch {
            // A picture that cannot be read just isn't compared.
        }
    }
    return recorded;
}

function findMatch(print, entries) {
    return entries.find((entry) => isSamePicture(entry.print, print));
}

/** The guessed rarity may have been removed in "Edit rarities". */
function existingRarityId(rarityId) {
    const exists = state.rarities.some((rarity) => rarity.id === rarityId);
    return exists ? rarityId : state.rarities[0].id;
}
