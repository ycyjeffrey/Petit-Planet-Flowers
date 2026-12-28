# How it works

## Why there is a small server

A web page cannot write to a file on disk by itself. `server.py` serves the page and saves changes to `data/flowers.db`. It uses SQLite through Python's standard library, so there is no database program to install or run.

It listens on this computer only, and refuses requests that come from other websites.

## The scripts

Everything is in `app/js/`. Start with `main.js`.

| File | What it does |
| --- | --- |
| `main.js` | Starts the page and connects its parts |
| `state.js` | Holds the flowers and rarities, with helpers such as `fullName` |
| `api.js` | Talks to `server.py` |
| `html.js` | Builds shared pieces of HTML, such as a flower on its base |
| `flowerList.js` | The main list, the search box and the rarity filter |
| `formulaPopup.js` | The popup with a flower's parents |
| `flowerForm.js` | The dialog for adding or editing one flower |
| `screenshotDialog.js` | The dialog for naming flowers found in screenshots |
| `foundFlowers.js` | Leaves out recorded flowers, and joins screenshots that overlap |
| `rarityEditor.js` | The "Edit rarities" dialog |
| `pictureInput.js` | Dropping, pasting and choosing pictures |
| `flowerCutter.js` | Cuts flowers out of a picture |
| `backups.js` | "Save a backup" and "Restore a backup" |
| `notice.js` | The short message at the bottom of the page |

When data changes, a script saves it through `api.js` and calls `reloadData()` in `state.js`, which redraws the list.

## Data

`flowers.db` has two tables, `flowers` and `settings`. Each has an `id` and a JSON `body`.

A flower:

```json
{
    "color": "Blush",
    "species": "Amaryllis",
    "tier": "blue",
    "img": "data:image/webp;base64,...",
    "at": 9,
    "ways": [{ "a": "white-amaryllis", "b": "red-amaryllis" }]
}
```

The scripts use longer names for these fields. `fromStored` and `toStored` in `api.js` translate between the two:

| Stored | In the scripts |
| --- | --- |
| `color` | `colorName` |
| `tier` | `rarityId` |
| `img` | `picture` |
| `at` | `addedAt` |
| `ways` | `formulas`, each a pair of ids |

- `tier` is the id of a rarity.
- `at` sets the order: a small number, or the time it was added.
- `ways` lists the formulas. `a` and `b` are the ids of the parents, which can include the flower itself. If a parent is deleted, the formula is hidden, and it returns if the parent is restored.

`settings` holds one row, `rarities`: a list of `{ "id", "name", "c" }`, where `c` is a hex color. Until you edit the rarities, the row is absent and the page uses the defaults in `state.js`.

## API

| Request | Does |
| --- | --- |
| `GET /api/data` | Returns all flowers and the rarities |
| `PUT /api/flowers/<id>` | Adds or replaces a flower |
| `DELETE /api/flowers/<id>` | Deletes a flower |
| `PUT /api/rarities` | Replaces the list of rarities |

## Cutting flowers out of a screenshot

`flowerCutter.js` works in the browser:

1. It floods in from the edges over pale pixels. Undiscovered silhouettes are pale too, so they count as background.
2. What remains falls into separate shapes. Shapes the size of an index flower are kept, compared with the width of the picture. Slim ones with a long stem, such as bellflowers, count too.
3. Each is trimmed and saved at up to 176 px.
4. The tint of the base below a flower suggests its rarity. The blue and purple tints come from real screenshots; the golden one is still a guess.

A small fingerprint of each picture is compared with those already saved, to skip flowers you have recorded. Only the area the flower covers counts, so slim flowers that differ in color are kept apart.

When several screenshots are imported together, they are read in order of file name. The same fingerprints spot a flower that appears in two of them. Lines that share a flower become one line, so a species split across two screenshots is named once.

The font is Cabin, under the license in `app/fonts/LICENSE`.
