# Lifeframe

A standalone, dependency-free Conway's Game of Life editor. Stop the clock, draw or erase cells with a pixel-sized brush, tune the map's physical-pixel cell size, and then let the world evolve.

## Run

Open `index.html` in a current browser. No build step, packages, server, or external assets are required.

## Use

- **Play / Pause** starts or stops generations. Drawing automatically stops time.
- **Draw / Erase** paints while paused. Drag to make continuous strokes.
- **Brush diameter** is measured in device pixels, from one pixel up to the board size.
- **Cell size** is also measured in device pixels. Changing it preserves the pattern's position and approximate scale.
- **Step** advances exactly one generation. `Space` toggles time, `D` selects drawing, `E` selects erasing, and `Right Arrow` steps once.
- **Glider**, **Blinker**, and **Random Field** provide starting patterns.

The board stores 32 cells per `Uint32` word and updates all 32 positions in parallel with bitwise neighbor counting. Canvas pixels are rendered in one `ImageData` pass, rather than issuing a draw call for every live cell. A cell-count safety limit adapts the smallest grid size on unusually large displays to protect memory and responsiveness.
