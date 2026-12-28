// Cuts flowers out of a picture: either a full screenshot of the in-game index, or a crop of one flower.
//
// How it works:
//   1. Mark the background, by spreading inwards from the edges over pale pixels.
//      Undiscovered flowers are pale silhouettes, so they count as background too.
//   2. Group the remaining pixels into separate shapes.
//   3. Keep the shapes that are the size of a flower in the index, and cut them out.

const MAX_WORKING_WIDTH = 2600;
const MAX_PICTURE_SIZE = 176; // pixels, for the longest side of a saved flower

const UNVISITED = 0;
const BACKGROUND = -1; // shapes are numbered from 1

// What counts as pale background
const MIN_BRIGHTNESS = 168;
const MAX_SATURATION = 0.24;
const MAX_COLOR_STEP = 14; // between neighboring pixels
const MIN_ALPHA = 40;

/**
 * Returns { rows, singlePicture, hasSingleFlower }.
 * rows: the flowers of an index screenshot, line by line, each { picture, rarityId }.
 *   It is empty when the picture is not such a screenshot.
 * singlePicture: the picture treated as one flower. When no flower stands out (hasSingleFlower
 *   is false), it is the whole picture.
 */
export function cutFlowers(source) {
    const image = readPixels(source);
    const labels = new Int32Array(image.width * image.height);
    markBackground(image, labels);
    const shapes = findShapes(image, labels);

    const flowers = shapes
        .filter((shape) => looksLikeIndexFlower(shape, image))
        .map((shape) => ({
            centerX: (shape.left + shape.right) / 2,
            centerY: (shape.top + shape.bottom) / 2,
            picture: cutOut(shape, image, labels),
            rarityId: guessRarity(shape, image, labels),
        }));

    const singleFlower = findSingleFlower(shapes, image);
    return {
        rows: groupIntoRows(flowers, image.width),
        singlePicture: singleFlower
            ? cutOut(singleFlower, image, labels)
            : toSmallPicture(image.canvas),
        hasSingleFlower: singleFlower !== null,
    };
}

// ---------- Reading pixels ----------

function readPixels(source) {
    const scale = Math.min(1, MAX_WORKING_WIDTH / source.width);
    const canvas = createCanvas(source.width * scale, source.height * scale);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    return { canvas, context, data, width: canvas.width, height: canvas.height };
}

function createCanvas(width, height) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
    return canvas;
}

function isTransparent({ data }, pixel) {
    return data[pixel * 4 + 3] < MIN_ALPHA;
}

function isPale({ data }, pixel) {
    const red = data[pixel * 4];
    const green = data[pixel * 4 + 1];
    const blue = data[pixel * 4 + 2];
    const brightest = Math.max(red, green, blue);
    const darkest = Math.min(red, green, blue);
    return brightest > MIN_BRIGHTNESS && (brightest - darkest) / brightest < MAX_SATURATION;
}

function areSimilar({ data }, firstPixel, secondPixel) {
    for (let channel = 0; channel < 3; channel++) {
        const difference = data[firstPixel * 4 + channel] - data[secondPixel * 4 + channel];
        if (Math.abs(difference) >= MAX_COLOR_STEP) return false;
    }
    return true;
}

// ---------- Finding shapes ----------

/**
 * Visits every pixel that can be reached from the starting pixels.
 * canEnter(next, current) decides whether to step onto a neighboring pixel.
 */
function spread({ width, height }, labels, label, startPixels, canEnter, onVisit = () => {}) {
    const waiting = [];
    const visit = (pixel) => {
        labels[pixel] = label;
        waiting.push(pixel);
        onVisit(pixel);
    };
    const tryStep = (next, current) => {
        if (labels[next] === UNVISITED && canEnter(next, current)) visit(next);
    };

    startPixels.forEach(visit);
    while (waiting.length) {
        const pixel = waiting.pop();
        const x = pixel % width;
        if (x > 0) tryStep(pixel - 1, pixel);
        if (x < width - 1) tryStep(pixel + 1, pixel);
        if (pixel >= width) tryStep(pixel - width, pixel);
        if (pixel < width * (height - 1)) tryStep(pixel + width, pixel);
    }
}

function markBackground(image, labels) {
    const startPixels = listEdgePixels(image).filter(
        (pixel) => isTransparent(image, pixel) || isPale(image, pixel),
    );
    spread(image, labels, BACKGROUND, startPixels, (next, current) => {
        if (isTransparent(image, next)) return true;
        return isPale(image, next) && areSimilar(image, next, current);
    });
}

