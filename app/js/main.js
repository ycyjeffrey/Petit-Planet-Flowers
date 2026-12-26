// Starts the page and connects its parts.

import { onDataChange, reloadData, state } from "./state.js";
import { setUpBackups } from "./backups.js";
import { setUpFlowerForm } from "./flowerForm.js";
import { renderFlowerList, setUpFlowerList, showStartupError } from "./flowerList.js";
import { setUpPictureInput } from "./pictureInput.js";
import { setUpRarityEditor } from "./rarityEditor.js";
import { setUpScreenshotDialog } from "./screenshotDialog.js";

async function refresh() {
    try {
        await reloadData();
    } catch (error) {
        if (!state.isLoaded) showStartupError(error.message);
    }
}

function isAnyDialogOpen() {
    return document.querySelector("dialog[open]") !== null;
}

setUpFlowerList();
setUpFlowerForm();
setUpScreenshotDialog();
setUpRarityEditor();
setUpPictureInput();
setUpBackups();

onDataChange(renderFlowerList);
renderFlowerList();
refresh();

// Pick up changes that were made in another tab.
window.addEventListener("focus", () => {
    if (!isAnyDialogOpen()) refresh();
});
