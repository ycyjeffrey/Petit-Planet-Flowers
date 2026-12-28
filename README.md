# Petit Planet flower dictionary

A personal record of flower cross-breeding discoveries. It holds only what you type in: it never looks anything up online.

## Start it

Double-click `start.command`, or run:

```sh
python3 server.py
```

It opens http://localhost:5178. Press Control-C in the Terminal window to stop it. It needs only Python 3.8 or later, with nothing to install. If another program already uses port 5178, choose another one with `--port`, for example `python3 server.py --port 5179`, and open http://localhost:5179 instead.

## Use it

- **Add many flowers:** drop one or more index screenshots onto the page, or click "From screenshots" and select them all. Name the ones you want. Screenshots may overlap: a flower that appears twice is listed once. If something was read wrongly, click the "×" on it to leave it out.
- **Add or edit one:** click "Add flower", or click any flower in the list.
- **Record a formula:** in the flower's form, pick its two parents under "Made from". The parents must already be in the dictionary. A flower can be its own parent, once it is saved.
- **See a formula:** hover over a flower that has the two-dot badge. Each dot shows a parent's rarity.

## What is in this folder

| Path | What it is |
| --- | --- |
| `server.py` | The local server and the code that reads and writes the database |
| `app/` | The page: `index.html`, `style.css`, and the scripts in `app/js/` |
| `data/flowers.db` | Your flowers, pictures included (one SQLite file) |
| `data/backups/` | One copy per day that you start the app; the newest 10 are kept |
| `docs/how-it-works.md` | What each script does, the data format, the API and picture cutting |
| `tests/` | Tests |
| `.editorconfig`, `.prettierrc.json` | Code style: 4-space indentation, lines up to 100 characters |

## Go back to a backup

Stop the app, then copy a file from `data/backups/` over `data/flowers.db`. "Save a backup" on the page makes a separate JSON copy, and "Restore a backup" adds back anything missing without changing what is there.

## Version control

The code is in Git; your flowers are not. `data/` is ignored, so switching branches or undoing a change never touches them.

- `main` always works. Each finished version has a tag, such as `v1.0.0`.
- Every change gets its own branch, named for what it does: `feature/...`, `fix/...` or `docs/...`.
- A branch is merged into `main` once the tests pass and you have tried it.

```sh
git switch -c feature/my-idea        # start a change
git add -A && git commit             # save a step
git switch main                      # go back to the working version
git merge --no-ff feature/my-idea    # bring a finished change into main
git tag -a v1.2.0 -m "My idea"       # mark a version
```

After switching branches, reload the page. If `server.py` changed, restart the app too.

## Run the tests

```sh
python3 -m unittest discover tests
```

`tests/browser.test.js` also drives the page in a real browser. It needs Playwright; the setup is at the top of that file. Neither test touches your own data.
