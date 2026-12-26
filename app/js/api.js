// Talks to server.py, and translates between stored flowers and the ones the page uses.

async function request(method, path, body) {
    const options = { method };
    if (body !== undefined) {
        options.headers = { "Content-Type": "application/json" };
        options.body = JSON.stringify(body);
    }

    let response;
    try {
        response = await fetch(`/api/${path}`, options);
    } catch {
        throw new Error("The dictionary is not running. Start it again, then retry.");
    }

    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(result.error || "That did not save. Please try again.");
    }
    return result;
}

const PICTURE_PATTERN = /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/;

/** Turns a stored flower into the shape the page uses. */
export function fromStored(stored) {
    const formulas = Array.isArray(stored.ways) ? stored.ways : [];
    return {
        id: stored.id,
        colorName: String(stored.color ?? ""),
        species: String(stored.species ?? ""),
        rarityId: String(stored.tier ?? "normal"),
        picture: PICTURE_PATTERN.test(stored.img) ? stored.img : "",
        addedAt: Number(stored.at) || 0,
        // Each formula is a pair of flower ids.
        formulas: formulas.map((pair) => [String(pair?.a ?? ""), String(pair?.b ?? "")]),
    };
}

/** The opposite of fromStored. */
export function toStored(flower) {
    return {
        color: flower.colorName,
        species: flower.species,
        tier: flower.rarityId,
        img: flower.picture,
        at: flower.addedAt,
        ways: flower.formulas.map(([firstId, secondId]) => ({ a: firstId, b: secondId })),
    };
}

export async function fetchData() {
    const { flowers, rarities } = await request("GET", "data");
    return { flowers: flowers.map(fromStored), rarities };
}

export function saveFlower(flower) {
    return request("PUT", `flowers/${flower.id}`, toStored(flower));
}

export function deleteFlower(id) {
    return request("DELETE", `flowers/${id}`);
}

export function saveRarities(rarities) {
    return request("PUT", "rarities", rarities);
}
