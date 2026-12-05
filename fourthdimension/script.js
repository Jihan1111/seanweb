(() => {
  "use strict";

  const canvas = document.getElementById("hypercube");
  const context = canvas.getContext("2d");
  const motionToggle = document.getElementById("motion-toggle");
  const motionLabel = document.getElementById("motion-label");
  const resetButton = document.getElementById("reset-button");
  const viewReadout = document.getElementById("view-readout");
  const controls = [
    { id: "xy", axes: [0, 1], initial: -12 },
    { id: "xz", axes: [0, 2], initial: 18 },
    { id: "yz", axes: [1, 2], initial: -8 },
    { id: "xw", axes: [0, 3], initial: 24 },
    { id: "yw", axes: [1, 3], initial: -14 },
    { id: "zw", axes: [2, 3], initial: 10 }
  ];
  const vertices = [];
  const edges = [];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  for (let bits = 0; bits < 16; bits += 1) {
    vertices.push([
      bits & 1 ? 1 : -1,
      bits & 2 ? 1 : -1,
      bits & 4 ? 1 : -1,
      bits & 8 ? 1 : -1
    ]);
  }

  for (let index = 0; index < vertices.length; index += 1) {
    for (let axis = 0; axis < 4; axis += 1) {
      const neighbor = index ^ (1 << axis);
      if (neighbor > index) {
        edges.push([index, neighbor]);
      }
    }
  }

  let width = 0;
  let height = 0;
  let pixelRatio = 1;
  let animationFrame = 0;
  let isAnimating = !reducedMotion.matches;
  let pointer = null;
  const startTime = performance.now();

  function resizeCanvas() {
    const bounds = canvas.getBoundingClientRect();
    width = bounds.width;
    height = bounds.height;
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    draw(performance.now());
  }

  function formatAngle(value) {
    const rounded = Math.round(value);
    return `${rounded < 0 ? "−" : ""}${Math.abs(rounded)}°`;
  }

  function readAngles(time) {
    const elapsed = (time - startTime) / 1000;
    return controls.map((control) => {
      const input = document.getElementById(`angle-${control.id}`);
      const base = Number(input.value);
      let movement = 0;

      if (isAnimating) {
        const phase = control.id === "xw" ? 0 : control.id === "yw" ? 2.1 : control.id === "zw" ? 4.2 : -1;
        if (phase >= 0) {
          movement = Math.sin(elapsed * 0.46 + phase) * 25;
        }
      }

      return { ...control, angle: (base + movement) * Math.PI / 180 };
    });
  }

  function rotate(point, rotations) {
    const result = point.slice();

    for (const rotation of rotations) {
      const [first, second] = rotation.axes;
      const cosine = Math.cos(rotation.angle);
      const sine = Math.sin(rotation.angle);
      const a = result[first];
      const b = result[second];
      result[first] = a * cosine - b * sine;
      result[second] = a * sine + b * cosine;
    }

    return result;
  }

  function project(point, scale, centerX, centerY) {
    const distance4d = 4.8;
    const distance3d = 5.2;
    const perspective4d = distance4d / (distance4d - point[3]);
    const x3d = point[0] * perspective4d;
    const y3d = point[1] * perspective4d;
    const z3d = point[2] * perspective4d;
    const perspective3d = distance3d / (distance3d - z3d);

    return {
      x: centerX + x3d * perspective3d * scale,
      y: centerY - y3d * perspective3d * scale,
      depth: z3d,
      w: point[3]
    };
  }

  function drawAxes(rotations, scale, centerX, centerY) {
    const names = ["x", "y", "z", "w"];
    const colors = ["#667786", "#668879", "#7780a0", "#cb8d5d"];
    const origin = project(rotate([0, 0, 0, 0], rotations), scale, centerX, centerY);

    for (let axis = 0; axis < 4; axis += 1) {
      const point = [0, 0, 0, 0];
      point[axis] = 0.82;
      const end = project(rotate(point, rotations), scale, centerX, centerY);
      context.beginPath();
      context.setLineDash(axis === 3 ? [3, 4] : [1, 5]);
      context.moveTo(origin.x, origin.y);
      context.lineTo(end.x, end.y);
      context.strokeStyle = colors[axis];
      context.globalAlpha = axis === 3 ? 0.55 : 0.3;
      context.lineWidth = 1;
      context.stroke();
      context.setLineDash([]);
      context.globalAlpha = 0.78;
      context.fillStyle = colors[axis];
      context.font = "10px 'DM Mono', Consolas, monospace";
      context.fillText(names[axis], end.x + 5, end.y - 5);
    }
    context.globalAlpha = 1;
  }

  function draw(time) {
    if (!width || !height) {
      return;
    }

    context.clearRect(0, 0, width, height);
    const centerX = width / 2;
    const centerY = height / 2;
    const scale = Math.min(width, height) * 0.235;
    const rotations = readAngles(time);
    const projected = vertices.map((vertex) => project(rotate(vertex, rotations), scale, centerX, centerY));

    drawAxes(rotations, scale, centerX, centerY);

    const orderedEdges = edges
      .map(([from, to]) => ({ from: projected[from], to: projected[to] }))
      .sort((a, b) => (a.from.depth + a.to.depth) - (b.from.depth + b.to.depth));

    for (const edge of orderedEdges) {
      const depth = (edge.from.depth + edge.to.depth) / 2;
      const w = (edge.from.w + edge.to.w) / 2;
      const opacity = Math.max(0.25, Math.min(0.9, 0.58 - depth * 0.07));
      const color = w > 0.28 ? `rgba(255, 178, 106, ${opacity})` : `rgba(116, 217, 220, ${opacity})`;
      context.beginPath();
      context.moveTo(edge.from.x, edge.from.y);
      context.lineTo(edge.to.x, edge.to.y);
      context.strokeStyle = color;
      context.lineWidth = w > 0.28 ? 1.35 : 1.05;
      context.shadowColor = w > 0.28 ? "rgba(255, 178, 106, 0.32)" : "rgba(116, 217, 220, 0.2)";
      context.shadowBlur = 7;
      context.stroke();
    }
    context.shadowBlur = 0;

    const orderedVertices = projected
      .map((vertex) => vertex)
      .sort((a, b) => a.depth - b.depth);

    for (const vertex of orderedVertices) {
      const radius = 2.2 + (vertex.w + 1) * 0.7;
      context.beginPath();
      context.arc(vertex.x, vertex.y, radius, 0, Math.PI * 2);
      context.fillStyle = vertex.w > 0.28 ? "#ffb26a" : "#b4f1ed";
      context.globalAlpha = Math.max(0.48, Math.min(1, 0.82 - vertex.depth * 0.08));
      context.shadowColor = vertex.w > 0.28 ? "rgba(255, 178, 106, 0.8)" : "rgba(116, 217, 220, 0.75)";
      context.shadowBlur = 12;
      context.fill();
    }

    context.globalAlpha = 1;
    context.shadowBlur = 0;
    viewReadout.textContent = `${isAnimating ? "ROTATING" : "PAUSED"} · ${projected.length} NODES`;
  }

  function animate(time) {
    draw(time);
    if (isAnimating) {
      animationFrame = window.requestAnimationFrame(animate);
    }
  }

  function updateAngle(control) {
    const input = document.getElementById(`angle-${control.id}`);
    const output = document.getElementById(`value-${control.id}`);
    output.textContent = formatAngle(Number(input.value));
    if (!isAnimating) {
      draw(performance.now());
    }
  }

  function setMotion(enabled) {
    isAnimating = enabled;
    window.cancelAnimationFrame(animationFrame);
    motionToggle.setAttribute("aria-pressed", String(isAnimating));
    motionLabel.textContent = isAnimating ? "PAUSE" : "RESUME";
    if (isAnimating) {
      animationFrame = window.requestAnimationFrame(animate);
    } else {
      draw(performance.now());
    }
  }

  for (const control of controls) {
    const input = document.getElementById(`angle-${control.id}`);
    input.addEventListener("input", () => updateAngle(control));
    updateAngle(control);
  }

  motionToggle.addEventListener("click", () => setMotion(!isAnimating));

  resetButton.addEventListener("click", () => {
    for (const control of controls) {
      const input = document.getElementById(`angle-${control.id}`);
      input.value = String(control.initial);
      updateAngle(control);
    }
  });

  canvas.addEventListener("pointerdown", (event) => {
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener("pointermove", (event) => {
    if (!pointer || pointer.id !== event.pointerId) {
      return;
    }

    const deltaX = event.clientX - pointer.x;
    const deltaY = event.clientY - pointer.y;
    pointer.x = event.clientX;
    pointer.y = event.clientY;

    const xw = document.getElementById("angle-xw");
    const yw = document.getElementById("angle-yw");
    xw.value = String(Math.max(-180, Math.min(180, Number(xw.value) + deltaX * 0.55)));
    yw.value = String(Math.max(-180, Math.min(180, Number(yw.value) - deltaY * 0.55)));
    updateAngle(controls[3]);
    updateAngle(controls[4]);
    if (!isAnimating) {
      draw(performance.now());
    }
  });

  canvas.addEventListener("pointerup", () => {
    pointer = null;
  });
  canvas.addEventListener("pointercancel", () => {
    pointer = null;
  });

  if (typeof ResizeObserver === "function") {
    new ResizeObserver(resizeCanvas).observe(canvas);
  } else {
    window.addEventListener("resize", resizeCanvas);
  }

  if (reducedMotion.matches) {
    motionToggle.setAttribute("aria-pressed", "false");
    motionLabel.textContent = "RESUME";
  }

  resizeCanvas();
  if (isAnimating) {
    animationFrame = window.requestAnimationFrame(animate);
  }
})();