function listEdgePixels({ width, height }) {
    const pixels = new Set();
    for (let x = 0; x < width; x++) {
        pixels.add(x);
        pixels.add((height - 1) * width + x);
    }
    for (let y = 0; y < height; y++) {
        pixels.add(y * width);
        pixels.add(y * width + width - 1);
    }
    return [...pixels];
}

function findShapes(image, labels) {
    const shapes = [];
    for (let start = 0; start < labels.length; start++) {
        if (labels[start] !== UNVISITED) continue;

        const shape = {
            label: shapes.length + 1,
            left: Infinity,
            top: Infinity,
            right: -Infinity,
            bottom: -Infinity,
            pixelCount: 0,
        };
        spread(
            image,
            labels,
            shape.label,
            [start],
            () => true,
            (pixel) => {
                const x = pixel % image.width;
                const y = Math.floor(pixel / image.width);
                shape.left = Math.min(shape.left, x);
                shape.right = Math.max(shape.right, x);
                shape.top = Math.min(shape.top, y);
                shape.bottom = Math.max(shape.bottom, y);
                shape.pixelCount += 1;
            },
        );
        shape.width = shape.right - shape.left + 1;
        shape.height = shape.bottom - shape.top + 1;
        shapes.push(shape);
    }
    return shapes;
}

/** Sizes are compared with the width of the screenshot, so any resolution works. */
function looksLikeIndexFlower(shape, image) {
    const isRightSize = [shape.width, shape.height].every(
        (size) => size > image.width * 0.042 && size < image.width * 0.1,
    );
    const proportion = shape.width / shape.height;
    const isRoughlySquare = proportion > 0.65 && proportion < 1.5;
    // Slim flowers with a long stem, such as bellflowers, fill less than a third of their box.
    const isSolidEnough = shape.pixelCount > shape.width * shape.height * 0.15;
    const isBelowHeader = shape.top > image.height * 0.1;
    return isRightSize && isRoughlySquare && isSolidEnough && isBelowHeader;
}

/** Groups flowers at about the same height into rows, each read from left to right. */
function groupIntoRows(flowers, imageWidth) {
    const rows = [];
    for (const flower of [...flowers].sort((first, second) => first.centerY - second.centerY)) {
        const row = rows.find(([firstInRow]) => {
            return Math.abs(firstInRow.centerY - flower.centerY) < imageWidth * 0.04;
        });
        if (row) row.push(flower);
        else rows.push([flower]);
    }
    return rows.map((row) =>
        row
            .sort((first, second) => first.centerX - second.centerX)
            .map(({ picture, rarityId }) => ({ picture, rarityId })),
    );
}

// ---------- Guessing the rarity ----------

/** In the game, the base below a flower is tinted by rarity, most strongly at its lower edge. */
function guessRarity(shape, image, labels) {
    const colors = listColorsBelow(shape, image, labels);
    if (colors.some(isPurpleTint)) return "purple";
    if (colors.some(isBlueTint)) return "blue";
    if (colors.some(isGoldenTint)) return "golden";
    return "normal";
}

// An untinted base is a warm grey: red and green are equal, and blue is a little lower.

function isPurpleTint({ red, green, blue }) {
    return red - green > 6 && blue - green > 6;
}

function isBlueTint({ red, blue }) {
    return blue - red > 5;
}

/** A guess: no screenshot with a golden flower has been seen yet. */
function isGoldenTint({ red, blue }) {
    return red - blue > 45;
}

/**
 * Reads the colors straight below the flower. Flowers hang at different heights, so the lower
 * edge of the base can be anywhere in this stretch. Buttons in front are skipped.
 */
function listColorsBelow(shape, image, labels) {
    const x = Math.round((shape.left + shape.right) / 2);
    const furthest = Math.min(shape.bottom + Math.round(image.width * 0.028), image.height - 1);
    const colors = [];
    for (let y = shape.bottom + 1; y <= furthest; y++) {
        const pixel = y * image.width + x;
        if (labels[pixel] !== BACKGROUND) continue;
        const [red, green, blue] = image.data.slice(pixel * 4, pixel * 4 + 3);
        colors.push({ red, green, blue });
    }
    return colors;
}

// ---------- Cutting out ----------

