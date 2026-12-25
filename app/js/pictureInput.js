// Takes in pictures that are dropped, pasted or chosen, and sends them to the right dialog.

import { cutFlowers } from "./flowerCutter.js";
import { isFlowerFormOpen, openNewFlowerForm, setFlowerFormPicture } from "./flowerForm.js";
import { byId } from "./html.js";
import { hideNotice, showNotice } from "./notice.js";
import { openScreenshotDialog } from "./screenshotDialog.js";
import { state } from "./state.js";

async function handlePicture(file) {
  if (!file?.type.startsWith("image/")) return showNotice("That is not a picture.");

  showNotice("Cutting out flowers…");
  let result;
  try {
    result = cutFlowers(await createImageBitmap(file));
  } catch {
    return showNotice("That picture could not be opened. Try a PNG or JPEG.");
  }
  hideNotice();

  const isScreenshot = result.rows.length > 0;
  if (isFlowerFormOpen()) {
    setFlowerFormPicture(isScreenshot ? result.rows[0][0].picture : result.singlePicture);
  } else if (isScreenshot) {
    await openScreenshotDialog(result.rows);
  } else {
    openNewFlowerForm(result.singlePicture);
  }
}

/** Pictures are welcome on the page itself and in the flower form, but not in the other dialogs. */
function canTakePicture() {
  const isOtherDialogOpen = byId("screenshot-dialog").open || byId("rarity-dialog").open;
  return state.isLoaded && !isOtherDialogOpen;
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
  byId("add-from-screenshot").addEventListener("click", () => fileInput.click());
  byId("flower-picture").addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    const [file] = fileInput.files;
    fileInput.value = ""; // so that choosing the same file again still counts as a change
    if (file) handlePicture(file);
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
    if (canTakePicture()) handlePicture(event.dataTransfer.files[0]);
  });

  window.addEventListener("paste", (event) => {
    const picture = [...event.clipboardData.files].find((file) => file.type.startsWith("image/"));
    if (!picture || !canTakePicture()) return;
    event.preventDefault();
    handlePicture(picture);
  });
}
