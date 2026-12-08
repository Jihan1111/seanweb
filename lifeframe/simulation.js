(() => {
  "use strict";

  const canvas = document.getElementById("life-canvas");
  const context = canvas.getContext("2d", { alpha: false });
  const frame = document.getElementById("board-frame");
  const boardState = document.getElementById("board-state");
  const generationCount = document.getElementById("generation-count");
  const liveCount = document.getElementById("live-count");
  const mapSize = document.getElementById("map-size");
  const boardMessage = document.getElementById("board-message");
  const cursorReadout = document.getElementById("cursor-readout");
  const runButton = document.getElementById("run-toggle");
  const stepButton = document.getElementById("step-button");
  const clearButton = document.getElementById("clear-button");
  const randomButton = document.getElementById("random-button");
  const brushRange = document.getElementById("brush-size-range");
  const brushValue = document.getElementById("brush-size-value");
  const gridRange = document.getElementById("grid-size-range");
  const gridValue = document.getElementById("grid-size-value");
  const gridReadout = document.getElementById("grid-readout");
  const speedRange = document.getElementById("speed-range");
  const speedValue = document.getElementById("speed-value");
  const speedReadout = document.getElementById("speed-readout");
  const fpsReadout = document.getElementById("fps-readout");
  const gridToggle = document.getElementById("grid-toggle");
  const modeButtons = [...document.querySelectorAll("[data-mode]")];
  const patternButtons = [...document.querySelectorAll("[data-pattern]")];

  if (!context) {
    boardState.textContent = "UNAVAILABLE";
    boardMessage.textContent = "This browser could not start the canvas. Try a current browser.";
    return;
  }

  const MAX_CELLS = 16777216;
  const COLORS = { r: 201, g: 239, b: 145 };
  const background = "#101713";
  const surface = document.createElement("canvas");
  const surfaceContext = surface.getContext("2d", { alpha: true });
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  let physicalWidth = 0;
  let physicalHeight = 0;
  let pixelRatio = 1;
  let columns = 0;
  let rows = 0;
  let wordsPerRow = 0;
  let cellPixels = Number(gridRange.value);
  let brushPixels = Number(brushRange.value);
  let cells = new Uint32Array(0);
  let nextCells = new Uint32Array(0);
  let imageData = null;
  let live = 0;
  let generation = 0;
  let running = false;
  let drawingMode = "draw";
  let showGrid = gridToggle.checked;
  let dirty = true;
  let pointerDown = false;
  let previousPointer = null;
  let lastGenerationAt = 0;
  let lastStatsAt = 0;
  let stepsSinceStats = 0;
  let generationRate = Number(speedRange.value);
  let resizeObserver = null;

  const popCount = (value) => {
    value >>>= 0;
    value -= (value >>> 1) & 0x55555555;
    value = (value & 0x33333333) + ((value >>> 2) & 0x33333333);
    value = (value + (value >>> 4)) & 0x0f0f0f0f;
    return (Math.imul(value, 0x01010101) >>> 24);
  };

  function setMessage(text) {
    boardMessage.textContent = text;
  }

  function updateStats() {
    generationCount.textContent = String(generation).padStart(6, "0");
    liveCount.textContent = live.toLocaleString();
    mapSize.textContent = `${columns.toLocaleString()} × ${rows.toLocaleString()}`;
    gridReadout.textContent = `${cellPixels} PX`;
  }

  function updatePixelRanges() {
    const maxPixels = Math.max(1, Math.max(physicalWidth, physicalHeight));
    brushRange.max = String(maxPixels);
    gridRange.max = String(maxPixels);
    brushPixels = Math.min(brushPixels, maxPixels);
    brushRange.value = String(brushPixels);
    brushValue.textContent = `${brushPixels} PX`;
    gridRange.value = String(cellPixels);
    gridValue.textContent = `${cellPixels} PX`;
  }

  function wordMask(wordColumn) {
    const remaining = columns & 31;
    if (wordColumn === wordsPerRow - 1 && remaining) return (0xffffffff >>> (32 - remaining)) >>> 0;
    return 0xffffffff;
  }

  function writeCell(x, y, alive) {
    if (x < 0 || y < 0 || x >= columns || y >= rows) return false;
    const index = y * wordsPerRow + (x >>> 5);
    const bit = (1 << (x & 31)) >>> 0;
    const oldWord = cells[index] >>> 0;
    const nextWord = alive ? (oldWord | bit) >>> 0 : (oldWord & ~bit) >>> 0;
    if (oldWord === nextWord) return false;
    cells[index] = nextWord;
    live += alive ? 1 : -1;
    return true;
  }

  function setRowRange(y, startX, endX, alive) {
    if (y < 0 || y >= rows || startX > endX) return false;
    const startWord = startX >>> 5;
    const endWord = endX >>> 5;
    let changed = false;
    for (let wordColumn = startWord; wordColumn <= endWord; wordColumn += 1) {
      const startBit = wordColumn === startWord ? startX & 31 : 0;
      const endBit = wordColumn === endWord ? endX & 31 : 31;
      const lowMask = (0xffffffff << startBit) >>> 0;
      const highMask = (0xffffffff >>> (31 - endBit)) >>> 0;
      const mask = (lowMask & highMask & wordMask(wordColumn)) >>> 0;
      const index = y * wordsPerRow + wordColumn;
      const oldWord = cells[index] >>> 0;
      const nextWord = alive ? (oldWord | mask) >>> 0 : (oldWord & ~mask) >>> 0;
      if (nextWord !== oldWord) {
        live += popCount(nextWord) - popCount(oldWord);
        cells[index] = nextWord;
        changed = true;
      }
    }
    return changed;
  }

  function rebuildGrid(requestedPixels, preserve, oldWidth = physicalWidth, oldHeight = physicalHeight) {
    const previousCells = cells;
    const previousColumns = columns;
    const previousRows = rows;
    const previousWordsPerRow = wordsPerRow;
    const previousCellPixels = cellPixels;
    const previousWidth = oldWidth;
    const previousHeight = oldHeight;
    const area = Math.max(1, physicalWidth * physicalHeight);
    const minimumForBudget = Math.max(1, Math.ceil(Math.sqrt(area / MAX_CELLS)));
    cellPixels = Math.max(1, Math.round(requestedPixels), minimumForBudget);
    columns = Math.max(1, Math.ceil(physicalWidth / cellPixels));
    rows = Math.max(1, Math.ceil(physicalHeight / cellPixels));
    wordsPerRow = Math.ceil(columns / 32);
    cells = new Uint32Array(wordsPerRow * rows);
    nextCells = new Uint32Array(cells.length);
    live = 0;

    if (preserve && previousCells.length && previousColumns && previousRows) {
      const scaleX = previousWidth ? physicalWidth / previousWidth : 1;
      const scaleY = previousHeight ? physicalHeight / previousHeight : 1;
      for (let y = 0; y < previousRows; y += 1) {
        for (let wordColumn = 0; wordColumn < previousWordsPerRow; wordColumn += 1) {
          let word = previousCells[y * previousWordsPerRow + wordColumn] >>> 0;
          while (word) {
            const bit = (word & -word) >>> 0;
            const x = wordColumn * 32 + 31 - Math.clz32(bit);
            if (x < previousColumns) {
              const nextX = Math.floor(((x + 0.5) * previousCellPixels * scaleX) / cellPixels);
              const nextY = Math.floor(((y + 0.5) * previousCellPixels * scaleY) / cellPixels);
              if (nextX >= 0 && nextY >= 0 && nextX < columns && nextY < rows) {
                const index = nextY * wordsPerRow + (nextX >>> 5);
                cells[index] = (cells[index] | (1 << (nextX & 31))) >>> 0;
              }
            }
            word = (word & (word - 1)) >>> 0;
          }
        }
      }
      for (let index = 0; index < cells.length; index += 1) live += popCount(cells[index]);
    } else {
      generation = 0;
    }

    surface.width = columns;
    surface.height = rows;
    imageData = surfaceContext.createImageData(columns, rows);
    updatePixelRanges();
    updateStats();
    dirty = true;
    generation = 0;
    lastGenerationAt = performance.now();
    if (minimumForBudget > Math.round(requestedPixels)) {
      setMessage(`This display needs ${cellPixels}px cells to keep the live map under the ${MAX_CELLS.toLocaleString()}-cell safety limit.`);
    }
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 3);
    const nextWidth = Math.max(1, Math.round(rect.width * ratio));
    const nextHeight = Math.max(1, Math.round(rect.height * ratio));
    if (nextWidth === physicalWidth && nextHeight === physicalHeight && ratio === pixelRatio) return;
    const oldWidth = physicalWidth;
    const oldHeight = physicalHeight;
    pixelRatio = ratio;
    physicalWidth = nextWidth;
    physicalHeight = nextHeight;
    canvas.width = physicalWidth;
    canvas.height = physicalHeight;
    context.setTransform(1, 0, 0, 1, 0, 0);
    rebuildGrid(Math.min(cellPixels, Math.max(physicalWidth, physicalHeight)), true, oldWidth, oldHeight);
  }

  function setRunning(value) {
    running = value;
    document.body.classList.toggle("is-running", running);
    boardState.textContent = running ? "RUNNING" : "PAUSED";
    document.getElementById("time-label").textContent = running ? "FLOWING" : "STOPPED";
    runButton.setAttribute("aria-pressed", String(running));
    runButton.innerHTML = running ? '<span aria-hidden="true">Ⅱ</span> PAUSE' : '<span aria-hidden="true">▶</span> PLAY';
    lastGenerationAt = performance.now();
    if (running) setMessage("The cells are alive. Tap pause or space to edit.");
    else if (!pointerDown) setMessage("Time is stopped. Draw a pattern or drop in a seed.");
  }

  function stopForEditing() {
    if (running) setRunning(false);
  }

  function setMode(mode) {
    drawingMode = mode;
    modeButtons.forEach((button) => {
      const selected = button.dataset.mode === mode;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    canvas.classList.toggle("is-erasing", mode === "erase");
    canvas.classList.toggle("is-drawing", mode === "draw");
    setMessage(mode === "draw" ? "Draw cells onto the board. Time stops while you edit." : "Erase cells from the board. Time stops while you edit.");
  }

  function paintStamp(pixelX, pixelY) {
    const radius = brushPixels / 2;
    const centerColumn = Math.floor(pixelX / cellPixels);
    const centerRow = Math.floor(pixelY / cellPixels);
    let changed = false;

    if (brushPixels <= cellPixels) {
      changed = setRowRange(centerRow, centerColumn, centerColumn, drawingMode === "draw");
    } else {
      const firstRow = Math.max(0, Math.min(centerRow, Math.floor((pixelY - radius) / cellPixels)));
      const lastRow = Math.min(rows - 1, Math.max(centerRow, Math.floor((pixelY + radius) / cellPixels)));
      for (let y = firstRow; y <= lastRow; y += 1) {
        const top = y * cellPixels;
        const bottom = Math.min(physicalHeight, top + cellPixels);
        const distanceY = pixelY < top ? top - pixelY : pixelY > bottom ? pixelY - bottom : 0;
        const halfWidth = Math.sqrt(Math.max(0, radius * radius - distanceY * distanceY));
        const left = Math.max(0, Math.floor((pixelX - halfWidth) / cellPixels));
        const right = Math.min(columns - 1, Math.floor((pixelX + halfWidth) / cellPixels));
        const from = Math.min(left, centerColumn);
        const to = Math.max(right, centerColumn);
        if (from <= to) changed = setRowRange(y, from, to, drawingMode === "draw") || changed;
      }
    }

    if (changed) {
      generation = 0;
      dirty = true;
      updateStats();
    }
  }

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = rect.width > 0 ? physicalWidth / rect.width : 1;
    const scaleY = rect.height > 0 ? physicalHeight / rect.height : 1;
    return {
      x: clamp((event.clientX - rect.left) * scaleX, 0, physicalWidth - 1),
      y: clamp((event.clientY - rect.top) * scaleY, 0, physicalHeight - 1)
    };
  }

  function paintLine(from, to) {
    const distance = Math.hypot(to.x - from.x, to.y - from.y);
    const spacing = Math.max(cellPixels, brushPixels * 0.35);
    const steps = Math.max(1, Math.ceil(distance / spacing));
    for (let index = 1; index <= steps; index += 1) {
      const amount = index / steps;
      paintStamp(from.x + (to.x - from.x) * amount, from.y + (to.y - from.y) * amount);
    }
  }

  function pointerDownHandler(event) {
    if (event.button !== 0) return;
    event.preventDefault();
    stopForEditing();
    pointerDown = true;
    canvas.setPointerCapture(event.pointerId);
    canvas.focus({ preventScroll: true });
    const point = canvasPoint(event);
    previousPointer = point;
    paintStamp(point.x, point.y);
  }

  function pointerMoveHandler(event) {
    const point = canvasPoint(event);
    cursorReadout.textContent = `${Math.round(point.x)}, ${Math.round(point.y)}`;
    if (!pointerDown || !previousPointer) return;
    paintLine(previousPointer, point);
    previousPointer = point;
  }

  function pointerUpHandler() {
    pointerDown = false;
    previousPointer = null;
  }

  function clearBoard() {
    stopForEditing();
    cells.fill(0);
    live = 0;
    generation = 0;
    dirty = true;
    updateStats();
    setMessage("Empty canvas. Start with one cell.");
  }

  function addCells(pattern, centerX, centerY) {
    const changed = pattern.reduce((didChange, [dx, dy]) => writeCell(centerX + dx, centerY + dy, true) || didChange, false);
    if (changed) {
      generation = 0;
      dirty = true;
      updateStats();
    }
  }

  function addPattern(name) {
    stopForEditing();
    const centerX = Math.floor(columns / 2);
    const centerY = Math.floor(rows / 2);
    if (name === "glider") {
      addCells([[1, 0], [2, 1], [0, 2], [1, 2], [2, 2]], centerX - 1, centerY - 1);
      setMessage("A small glider, ready to go.");
    } else if (name === "blinker") {
      addCells([[-1, 0], [0, 0], [1, 0]], centerX, centerY);
      setMessage("A three-cell blinker. Step once to watch it turn.");
    } else if (name === "random") {
      seedRandom();
    }
  }

  function seedRandom() {
    stopForEditing();
    live = 0;
    for (let index = 0; index < cells.length; index += 1) {
      const wordColumn = index % wordsPerRow;
      const word = (Math.floor(Math.random() * 0x100000000) & wordMask(wordColumn)) >>> 0;
      cells[index] = word;
      live += popCount(word);
    }
    generation = 0;
    dirty = true;
    updateStats();
    setMessage("A fresh field of cells. Choose a speed and press play.");
  }

  function stepGeneration() {
    let nextLive = 0;
    for (let y = 0; y < rows; y += 1) {
      const hasNorth = y > 0;
      const hasSouth = y + 1 < rows;
      const rowStart = y * wordsPerRow;
      const northStart = hasNorth ? rowStart - wordsPerRow : 0;
      const southStart = hasSouth ? rowStart + wordsPerRow : 0;

      for (let wordColumn = 0; wordColumn < wordsPerRow; wordColumn += 1) {
        const index = rowStart + wordColumn;
        const current = cells[index] >>> 0;
        const north = hasNorth ? cells[northStart + wordColumn] >>> 0 : 0;
        const south = hasSouth ? cells[southStart + wordColumn] >>> 0 : 0;
        const westCurrent = ((current << 1) | (wordColumn ? cells[index - 1] >>> 31 : 0)) >>> 0;
        const eastCurrent = ((current >>> 1) | (wordColumn + 1 < wordsPerRow ? cells[index + 1] << 31 : 0)) >>> 0;
        const westNorth = ((north << 1) | (hasNorth && wordColumn ? cells[northStart + wordColumn - 1] >>> 31 : 0)) >>> 0;
        const eastNorth = ((north >>> 1) | (hasNorth && wordColumn + 1 < wordsPerRow ? cells[northStart + wordColumn + 1] << 31 : 0)) >>> 0;
        const westSouth = ((south << 1) | (hasSouth && wordColumn ? cells[southStart + wordColumn - 1] >>> 31 : 0)) >>> 0;
        const eastSouth = ((south >>> 1) | (hasSouth && wordColumn + 1 < wordsPerRow ? cells[southStart + wordColumn + 1] << 31 : 0)) >>> 0;

        let ones = westNorth;
        let twos = 0;
        let fours = 0;
        let carryOne = ones & north;
        ones ^= north;
        let carryTwo = twos & carryOne;
        twos ^= carryOne;
        fours ^= carryTwo;
        carryOne = ones & eastNorth;
        ones ^= eastNorth;
        carryTwo = twos & carryOne;
        twos ^= carryOne;
        fours ^= carryTwo;
        carryOne = ones & westCurrent;
        ones ^= westCurrent;
        carryTwo = twos & carryOne;
        twos ^= carryOne;
        fours ^= carryTwo;
        carryOne = ones & eastCurrent;
        ones ^= eastCurrent;
        carryTwo = twos & carryOne;
        twos ^= carryOne;
        fours ^= carryTwo;
        carryOne = ones & westSouth;
        ones ^= westSouth;
        carryTwo = twos & carryOne;
        twos ^= carryOne;
        fours ^= carryTwo;
        carryOne = ones & south;
        ones ^= south;
        carryTwo = twos & carryOne;
        twos ^= carryOne;
        fours ^= carryTwo;
        carryOne = ones & eastSouth;
        ones ^= eastSouth;
        carryTwo = twos & carryOne;
        twos ^= carryOne;
        fours ^= carryTwo;

        const exactlyTwo = twos & ~ones & ~fours;
        const exactlyThree = twos & ones & ~fours;
        const valid = wordMask(wordColumn);
        const result = ((exactlyThree | (current & exactlyTwo)) & valid) >>> 0;
        nextCells[index] = result;
        nextLive += popCount(result);
      }
    }

    const previous = cells;
    cells = nextCells;
    nextCells = previous;
    live = nextLive;
    generation += 1;
    stepsSinceStats += 1;
    dirty = true;
    updateStats();
  }

  function renderBoard() {
    if (!imageData || !physicalWidth || !physicalHeight) return;
    const pixels = imageData.data;
    pixels.fill(0);
    for (let y = 0; y < rows; y += 1) {
      const rowOffset = y * columns;
      for (let wordColumn = 0; wordColumn < wordsPerRow; wordColumn += 1) {
        let word = cells[y * wordsPerRow + wordColumn] >>> 0;
        while (word) {
          const bit = (word & -word) >>> 0;
          const x = wordColumn * 32 + 31 - Math.clz32(bit);
          if (x < columns) {
            const offset = (rowOffset + x) * 4;
            pixels[offset] = COLORS.r;
            pixels[offset + 1] = COLORS.g;
            pixels[offset + 2] = COLORS.b;
            pixels[offset + 3] = 255;
          }
          word = (word & (word - 1)) >>> 0;
        }
      }
    }

    surfaceContext.putImageData(imageData, 0, 0);
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = background;
    context.fillRect(0, 0, physicalWidth, physicalHeight);
    context.imageSmoothingEnabled = false;
    context.drawImage(surface, 0, 0, columns, rows, 0, 0, columns * cellPixels, rows * cellPixels);

    if (showGrid && cellPixels >= 5) {
      context.beginPath();
      context.strokeStyle = "rgba(201, 239, 145, 0.12)";
      context.lineWidth = 1;
      for (let x = 0; x <= physicalWidth; x += cellPixels) {
        context.moveTo(x + 0.5, 0);
        context.lineTo(x + 0.5, physicalHeight);
      }
      for (let y = 0; y <= physicalHeight; y += cellPixels) {
        context.moveTo(0, y + 0.5);
        context.lineTo(physicalWidth, y + 0.5);
      }
      context.stroke();
    }
    dirty = false;
  }

  function animationFrame(now) {
    if (running && now - lastGenerationAt >= 1000 / generationRate) {
      stepGeneration();
      lastGenerationAt = now;
    }
    if (dirty) renderBoard();
    if (now - lastStatsAt >= 1000) {
      fpsReadout.textContent = stepsSinceStats ? `${stepsSinceStats} GEN/S` : "READY";
      speedReadout.textContent = `${generationRate} GEN/S`;
      stepsSinceStats = 0;
      lastStatsAt = now;
    }
    window.requestAnimationFrame(animationFrame);
  }

  runButton.addEventListener("click", () => setRunning(!running));
  stepButton.addEventListener("click", () => {
    stopForEditing();
    stepGeneration();
    setMessage("One generation forward.");
  });
  clearButton.addEventListener("click", clearBoard);
  randomButton.addEventListener("click", seedRandom);
  modeButtons.forEach((button) => button.addEventListener("click", () => setMode(button.dataset.mode)));
  patternButtons.forEach((button) => button.addEventListener("click", () => addPattern(button.dataset.pattern)));

  brushRange.addEventListener("input", () => {
    brushPixels = Number(brushRange.value);
    brushValue.textContent = `${brushPixels} PX`;
  });
  gridRange.addEventListener("input", () => {
    gridValue.textContent = `${gridRange.value} PX`;
  });
  gridRange.addEventListener("change", () => {
    rebuildGrid(Number(gridRange.value), true);
    setMessage(`Map resolution changed to ${cellPixels}px per cell.`);
  });
  speedRange.addEventListener("input", () => {
    generationRate = Number(speedRange.value);
    speedValue.textContent = `${generationRate} / SEC`;
    speedReadout.textContent = `${generationRate} GEN/S`;
  });
  gridToggle.addEventListener("change", () => {
    showGrid = gridToggle.checked;
    dirty = true;
  });

  canvas.addEventListener("pointerdown", pointerDownHandler);
  canvas.addEventListener("pointermove", pointerMoveHandler);
  canvas.addEventListener("pointerup", pointerUpHandler);
  canvas.addEventListener("pointercancel", pointerUpHandler);
  canvas.addEventListener("pointerleave", () => {
    if (!pointerDown) cursorReadout.textContent = "—, —";
  });
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());

  window.addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLButtonElement || event.target instanceof HTMLAnchorElement) return;
    if (event.code === "Space") {
      event.preventDefault();
      setRunning(!running);
    } else if (event.key.toLowerCase() === "d") {
      setMode("draw");
    } else if (event.key.toLowerCase() === "e") {
      setMode("erase");
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      stopForEditing();
      stepGeneration();
    }
  });
  window.addEventListener("resize", resizeCanvas);
  document.addEventListener("visibilitychange", () => {
    lastGenerationAt = performance.now();
  });
  if ("ResizeObserver" in window) {
    resizeObserver = new ResizeObserver(resizeCanvas);
    resizeObserver.observe(frame);
  }

  resizeCanvas();
  setMode("draw");
  setRunning(false);
  updateStats();
  window.requestAnimationFrame(animationFrame);
})();
