// Optional browser test: uses the real page with a temporary database.
//
// Setup:  npm install --no-save playwright && npx playwright install chromium
// Run:    node tests/browser.test.js

const assert = require("assert");
const { spawn } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { chromium } = require("playwright");

const PORT = 5199;
const URL = `http://localhost:${PORT}`;
const PROJECT_FOLDER = path.join(__dirname, "..");
const LILIES = path.join(__dirname, "pictures", "lilies.png");
const BELLFLOWERS = path.join(__dirname, "pictures", "bellflowers.png");
const PURPLE_LILY = path.join(__dirname, "pictures", "purple-lily.jpg");
const SMALL_SUNFLOWERS = path.join(__dirname, "pictures", "small-sunflowers.jpg");
const AMARYLLIS_AND_SUNFLOWERS = path.join(__dirname, "pictures", "amaryllis-sunflowers.png");

const temporaryFolder = fs.mkdtempSync(path.join(os.tmpdir(), "flowers-"));
let server;
let page;

// ---------- Helpers ----------

async function startServer() {
    const database = path.join(temporaryFolder, "test.db");
    const options = ["server.py", "--no-open", "--port", String(PORT), "--db", database];
    server = spawn("python3", options, { cwd: PROJECT_FOLDER, stdio: "ignore" });
    for (let attempt = 0; attempt < 50; attempt++) {
        try {
            await fetch(URL);
            return;
        } catch {
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
    }
    throw new Error("The server did not start.");
}

async function savedFlowers() {
    const response = await fetch(`${URL}/api/data`);
    return (await response.json()).flowers;
}

const flowerButton = (name) => page.locator(`#flower-list [aria-label^="${name}"]`);
const waitForNotice = (text) => page.waitForSelector(`#notice:has-text("${text}")`);

async function chooseFiles(button, files) {
    page.once("filechooser", (chooser) => chooser.setFiles(files));
    await page.click(button);
}

async function dropFile(file) {
    const dataTransfer = await page.evaluateHandle((base64) => {
        const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
        const transfer = new DataTransfer();
        transfer.items.add(new File([bytes], "screenshot.png", { type: "image/png" }));
        return transfer;
    }, fs.readFileSync(file).toString("base64"));
    await page.dispatchEvent("body", "dragover", { dataTransfer });
    assert(await page.isVisible("#drop-overlay"));
    await page.dispatchEvent("body", "drop", { dataTransfer });
}

async function chooseParent(searchText) {
    await page.fill("#parent-search", searchText);
    await page.keyboard.press("Enter");
}

async function deleteBlush() {
    await flowerButton("Blush Amaryllis").click();
    await page.click("#delete-flower");
    await waitForNotice("Blush Amaryllis deleted.");
}

// ---------- Steps, each building on the one before ----------

async function testAddingFromScreenshot() {
    await page.waitForSelector("text=No flowers yet");
    await dropFile(AMARYLLIS_AND_SUNFLOWERS);
    await page.waitForSelector("text=9 new flowers found");

    const rarities = await page.$$eval("[name=rarityId]", (all) => all.map((one) => one.value));
    const amaryllis = ["normal", "normal", "normal", "blue", "blue"];
    const sunflowers = ["normal", "normal", "normal", "blue"];
    assert.deepEqual(rarities, [...amaryllis, ...sunflowers]);

    await page.click("#save-screenshot");
    assert.equal(
        await page.textContent("#screenshot-error"),
        "Give at least one flower a color name.",
    );

    const names = [
        "Orange",
        "Red",
        "White",
        "Canary",
        "Blush",
        "Red",
        "Yellow",
        "Green",
        "Tangerine",
    ];
    for (const [index, name] of names.entries()) {
        await page.locator("[name=colorName]").nth(index).fill(name);
    }
    await page.locator("[name=species]").nth(0).fill("Amaryllis");
    await page.click("#save-screenshot");
    assert.equal(await page.textContent("#screenshot-error"), "Give that row a species.");
    await page.locator("[name=species]").nth(1).fill("Sunflower");
    await page.click("#save-screenshot");
    await waitForNotice("9 flowers saved.");
}

async function testRecordedFlowersAreSkipped() {
    await dropFile(AMARYLLIS_AND_SUNFLOWERS);
    await waitForNotice("9 flowers found, already recorded.");
    await chooseFiles("#add-from-screenshot", LILIES);
    await page.waitForSelector("text=4 new flowers found");
    await page.click("#cancel-screenshot");
}

/** Draws a screenshot as if the list had been scrolled, by cropping two lines out of the real one. */
async function makeCrop(name, crop) {
    const base64 = await page.evaluate(
        async ({ source, crop }) => {
            const image = new Image();
            image.src = `data:image/png;base64,${source}`;
            await image.decode();
            const canvas = document.createElement("canvas");
            canvas.width = image.width;
            canvas.height = image.height;
            const context = canvas.getContext("2d");
            context.fillStyle = "#f5f5e5";
            context.fillRect(0, 0, canvas.width, canvas.height);
            const { left, top, width, height, toLeft, toTop } = crop;
            context.drawImage(image, left, top, width, height, toLeft, toTop, width, height);
            return canvas.toDataURL("image/png").split(",")[1];
        },
        { source: fs.readFileSync(AMARYLLIS_AND_SUNFLOWERS).toString("base64"), crop },
    );
    const file = path.join(temporaryFolder, name);
    fs.writeFileSync(file, Buffer.from(base64, "base64"));
    return file;
}

/** Runs before anything is recorded, and cancels, so the later steps start from an empty list. */
async function testBatchImport() {
    await page.waitForSelector("text=No flowers yet");
    // Shows only the last 3 amaryllis; the full screenshot shows those and 2 more.
    const overlap = { left: 1000, top: 260, width: 1000, height: 260, toLeft: 1000, toTop: 500 };
    const partOfAmaryllis = await makeCrop("IMG_9.png", overlap);
    const noFlowers = await makeCrop("IMG_11.png", {
        ...overlap,
        left: 0,
        top: 0,
        width: 1,
        height: 1,
    });
    const notAPicture = path.join(temporaryFolder, "IMG_12.png");
    fs.writeFileSync(notAPicture, "this is not a picture");

    const files = [LILIES, notAPicture, noFlowers, AMARYLLIS_AND_SUNFLOWERS, partOfAmaryllis];
    await chooseFiles("#add-from-screenshot", files);
    await page.waitForSelector("text=13 new flowers found");
    assert.equal(await page.textContent("#screenshot-left-out"), "Joined 3 that appeared twice.");
    assert.equal(
        await page.textContent("#screenshot-problem"),
        "No flowers found in IMG_11.png, IMG_12.png.",
    );
    const rowSizes = await page.$$eval(".screenshot-row ul", (lists) =>
        lists.map((list) => list.children.length),
    );
    assert.deepEqual(rowSizes, [5, 4, 4]);

    // Typed names are not lost by accident.
    await page.locator("[name=colorName]").first().fill("White");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Tab");
    assert(await page.isVisible("#screenshot-dialog"));
    assert.match(await page.textContent("#screenshot-error"), /not saved/);
    await page.keyboard.press("Escape");
    await page.waitForSelector("#screenshot-dialog", { state: "hidden" });
}

/** Bellflowers are slim, and three of them differ only in the color of a small part. */
async function testSlimFlowers() {
    await chooseFiles("#add-from-screenshot", BELLFLOWERS);
    await page.waitForSelector("text=4 new flowers found");
    assert.equal(await page.textContent("#screenshot-left-out"), "");
    const rarities = await page.$$eval("[name=rarityId]", (all) => all.map((one) => one.value));
    assert.deepEqual(rarities, ["normal", "normal", "normal", "blue"]);
    if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT });
    await page.click("#cancel-screenshot");
}