/** Copies one shape onto a transparent background, trimmed by a pixel and with a soft edge. */
function cutOut(shape, image, labels) {
    const isInShape = (x, y) =>
        x >= 0 &&
        y >= 0 &&
        x < image.width &&
        y < image.height &&
        labels[y * image.width + x] === shape.label;
    const isInside = (x, y) =>
        isInShape(x, y) &&
        isInShape(x - 1, y) &&
        isInShape(x + 1, y) &&
        isInShape(x, y - 1) &&
        isInShape(x, y + 1);

    // How solid a pixel is, from 0 to 1. The pixel itself counts 4 times, its 8 neighbors once each.
    const solidity = (x, y) => {
        let total = isInside(x, y) ? 3 : 0;
        for (let stepY = -1; stepY <= 1; stepY++) {
            for (let stepX = -1; stepX <= 1; stepX++) {
                if (isInside(x + stepX, y + stepY)) total += 1;
            }
        }
        return total / 12;
    };

    const pixels = image.context.getImageData(shape.left, shape.top, shape.width, shape.height);
    for (let y = 0; y < shape.height; y++) {
        for (let x = 0; x < shape.width; x++) {
            const alpha = solidity(shape.left + x, shape.top + y) * 255;
            pixels.data[(y * shape.width + x) * 4 + 3] = alpha;
        }
    }
    const canvas = createCanvas(shape.width, shape.height);
    canvas.getContext("2d").putImageData(pixels, 0, 0);
    return toSmallPicture(canvas);
}

/** Finds the one flower in a close-up: the largest shape, if it clearly stands out. */
function findSingleFlower(shapes, image) {
    if (!shapes.length) return null;
    const largest = shapes.reduce((best, shape) =>
        shape.pixelCount > best.pixelCount ? shape : best,
    );
    const isLargeEnough =
        largest.width > image.width * 0.25 && largest.height > image.height * 0.25;
    const hasBackground = largest.pixelCount < image.width * image.height * 0.85;
    return isLargeEnough && hasBackground ? largest : null;
}

function toSmallPicture(canvas) {
    const scale = Math.min(1, MAX_PICTURE_SIZE / Math.max(canvas.width, canvas.height));
    const small = createCanvas(canvas.width * scale, canvas.height * scale);
    const context = small.getContext("2d");
    context.imageSmoothingQuality = "high";
    context.drawImage(canvas, 0, 0, small.width, small.height);
    return small.toDataURL("image/webp", 0.9);
}

// ---------- Comparing pictures ----------

const FINGERPRINT_SIZE = 8; // blocks per side
const BLOCK_SIZE = 8; // pixels per side

// Average per color channel. The same flower cut out of two screenshots differs by up to 8, and
// different flowers by 14 or more.
const MAX_DIFFERENCE = 11;

/**
 * Reduces a picture to the average colors of 8 by 8 blocks, which is enough to recognize the same
 * flower again. The averages are calculated here, because letting the browser shrink the picture
 * that far skips pixels, and then large and small screenshots of one flower look different.
 *
 * Returns { colors, coverage }, where coverage says how much of each block the flower fills (0 to 255).
 */
export async function fingerprint(picture) {
    const image = new Image();
    image.src = picture;
    await image.decode();

    const size = FINGERPRINT_SIZE * BLOCK_SIZE;
    const canvas = createCanvas(size, size);
    const context = canvas.getContext("2d");
    context.imageSmoothingQuality = "high";
    const readBlocks = () => averageBlocks(context.getImageData(0, 0, size, size).data, size);

    context.drawImage(image, 0, 0, size, size);
    const coverage = readBlocks().filter((_, index) => index % 4 === 3); // the alpha channel

    context.globalCompositeOperation = "destination-over"; // paints behind the flower
    context.fillStyle = "#f5f5e5";
    context.fillRect(0, 0, size, size);
    return { colors: readBlocks(), coverage };
}

/** Returns four averages (red, green, blue, alpha) for each block, one after another. */
function averageBlocks(pixelData, size) {
    const averages = new Array(FINGERPRINT_SIZE * FINGERPRINT_SIZE * 4).fill(0);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const blockRow = Math.floor(y / BLOCK_SIZE);
            const blockColumn = Math.floor(x / BLOCK_SIZE);
            const block = (blockRow * FINGERPRINT_SIZE + blockColumn) * 4;
            const pixel = (y * size + x) * 4;
            for (let channel = 0; channel < 4; channel++) {
                averages[block + channel] += pixelData[pixel + channel] / BLOCK_SIZE ** 2;
            }
        }
    }
    return averages;
}

/** Averages over the flower only. Otherwise the empty space around a slim one hides its color. */
export function isSamePicture(firstPrint, secondPrint) {
    let difference = 0;
    for (let index = 0; index < firstPrint.colors.length; index++) {
        difference += Math.abs(firstPrint.colors[index] - secondPrint.colors[index]);
    }
    let coveredPixels = 0;
    for (let index = 0; index < firstPrint.coverage.length; index++) {
        coveredPixels += Math.max(firstPrint.coverage[index], secondPrint.coverage[index]) / 255;
    }
    return difference / (coveredPixels * 3) < MAX_DIFFERENCE;
}
