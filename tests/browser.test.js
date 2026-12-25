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

async function chooseFile(button, file) {
  page.once("filechooser", (chooser) => chooser.setFiles(file));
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
  await waitForNotice("All 9 flowers");
  await chooseFile("#add-from-screenshot", LILIES);
  await page.waitForSelector("text=4 new flowers found");
  await page.click("#cancel-screenshot");
}

async function testRecordingFormula() {
  await flowerButton("Blush Amaryllis").click();
  await page.locator(".parent-slot").first().click();
  await chooseParent("white");
  await page.click("#save-flower");
  assert.equal(await page.textContent("#flower-error"), "Choose both flowers, or clear that pair.");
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

async function testAddingOneFlower() {
  await page.click("#add-flower");
  await page.click("#save-flower");
  assert.equal(await page.textContent("#flower-error"), "Give the flower a color name.");
  await page.fill("#color-name", "red ");
  await page.fill("#species", "amaryllis");
  await page.click("#save-flower");
  assert.match(await page.textContent("#flower-error"), /already in your dictionary/);

  await page.fill("#color-name", "<b>Test</b>");
  await page.locator("#rarity-choices label", { hasText: "Rainbow" }).click();
  await chooseFile("#flower-picture", LILIES);
  await page.waitForSelector("#flower-picture img");
  await page.click("#save-flower");
  await waitForNotice("<b>Test</b> amaryllis saved.");

  const saved = (await savedFlowers()).find((flower) => flower.color === "<b>Test</b>");
  assert.equal(saved.tier, "rainbow");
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
  await chooseFile("#restore-backup", backup);
  await waitForNotice("1 flower restored");
  const blush = (await savedFlowers()).find((flower) => flower.color === "Blush");
  assert.equal(blush.ways.length, 1);
}

async function testEditingRarities() {
  await page.click("#edit-rarities");
  await page.locator("#rarity-rows [name=name]").nth(2).fill("Gold");
  await page.click("#add-rarity");
  await page.locator("#rarity-rows [name=name]").nth(4).fill("Mystery");
  await page.click("#rarity-dialog .primary-button");
  await page.waitForSelector("#rarity-dialog", { state: "hidden" });
  const names = await page.locator("#rarity-filter button").allTextContents();
  assert.deepEqual(
    names.map((name) => name.trim()),
    ["All", "Normal", "Blue", "Gold", "Rainbow", "Mystery"],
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
    testAddingFromScreenshot,
    testRecordedFlowersAreSkipped,
    testRecordingFormula,
    testFormulaPopup,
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