async function testPurpleRarity() {
    await chooseFiles("#add-from-screenshot", PURPLE_LILY);
    await page.waitForSelector("text=5 new flowers found");
    const rarities = await page.$$eval("[name=rarityId]", (all) => all.map((one) => one.value));
    assert.deepEqual(rarities, ["normal", "normal", "normal", "blue", "purple"]);
    if (process.env.PURPLE_SHOT) await page.screenshot({ path: process.env.PURPLE_SHOT });
    await page.click("#cancel-screenshot");
}

/** The recorded sunflowers came from a larger screenshot. Only the fifth sunflower is new. */
async function testSmallerScreenshotIsRecognized() {
    await chooseFiles("#add-from-screenshot", SMALL_SUNFLOWERS);
    await page.waitForSelector("text=1 new flower found");
    assert.equal(await page.textContent("#screenshot-left-out"), "Left out 4 already recorded.");
    assert.equal(await page.inputValue("[name=species]"), "Sunflower");
    await page.click("#cancel-screenshot");
}

async function testRemovingFoundFlowers() {
    const recordedBefore = (await savedFlowers()).length;
    await chooseFiles("#add-from-screenshot", [BELLFLOWERS, LILIES]);
    await page.waitForSelector("text=8 new flowers found");
    const flowerRows = page.locator(".screenshot-row");
    const colorNames = page.locator("[name=colorName]");
    await colorNames.nth(0).fill("Wrong");
    await colorNames.nth(1).fill("Kept");
    if (process.env.REMOVE_SHOT) await page.screenshot({ path: process.env.REMOVE_SHOT });

    await page.locator("[data-remove]").first().click();
    await page.waitForSelector("text=7 new flowers found");
    assert.equal(await colorNames.first().inputValue(), "Kept");

    // A line without flowers goes away, and the line below it still works.
    for (let left = 3; left > 0; left--) await page.locator("[data-remove]").first().click();
    assert.equal(await flowerRows.count(), 1);
    await colorNames.first().fill("White");
    await page.click("#save-screenshot");
    assert.equal(await page.textContent("#screenshot-error"), "Give that row a species.");

    // Removing the last flower closes the dialog, and nothing was saved.
    for (let left = 4; left > 0; left--) await page.locator("[data-remove]").first().click();
    await page.waitForSelector("#screenshot-dialog", { state: "hidden" });
    assert.equal((await savedFlowers()).length, recordedBefore);
}

