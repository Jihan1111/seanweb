# Starrelay

A standalone, no-dependency mirror-routing puzzle about reconnecting a quiet observatory. Turn the mirrors to guide three beams of starlight to their receivers.

## Run

Open `index.html` in a modern browser. No build step, server, or install is required. The game works with mouse, touch, and keyboard; optional synthesized sound is off by default.

## Play

- Select a mirror to rotate it by 90 degrees.
- Use the field notes and optional hint to find each route.
- Restore all three transmissions to finish the night shift.
- Use the arrow keys to move between mirrors and Enter or Space to turn one.

## Build your own map

Select **MAP EDITOR** to place a source, receiver, and slash or backslash mirrors on the grid. Choose a launch direction, give the map a name, and connect the source to the receiver to create its answer route. In play mode the mirrors start turned away from that route. **SAVE & TEST** keeps the map and switches to play mode.

Saved maps remain available after reloads and can be reopened, edited, renamed, or deleted from **YOUR MAPS**. To play a saved map, select its name; select **EDIT** to change it. Custom maps are stored in browser `localStorage` and are not uploaded.

The editor validates the map name, source, receiver, and tile positions before saving. If browser storage is blocked or unavailable, the editor shows an explicit save error instead of claiming the map was saved.

## Files

- `index.html` — observatory console, accessible puzzle controls, and map editor
- `styles.css` — responsive visual design, game board, and editor controls
- `game.js` — mirror routing, mission progression, local map storage, editor, and optional sound
