(() => {
  "use strict";

  const canvas = document.getElementById("physics-canvas");
  const context = canvas.getContext("2d");
  const canvasWrap = document.getElementById("canvas-wrap");
  const objectCount = document.getElementById("object-count");
  const impactCount = document.getElementById("impact-count");
  const runState = document.getElementById("run-state");
  const gravityLabel = document.getElementById("gravity-label");
  const cursorReadout = document.getElementById("cursor-readout");
  const message = document.getElementById("canvas-message");
  const pauseButton = document.getElementById("pause-button");
  const resetButton = document.getElementById("reset-button");
  const clearButton = document.getElementById("clear-button");
  const gravityButton = document.getElementById("gravity-button");
  const forceRange = document.getElementById("force-range");
  const forceValue = document.getElementById("force-value");
  const drawerCount = document.getElementById("drawer-count");
  const sceneButtons = [...document.querySelectorAll("[data-scene]")];
  const toolButtons = [...document.querySelectorAll("[data-tool]")];
  const objectButtons = [...document.querySelectorAll("[data-object]")];
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  if (!context) {
    runState.textContent = "UNAVAILABLE";
    message.textContent = "This browser could not start the canvas. Try a current browser.";
    return;
  }

  const TAU = Math.PI * 2;
  const MAX_OBJECTS = 72;
  const COLORS = {
    block: ["#f3a78f", "#e89a85", "#f0b29b"],
    ball: ["#87d2e1", "#83c7dc", "#9ad9e3"],
    plank: ["#e8cc83", "#edbf72", "#d9c47f"],
    wedge: ["#bda0e8", "#c5a5ef", "#b797df"]
  };
  const SHAPES = {
    block: [[-15, -15], [15, -15], [15, 15], [-15, 15]],
    ball: null,
    plank: [[-34, -8], [34, -8], [34, 8], [-34, 8]],
    wedge: [[-18, 15], [18, 15], [18, -15]]
  };

  let width = 0;
  let height = 0;
  let pixelRatio = 1;
  let bodies = [];
  let links = [];
  let nextId = 1;
  let impacts = 0;
  let paused = false;
  let gravityOn = true;
  let activeTool = "grab";
  let currentScene = "tower";
  let pendingObject = null;
  let heldBody = null;
  let linkStart = null;
  let pointer = { x: 0, y: 0, down: false, inside: false, lastX: 0, lastY: 0, lastTime: 0, velocityAge: 0, vx: 0, vy: 0 };
  let grabOffsetX = 0;
  let grabOffsetY = 0;
  let burst = null;
  let previousFrame = 0;
  let accumulator = 0;
  let frameCount = 0;
  let fpsSampleStart = 0;
  let fps = 60;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const randomChoice = (values) => values[Math.floor(Math.random() * values.length)];

  function setMessage(text) {
    message.textContent = text;
  }

  function setTool(tool) {
    activeTool = tool;
    linkStart = null;
    toolButtons.forEach((button) => {
      const selected = button.dataset.tool === tool;
      button.classList.toggle("is-selected", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    canvas.className = `tool-${tool}`;
    if (tool === "grab") setMessage("Grab something. Give it a little momentum.");
    if (tool === "push") setMessage("Hold and sweep to send the toys away.");
    if (tool === "pull") setMessage("Hold and sweep to draw the toys in.");
    if (tool === "burst") setMessage("Tap the room to let a little burst loose.");
    if (tool === "link") setMessage("Choose two toys to tie together with a spring.");
  }

  function setScene(scene) {
    currentScene = scene;
    sceneButtons.forEach((button) => {
      const selected = button.dataset.scene === scene;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
    resetScene();
  }

  function setGravity(enabled) {
    gravityOn = enabled;
    gravityButton.setAttribute("aria-pressed", String(enabled));
    gravityLabel.textContent = enabled ? "ON" : "OFF";
    document.getElementById("gravity-copy").textContent = enabled ? "Objects fall down." : "Objects float freely.";
  }

  function geometryFor(body) {
    const points = body.localPoints;
    const cos = Math.cos(body.angle);
    const sin = Math.sin(body.angle);
    body.points = points.map(([x, y]) => ({
      x: body.x + x * cos - y * sin,
      y: body.y + x * sin + y * cos
    }));
    body.minX = Math.min(...body.points.map((point) => point.x));
    body.maxX = Math.max(...body.points.map((point) => point.x));
    body.minY = Math.min(...body.points.map((point) => point.y));
    body.maxY = Math.max(...body.points.map((point) => point.y));
  }

  function makeBody(type, x, y, options = {}) {
    const localPoints = type === "ball"
      ? Array.from({ length: 16 }, (_, index) => {
        const angle = (index / 16) * TAU;
        return [Math.cos(angle) * 14, Math.sin(angle) * 14];
      })
      : SHAPES[type].map(([px, py]) => [px, py]);
    const mass = type === "plank" ? 1.65 : type === "ball" ? 1.15 : 1;
    const body = {
      id: nextId++,
      type,
      x,
      y,
      angle: options.angle ?? (Math.random() - 0.5) * 0.2,
      vx: options.vx ?? 0,
      vy: options.vy ?? 0,
      omega: options.omega ?? 0,
      mass,
      invMass: 1 / mass,
      inertia: mass * (type === "plank" ? 450 : type === "ball" ? 180 : 150),
      invInertia: 1 / (mass * (type === "plank" ? 450 : type === "ball" ? 180 : 150)),
      localPoints,
      points: [],
      color: options.color || randomChoice(COLORS[type]),
      restitution: type === "ball" ? 0.83 : type === "wedge" ? 0.35 : 0.43,
      friction: type === "plank" ? 0.64 : 0.48,
      radius: type === "ball" ? 14 : 21,
      held: false
    };
    geometryFor(body);
    bodies.push(body);
    return body;
  }

  function createScene(scene) {
    bodies = [];
    links = [];
    nextId = 1;
    impacts = 0;
    linkStart = null;
    pendingObject = null;
    objectButtons.forEach((button) => button.setAttribute("aria-pressed", "false"));
    const floor = height - 31;
    const center = width * 0.5;

    if (scene === "tower") {
      const base = Math.min(42, width * 0.08);
      for (let row = 0; row < 3; row += 1) {
        for (let column = 0; column < 3 - row; column += 1) {
          makeBody("block", center + (column - (2 - row) / 2) * 32, floor - 18 - row * 32);
        }
      }
      makeBody("plank", center - 79, floor - 81, { angle: -0.15 });
      makeBody("ball", center + 85, floor - 27, { vx: -13 });
      makeBody("wedge", center + base + 87, floor - 18, { angle: 0.06 });
      makeBody("ball", center - 134, floor - 25, { color: "#e5d58b" });
    } else if (scene === "orbit") {
      const count = 11;
      const orbitRadius = Math.min(width * 0.28, height * 0.31, 205);
      makeBody("ball", center, height * 0.43, { color: "#f0cf79", vx: 3 });
      for (let index = 0; index < count; index += 1) {
        const angle = (index / count) * TAU;
        const x = center + Math.cos(angle) * orbitRadius;
        const y = height * 0.43 + Math.sin(angle) * orbitRadius * 0.66;
        const tangent = angle + Math.PI / 2;
        const speed = 42 + (index % 4) * 8;
        makeBody(index % 4 === 0 ? "plank" : index % 4 === 1 ? "ball" : index % 4 === 2 ? "block" : "wedge", x, y, {
          angle: tangent,
          vx: Math.cos(tangent) * speed,
          vy: Math.sin(tangent) * speed,
          omega: (Math.random() - 0.5) * 0.7
        });
      }
      const first = bodies[1];
      const second = bodies[4];
      if (first && second) links.push({ a: first.id, b: second.id, length: Math.hypot(first.x - second.x, first.y - second.y), stiffness: 0.035, restLength: 0 });
    } else if (scene === "quiet") {
      setMessage("A clean little room. Choose a toy, then place it wherever you like.");
    }

    if (scene !== "quiet") setMessage(scene === "orbit" ? "A little orbit is never quite still." : "Grab something. Give it a little momentum.");
    updateReadouts();
  }

  function resetScene() {
    if (paused) {
      paused = false;
      pauseButton.setAttribute("aria-pressed", "false");
      pauseButton.innerHTML = '<span aria-hidden="true">Ⅱ</span> PAUSE';
      runState.textContent = "RUNNING";
    }
    createScene(currentScene);
  }

  function updateReadouts() {
    objectCount.textContent = String(bodies.length).padStart(2, "0");
    impactCount.textContent = String(impacts).padStart(2, "0");
    drawerCount.textContent = `${String(Math.max(0, MAX_OBJECTS - bodies.length)).padStart(2, "0")} READY`;
  }

  function resizeCanvas() {
    const rect = canvasWrap.getBoundingClientRect();
    const oldWidth = width;
    const oldHeight = height;
    width = Math.max(1, rect.width);
    height = Math.max(1, rect.height);
    pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * pixelRatio);
    canvas.height = Math.round(height * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);

    if (oldWidth && oldHeight && bodies.length) {
      const scaleX = width / oldWidth;
      const scaleY = height / oldHeight;
      bodies.forEach((body) => {
        body.x *= scaleX;
        body.y *= scaleY;
        body.vx *= scaleX;
        body.vy *= scaleY;
        geometryFor(body);
      });
    } else if (width > 1 && height > 1) {
      createScene(currentScene);
    }
  }

  function pointerPosition(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function pointInBody(x, y, body) {
    let sign = 0;
    for (let index = 0; index < body.points.length; index += 1) {
      const current = body.points[index];
      const next = body.points[(index + 1) % body.points.length];
      const cross = (next.x - current.x) * (y - current.y) - (next.y - current.y) * (x - current.x);
      if (Math.abs(cross) < 0.001) continue;
      const currentSign = Math.sign(cross);
      if (sign && currentSign !== sign) return false;
      sign = currentSign;
    }
    return true;
  }

  function bodyAt(x, y) {
    for (let index = bodies.length - 1; index >= 0; index -= 1) {
      const body = bodies[index];
      if (x >= body.minX && x <= body.maxX && y >= body.minY && y <= body.maxY && pointInBody(x, y, body)) return body;
    }
    return null;
  }

  function spawnAt(type, x, y) {
    if (bodies.length >= MAX_OBJECTS) {
      setMessage(`The room is full (${MAX_OBJECTS} toys). Clear a little space first.`);
      return;
    }
    const body = makeBody(type, clamp(x, 28, width - 28), clamp(y, 28, height - 35));
    body.vx = (Math.random() - 0.5) * 25;
    body.vy = -18;
    pendingObject = null;
    objectButtons.forEach((button) => button.setAttribute("aria-pressed", "false"));
    updateReadouts();
    setMessage(`${type[0].toUpperCase()}${type.slice(1)} added. Give it a nudge.`);
  }

  function applyBurst(x, y) {
    const radius = Math.min(195, Math.max(130, width * 0.21));
    let affected = 0;
    bodies.forEach((body) => {
      const dx = body.x - x;
      const dy = body.y - y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      if (distance > radius) return;
      const force = (1 - distance / radius) * (1250 + forceRange.value * 8);
      body.vx += (dx / distance) * force * body.invMass;
      body.vy += (dy / distance) * force * body.invMass;
      body.omega += (Math.random() - 0.5) * 3;
      affected += 1;
    });
    burst = { x, y, start: performance.now(), radius };
    impacts += affected;
    updateReadouts();
    setMessage(affected ? `A pocket burst sent ${affected} toy${affected === 1 ? "" : "s"} tumbling.` : "A little ripple, but no toys were close enough.");
  }

  function pointerDown(event) {
    if (event.button !== 0) return;
    const point = pointerPosition(event);
    pointer.x = point.x;
    pointer.y = point.y;
    pointer.down = true;
    pointer.lastX = point.x;
    pointer.lastY = point.y;
    pointer.lastTime = performance.now();
    pointer.velocityAge = 0;
    pointer.vx = 0;
    pointer.vy = 0;
    canvas.setPointerCapture(event.pointerId);
    canvas.focus({ preventScroll: true });

    if (pendingObject) {
      spawnAt(pendingObject, point.x, point.y);
      return;
    }

    if (activeTool === "grab") {
      heldBody = bodyAt(point.x, point.y);
      if (heldBody) {
        heldBody.held = true;
        grabOffsetX = heldBody.x - point.x;
        grabOffsetY = heldBody.y - point.y;
        canvas.classList.add("is-grabbing");
        setMessage("Now let go. The toy will keep the momentum.");
      }
    } else if (activeTool === "push" || activeTool === "pull") {
      canvas.setPointerCapture(event.pointerId);
      setMessage(activeTool === "push" ? "Field on. Sweep the room." : "Field on. Gather the room.");
    } else if (activeTool === "burst") {
      applyBurst(point.x, point.y);
      pointer.down = false;
    } else if (activeTool === "link") {
      const body = bodyAt(point.x, point.y);
      if (!body) return;
      if (!linkStart) {
        linkStart = body;
        setMessage("First toy chosen. Now choose its spring-mate.");
      } else if (linkStart.id === body.id) {
        linkStart = null;
        setMessage("Spring cancelled. Choose two different toys.");
      } else {
        const distance = Math.hypot(linkStart.x - body.x, linkStart.y - body.y);
        links.push({ a: linkStart.id, b: body.id, length: distance, stiffness: 0.09, restLength: 0 });
        linkStart = null;
        setMessage("Spring connected. Pull them apart and watch them bounce back.");
      }
    }
  }

  function pointerMove(event) {
    const point = pointerPosition(event);
    const now = performance.now();
    pointer.x = point.x;
    pointer.y = point.y;
    pointer.inside = true;
    cursorReadout.textContent = `${Math.round(point.x)}, ${Math.round(point.y)}`;
    if (pointer.down && now > pointer.lastTime) {
      const elapsed = Math.max(0.008, (now - pointer.lastTime) / 1000);
      pointer.vx = clamp((point.x - pointer.lastX) / elapsed, -1500, 1500);
      pointer.vy = clamp((point.y - pointer.lastY) / elapsed, -1500, 1500);
      pointer.lastX = point.x;
      pointer.lastY = point.y;
      pointer.lastTime = now;
      pointer.velocityAge = 0;
    }
  }

  function pointerUp() {
    if (heldBody) {
      const recentMotion = Math.exp(-pointer.velocityAge * 12);
      heldBody.vx = clamp(heldBody.vx * 0.25 + pointer.vx * recentMotion * 1.15, -1650, 1650);
      heldBody.vy = clamp(heldBody.vy * 0.25 + pointer.vy * recentMotion * 1.15, -1650, 1650);
      heldBody.held = false;
      heldBody = null;
      canvas.classList.remove("is-grabbing");
    }
    pointer.down = false;
  }

  function applySpringForces(dt) {
    links = links.filter((link) => bodies.some((body) => body.id === link.a) && bodies.some((body) => body.id === link.b));
    links.forEach((link) => {
      const a = bodies.find((body) => body.id === link.a);
      const b = bodies.find((body) => body.id === link.b);
      if (!a || !b) return;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.max(0.001, Math.hypot(dx, dy));
      const nx = dx / distance;
      const ny = dy / distance;
      const stretch = distance - link.length;
      const relativeSpeed = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      const force = clamp(stretch * 28 + relativeSpeed * 6.5, -1250, 1250) * link.stiffness / 0.09;
      a.vx += nx * force * a.invMass * dt;
      a.vy += ny * force * a.invMass * dt;
      b.vx -= nx * force * b.invMass * dt;
      b.vy -= ny * force * b.invMass * dt;
    });
  }

  function applyPointerForces(dt) {
    if (activeTool === "grab" && heldBody) {
      const dx = pointer.x + grabOffsetX - heldBody.x;
      const dy = pointer.y + grabOffsetY - heldBody.y;
      heldBody.vx += clamp(dx * 400 - heldBody.vx * 36, -16000, 16000) * dt;
      heldBody.vy += clamp(dy * 400 - heldBody.vy * 36, -16000, 16000) * dt;
      pointer.velocityAge += dt;
      return;
    }
    if (!pointer.down || (activeTool !== "push" && activeTool !== "pull")) return;
    const sign = activeTool === "push" ? 1 : -1;
    const radius = Math.min(195, Math.max(130, width * 0.21));
    const strength = Number(forceRange.value) / 70;
    bodies.forEach((body) => {
      const dx = body.x - pointer.x;
      const dy = body.y - pointer.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      if (distance > radius) return;
      const falloff = (1 - distance / radius) ** 1.4;
      const magnitude = falloff * 1800 * strength;
      body.vx += dx / distance * magnitude * sign * dt;
      body.vy += dy / distance * magnitude * sign * dt;
    });
  }

  function project(points, axis) {
    let min = Infinity;
    let max = -Infinity;
    points.forEach((point) => {
      const value = point.x * axis.x + point.y * axis.y;
      min = Math.min(min, value);
      max = Math.max(max, value);
    });
    return { min, max };
  }

  function collisionBetween(a, b) {
    let minOverlap = Infinity;
    let bestAxis = null;
    const axes = [];
    [a.points, b.points].forEach((points) => {
      for (let index = 0; index < points.length; index += 1) {
        const p = points[index];
        const q = points[(index + 1) % points.length];
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const length = Math.hypot(dx, dy);
        if (length > 0) axes.push({ x: -dy / length, y: dx / length });
      }
    });
    for (const axis of axes) {
      const rangeA = project(a.points, axis);
      const rangeB = project(b.points, axis);
      const overlap = Math.min(rangeA.max, rangeB.max) - Math.max(rangeA.min, rangeB.min);
      if (overlap <= 0) return null;
      if (overlap < minOverlap) {
        minOverlap = overlap;
        bestAxis = axis;
      }
    }
    if (!bestAxis) return null;
    const centerX = b.x - a.x;
    const centerY = b.y - a.y;
    if (centerX * bestAxis.x + centerY * bestAxis.y < 0) bestAxis = { x: -bestAxis.x, y: -bestAxis.y };
    const supportA = a.points.reduce((best, point) => point.x * bestAxis.x + point.y * bestAxis.y > best.x * bestAxis.x + best.y * bestAxis.y ? point : best);
    const supportB = b.points.reduce((best, point) => point.x * bestAxis.x + point.y * bestAxis.y < best.x * bestAxis.x + best.y * bestAxis.y ? point : best);
    return { nx: bestAxis.x, ny: bestAxis.y, depth: minOverlap, x: (supportA.x + supportB.x) * 0.5, y: (supportA.y + supportB.y) * 0.5 };
  }

  function resolveCollision(a, b, collision) {
    const totalInvMass = a.invMass + b.invMass;
    if (!totalInvMass) return;
    const correction = Math.max(collision.depth - 0.25, 0) * 0.64 / totalInvMass;
    a.x -= collision.nx * correction * a.invMass;
    a.y -= collision.ny * correction * a.invMass;
    b.x += collision.nx * correction * b.invMass;
    b.y += collision.ny * correction * b.invMass;

    const raX = collision.x - a.x;
    const raY = collision.y - a.y;
    const rbX = collision.x - b.x;
    const rbY = collision.y - b.y;
    const velAX = a.vx - a.omega * raY;
    const velAY = a.vy + a.omega * raX;
    const velBX = b.vx - b.omega * rbY;
    const velBY = b.vy + b.omega * rbX;
    const relativeX = velBX - velAX;
    const relativeY = velBY - velAY;
    const speedAlongNormal = relativeX * collision.nx + relativeY * collision.ny;
    if (speedAlongNormal > 0) return;

    const crossA = raX * collision.ny - raY * collision.nx;
    const crossB = rbX * collision.ny - rbY * collision.nx;
    const denominator = totalInvMass + crossA * crossA * a.invInertia + crossB * crossB * b.invInertia;
    const restitution = Math.min(a.restitution, b.restitution);
    const impulseMagnitude = -(1 + restitution) * speedAlongNormal / denominator;
    const impulseX = impulseMagnitude * collision.nx;
    const impulseY = impulseMagnitude * collision.ny;
    a.vx -= impulseX * a.invMass;
    a.vy -= impulseY * a.invMass;
    a.omega -= (raX * impulseY - raY * impulseX) * a.invInertia;
    b.vx += impulseX * b.invMass;
    b.vy += impulseY * b.invMass;
    b.omega += (rbX * impulseY - rbY * impulseX) * b.invInertia;

    const tangentX = relativeX - speedAlongNormal * collision.nx;
    const tangentY = relativeY - speedAlongNormal * collision.ny;
    const tangentLength = Math.hypot(tangentX, tangentY);
    if (tangentLength > 0.001) {
      const tx = tangentX / tangentLength;
      const ty = tangentY / tangentLength;
      const frictionCrossA = raX * ty - raY * tx;
      const frictionCrossB = rbX * ty - rbY * tx;
      const frictionDenominator = totalInvMass + frictionCrossA ** 2 * a.invInertia + frictionCrossB ** 2 * b.invInertia;
      const frictionImpulse = clamp(-(relativeX * tx + relativeY * ty) / frictionDenominator, -impulseMagnitude * 0.42, impulseMagnitude * 0.42);
      const frictionX = frictionImpulse * tx;
      const frictionY = frictionImpulse * ty;
      a.vx -= frictionX * a.invMass;
      a.vy -= frictionY * a.invMass;
      a.omega -= (raX * frictionY - raY * frictionX) * a.invInertia;
      b.vx += frictionX * b.invMass;
      b.vy += frictionY * b.invMass;
      b.omega += (rbX * frictionY - rbY * frictionX) * b.invInertia;
    }
    if (impulseMagnitude > 30) impacts += 1;
  }

  function resolveWalls(body) {
    const left = 20;
    const right = width - 20;
    const ceiling = 21;
    const floor = height - 24;
    let hit = false;
    if (body.minX < left) {
      body.x += left - body.minX;
      if (body.vx < 0) body.vx = -body.vx * body.restitution;
      hit = true;
    }
    if (body.maxX > right) {
      body.x -= body.maxX - right;
      if (body.vx > 0) body.vx = -body.vx * body.restitution;
      hit = true;
    }
    if (body.minY < ceiling) {
      body.y += ceiling - body.minY;
      if (body.vy < 0) body.vy = -body.vy * 0.35;
      hit = true;
    }
    if (body.maxY > floor) {
      body.y -= body.maxY - floor;
      if (body.vy > 35) impacts += 1;
      if (body.vy > 0) body.vy = -body.vy * body.restitution;
      if (Math.abs(body.vy) < 12) body.vy = 0;
      body.vx *= 0.985;
      body.omega *= 0.96;
      hit = true;
    }
    if (hit && body.held) {
      body.vx *= 0.6;
      body.vy *= 0.6;
    }
  }

  function physicsStep(dt) {
    const gravity = gravityOn ? 750 : 0;
    bodies.forEach((body) => {
      if (!body.held) {
        body.vy += gravity * dt;
        body.vx *= 0.999;
        body.vy *= 0.999;
        body.omega *= 0.998;
        body.x += body.vx * dt;
        body.y += body.vy * dt;
        body.angle += body.omega * dt;
      } else {
        body.x += body.vx * dt;
        body.y += body.vy * dt;
        body.angle += body.omega * dt;
      }
      geometryFor(body);
    });
    applySpringForces(dt);
    applyPointerForces(dt);

    for (let pass = 0; pass < 3; pass += 1) {
      for (let i = 0; i < bodies.length; i += 1) {
        const a = bodies[i];
        for (let j = i + 1; j < bodies.length; j += 1) {
          const b = bodies[j];
          if (a.maxX < b.minX || a.minX > b.maxX || a.maxY < b.minY || a.minY > b.maxY) continue;
          const collision = collisionBetween(a, b);
          if (collision) resolveCollision(a, b, collision);
        }
      }
      bodies.forEach(geometryFor);
    }
    bodies.forEach(resolveWalls);
    bodies.forEach(geometryFor);
  }

  function drawBackground() {
    context.clearRect(0, 0, width, height);
    const glow = context.createRadialGradient(width * 0.5, height * 0.78, 4, width * 0.5, height * 0.78, Math.max(width, height) * 0.75);
    glow.addColorStop(0, "rgba(110, 141, 78, 0.12)");
    glow.addColorStop(1, "rgba(15, 21, 17, 0)");
    context.fillStyle = "#151a16";
    context.fillRect(0, 0, width, height);
    context.fillStyle = glow;
    context.fillRect(0, 0, width, height);
    context.beginPath();
    context.strokeStyle = "rgba(196, 218, 180, 0.045)";
    context.lineWidth = 1;
    const gridSize = 32;
    for (let x = 20; x < width; x += gridSize) {
      context.moveTo(x, 18);
      context.lineTo(x, height - 24);
    }
    for (let y = 18; y < height - 20; y += gridSize) {
      context.moveTo(20, y);
      context.lineTo(width - 20, y);
    }
    context.stroke();
    const floor = height - 24;
    context.strokeStyle = "rgba(215, 245, 138, 0.26)";
    context.beginPath();
    context.moveTo(20, floor);
    context.lineTo(width - 20, floor);
    context.stroke();
    context.strokeStyle = "rgba(215, 245, 138, 0.12)";
    for (let x = 26; x < width - 20; x += 16) {
      context.beginPath();
      context.moveTo(x, floor);
      context.lineTo(x - 4, floor + 5);
      context.stroke();
    }
    context.fillStyle = "rgba(207, 220, 193, 0.2)";
    [[20, 20], [width - 20, 20], [20, floor], [width - 20, floor]].forEach(([x, y]) => {
      context.beginPath();
      context.arc(x, y, 2, 0, TAU);
      context.fill();
    });
  }

  function drawLinks() {
    links.forEach((link) => {
      const a = bodies.find((body) => body.id === link.a);
      const b = bodies.find((body) => body.id === link.b);
      if (!a || !b) return;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.hypot(dx, dy) || 1;
      const nx = -dy / distance;
      const ny = dx / distance;
      const segments = clamp(Math.floor(distance / 9), 8, 24);
      context.beginPath();
      context.moveTo(a.x, a.y);
      for (let index = 1; index < segments; index += 1) {
        const t = index / segments;
        const wave = (index % 2 ? 1 : -1) * 3;
        context.lineTo(a.x + dx * t + nx * wave, a.y + dy * t + ny * wave);
      }
      context.lineTo(b.x, b.y);
      context.strokeStyle = "rgba(241, 207, 128, 0.84)";
      context.lineWidth = 1.4;
      context.setLineDash([]);
      context.stroke();
      [a, b].forEach((body) => {
        context.beginPath();
        context.arc(body.x, body.y, 3.2, 0, TAU);
        context.fillStyle = "#f1cf80";
        context.fill();
      });
    });
  }

  function drawBody(body) {
    context.save();
    context.translate(body.x, body.y);
    context.rotate(body.angle);
    context.shadowColor = "rgba(0, 0, 0, 0.34)";
    context.shadowBlur = 10;
    context.shadowOffsetY = 5;
    context.beginPath();
    if (body.type === "ball") {
      context.arc(0, 0, 14, 0, TAU);
    } else {
      context.moveTo(body.localPoints[0][0], body.localPoints[0][1]);
      body.localPoints.slice(1).forEach(([x, y]) => context.lineTo(x, y));
      context.closePath();
    }
    context.fillStyle = body.color;
    context.fill();
    context.shadowColor = "transparent";
    context.lineWidth = body.held || body === linkStart ? 1.7 : 1;
    context.strokeStyle = body.held || body === linkStart ? "rgba(239, 248, 217, 0.95)" : "rgba(255, 255, 255, 0.48)";
    context.stroke();
    context.beginPath();
    if (body.type === "ball") {
      context.arc(-4, -5, 6, Math.PI * 1.08, Math.PI * 1.8);
      context.lineWidth = 2.2;
      context.strokeStyle = "rgba(255, 255, 255, 0.42)";
      context.stroke();
    } else {
      const top = body.localPoints.reduce((best, point) => point[1] < best[1] ? point : best, body.localPoints[0]);
      context.moveTo(top[0] - 3, top[1] + 4);
      context.lineTo(top[0] + (body.type === "plank" ? 17 : 8), top[1] + 4);
      context.lineWidth = 1;
      context.strokeStyle = "rgba(255, 255, 255, 0.22)";
      context.stroke();
    }
    context.restore();
  }

  function drawTool() {
    if (!pointer.inside) return;
    const range = Math.min(175, Math.max(115, width * 0.19));
    if ((activeTool === "push" || activeTool === "pull") && pointer.down) {
      context.beginPath();
      context.arc(pointer.x, pointer.y, range, 0, TAU);
      context.fillStyle = activeTool === "push" ? "rgba(255, 154, 133, 0.045)" : "rgba(141, 212, 228, 0.05)";
      context.fill();
      context.setLineDash([4, 6]);
      context.lineWidth = 1;
      context.strokeStyle = activeTool === "push" ? "rgba(255, 154, 133, 0.54)" : "rgba(141, 212, 228, 0.57)";
      context.stroke();
      context.setLineDash([]);
      context.beginPath();
      context.arc(pointer.x, pointer.y, 4, 0, TAU);
      context.fillStyle = activeTool === "push" ? "#ff9a85" : "#8dd4e4";
      context.fill();
    } else if (activeTool === "push" || activeTool === "pull") {
      context.beginPath();
      context.arc(pointer.x, pointer.y, 7, 0, TAU);
      context.strokeStyle = activeTool === "push" ? "rgba(255, 154, 133, 0.85)" : "rgba(141, 212, 228, 0.85)";
      context.stroke();
      context.beginPath();
      context.moveTo(pointer.x - 11, pointer.y);
      context.lineTo(pointer.x + 11, pointer.y);
      context.moveTo(pointer.x, pointer.y - 11);
      context.lineTo(pointer.x, pointer.y + 11);
      context.stroke();
    }
    if (burst) {
      const elapsed = (performance.now() - burst.start) / 850;
      if (elapsed < 1) {
        context.beginPath();
        context.arc(burst.x, burst.y, Math.max(1, elapsed * burst.radius), 0, TAU);
        context.strokeStyle = `rgba(241, 207, 128, ${1 - elapsed})`;
        context.lineWidth = Math.max(0.5, 3 * (1 - elapsed));
        context.stroke();
      } else {
        burst = null;
      }
    }
  }

  function draw() {
    drawBackground();
    drawLinks();
    bodies.forEach(drawBody);
    drawTool();
    if (paused) {
      context.fillStyle = "rgba(12, 16, 13, 0.25)";
      context.fillRect(0, 0, width, height);
      context.fillStyle = "rgba(239, 238, 231, 0.9)";
      context.font = "500 11px 'DM Mono', monospace";
      context.textAlign = "center";
      context.fillText("PAUSED — TAKE YOUR TIME", width / 2, height / 2);
    }
  }

  function animate(now) {
    if (!previousFrame) previousFrame = now;
    const elapsed = Math.min((now - previousFrame) / 1000, 0.04);
    previousFrame = now;
    if (!paused) {
      accumulator += elapsed;
      const step = 1 / 120;
      let loops = 0;
      while (accumulator >= step && loops < 5) {
        physicsStep(step);
        accumulator -= step;
        loops += 1;
      }
      if (loops === 5) accumulator = 0;
    }
    frameCount += 1;
    if (!fpsSampleStart) fpsSampleStart = now;
    if (frameCount >= 30) {
      fps = Math.round(frameCount * 1000 / Math.max(1, now - fpsSampleStart));
      updateReadouts();
      document.querySelector(".bench-footer span:last-child").textContent = `${fps} FPS`;
      frameCount = 0;
      fpsSampleStart = now;
    }
    draw();
    window.requestAnimationFrame(animate);
  }

  toolButtons.forEach((button) => button.addEventListener("click", () => setTool(button.dataset.tool)));
  sceneButtons.forEach((button) => button.addEventListener("click", () => setScene(button.dataset.scene)));
  objectButtons.forEach((button) => {
    button.addEventListener("click", () => {
      pendingObject = button.dataset.object;
      objectButtons.forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
      setMessage(`Place the ${pendingObject} anywhere in the room.`);
      canvas.focus({ preventScroll: true });
    });
  });

  pauseButton.addEventListener("click", () => {
    paused = !paused;
    pauseButton.setAttribute("aria-pressed", String(paused));
    pauseButton.innerHTML = paused ? '<span aria-hidden="true">▶</span> RESUME' : '<span aria-hidden="true">Ⅱ</span> PAUSE';
    runState.textContent = paused ? "PAUSED" : "RUNNING";
    setMessage(paused ? "Everything can wait here." : "Back in motion. Give something a nudge.");
  });
  resetButton.addEventListener("click", resetScene);
  clearButton.addEventListener("click", () => {
    bodies = [];
    links = [];
    linkStart = null;
    pendingObject = null;
    objectButtons.forEach((button) => button.setAttribute("aria-pressed", "false"));
    updateReadouts();
    setMessage("A clean slate. Choose a toy and place it in the room.");
  });
  gravityButton.addEventListener("click", () => setGravity(!gravityOn));
  forceRange.addEventListener("input", () => {
    forceValue.textContent = `${forceRange.value}%`;
  });
  canvas.addEventListener("pointerdown", pointerDown);
  canvas.addEventListener("pointermove", pointerMove);
  canvas.addEventListener("pointerup", pointerUp);
  canvas.addEventListener("pointercancel", pointerUp);
  canvas.addEventListener("pointerenter", () => { pointer.inside = true; });
  canvas.addEventListener("pointerleave", () => {
    if (!pointer.down) pointer.inside = false;
  });
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  window.addEventListener("keydown", (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target.isContentEditable) return;
    const key = event.key.toLowerCase();
    const toolsByKey = { g: "grab", p: "push", l: "pull", b: "burst", s: "link" };
    if (toolsByKey[key]) {
      setTool(toolsByKey[key]);
    } else if (event.code === "Space" && !(event.target instanceof HTMLButtonElement) && !(event.target instanceof HTMLAnchorElement)) {
      event.preventDefault();
      pauseButton.click();
    } else if (event.key === "Escape") {
      pendingObject = null;
      linkStart = null;
      objectButtons.forEach((button) => button.setAttribute("aria-pressed", "false"));
      setMessage("Selection cleared. Choose a tool or toy.");
    }
  });
  window.addEventListener("blur", pointerUp);
  window.addEventListener("resize", resizeCanvas);
  if ("ResizeObserver" in window) new ResizeObserver(resizeCanvas).observe(canvasWrap);

  if (reducedMotion.matches) document.documentElement.dataset.reducedMotion = "true";
  resizeCanvas();
  setTool("grab");
  setGravity(true);
  window.requestAnimationFrame(animate);
})();