async function testRecordingFormula() {
    await flowerButton("Blush Amaryllis").click();
    await page.locator(".parent-slot").first().click();
    await chooseParent("white");
    await page.click("#save-flower");
    assert.equal(
        await page.textContent("#flower-error"),
        "Choose both flowers, or clear that pair.",
    );
    await chooseParent("red am");
    await page.click("#save-flower");
    await waitForNotice("Blush Amaryllis saved.");
}

async function testFormulaPopup() {
    await page.reload();
    await flowerButton("Blush Amaryllis").hover();
    await page.waitForSelector("#formula-popup.is-visible");
    const parents = await page.locator("#formula-popup button").allTextContents();
    assert.deepEqual(
        parents.map((name) => name.trim()),
        ["White Amaryllis", "Red Amaryllis"],
    );

    await page.locator("#formula-popup button").nth(1).click();
    await page.waitForSelector(".is-highlighted");
}

/** Some flowers can be bred from themselves. */
async function testSelfBreeding() {
    await flowerButton("Green Sunflower").click();
    await page.locator(".parent-slot").first().click();
    await chooseParent("green sun");
    await chooseParent("green sun");
    await page.click("#save-flower");
    await waitForNotice("Green Sunflower saved.");
    const green = (await savedFlowers()).find((flower) => flower.color === "Green");
    assert.deepEqual(green.ways, [{ a: green.id, b: green.id }]);

    await flowerButton("Green Sunflower").hover();
    await page.waitForSelector("#formula-popup.is-visible");
    const parents = await page.locator("#formula-popup button").allTextContents();
    assert.deepEqual(
        parents.map((name) => name.trim()),
        ["Green Sunflower", "Green Sunflower"],
    );
    if (process.env.SELF_SHOT) await page.screenshot({ path: process.env.SELF_SHOT });
}

