// Takes in pictures that are dropped, pasted or chosen, and sends them to the right dialog.

import { cutFlowers } from "./flowerCutter.js";
import { isFlowerFormOpen, openNewFlowerForm, setFlowerFormPicture } from "./flowerForm.js";
import { byId } from "./html.js";
import { hideNotice, showNotice } from "./notice.js";
import { openScreenshotDialog } from "./screenshotDialog.js";
import { state } from "./state.js";

const CANNOT_OPEN = "That picture could not be opened. Try a PNG or JPEG.";

let isReading = false;

async function handlePictures(files) {
    const pictures = files.filter((file) => file.type.startsWith("image/")).sort(byFileName);
    if (!pictures.length) return showNotice("That is not a picture.");

    isReading = true;
    try {
        if (isFlowerFormOpen()) await usePictureInForm(pictures[0]);
        else if (pictures.length === 1) await importOnePicture(pictures[0]);
        else await importManyPictures(pictures);
    } finally {
        isReading = false;
    }
}

/** Screenshots are numbered, so this puts them in the order they were taken. */
function byFileName(first, second) {
    return first.name.localeCompare(second.name, undefined, { numeric: true });
}

/** Returns what cutFlowers found, or null if the file cannot be opened. */
async function readPicture(file, message) {
    showNotice(message);
    await nextPaint();
    try {
        return cutFlowers(await createImageBitmap(file));
    } catch {
        return null;
    }
}

/** Lets the browser show the latest notice before the slow work starts. */
function nextPaint() {
    return new Promise((resolve) => setTimeout(resolve, 30));
}

async function usePictureInForm(file) {
    const result = await readPicture(file, "Cutting out the flower…");
    if (!result) return showNotice(CANNOT_OPEN);
    hideNotice();
    setFlowerFormPicture(result.rows.length ? result.rows[0][0].picture : result.singlePicture);
}

async function importOnePicture(file) {
    const result = await readPicture(file, "Cutting out flowers…");
    if (!result) return showNotice(CANNOT_OPEN);
    hideNotice();
    if (result.rows.length) await openScreenshotDialog(result.rows);
    else openNewFlowerForm(result.singlePicture);
}

async function importManyPictures(files) {
    const foundRows = [];
    const unusedNames = [];

    for (const [index, file] of files.entries()) {
        const result = await readPicture(file, `Reading picture ${index + 1} of ${files.length}…`);
        if (result?.rows.length) {
            foundRows.push(...result.rows);
        } else if (result?.hasSingleFlower) {
            foundRows.push([{ picture: result.singlePicture, rarityId: "normal" }]);
        } else {
            unusedNames.push(file.name);
        }
    }
    hideNotice();

    const problem = unusedNames.length ? `No flowers found in ${unusedNames.join(", ")}.` : "";
    if (foundRows.length) await openScreenshotDialog(foundRows, problem);
    else showNotice(problem);
}

/** Pictures are welcome on the page itself and in the flower form, but not in the other dialogs. */
function canTakePicture() {
    const isOtherDialogOpen = byId("screenshot-dialog").open || byId("rarity-dialog").open;
    return state.isLoaded && !isReading && !isOtherDialogOpen;
}

// ---------- Dragging ----------

function isDraggingFile(event) {
    return event.dataTransfer?.types.includes("Files") ?? false;
}

function showDropTarget() {
    if (isFlowerFormOpen()) byId("flower-dialog").classList.add("is-dragging-over");
    else byId("drop-overlay").hidden = false;
}

function hideDropTarget() {
    byId("flower-dialog").classList.remove("is-dragging-over");
    byId("drop-overlay").hidden = true;
}

// ---------- Events ----------

export function setUpPictureInput() {
    const fileInput = byId("picture-file");
    const chooseFiles = ({ allowMany }) => {
        if (!canTakePicture()) return;
        fileInput.multiple = allowMany;
        fileInput.click();
    };
    byId("add-from-screenshot").addEventListener("click", () => chooseFiles({ allowMany: true }));
    byId("flower-picture").addEventListener("click", () => chooseFiles({ allowMany: false }));
    fileInput.addEventListener("change", () => {
        const files = [...fileInput.files];
        fileInput.value = ""; // so that choosing the same files again still counts as a change
        if (files.length) handlePictures(files);
    });

    window.addEventListener("dragover", (event) => {
        if (!isDraggingFile(event)) return;
        event.preventDefault();
        if (canTakePicture()) showDropTarget();
    });
    window.addEventListener("dragleave", (event) => {
        const hasLeftWindow = !event.relatedTarget;
        if (hasLeftWindow) hideDropTarget();
    });
    window.addEventListener("drop", (event) => {
        if (!isDraggingFile(event)) return;
        event.preventDefault();
        hideDropTarget();
        if (canTakePicture()) handlePictures([...event.dataTransfer.files]);
    });

    window.addEventListener("paste", (event) => {
        const pictures = [...event.clipboardData.files].filter((file) =>
            file.type.startsWith("image/"),
        );
        if (!pictures.length || !canTakePicture()) return;
        event.preventDefault();
        handlePictures(pictures);
    });
}
