[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/spasysol/best-survival-game-20261130-2200/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/spasysol/best-survival-game-20261130-2200/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

# EMBERMOOR — Survive the Ashfall

A complete original 2D survival game for the make.fun "Make the best survival game" bounty. Runs offline in a desktop browser from static files — no network, no libraries.

## Play

Open `game/index.html` in a desktop browser (or serve `game/` with any static server). Click **Enter the Valley** to start.

- **WASD / Arrows** move, **Shift** sprint, **Mouse** aim, **Click** attack
- **E** gather / chop / mine / pick up, **Q** eat selected food
- **1–0** hotbar, **C** craft, **Tab** backpack, **M** mute, **Space/F** place campfire / wall / tent

## The game

You wake in a valley that never stopped burning. Six biomes (Green Meadow, Pine Forest, Rocky Hills, Snowfield, Ember Wastes, Mirror Lake), a 180-second day/night cycle, weather (rain, ashfall, fog, cold wind), and five survival stats: health, hunger, thirst, warmth, stamina.

Gather wood, stone, fiber, berries, herbs, iron and ember shards; craft torches, axes, picks, spears, bandages, campfires, walls, tents and the Beacon Core. Fight ember wolves, ash crawlers, spore bats and night wraiths. Level up and spend skill points. On the third night the **Ash Titan** wakes at the stone circle — slay it, light the Beacon, and you win. Reach zero health and the ash claims you.

## Layout

- `game/index.html`, `game/styles.css` — page and HUD
- `game/js/main.js` — boot, loop, camera, rendering, combat, building
- `game/js/world.js` — seeded terrain, biomes, day/night clock, weather
- `game/js/player.js` — survivor stats, XP levels, upgrades
- `game/js/enemies.js` — enemy kinds and AI
- `game/js/items.js` — inventory and crafting recipes
- `game/js/ui.js` — HUD, quests, panels, minimap, screens
- `game/js/audio.js` — synthesized WebAudio sound and music
- `main.ts` — entry program: copies `game/` + `screenshots/` to `/output` and writes `dossier.json`
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged
