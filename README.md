# seanweb

<p align="center">
  <strong>A small collection of ideas, made to explore.</strong><br>
  Interactive experiments, learning tools, and curious corners of the web.
</p>

<p align="center">
  <a href="./README_ko.md">한국어</a> · <strong>English</strong>
</p>

<p align="center">
  <img src="./.github/asset/img/image.png" alt="Preview of the seanweb project collection: Drift, Ultimate Tool for Student, and W-axis" width="100%">
</p>

<<<<<<< HEAD
## UTS desktop launcher

The three-file cross-platform launcher source is in [`UTSfolder/launcher/`](./UTSfolder/launcher/): `UTSLauncher.py`, `platforms.json`, and `requirements.txt`. Run it with Python 3.10 or later. It detects Windows, macOS, or ChromeOS Crostini, downloads a matching UTS release only after verifying its SHA-256 sidecar, and offers a local app file picker when no compatible release is published. Pass `--app <path>` to select a local build directly and skip the picker. ChromeOS requires the Linux development environment (Crostini) and the current build supports x86_64 devices only; the launcher does not control the protected ChromeOS host.

The desktop app continues to install and verify Ollama using its existing official-installer flow, and prompts before downloading a local model. PyAutoGUI is installed in a private per-user virtual environment only after opt-in. Agentic actions are limited to reviewed clicks, printable-ASCII text, and individual keys in the focused UTS window; each batch also needs confirmation in a native dialog. It cannot run commands, browse, inspect screenshots, or control other apps. macOS may require Accessibility permission for approved input actions.

Pushing a `uts-v*` tag builds Windows, Crostini, and macOS release assets and publishes checksum sidecars for the launcher. Until a compatible release is published, use the local app picker.

=======
## Explore the projects
>>>>>>> 7a7d8000ad733f7a4de1dff3457fb7a1b3de2eaa

| Project | What it is | Open |
| --- | --- | --- |
| **Drift** | An interactive fluid-art canvas. Drag to stir color, adjust the flow, and save an image. | [Open Drift](./flowsim/index.html) |
| **Ultimate Tool for Student (UTS)** | A student-focused web app, with desktop launchers and setup guides in `UTSfolder/`. | [Open UTS](./UTSfolder/web/index.html) |
| **W-axis** | An interactive tesseract viewer for exploring rotations across all six coordinate planes. | [Open W-axis](./fourthdimension/index.html) |
| **seanweb** | A landing page that brings the collection together. | [Open the collection](./justweb/index.html) |

## Get started

Open [`justweb/index.html`](./justweb/index.html) in a browser to browse the collection. Each project is a standalone web experience.

To run the UTS desktop app, open a terminal in [`UTSfolder/`](./UTSfolder/) and run:

```powershell
npm ci
npm start
```

For desktop tests, packaging commands, and deployment notes, see the [UTS project guide](./UTSfolder/README.md) and [web deployment guide](./UTSfolder/웹_배포_안내.txt).

## Repository map

- [`flowsim/`](./flowsim/) — Drift fluid simulation
- [`fourthdimension/`](./fourthdimension/) — W-axis 4D geometry explorer
- [`justweb/`](./justweb/) — seanweb project collection landing page
- [`UTSfolder/`](./UTSfolder/) — UTS web app, desktop app, launchers, and setup guides

---

Made for curiosity. Pick a project and see where it takes you.
