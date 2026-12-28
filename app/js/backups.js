// "Save a backup" and "Restore a backup": the whole dictionary as one JSON file.

import { fromStored, saveFlower, saveRarities, toStored } from "./api.js";
import { byId } from "./html.js";
import { showNotice } from "./notice.js";
import {
    countFlowers,
    findFlower,
    findFlowerByName,
    fullName,
    reloadData,
    state,
} from "./state.js";

const APP_NAME = "flower-dictionary";

// ---------- Saving ----------

function downloadBackup() {
    const backup = {
        app: APP_NAME,
        tiers: state.rarities,
        flowers: state.flowers.map((flower) => ({ id: flower.id, ...toStored(flower) })),
    };
    const file = new Blob([JSON.stringify(backup)], { type: "application/json" });

    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = `${APP_NAME}-${todayAsText()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

/** The local date, such as "2026-12-25". */
function todayAsText() {
    const today = new Date();
    const parts = [today.getFullYear(), today.getMonth() + 1, today.getDate()];
    return parts.map((part) => String(part).padStart(2, "0")).join("-");
}

// ---------- Restoring ----------

/** Adds what is missing. Flowers and rarities that are already here stay as they are. */
async function restoreBackup(file) {
    const backup = await readBackup(file);
    if (!backup) return showNotice("That file is not a flower dictionary backup.");

    const missingFlowers = findMissingFlowers(
        backup.flowers.filter(isUsableFlower).map(fromStored),
    );
    if (!missingFlowers.length) return showNotice("Everything in that backup is already here.");

    try {
        const missingRarities = findMissingRarities(backup.tiers, missingFlowers);
        if (missingRarities.length) await saveRarities([...state.rarities, ...missingRarities]);
        for (const flower of missingFlowers) await saveFlower(flower);
        await reloadData();
        showNotice(
            `${countFlowers(missingFlowers.length)} restored. Nothing you already had was changed.`,
        );
    } catch (error) {
        showNotice(error.message);
    }
}

async function readBackup(file) {
    try {
        const backup = JSON.parse(await file.text());
        const isValid = backup?.app === APP_NAME && Array.isArray(backup.flowers);
        return isValid ? backup : null;
    } catch {
        return null;
    }
}

function isUsableFlower(stored) {
    return /^[\w-]{1,80}$/.test(stored?.id) && stored.color && stored.species;
}

function findMissingFlowers(backupFlowers) {
    // A flower may have been added again since the backup, under a new id.
    // Formulas in the backup must then point to that new id.
    const currentIds = new Map();
    for (const flower of backupFlowers) {
        const current = findFlowerByName(fullName(flower));
        if (current) currentIds.set(flower.id, current.id);
    }
    return backupFlowers
        .filter((flower) => !findFlower(flower.id) && !currentIds.has(flower.id))
        .map((flower) => ({
            ...flower,
            formulas: flower.formulas.map((parentIds) =>
                parentIds.map((id) => currentIds.get(id) ?? id),
            ),
        }));
}

/** Only the rarities that the restored flowers need. */
function findMissingRarities(backupRarities, restoredFlowers) {
    if (!Array.isArray(backupRarities)) return [];
    return backupRarities
        .filter((rarity) => rarity?.id && rarity.name)
        .filter((rarity) => !state.rarities.some((current) => current.id === rarity.id))
        .filter((rarity) => restoredFlowers.some((flower) => flower.rarityId === rarity.id))
        .map((rarity) => ({
            id: String(rarity.id),
            name: String(rarity.name),
            c: String(rarity.c),
        }));
}

// ---------- Events ----------

export function setUpBackups() {
    const fileInput = byId("backup-file");
    byId("save-backup").addEventListener("click", downloadBackup);
    byId("restore-backup").addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", () => {
        const [file] = fileInput.files;
        fileInput.value = "";
        if (file) restoreBackup(file);
    });
}
