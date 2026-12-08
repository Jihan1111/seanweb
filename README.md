# seanweb

<p align="center">
  <strong>A small collection of ideas, made to explore.</strong><br>
  Interactive experiments, learning tools, and curious corners of the web.
</p>

<p align="center">
  <a href="./README_ko.md">한국어</a> · <strong>English</strong>
</p>

<p align="center">
  <img src="./.github/asset/img/image.png" alt="Preview of the seanweb project collection: Drift, Ultimate Tool for Student, W-axis, Starrelay, Kinetic Cabinet, and Lifeframe" width="100%">
</p>

## Latest: UTS v4.1

Ultimate Tool for Student now includes more complete voice and connection features:

- **Voice conversation**: microphone recording, Groq transcription, AI replies, and English text-to-speech playback
- **Private voice calls**: authenticated one-to-one WebRTC calls with Supabase signaling
- **Agentic AI**: approval-gated actions limited to the focused UTS window
- **Cross-platform launcher**: Windows, macOS, and ChromeOS Crostini release detection with SHA-256 verification
- **Share package**: browser launchers plus an optional Windows desktop package
- **Local AI**: Ollama installation, model selection, and verified local chat
- **Cloud sync**: Supabase accounts, shared chat, presence, and administrator controls

## Explore the projects

| Project | What it is | Open |
| --- | --- | --- |
| **Drift** | An interactive fluid-art canvas. Drag to stir color, adjust the flow, and save an image. | [Open Drift](./flowsim/index.html) · [Project guide](./flowsim/README_Drift.md) |
| **Ultimate Tool for Student (UTS)** | A student-focused web app, with desktop launchers and setup guides in `UTSfolder/`. | [Open UTS](./UTSfolder/web/index.html) · [Project guide](./UTSfolder/README.md) |
| **W-axis** | An interactive tesseract viewer for exploring rotations across all six coordinate planes. | [Open W-axis](./fourthdimension/index.html) · [Project guide](./fourthdimension/README_W-axis.md) |
| **Starrelay** | A starlight-routing puzzle game with three transmissions and a persistent, in-browser map editor. | [Play Starrelay](./starrelay/index.html) · [Project guide](./starrelay/README.md) |
| **Kinetic Cabinet** | A standalone 2D physics playground for grabbing, throwing, pushing, and spring-linking friendly objects. | [Open Kinetic Cabinet](./kinetic-lab/index.html) · [Project guide](./kinetic-lab/README.md) |
| **Lifeframe** | A pixel-sized, drawable Conway's Game of Life canvas with a bit-packed simulation engine. | [Play Lifeframe](./lifeframe/index.html) · [Project guide](./lifeframe/README.md) |
| **seanweb** | A landing page that brings the collection together. | [Open the collection](./justweb/index.html) · [Project guide](./justweb/README_seanweb.md) |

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
- [`starrelay/`](./starrelay/) — standalone starlight-routing puzzle game
- [`kinetic-lab/`](./kinetic-lab/) — standalone 2D physics playground
- [`lifeframe/`](./lifeframe/) — standalone, pixel-sized Game of Life editor
- [`justweb/`](./justweb/) — seanweb project collection landing page
- [`UTSfolder/`](./UTSfolder/) — UTS web app, desktop app, launchers, and setup guides

---

Made for curiosity. Pick a project and see where it takes you.
