# Kinetic Cabinet

A standalone, dependency-free 2D physics playground. Grab and throw toys, sweep push and pull fields, create a pocket burst, and connect objects with spring links.

## Run

Open `index.html` in a modern browser. No build step, package installation, or server is required.

## Controls

- **Grab & Throw** — drag an object and release it to pass along your hand's momentum.
- **Push / Pull Field** — hold and sweep around the room to influence nearby objects. Adjust hand strength with the slider.
- **Pocket Burst** — tap the room to send nearby objects tumbling.
- **Spring Link** — select the tool, then click two objects to connect them.
- **Object Drawer** — choose a toy, then click an empty spot in the room to place it.
- **Scenes** — reset into a block tower, a loose orbital arrangement, or a fresh room.
- **World Settings** — pause, reset, clear the room, or toggle gravity.

Keyboard shortcuts: `G` grab, `P` push, `L` pull, `B` burst, `S` spring link, `Space` pause/resume, and `Escape` clear a pending selection.

The simulation runs locally in the browser using Canvas 2D, a fixed-step update loop, convex collision detection, and angular impulses. It does not store or transmit simulation data.
