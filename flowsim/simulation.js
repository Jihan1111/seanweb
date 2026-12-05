(() => {
  "use strict";

  const canvas = document.getElementById("fluid-canvas");
  const context = canvas.getContext("2d", { alpha: false });
  const renderCanvas = document.createElement("canvas");
  const renderContext = renderCanvas.getContext("2d", { alpha: false });
  const brushInput = document.getElementById("brush-size");
  const brushValue = document.getElementById("brush-value");
  const flowInput = document.getElementById("flow-strength");
  const flowValue = document.getElementById("flow-value");
  const paletteSelect = document.getElementById("palette-select");
  const pauseButton = document.getElementById("pause-button");
  const saveButton = document.getElementById("save-button");
  const clearButton = document.getElementById("clear-button");
  const canvasSize = document.getElementById("canvas-size");

  const palettes = {
    orchid: [[91, 61, 190], [224, 89, 190], [90, 187, 228]],
    tide: [[28, 122, 191], [64, 218, 183], [144, 118, 228]],
    citrus: [[245, 111, 87], [247, 190, 82], [179, 105, 229]]
  };
  const cellSize = 5;
  const diffusionIterations = 8;
  const velocityDamping = 0.994;
  const dyeDamping = 0.997;
  const vorticityStrength = 7.5;
  let width = 0;
  let height = 0;
  let size = 0;
  let imageData;
  let imageBuffer;
  let u;
  let v;
  let nextU;
  let nextV;
  let tempU;
  let tempV;
  let pressure;
  let divergence;
  let curl;
  let curlMagnitude;
  let red;
  let green;
  let blue;
  let nextRed;
  let nextGreen;
  let nextBlue;
  let tempRed;
  let tempGreen;
  let tempBlue;
  let running = true;
  let pointer = null;
  let lastFrame = 0;
  let lastActivityCheck = 0;
  let pixelRatio = 1;
  let hasInk = false;
  let needsRender = true;

  function index(x, y) {
    return x + (width + 2) * y;
  }

  function makeField() {
    return new Float32Array(size);
  }

  function resampleField(source, oldWidth, oldHeight) {
    const result = makeField();

    for (let y = 1; y <= height; y += 1) {
      for (let x = 1; x <= width; x += 1) {
        const sourceX = Math.max(0.5, Math.min(oldWidth + 0.5, ((x - 0.5) / width) * oldWidth + 0.5));
        const sourceY = Math.max(0.5, Math.min(oldHeight + 0.5, ((y - 0.5) / height) * oldHeight + 0.5));
        const left = Math.floor(sourceX);
        const top = Math.floor(sourceY);
        const right = left + 1;
        const bottom = top + 1;
        const mixX = sourceX - left;
        const mixY = sourceY - top;
        result[index(x, y)] =
          (1 - mixX) *
            ((1 - mixY) * source[left + (oldWidth + 2) * top] +
              mixY * source[left + (oldWidth + 2) * bottom]) +
          mixX *
            ((1 - mixY) * source[right + (oldWidth + 2) * top] +
              mixY * source[right + (oldWidth + 2) * bottom]);
      }
    }

    return result;
  }

  function resize() {
    const previous = width && height
      ? { width, height, u, v, red, green, blue, hasInk }
      : null;
    const bounds = canvas.getBoundingClientRect();
    pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.max(1, Math.round(bounds.width * pixelRatio));
    canvas.height = Math.max(1, Math.round(bounds.height * pixelRatio));

    width = Math.max(16, Math.ceil(bounds.width / cellSize));
    height = Math.max(16, Math.ceil(bounds.height / cellSize));
    size = (width + 2) * (height + 2);

    u = makeField();
    v = makeField();
    nextU = makeField();
    nextV = makeField();
    tempU = makeField();
    tempV = makeField();
    pressure = makeField();
    divergence = makeField();
    curl = makeField();
    curlMagnitude = makeField();
    red = makeField();
    green = makeField();
    blue = makeField();
    nextRed = makeField();
    nextGreen = makeField();
    nextBlue = makeField();
    tempRed = makeField();
    tempGreen = makeField();
    tempBlue = makeField();

    if (previous) {
      u.set(resampleField(previous.u, previous.width, previous.height));
      v.set(resampleField(previous.v, previous.width, previous.height));
      red.set(resampleField(previous.red, previous.width, previous.height));
      green.set(resampleField(previous.green, previous.width, previous.height));
      blue.set(resampleField(previous.blue, previous.width, previous.height));
      for (let cell = 0; cell < size; cell += 1) {
        u[cell] *= width / previous.width;
        v[cell] *= height / previous.height;
      }
      hasInk = previous.hasInk;
    }

    renderCanvas.width = width;
    renderCanvas.height = height;
    imageData = renderContext.createImageData(width, height);
    imageBuffer = imageData.data;
    canvasSize.textContent = `${width} × ${height} GRID`;
    pointer = null;
    lastFrame = 0;
    render();
    needsRender = false;
  }

  function setBoundary(boundary, field) {
    for (let x = 1; x <= width; x += 1) {
      field[index(x, 0)] = boundary === 2 ? -field[index(x, 1)] : field[index(x, 1)];
      field[index(x, height + 1)] =
        boundary === 2 ? -field[index(x, height)] : field[index(x, height)];
    }

    for (let y = 1; y <= height; y += 1) {
      field[index(0, y)] = boundary === 1 ? -field[index(1, y)] : field[index(1, y)];
      field[index(width + 1, y)] =
        boundary === 1 ? -field[index(width, y)] : field[index(width, y)];
    }

    field[index(0, 0)] = 0.5 * (field[index(1, 0)] + field[index(0, 1)]);
    field[index(0, height + 1)] =
      0.5 * (field[index(1, height + 1)] + field[index(0, height)]);
    field[index(width + 1, 0)] =
      0.5 * (field[index(width, 0)] + field[index(width + 1, 1)]);
    field[index(width + 1, height + 1)] =
      0.5 * (field[index(width, height + 1)] + field[index(width + 1, height)]);
  }

  function diffuse(boundary, target, source, amount, dt) {
    const scale = dt * amount * width * height;
    const denominator = 1 + 4 * scale;
    target.set(source);

    for (let iteration = 0; iteration < diffusionIterations; iteration += 1) {
      for (let y = 1; y <= height; y += 1) {
        for (let x = 1; x <= width; x += 1) {
          const cell = index(x, y);
          target[cell] =
            (source[cell] +
              scale *
                (target[index(x - 1, y)] +
                  target[index(x + 1, y)] +
                  target[index(x, y - 1)] +
                  target[index(x, y + 1)])) /
            denominator;
        }
      }
      setBoundary(boundary, target);
    }
  }

  function project(horizontal, vertical) {
    pressure.fill(0);

    for (let y = 1; y <= height; y += 1) {
      for (let x = 1; x <= width; x += 1) {
        const cell = index(x, y);
        divergence[cell] =
          -0.5 *
          ((horizontal[index(x + 1, y)] - horizontal[index(x - 1, y)]) / width +
            (vertical[index(x, y + 1)] - vertical[index(x, y - 1)]) / height);
      }
    }

    setBoundary(0, divergence);
    setBoundary(0, pressure);

    for (let iteration = 0; iteration < diffusionIterations; iteration += 1) {
      for (let y = 1; y <= height; y += 1) {
        for (let x = 1; x <= width; x += 1) {
          const cell = index(x, y);
          pressure[cell] =
            (divergence[cell] +
              pressure[index(x - 1, y)] +
              pressure[index(x + 1, y)] +
              pressure[index(x, y - 1)] +
              pressure[index(x, y + 1)]) /
            4;
        }
      }
      setBoundary(0, pressure);
    }

    for (let y = 1; y <= height; y += 1) {
      for (let x = 1; x <= width; x += 1) {
        const cell = index(x, y);
        horizontal[cell] -=
          0.5 * width * (pressure[index(x + 1, y)] - pressure[index(x - 1, y)]);
        vertical[cell] -=
          0.5 * height * (pressure[index(x, y + 1)] - pressure[index(x, y - 1)]);
      }
    }

    setBoundary(1, horizontal);
    setBoundary(2, vertical);
  }

  function addVorticityConfinement(horizontal, vertical, dt) {
    for (let y = 1; y <= height; y += 1) {
      for (let x = 1; x <= width; x += 1) {
        const cell = index(x, y);
        curl[cell] =
          0.5 *
          (vertical[index(x + 1, y)] -
            vertical[index(x - 1, y)] -
            horizontal[index(x, y + 1)] +
            horizontal[index(x, y - 1)]);
        curlMagnitude[cell] = Math.abs(curl[cell]);
      }
    }

    setBoundary(0, curl);
    setBoundary(0, curlMagnitude);

    for (let y = 1; y <= height; y += 1) {
      for (let x = 1; x <= width; x += 1) {
        const cell = index(x, y);
        const gradientX = 0.5 * (curlMagnitude[index(x + 1, y)] - curlMagnitude[index(x - 1, y)]);
        const gradientY = 0.5 * (curlMagnitude[index(x, y + 1)] - curlMagnitude[index(x, y - 1)]);
        const gradientLength = Math.sqrt(gradientX * gradientX + gradientY * gradientY) + 0.00001;
        const force = dt * vorticityStrength * curl[cell];
        horizontal[cell] += (gradientY / gradientLength) * force;
        vertical[cell] -= (gradientX / gradientLength) * force;
      }
    }

    setBoundary(1, horizontal);
    setBoundary(2, vertical);
  }

  function advect(boundary, target, source, horizontal, vertical, dt) {
    const stepX = dt * width;
    const stepY = dt * height;

    for (let y = 1; y <= height; y += 1) {
      for (let x = 1; x <= width; x += 1) {
        const cell = index(x, y);
        const backX = Math.max(0.5, Math.min(width + 0.5, x - stepX * horizontal[cell]));
        const backY = Math.max(0.5, Math.min(height + 0.5, y - stepY * vertical[cell]));
        const left = Math.floor(backX);
        const top = Math.floor(backY);
        const right = left + 1;
        const bottom = top + 1;
        const mixX = backX - left;
        const mixY = backY - top;
        target[cell] =
          (1 - mixX) *
            ((1 - mixY) * source[index(left, top)] + mixY * source[index(left, bottom)]) +
          mixX * ((1 - mixY) * source[index(right, top)] + mixY * source[index(right, bottom)]);
      }
    }

    setBoundary(boundary, target);
  }

  function simulate(dt) {
    diffuse(1, tempU, u, 0.00004, dt);
    diffuse(2, tempV, v, 0.00004, dt);
    project(tempU, tempV);
    advect(1, nextU, tempU, tempU, tempV, dt);
    advect(2, nextV, tempV, tempU, tempV, dt);
    addVorticityConfinement(nextU, nextV, dt);
    project(nextU, nextV);
    u.set(nextU);
    v.set(nextV);

    diffuse(0, tempRed, red, 0.000012, dt);
    diffuse(0, tempGreen, green, 0.000012, dt);
    diffuse(0, tempBlue, blue, 0.000012, dt);
    advect(0, nextRed, tempRed, u, v, dt);
    advect(0, nextGreen, tempGreen, u, v, dt);
    advect(0, nextBlue, tempBlue, u, v, dt);

    for (let y = 1; y <= height; y += 1) {
      for (let x = 1; x <= width; x += 1) {
        const cell = index(x, y);
        u[cell] *= velocityDamping;
        v[cell] *= velocityDamping;
        red[cell] = nextRed[cell] * dyeDamping;
        green[cell] = nextGreen[cell] * dyeDamping;
        blue[cell] = nextBlue[cell] * dyeDamping;
      }
    }
  }

  function paletteColor(position) {
    const colors = palettes[paletteSelect.value] || palettes.orchid;
    const scaled = position * (colors.length - 1);
    const start = Math.floor(scaled);
    const mix = scaled - start;
    const from = colors[start];
    const to = colors[Math.min(start + 1, colors.length - 1)];
    return [
      from[0] + (to[0] - from[0]) * mix,
      from[1] + (to[1] - from[1]) * mix,
      from[2] + (to[2] - from[2]) * mix
    ];
  }

  function stir(event) {
    if (!pointer || event.pointerId !== pointer.id) return;

    const bounds = canvas.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) / bounds.width) * width + 1;
    const y = ((event.clientY - bounds.top) / bounds.height) * height + 1;
    const deltaX = (event.clientX - pointer.x) / bounds.width;
    const deltaY = (event.clientY - pointer.y) / bounds.height;
    const radius = Math.max(2, Number(brushInput.value) / cellSize);
    const color = paletteColor(Math.min(0.999, Math.max(0, (event.clientX - bounds.left) / bounds.width)));
    const reach = Math.ceil(radius * 2.5);
    const strength = 1.6 * (Number(flowInput.value) / 100);

    for (let cellY = Math.max(1, Math.floor(y - reach)); cellY <= Math.min(height, y + reach); cellY += 1) {
      for (let cellX = Math.max(1, Math.floor(x - reach)); cellX <= Math.min(width, x + reach); cellX += 1) {
        const offsetX = (cellX - x) / radius;
        const offsetY = (cellY - y) / radius;
        const influence = Math.exp(-2.2 * (offsetX * offsetX + offsetY * offsetY));
        if (influence < 0.01) continue;

        const cell = index(cellX, cellY);
        u[cell] += deltaX * width * strength * influence;
        v[cell] += deltaY * height * strength * influence;
        red[cell] = Math.min(255, red[cell] + color[0] * influence * 0.72);
        green[cell] = Math.min(255, green[cell] + color[1] * influence * 0.72);
        blue[cell] = Math.min(255, blue[cell] + color[2] * influence * 0.72);
      }
    }

    hasInk = true;
    needsRender = true;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  }

  function isFluidStillMoving() {
    let strongestColor = 0;
    let strongestFlow = 0;

    for (let y = 1; y <= height; y += 1) {
      for (let x = 1; x <= width; x += 1) {
        const cell = index(x, y);
        strongestColor = Math.max(strongestColor, red[cell], green[cell], blue[cell]);
        strongestFlow = Math.max(strongestFlow, Math.abs(u[cell]), Math.abs(v[cell]));
        if (strongestColor > 0.5 || strongestFlow > 0.03) return true;
      }
    }

    return false;
  }

  function render() {
    let pixel = 0;
    for (let y = 1; y <= height; y += 1) {
      for (let x = 1; x <= width; x += 1) {
        const cell = index(x, y);
        const density = red[cell] + green[cell] + blue[cell];
        const glow = 1 - Math.exp(-density / 220);
        imageBuffer[pixel] = Math.min(255, 8 + 255 * (1 - Math.exp(-red[cell] / 110)) + glow * 8);
        imageBuffer[pixel + 1] = Math.min(255, 10 + 255 * (1 - Math.exp(-green[cell] / 110)) + glow * 8);
        imageBuffer[pixel + 2] = Math.min(255, 18 + 255 * (1 - Math.exp(-blue[cell] / 110)) + glow * 12);
        imageBuffer[pixel + 3] = 255;
        pixel += 4;
      }
    }

    renderContext.putImageData(imageData, 0, 0);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.imageSmoothingEnabled = true;
    context.clearRect(0, 0, canvas.width / pixelRatio, canvas.height / pixelRatio);
    const displayWidth = canvas.width / pixelRatio;
    const displayHeight = canvas.height / pixelRatio;
    if (hasInk) {
      context.globalAlpha = 0.38;
      context.filter = "blur(18px)";
      context.drawImage(renderCanvas, 0, 0, displayWidth, displayHeight);
      context.filter = "none";
      context.globalAlpha = 1;
    }
    context.drawImage(renderCanvas, 0, 0, displayWidth, displayHeight);
  }

  function frame(timestamp) {
    const dt = lastFrame ? Math.min((timestamp - lastFrame) / 1000, 1 / 30) : 1 / 60;
    lastFrame = timestamp;

    if (running && hasInk) {
      simulate(dt);
      if (timestamp - lastActivityCheck > 1200) {
        lastActivityCheck = timestamp;
        if (!isFluidStillMoving()) {
          for (const field of [u, v, nextU, nextV, tempU, tempV, red, green, blue, nextRed, nextGreen, nextBlue, tempRed, tempGreen, tempBlue]) {
            field.fill(0);
          }
          hasInk = false;
        }
      }
      render();
      needsRender = false;
    } else if (needsRender) {
      render();
      needsRender = false;
    }
    requestAnimationFrame(frame);
  }

  function clear() {
    for (const field of [u, v, nextU, nextV, tempU, tempV, red, green, blue, nextRed, nextGreen, nextBlue, tempRed, tempGreen, tempBlue]) {
      field.fill(0);
    }
    pointer = null;
    hasInk = false;
    render();
    needsRender = false;
  }

  function saveImage() {
    const link = document.createElement("a");
    link.download = `drift-${new Date().toISOString().replace(/[:.]/g, "-")}.png`;
    link.href = canvas.toDataURL("image/png");
    link.click();
  }

  canvas.addEventListener("pointerdown", (event) => {
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
    stir(event);
  });
  canvas.addEventListener("pointermove", stir);
  canvas.addEventListener("pointerup", (event) => {
    if (pointer && pointer.id === event.pointerId) pointer = null;
  });
  canvas.addEventListener("pointercancel", () => {
    pointer = null;
  });

  brushInput.addEventListener("input", () => {
    brushValue.value = brushInput.value;
    brushValue.textContent = brushInput.value;
    const percentage = ((Number(brushInput.value) - Number(brushInput.min)) /
      (Number(brushInput.max) - Number(brushInput.min))) * 100;
    brushInput.style.background = `linear-gradient(90deg, #b99aff ${percentage}%, #484653 ${percentage}%)`;
  });

  flowInput.addEventListener("input", () => {
    const value = Number(flowInput.value);
    const percentage = ((value - Number(flowInput.min)) /
      (Number(flowInput.max) - Number(flowInput.min))) * 100;
    flowValue.value = `${value}%`;
    flowValue.textContent = `${value}%`;
    flowInput.style.background = `linear-gradient(90deg, #b99aff ${percentage}%, #484653 ${percentage}%)`;
  });

  pauseButton.addEventListener("click", () => {
    running = !running;
    pauseButton.setAttribute("aria-pressed", String(!running));
    pauseButton.setAttribute("aria-label", running ? "Pause simulation" : "Resume simulation");
    pauseButton.title = running ? "Pause simulation" : "Resume simulation";
    if (running) lastFrame = 0;
  });
  saveButton.addEventListener("click", saveImage);
  clearButton.addEventListener("click", clear);
  window.addEventListener("resize", resize);

  resize();
  requestAnimationFrame(frame);
})();
