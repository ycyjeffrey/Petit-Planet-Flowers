# Petit Planet flower dictionary

A personal record of flower cross-breeding discoveries. It holds only what you type in: it never looks anything up online.

## Environment

macOS 27.3.1. Windows has not been supported.

## How to start the local server

First, clone the repo and go to the folder:

```sh
git clone https://github.com/ycyjeffrey/Petit-Planet-Flowers.git
cd Petit-Planet-Flowers
```

Double-click `start.command`, or run:

```sh
python3 server.py
```

It opens http://localhost:5178. Press Control-C in the Terminal window to stop it. It needs only Python 3.8 or later, with nothing to install. If another program already uses port 5178, choose another one with `--port`, for example `python3 server.py --port 5179`, and open http://localhost:5179 instead.

## How to use the application

- **Open the page:** type http://localhost:5178 (or other port that you chose) in your browser.
- **Add many flowers:** drop one or more index screenshots onto the page, or click "From screenshots" and select them all. Name the ones you want. If something was read wrongly, click the "×" on it to leave it out.
- **Add or edit one:** click "Add flower", or click any flower in the list.
- **Record a formula:** in the flower's form, pick its two parents under "Made from". The parents must already be in the dictionary. A flower can be its own parent, once it is saved.
- **See a formula:** hover over a flower that has the two-dot badge. Each dot shows a parent's rarity.

## Go back to a backup

Stop the app, then copy a file from `data/backups/` over `data/flowers.db`. "Save a backup" on the page makes a separate JSON copy, and "Restore a backup" adds back anything missing without changing what is there.