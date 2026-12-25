// The dialog for naming the flowers that were found in a screenshot.

import { saveFlower } from "./api.js";
import { fingerprint, isSamePicture } from "./flowerCutter.js";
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

// Each row is one line of the screenshot, so its flowers share a species:
// { species, flowers: [{ picture, rarityId, colorName, isSaved }] }
let rows = [];
let isSaving = false;

/** Opens the dialog with the flowers that are not recorded yet. */
export async function openScreenshotDialog(foundRows) {
  const recorded = await fingerprintRecordedFlowers();
  let skippedCount = 0;
  rows = [];

  for (const foundRow of foundRows) {
    const row = { species: "", flowers: [] };
    for (const found of foundRow) {
      const match = await findRecorded(found.picture, recorded);
      if (match) {
        skippedCount += 1;
        row.species ||= match.species;
      } else {
        row.flowers.push({
          ...found,
          rarityId: existingRarityId(found.rarityId),
          colorName: "",
          isSaved: false,
        });
      }
    }
    if (row.flowers.length) rows.push(row);
  }

  if (!rows.length) {
    showNotice(`All ${skippedCount} flowers in that screenshot are already recorded.`);
    return;
  }
  render(skippedCount);
  byId("screenshot-dialog").showModal();
}

// ---------- Spotting flowers that are already recorded ----------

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

async function findRecorded(picture, recorded) {
  const print = await fingerprint(picture);
  return recorded.find((entry) => isSamePicture(entry.print, print))?.flower;
}

/** The guessed rarity may have been removed in "Edit rarities". */
function existingRarityId(rarityId) {
  const exists = state.rarities.some((rarity) => rarity.id === rarityId);
  return exists ? rarityId : state.rarities[0].id;
}

// ---------- Drawing ----------

function render(skippedCount) {
  const count = rows.reduce((total, row) => total + row.flowers.length, 0);
  const skipped =
    skippedCount === 1
      ? "1 already recorded is left out."
      : `${skippedCount} already recorded are left out.`;

  byId("screenshot-title").textContent = `${count} new ${count === 1 ? "flower" : "flowers"} found`;
  byId("screenshot-skipped").textContent = skippedCount ? skipped : "";
  byId("screenshot-rows").innerHTML = rows.map(rowHtml).join("");
  showError("");
  showSaving(false);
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

/** Pairs each named flower with its row, leaving out those saved before an earlier attempt failed. */
function listNamedFlowers() {
  return rows.flatMap((row, rowIndex) =>
    row.flowers
      .filter((found) => cleanSpaces(found.colorName) && !found.isSaved)
      .map((found) => ({ found, row, rowIndex })),
  );
}

async function submitDialog() {
  if (isSaving) return;

  const named = listNamedFlowers();
  if (!named.length) return showError("Give at least one flower a color name.");

  const rowWithoutSpecies = named.find(({ row }) => !cleanSpaces(row.species));
  if (rowWithoutSpecies) {
    const rowElement = byId("screenshot-rows").children[rowWithoutSpecies.rowIndex];
    rowElement.querySelector("[name=species]").focus();
    return showError("Give that row a species.");
  }

  const usedNames = new Set(state.flowers.map((flower) => normalize(fullName(flower))));
  const newFlowers = named.map(({ found, row }, index) => ({
    id: createId(),
    colorName: cleanSpaces(found.colorName),
    species: cleanSpaces(row.species),
    rarityId: found.rarityId,
    picture: found.picture,
    addedAt: Date.now() + index, // keeps the order of the screenshot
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

// ---------- Events ----------

function handleInput(event) {
  const input = event.target;
  const row = rows[input.closest("[data-row-index]").dataset.rowIndex];
  showError("");

  if (input.name === "species") {
    row.species = input.value;
    return;
  }
  const item = input.closest("[data-flower-index]");
  const found = row.flowers[item.dataset.flowerIndex];
  found[input.name] = input.value; // colorName or rarityId
  if (input.name === "rarityId") item.querySelector(".found-flower").innerHTML = podHtml(found);
}

export function setUpScreenshotDialog() {
  const dialog = byId("screenshot-dialog");
  byId("screenshot-rows").addEventListener("input", handleInput);
  byId("cancel-screenshot").addEventListener("click", () => dialog.close());
  dialog.addEventListener("submit", (event) => {
    event.preventDefault();
    submitDialog();
  });
}