async function testAddingOneFlower() {
    await page.click("#add-flower");
    await page.click("#save-flower");
    assert.equal(await page.textContent("#flower-error"), "Give the flower a color name.");
    await page.fill("#color-name", "red ");
    await page.fill("#species", "amaryllis");
    await page.click("#save-flower");
    assert.match(await page.textContent("#flower-error"), /already in your dictionary/);

    await page.fill("#color-name", "<b>Test</b>");
    await page.locator("#rarity-choices label", { hasText: "Purple" }).click();
    await chooseFiles("#flower-picture", LILIES);
    await page.waitForSelector("#flower-picture img");
    await page.click("#save-flower");
    await waitForNotice("<b>Test</b> amaryllis saved.");

    const saved = (await savedFlowers()).find((flower) => flower.color === "<b>Test</b>");
    assert.equal(saved.tier, "purple");
    assert.match(saved.img, /^data:image\/webp/);
    await flowerButton("<b>Test</b>").click();
    await page.click("#delete-flower");
    await waitForNotice("deleted.");
}

async function testSearchAndFilter() {
    await page.fill("#search", "red");
    assert.equal(await page.locator("#flower-list .flower").count(), 2);
    await page.fill("#search", "");
    await page.click("#rarity-filter [data-rarity-id=blue]");
    assert.equal(await page.locator("#flower-list .flower").count(), 3);
    await page.click("#rarity-filter [data-rarity-id=golden]");
    assert.equal(await page.textContent("#empty-message"), "No Golden flowers recorded yet.");
    await page.click("#rarity-filter [data-rarity-id=all]");
}

async function testBackupAndUndo() {
    const downloading = page.waitForEvent("download");
    await page.click("#save-backup");
    const backup = path.join(temporaryFolder, "backup.json");
    await (await downloading).saveAs(backup);

    await deleteBlush();
    assert.equal((await savedFlowers()).length, 8);
    await page.click("#notice button");
    await flowerButton("Blush Amaryllis, made from").waitFor();

    await deleteBlush();
    await chooseFiles("#restore-backup", backup);
    await waitForNotice("1 flower restored");
    const blush = (await savedFlowers()).find((flower) => flower.color === "Blush");
    assert.equal(blush.ways.length, 1);
}

async function testEditingRarities() {
    await page.click("#edit-rarities");
    await page.locator("#rarity-rows [name=name]").nth(3).fill("Gold");
    await page.click("#add-rarity");
    await page.locator("#rarity-rows [name=name]").nth(4).fill("Mystery");
    await page.click("#rarity-dialog .primary-button");
    await page.waitForSelector("#rarity-dialog", { state: "hidden" });
    const names = await page.locator("#rarity-filter button").allTextContents();
    assert.deepEqual(
        names.map((name) => name.trim()),
        ["All", "Normal", "Blue", "Purple", "Gold", "Mystery"],
    );
}

async function testStoppedServer() {
    const stopped = new Promise((resolve) => server.once("exit", resolve));
    server.kill();
    await stopped;
    await flowerButton("Canary").click();
    await page.click("#save-flower");
    await page.waitForSelector('#flower-error:has-text("not running")');
    assert(await page.isEnabled("#save-flower"));
}

// ---------- Run ----------

async function run() {
    await startServer();
    const browser = await chromium.launch();
    page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    await page.goto(URL);

    const steps = [
        testBatchImport,
        testAddingFromScreenshot,
        testRecordedFlowersAreSkipped,
        testSlimFlowers,
        testPurpleRarity,
        testSmallerScreenshotIsRecognized,
        testRemovingFoundFlowers,
        testRecordingFormula,
        testFormulaPopup,
        testSelfBreeding,
        testAddingOneFlower,
        testSearchAndFilter,
        testBackupAndUndo,
        testEditingRarities,
        testStoppedServer,
    ];
    for (const step of steps) {
        await step();
        console.log(`Passed: ${step.name}`);
    }

    assert.deepEqual(pageErrors, []);
    await browser.close();
}

run()
    .catch((error) => {
        console.error(error);
        process.exitCode = 1;
    })
    .finally(() => {
        server?.kill();
        fs.rmSync(temporaryFolder, { recursive: true, force: true });
        process.exit();
    });
