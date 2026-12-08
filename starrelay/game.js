(function () {
  "use strict";

  const BOARD_SIZE = 7;
  const MAP_STORAGE_KEY = "starrelay.custom-maps.v1";
  const directions = {
    north: { row: -1, col: 0, label: "NORTH" },
    east: { row: 0, col: 1, label: "EAST" },
    south: { row: 1, col: 0, label: "SOUTH" },
    west: { row: 0, col: -1, label: "WEST" },
  };
  const missions = [
    {
      name: "The First Light",
      title: "A little light, lost.",
      story: "One old star is still blinking from the edge of the array. It only needs a way home.",
      clue: "From the source, travel east to the first mirror. Turn the beam north; at the top mirror, turn it east toward the receiver.",
      hint: "Both mirrors need the forward-slash shape: /. The first turns an eastbound beam north; the second turns a northbound beam east.",
      source: { row: 3, col: 0 },
      receiver: { row: 0, col: 6 },
      mirrors: [
        { row: 3, col: 3, initial: "\\", answer: "/" },
        { row: 0, col: 3, initial: "\\", answer: "/" },
      ],
    },
    {
      name: "The Long Way Round",
      title: "A signal between worlds.",
      story: "A faraway observatory has answered. Its message is taking the scenic route through the dark.",
      clue: "The lower mirror sends the beam north. At the middle mirror it turns east, then the last mirror sends it south.",
      hint: "The solution is / at the lower mirror, / in the middle, and \\ at the upper-right turn.",
      source: { row: 6, col: 0 },
      receiver: { row: 6, col: 5 },
      mirrors: [
        { row: 6, col: 3, initial: "\\", answer: "/" },
        { row: 3, col: 3, initial: "\\", answer: "/" },
        { row: 3, col: 5, initial: "/", answer: "\\" },
      ],
    },
    {
      name: "The Shape of Home",
      title: "A constellation remembers.",
      story: "Three small stars are trying to find their old pattern. Help the light trace a path back to them.",
      clue: "From the lower-left, head east, north, east, then south. Every turn has a mirror waiting.",
      hint: "Read the route as directions: east → north → east → south. The mirrors should be /, /, then \\.",
      source: { row: 5, col: 0 },
      receiver: { row: 5, col: 5 },
      mirrors: [
        { row: 5, col: 2, initial: "\\", answer: "/" },
        { row: 2, col: 2, initial: "\\", answer: "/" },
        { row: 2, col: 5, initial: "/", answer: "\\" },
      ],
    },
  ];

  const elements = {
    board: document.getElementById("game-board"),
    beamTrail: document.getElementById("beam-trail"),
    beamEndpoint: document.getElementById("beam-endpoint"),
    signalFill: document.getElementById("signal-fill"),
    signalTrack: document.querySelector(".signal-track"),
    signalValue: document.getElementById("signal-value"),
    connectionLabel: document.getElementById("connection-label"),
    direction: document.getElementById("beam-direction"),
    status: document.getElementById("signal-status"),
    statusTitle: document.getElementById("status-title"),
    statusMessage: document.getElementById("status-message"),
    missionList: document.getElementById("mission-list"),
    missionName: document.getElementById("mission-name"),
    missionStory: document.getElementById("mission-story"),
    missionClue: document.getElementById("mission-clue"),
    missionKicker: document.getElementById("mission-kicker"),
    transmissionTitle: document.getElementById("transmission-title"),
    logNumber: document.getElementById("log-number"),
    transmissionCount: document.getElementById("transmission-count"),
    restoredCount: document.getElementById("restored-count"),
    turnCount: document.getElementById("turn-count"),
    hintButton: document.getElementById("hint-button"),
    hintReveal: document.getElementById("hint-reveal"),
    hintCopy: document.getElementById("hint-copy"),
    resetButton: document.getElementById("reset-button"),
    nextButton: document.getElementById("next-button"),
    completePanel: document.getElementById("mission-complete"),
    completeTitle: document.getElementById("complete-title"),
    completeCopy: document.getElementById("complete-copy"),
    soundToggle: document.getElementById("sound-toggle"),
    soundLabel: document.getElementById("sound-label"),
    savedMapList: document.getElementById("saved-map-list"),
    savedMapCount: document.getElementById("saved-map-count"),
    editorToggle: document.getElementById("editor-toggle"),
    editorPanel: document.getElementById("editor-panel"),
    boardHelp: document.getElementById("board-help"),
    editorName: document.getElementById("editor-name"),
    editorStory: document.getElementById("editor-story"),
    editorDirection: document.getElementById("editor-direction"),
    editorTools: Array.from(document.querySelectorAll(".editor-tool")),
    editorHelp: document.getElementById("editor-help"),
    editorSaveIndicator: document.getElementById("editor-save-indicator"),
    editorMapStatus: document.getElementById("editor-map-status"),
    editorSave: document.getElementById("editor-save"),
    editorTest: document.getElementById("editor-test"),
    editorNew: document.getElementById("editor-new"),
    editorDelete: document.getElementById("editor-delete"),
    editorCancel: document.getElementById("editor-cancel"),
  };

  let activeMission = 0;
  let unlockedMissions = 0;
  let turns = 0;
  let completedCount = 0;
  let soundEnabled = false;
  let audioContext = null;
  let mirrors = [];
  let missionComplete = false;
  let customMaps = [];
  let activeCustomMapId = null;
  let editorMode = false;
  let editorDraft = null;
  let editorTool = "source";
  let storageAvailable = true;
  let storageError = "";

  function currentMission() {
    if (editorMode && editorDraft) {
      return editorDraft;
    }
    if (activeCustomMapId) {
      return customMaps.find((map) => map.id === activeCustomMapId) || missions[activeMission];
    }
    return missions[activeMission];
  }

  function currentMirrors() {
    return editorMode && editorDraft ? editorDraft.mirrors : mirrors;
  }

  function getMirrorAt(row, col) {
    return currentMirrors().find((mirror) => mirror.row === row && mirror.col === col);
  }

  function traceBeam() {
    return traceMap(currentMission(), currentMirrors());
  }

  function traceMap(mission, mapMirrors) {
    if (!mission || !mission.source || !mission.receiver) {
      return { path: [], reachedReceiver: false, loopDetected: false };
    }
    let row = mission.source.row;
    let col = mission.source.col;
    let direction = { ...(directions[mission.direction] || directions.east) };
    const path = [{ row, col }];
    const visited = new Set();
    let reachedReceiver = false;
    let loopDetected = false;

    for (let step = 0; step < BOARD_SIZE * BOARD_SIZE * 4; step += 1) {
      row += direction.row;
      col += direction.col;

      if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) {
        break;
      }

      const state = `${row}:${col}:${direction.row}:${direction.col}`;
      if (visited.has(state)) {
        loopDetected = true;
        break;
      }
      visited.add(state);
      path.push({ row, col });

      if (row === mission.receiver.row && col === mission.receiver.col) {
        reachedReceiver = true;
        break;
      }

      const mirror = mapMirrors.find((item) => item.row === row && item.col === col);
      if (mirror) {
        if (mirror.orientation === "/") {
          direction = { row: -direction.col, col: -direction.row };
        } else {
          direction = { row: direction.col, col: direction.row };
        }
      }
    }

    return { path, reachedReceiver, loopDetected };
  }

  function describeDirection(path) {
    if (path.length < 2) {
      return "EAST";
    }
    const from = path[path.length - 2];
    const to = path[path.length - 1];
    if (to.row < from.row) return "NORTH";
    if (to.row > from.row) return "SOUTH";
    return to.col < from.col ? "WEST" : "EAST";
  }

  function setStatus(title, message, state) {
    elements.statusTitle.textContent = title;
    elements.statusMessage.textContent = message;
    elements.status.classList.toggle("is-active", state === "active");
    elements.status.classList.toggle("is-complete", state === "complete");
  }

  function isValidCell(cell) {
    return cell
      && Number.isInteger(cell.row)
      && Number.isInteger(cell.col)
      && cell.row >= 0
      && cell.row < BOARD_SIZE
      && cell.col >= 0
      && cell.col < BOARD_SIZE;
  }

  function isValidSavedMap(map) {
    if (!map || typeof map.id !== "string" || !map.id
      || typeof map.name !== "string" || !map.name.trim() || map.name.length > 36
      || typeof map.story !== "string" || map.story.length > 110
      || typeof map.direction !== "string" || !directions[map.direction]
      || !isValidCell(map.source) || !isValidCell(map.receiver)
      || map.source.row === map.receiver.row && map.source.col === map.receiver.col
      || !Array.isArray(map.mirrors) || map.mirrors.length < 1 || map.mirrors.length > BOARD_SIZE * BOARD_SIZE - 2) {
      return false;
    }

    const occupied = new Set([
      `${map.source.row}-${map.source.col}`,
      `${map.receiver.row}-${map.receiver.col}`,
    ]);

    return map.mirrors.every((mirror) => {
      if (!isValidCell(mirror)
        || mirror.initial !== "/" && mirror.initial !== "\\"
        || mirror.answer !== "/" && mirror.answer !== "\\") {
        return false;
      }
      const key = `${mirror.row}-${mirror.col}`;
      if (occupied.has(key)) {
        return false;
      }
      occupied.add(key);
      return true;
    });
  }

  function restoreCustomMaps() {
    try {
      const raw = window.localStorage.getItem(MAP_STORAGE_KEY);
      if (!raw) {
        return [];
      }

      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || !parsed.every(isValidSavedMap)) {
        throw new Error("Saved map data is not valid.");
      }
      return parsed;
    } catch (error) {
      storageAvailable = false;
      storageError = error instanceof Error ? error.message : "The saved maps could not be read.";
      showEditorNotice(`SAVED MAPS UNAVAILABLE · ${storageError}`, "error");
      return [];
    }
  }

  function persistCustomMaps(nextMaps) {
    if (!storageAvailable) {
      showEditorNotice(`CAN'T SAVE · ${storageError || "Browser storage is unavailable."}`, "error");
      return false;
    }

    try {
      window.localStorage.setItem(MAP_STORAGE_KEY, JSON.stringify(nextMaps));
      customMaps = nextMaps;
      updateSavedMapList();
      return true;
    } catch (error) {
      storageError = error instanceof Error ? error.message : "The browser refused to save this map.";
      showEditorNotice(`SAVE FAILED · ${storageError}`, "error");
      return false;
    }
  }

  function showEditorNotice(message, state) {
    elements.editorSaveIndicator.textContent = message;
    elements.editorSaveIndicator.dataset.state = state || "";
  }

  function cloneMap(map) {
    return {
      id: map.id || null,
      name: map.name,
      story: map.story || "",
      direction: map.direction || "east",
      source: map.source ? { ...map.source } : null,
      receiver: map.receiver ? { ...map.receiver } : null,
      mirrors: (map.mirrors || []).map((mirror) => ({
        row: mirror.row,
        col: mirror.col,
        initial: mirror.initial || mirror.orientation,
        answer: mirror.answer || mirror.initial || mirror.orientation,
        orientation: mirror.answer || mirror.initial || mirror.orientation,
      })),
    };
  }

  function updateEditorMapStatus() {
    if (!editorDraft) {
      return;
    }
    const mirrorCount = editorDraft.mirrors.length;
    const missing = [];
    if (!editorDraft.source) missing.push("SOURCE");
    if (!editorDraft.receiver) missing.push("RECEIVER");
    const mapName = editorDraft.id ? "SAVED MAP" : "UNSAVED MAP";
    const candidate = {
      ...editorDraft,
      id: editorDraft.id || "draft",
      name: elements.editorName.value.trim(),
      story: elements.editorStory.value.trim(),
      mirrors: editorDraft.mirrors.map((mirror) => ({
        row: mirror.row,
        col: mirror.col,
        initial: mirror.orientation === "/" ? "\\" : "/",
        answer: mirror.orientation,
      })),
    };
    let valid = isValidSavedMap(candidate);
    let routeUsesMirror = false;
    if (valid) {
      const answerMirrors = candidate.mirrors.map((mirror) => ({
        ...mirror,
        orientation: mirror.answer,
      }));
      const answerRoute = traceMap(candidate, answerMirrors);
      const pathCells = new Set(answerRoute.path.map((cell) => `${cell.row}-${cell.col}`));
      routeUsesMirror = candidate.mirrors.some((mirror) => pathCells.has(`${mirror.row}-${mirror.col}`));
      valid = answerRoute.reachedReceiver && routeUsesMirror;
    }
    elements.editorMapStatus.textContent = missing.length
      ? `${mapName} · ${mirrorCount} MIRRORS · NEED ${missing.join(" + ")}`
      : `${mapName} · ${mirrorCount} MIRRORS${valid ? "" : " · ROUTE MUST USE A MIRROR AND REACH RECEIVER"}`;
    elements.editorSave.disabled = !valid || !storageAvailable;
    elements.editorDelete.hidden = !editorDraft.id;
  }

  function createTile(row, col, pathKeys, mission) {
    const key = `${row}-${col}`;
    const beamTouched = pathKeys.has(key);
    const mirror = getMirrorAt(row, col);
    let tile;

    if (row === mission.source.row && col === mission.source.col) {
      tile = document.createElement("div");
      tile.className = "tile source-tile";
      tile.setAttribute("role", "gridcell");
      tile.setAttribute("aria-label", "Starlight source");
      tile.innerHTML = "<span aria-hidden=\"true\">✦</span>";
    } else if (row === mission.receiver.row && col === mission.receiver.col) {
      tile = document.createElement("div");
      tile.className = `tile receiver-tile${missionComplete ? " illuminated" : ""}`;
      tile.setAttribute("role", "gridcell");
      tile.setAttribute("aria-label", missionComplete ? "Receiver illuminated" : "Signal receiver");
      tile.innerHTML = "<span class=\"receiver-core\" aria-hidden=\"true\">◎</span>";
    } else if (mirror) {
      tile = document.createElement("div");
      tile.className = "tile mirror-cell";
      tile.setAttribute("role", "gridcell");
      const control = document.createElement("button");
      control.type = "button";
      control.className = "mirror-control";
      control.dataset.row = String(row);
      control.dataset.col = String(col);
      control.dataset.cell = key;
      control.setAttribute("aria-label", `Mirror at row ${row + 1}, column ${col + 1}, facing ${mirror.orientation === "/" ? "forward slash" : "backslash"}. Activate to rotate.`);
      control.tabIndex = currentMirrors().findIndex((item) => item.row === row && item.col === col) === 0 ? 0 : -1;
      control.innerHTML = `<span class="mirror-glyph" aria-hidden="true">${mirror.orientation}</span>`;
      control.addEventListener("click", () => rotateMirror(row, col));
      tile.appendChild(control);
    } else {
      tile = document.createElement("div");
      tile.className = "tile empty-tile";
      tile.setAttribute("role", "gridcell");
      tile.setAttribute("aria-hidden", "true");
    }

    if (beamTouched) {
      tile.classList.add("beam-touched");
    }
    return tile;
  }

  function renderEditorBoard() {
    const fragment = document.createDocumentFragment();
    const source = editorDraft.source;
    const receiver = editorDraft.receiver;

    for (let row = 0; row < BOARD_SIZE; row += 1) {
      for (let col = 0; col < BOARD_SIZE; col += 1) {
        const mirror = getMirrorAt(row, col);
        const isSource = source && source.row === row && source.col === col;
        const isReceiver = receiver && receiver.row === row && receiver.col === col;
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "tile editor-tile";
        cell.dataset.cell = `${row}-${col}`;
        cell.dataset.row = String(row);
        cell.dataset.col = String(col);
        cell.setAttribute("role", "gridcell");

        if (isSource) {
          cell.classList.add("editor-source");
          cell.setAttribute("aria-label", `Source at row ${row + 1}, column ${col + 1}`);
          cell.innerHTML = "<span class=\"editor-cell-glyph\" aria-hidden=\"true\">✦</span>";
        } else if (isReceiver) {
          cell.classList.add("editor-receiver");
          cell.setAttribute("aria-label", `Receiver at row ${row + 1}, column ${col + 1}`);
          cell.innerHTML = "<span class=\"editor-cell-glyph\" aria-hidden=\"true\">◎</span>";
        } else if (mirror) {
          cell.classList.add("editor-mirror");
          cell.setAttribute("aria-label", `Mirror ${mirror.orientation} at row ${row + 1}, column ${col + 1}`);
          cell.innerHTML = `<span class="editor-cell-glyph" aria-hidden="true">${mirror.orientation}</span>`;
        } else {
          cell.classList.add("editor-empty");
          cell.setAttribute("aria-label", `Empty cell at row ${row + 1}, column ${col + 1}`);
          cell.innerHTML = "<span aria-hidden=\"true\">+</span>";
        }

        cell.addEventListener("click", () => placeEditorTile(row, col));
        fragment.appendChild(cell);
      }
    }

    elements.board.replaceChildren(fragment);
    elements.beamTrail.setAttribute("points", "");
    elements.beamEndpoint.classList.remove("visible");
  }

  function renderBoard(trace) {
    if (editorMode) {
      renderEditorBoard();
      return;
    }

    const mission = currentMission();
    const pathKeys = new Set(trace.path.map((point) => `${point.row}-${point.col}`));
    const fragment = document.createDocumentFragment();

    for (let row = 0; row < BOARD_SIZE; row += 1) {
      for (let col = 0; col < BOARD_SIZE; col += 1) {
        fragment.appendChild(createTile(row, col, pathKeys, mission));
      }
    }

    elements.board.replaceChildren(fragment);
    elements.beamTrail.setAttribute(
      "points",
      trace.path.map((point) => `${point.col * 100 + 50},${point.row * 100 + 50}`).join(" "),
    );

    if (trace.reachedReceiver) {
      const receiver = mission.receiver;
      elements.beamEndpoint.setAttribute("cx", String(receiver.col * 100 + 50));
      elements.beamEndpoint.setAttribute("cy", String(receiver.row * 100 + 50));
      elements.beamEndpoint.classList.add("visible");
    } else {
      elements.beamEndpoint.classList.remove("visible");
    }
  }

  function updateReadout(trace) {
    const clarity = trace.reachedReceiver
      ? 100
      : Math.min(87, 8 + Math.max(0, trace.path.length - 1) * 7);
    const previous = trace.path[trace.path.length - 2];
    const current = trace.path[trace.path.length - 1];
    const arrow = !previous || current.row === previous.row
      ? (!previous || current.col > previous.col ? "→" : "←")
      : (current.row > previous.row ? "↓" : "↑");
    elements.signalFill.style.width = `${clarity}%`;
    elements.signalValue.textContent = `${String(clarity).padStart(2, "0")}%`;
    elements.signalTrack.setAttribute("aria-valuenow", String(clarity));
    elements.direction.innerHTML = `BEAM: ${describeDirection(trace.path)} <b aria-hidden="true">${arrow}</b>`;

    if (editorMode) {
      elements.connectionLabel.textContent = "MAP EDITOR ACTIVE";
      setStatus("Build your own route.", "Select a tile tool, then place it on the grid.", "active");
    } else if (missionComplete) {
      elements.connectionLabel.textContent = "SIGNAL RECEIVED";
      setStatus("The sky answered.", "Transmission restored. A little light goes a long way.", "complete");
    } else if (trace.loopDetected) {
      elements.connectionLabel.textContent = "LOOP DETECTED";
      setStatus("The beam found its own trail.", "Try turning one of the mirrors to send it somewhere new.", "active");
    } else if (trace.path.length > 1) {
      elements.connectionLabel.textContent = "WEAK CARRIER DETECTED";
      setStatus("There — a little flicker.", `${clarity}% signal. Turn a mirror to bend its path.`, "active");
    } else {
      elements.connectionLabel.textContent = "SCANNING FOR SIGNAL";
      setStatus("A signal is out there.", "Turn a mirror and see where the light goes.", "");
    }
  }

  function updateMissionList() {
    elements.missionList.replaceChildren();
    missions.forEach((mission, index) => {
      const choice = document.createElement("button");
      choice.type = "button";
      choice.className = "mission-choice";
      choice.disabled = index > unlockedMissions;
      choice.setAttribute("aria-label", `Transmission ${index + 1}: ${mission.name}${index > unlockedMissions ? ", locked" : ""}`);
      if (index === activeMission && !activeCustomMapId) {
        choice.setAttribute("aria-current", "step");
      }

      const mark = index < completedCount ? "✦" : index > unlockedMissions ? "·" : "↗";
      choice.innerHTML = `<span class="choice-number">0${index + 1}</span><span class="choice-name">${mission.name}</span><span class="choice-mark" aria-hidden="true">${mark}</span>`;
      choice.addEventListener("click", () => loadMission(index));
      elements.missionList.appendChild(choice);
    });

    elements.restoredCount.innerHTML = `${completedCount} <small>/ ${missions.length}</small>`;
    elements.transmissionCount.textContent = String(completedCount).padStart(2, "0");
    elements.nextButton.disabled = editorMode || Boolean(activeCustomMapId) || activeMission >= missions.length - 1 || !missionComplete;
    elements.nextButton.textContent = activeCustomMapId
      ? "CUSTOM MAP"
      : (activeMission >= missions.length - 1 ? "ALL SIGNALS FOUND" : "NEXT SIGNAL");
    if (!activeCustomMapId && activeMission < missions.length - 1) {
      elements.nextButton.innerHTML = "NEXT SIGNAL <span aria-hidden=\"true\">↗</span>";
    }
    updateSavedMapList();
  }

  function updateSavedMapList() {
    elements.savedMapList.replaceChildren();
    elements.savedMapCount.textContent = String(customMaps.length).padStart(2, "0");

    if (customMaps.length === 0) {
      const empty = document.createElement("p");
      empty.className = "saved-map-empty";
      empty.textContent = storageAvailable
        ? "Your hand-built maps will live here, even after you close the page."
        : "Browser storage is unavailable. Saved maps cannot be loaded or kept.";
      elements.savedMapList.appendChild(empty);
      return;
    }

    customMaps.forEach((map) => {
      const card = document.createElement("div");
      card.className = `saved-map-card${activeCustomMapId === map.id ? " is-active" : ""}`;

      const open = document.createElement("button");
      open.type = "button";
      open.className = "saved-map-open";
      open.setAttribute("aria-label", `Play saved map ${map.name}`);
      const name = document.createElement("span");
      name.textContent = map.name;
      const details = document.createElement("small");
      details.textContent = `${map.mirrors.length} MIRRORS · ${directions[map.direction].label}`;
      open.append(name, details);
      open.addEventListener("click", () => loadCustomMap(map.id));

      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "saved-map-edit";
      edit.textContent = "EDIT";
      edit.setAttribute("aria-label", `Edit saved map ${map.name}`);
      edit.addEventListener("click", () => {
        loadCustomMap(map.id);
        setEditorMode(true);
      });

      card.append(open, edit);
      elements.savedMapList.appendChild(card);
    });
  }

  function updateMissionCopy() {
    const mission = currentMission();
    const custom = Boolean(activeCustomMapId || editorMode);
    elements.missionName.textContent = mission.name;
    elements.missionStory.textContent = mission.story || "A new transmission is waiting in the quiet sky.";
    elements.missionClue.textContent = mission.clue || "Trace the beam from its source to the receiver. Place mirrors along its path.";
    elements.logNumber.textContent = custom ? "MAP" : `0${activeMission + 1}`;
    elements.missionKicker.textContent = custom
      ? "YOUR MAP / STARRELAY"
      : `TRANSMISSION 0${activeMission + 1} / 0${missions.length}`;
    elements.transmissionTitle.textContent = custom ? "A signal of your own." : mission.title;
    elements.hintCopy.textContent = mission.hint || "Follow the beam from the source; each mirror turns it by 90 degrees.";
    elements.hintReveal.hidden = true;
  }

  function loadCustomMap(id) {
    const map = customMaps.find((item) => item.id === id);
    if (!map) {
      return;
    }

    editorMode = false;
    editorDraft = null;
    activeCustomMapId = map.id;
    missionComplete = false;
    turns = 0;
    mirrors = map.mirrors.map((mirror) => ({ ...mirror, orientation: mirror.initial }));
    elements.turnCount.textContent = "0";
    elements.editorPanel.hidden = true;
    elements.editorToggle.setAttribute("aria-pressed", "false");
    elements.editorToggle.innerHTML = "<span aria-hidden=\"true\">⌘</span> MAP EDITOR";
    document.querySelector(".mission-shell").classList.remove("editor-mode");
    elements.hintButton.hidden = false;
    elements.resetButton.hidden = false;
    elements.boardHelp.textContent = "Select a mirror to rotate it. Arrow keys move between mirrors.";
    elements.completePanel.hidden = true;
    updateMissionCopy();
    updateMissionList();
    elements.boardHelp.textContent = "Select a mirror to rotate it. Arrow keys move between mirrors.";
    updateSavedMapList();
    const trace = traceBeam();
    renderBoard(trace);
    updateReadout(trace);
  }

  function playTone(frequency, duration, delay) {
    if (!soundEnabled) {
      return;
    }

    const AudioContextType = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextType) {
      return;
    }

    if (!audioContext) {
      audioContext = new AudioContextType();
    }
    if (audioContext.state === "suspended") {
      void audioContext.resume();
    }

    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const startAt = audioContext.currentTime + (delay || 0);
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, startAt);
    gain.gain.setValueAtTime(0.0001, startAt);
    gain.gain.exponentialRampToValueAtTime(0.045, startAt + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(startAt);
    oscillator.stop(startAt + duration + 0.02);
  }

  function playArrival() {
    playTone(523.25, 0.2, 0);
    playTone(659.25, 0.22, 0.12);
    playTone(783.99, 0.32, 0.25);
  }

  function rotateMirror(row, col) {
    if (missionComplete || editorMode) {
      return;
    }

    const mirror = getMirrorAt(row, col);
    if (!mirror) {
      return;
    }

    mirror.orientation = mirror.orientation === "/" ? "\\" : "/";
    turns += 1;
    elements.turnCount.textContent = String(turns);
    const trace = traceBeam();
    renderBoard(trace);
    updateReadout(trace);
    playTone(260 + Math.min(trace.path.length, 20) * 18, 0.09);

    if (trace.reachedReceiver) {
      missionComplete = true;
      if (!activeCustomMapId) {
        completedCount = Math.max(completedCount, activeMission + 1);
        unlockedMissions = Math.max(unlockedMissions, Math.min(activeMission + 1, missions.length - 1));
      }
      renderBoard(trace);
      updateReadout(trace);
      updateMissionList();
      elements.completePanel.hidden = false;
      if (activeCustomMapId) {
        elements.completeTitle.textContent = "Your sky, your signal.";
        elements.completeCopy.textContent = "Your map has a working route. Edit it, or build another one.";
      } else if (activeMission === missions.length - 1) {
        elements.completeTitle.textContent = "The whole sky is listening.";
        elements.completeCopy.textContent = "Every transmission has found its way home. Stay a little longer among the stars.";
      } else {
        elements.completeTitle.textContent = "A light answers back.";
        elements.completeCopy.textContent = "One more piece of the night sky, found.";
      }
      playArrival();
      return;
    }

    const focusedCell = elements.board.querySelector(`[data-cell="${row}-${col}"]`);
    if (focusedCell) {
      focusedCell.focus();
    }
  }

  function loadMission(index) {
    if (index < 0 || index >= missions.length || index > unlockedMissions) {
      return;
    }

    activeMission = index;
    activeCustomMapId = null;
    editorMode = false;
    editorDraft = null;
    turns = 0;
    missionComplete = false;
    mirrors = missions[index].mirrors.map((mirror) => ({ ...mirror, orientation: mirror.initial }));
    elements.turnCount.textContent = "0";
    elements.editorPanel.hidden = true;
    elements.editorToggle.setAttribute("aria-pressed", "false");
    elements.editorToggle.innerHTML = "<span aria-hidden=\"true\">⌘</span> MAP EDITOR";
    document.querySelector(".mission-shell").classList.remove("editor-mode");
    elements.hintButton.hidden = false;
    elements.resetButton.hidden = false;
    elements.completePanel.hidden = true;
    updateMissionCopy();
    updateMissionList();
    updateSavedMapList();
    const trace = traceBeam();
    renderBoard(trace);
    updateReadout(trace);
  }

  function chooseEditorTool(tool) {
    editorTool = tool;
    elements.editorTools.forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.tool === tool));
    });

    const toolNames = {
      source: "source",
      "mirror-forward": "forward-slash mirror",
      "mirror-back": "backslash mirror",
      receiver: "receiver",
      erase: "eraser",
    };
    elements.editorHelp.textContent = `Selected: ${toolNames[tool]}. Tap a square on the board to place it.`;
  }

  function startNewMap() {
    activeCustomMapId = null;
    editorDraft = {
      id: null,
      name: "My Star Map",
      story: "A new signal is waiting to find its way home.",
      direction: "east",
      source: { row: 6, col: 0 },
      receiver: { row: 0, col: 6 },
      mirrors: [],
    };
    elements.editorName.value = editorDraft.name;
    elements.editorStory.value = editorDraft.story;
    elements.editorDirection.value = editorDraft.direction;
    updateMissionCopy();
    elements.editorDelete.dataset.confirm = "false";
    elements.editorDelete.textContent = "DELETE MAP";
    chooseEditorTool("source");
    showEditorNotice(storageAvailable ? "LOCAL SAVE READY" : `SAVE UNAVAILABLE · ${storageError}`, storageAvailable ? "" : "error");
    updateEditorMapStatus();
    refreshBoard();
  }

  function setEditorMode(enabled) {
    if (!enabled) {
      closeEditor();
      return;
    }

    editorMode = true;
    missionComplete = false;
    elements.completePanel.hidden = true;
    elements.editorPanel.hidden = false;
    elements.editorToggle.setAttribute("aria-pressed", "true");
    elements.editorToggle.innerHTML = "<span aria-hidden=\"true\">×</span> CLOSE EDITOR";
    document.querySelector(".mission-shell").classList.add("editor-mode");
    elements.hintButton.hidden = true;
    elements.resetButton.hidden = true;
    elements.boardHelp.textContent = "Choose a tile tool, then tap a square. Use the launch direction and connect the source to the receiver.";

    if (activeCustomMapId) {
      const savedMap = customMaps.find((map) => map.id === activeCustomMapId);
      editorDraft = cloneMap(savedMap);
      elements.editorName.value = editorDraft.name;
      elements.editorStory.value = editorDraft.story;
      elements.editorDirection.value = editorDraft.direction;
      elements.editorDelete.dataset.confirm = "false";
      elements.editorDelete.textContent = "DELETE MAP";
      chooseEditorTool("source");
      showEditorNotice("SAVED MAP · CHANGES NEED SAVING", "saved");
      updateMissionCopy();
      updateEditorMapStatus();
      refreshBoard();
    } else {
      startNewMap();
    }
  }

  function closeEditor() {
    editorMode = false;
    editorDraft = null;
    missionComplete = false;
    turns = 0;
    if (!activeCustomMapId) {
      mirrors = missions[activeMission].mirrors.map((mirror) => ({
        ...mirror,
        orientation: mirror.initial,
      }));
      elements.turnCount.textContent = "0";
    }
    elements.editorPanel.hidden = true;
    elements.editorToggle.setAttribute("aria-pressed", "false");
    elements.editorToggle.innerHTML = "<span aria-hidden=\"true\">⌘</span> MAP EDITOR";
    document.querySelector(".mission-shell").classList.remove("editor-mode");
    elements.hintButton.hidden = false;
    elements.resetButton.hidden = false;
    elements.boardHelp.textContent = "Select a mirror to rotate it. Arrow keys move between mirrors.";
    updateMissionCopy();
    updateMissionList();
    refreshBoard();
  }

  function placeEditorTile(row, col) {
    if (!editorMode || !editorDraft) {
      return;
    }

    const onCell = (cell) => cell && cell.row === row && cell.col === col;
    const mirrorIndex = editorDraft.mirrors.findIndex((mirror) => onCell(mirror));

    if (editorTool === "source") {
      editorDraft.mirrors = editorDraft.mirrors.filter((mirror) => !onCell(mirror));
      editorDraft.source = { row, col };
      if (onCell(editorDraft.receiver)) {
        editorDraft.receiver = null;
      }
    } else if (editorTool === "receiver") {
      editorDraft.mirrors = editorDraft.mirrors.filter((mirror) => !onCell(mirror));
      editorDraft.receiver = { row, col };
      if (onCell(editorDraft.source)) {
        editorDraft.source = null;
      }
    } else if (editorTool === "mirror-forward" || editorTool === "mirror-back") {
      if (onCell(editorDraft.source) || onCell(editorDraft.receiver)) {
        showEditorNotice("MOVE THE SOURCE OR RECEIVER FIRST", "error");
        return;
      }
      const orientation = editorTool === "mirror-forward" ? "/" : "\\";
      if (mirrorIndex >= 0) {
        editorDraft.mirrors[mirrorIndex].initial = orientation;
        editorDraft.mirrors[mirrorIndex].orientation = orientation;
      } else {
        editorDraft.mirrors.push({ row, col, initial: orientation, orientation });
      }
    } else if (editorTool === "erase") {
      if (onCell(editorDraft.source)) editorDraft.source = null;
      if (onCell(editorDraft.receiver)) editorDraft.receiver = null;
      editorDraft.mirrors = editorDraft.mirrors.filter((mirror) => !onCell(mirror));
    }

    if (editorDraft.id) {
      showEditorNotice("UNSAVED CHANGES · SAVE TO KEEP", "");
    } else if (storageAvailable) {
      showEditorNotice("LOCAL SAVE READY", "");
    }
    elements.editorDelete.dataset.confirm = "false";
    elements.editorDelete.textContent = "DELETE MAP";
    updateEditorMapStatus();
    refreshBoard();
  }

  function saveEditorMap() {
    editorDraft.name = elements.editorName.value.trim();
    editorDraft.story = elements.editorStory.value.trim();
    editorDraft.direction = elements.editorDirection.value;
    const savedMap = {
      id: editorDraft.id || `map-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: editorDraft.name,
      story: editorDraft.story,
      direction: editorDraft.direction,
      source: editorDraft.source ? { ...editorDraft.source } : null,
      receiver: editorDraft.receiver ? { ...editorDraft.receiver } : null,
      mirrors: editorDraft.mirrors.map((mirror) => ({
        row: mirror.row,
        col: mirror.col,
        initial: mirror.orientation === "/" ? "\\" : "/",
        answer: mirror.orientation,
      })),
    };

    if (!isValidSavedMap(savedMap)) {
      showEditorNotice("MAP NEEDS A NAME, ONE SOURCE, ONE RECEIVER, AND CLEAR TILES", "error");
      updateEditorMapStatus();
      return false;
    }

    const solvedRoute = traceMap(savedMap, savedMap.mirrors.map((mirror) => ({
      ...mirror,
      orientation: mirror.answer,
    })));
    if (!solvedRoute.reachedReceiver) {
      showEditorNotice("ANSWER ROUTE MUST CONNECT THE SOURCE TO THE RECEIVER", "error");
      updateEditorMapStatus();
      return false;
    }
    const solutionPath = new Set(solvedRoute.path.map((cell) => `${cell.row}-${cell.col}`));
    if (!savedMap.mirrors.some((mirror) => solutionPath.has(`${mirror.row}-${mirror.col}`))) {
      showEditorNotice("ANSWER ROUTE MUST USE AT LEAST ONE MIRROR", "error");
      updateEditorMapStatus();
      return false;
    }
    savedMap.mirrors.forEach((mirror, index) => {
      const answer = editorDraft.mirrors[index].orientation;
      mirror.initial = solutionPath.has(`${mirror.row}-${mirror.col}`)
        ? (answer === "/" ? "\\" : "/")
        : answer;
    });

    const existingIndex = customMaps.findIndex((map) => map.id === savedMap.id);
    const nextMaps = customMaps.slice();
    if (existingIndex >= 0) {
      nextMaps[existingIndex] = savedMap;
    } else {
      nextMaps.push(savedMap);
    }

    if (!persistCustomMaps(nextMaps)) {
      return false;
    }

    activeCustomMapId = savedMap.id;
    editorDraft = cloneMap(savedMap);
    mirrors = savedMap.mirrors.map((mirror) => ({ ...mirror, orientation: mirror.initial }));
    elements.editorName.value = savedMap.name;
    elements.editorStory.value = savedMap.story;
    elements.editorDirection.value = savedMap.direction;
    elements.editorDelete.dataset.confirm = "false";
    elements.editorDelete.textContent = "DELETE MAP";
    showEditorNotice("MAP SAVED TO THIS BROWSER", "saved");
    updateMissionCopy();
    updateMissionList();
    updateSavedMapList();
    updateEditorMapStatus();
    refreshBoard();
    return true;
  }

  function deleteEditorMap() {
    if (!editorDraft || !editorDraft.id) {
      return;
    }

    if (elements.editorDelete.dataset.confirm !== "true") {
      elements.editorDelete.dataset.confirm = "true";
      elements.editorDelete.textContent = "CONFIRM DELETE";
      showEditorNotice("SELECT DELETE AGAIN TO REMOVE THIS SAVED MAP", "error");
      return;
    }

    const nextMaps = customMaps.filter((map) => map.id !== editorDraft.id);
    const deletedName = editorDraft.name;
    if (!persistCustomMaps(nextMaps)) {
      return;
    }
    activeCustomMapId = null;
    updateSavedMapList();
    startNewMap();
    showEditorNotice(`DELETED “${deletedName}”`, "saved");
  }

  function refreshBoard() {
    const trace = traceBeam();
    renderBoard(trace);
    updateReadout(trace);
  }

  function moveMirrorFocus(event) {
    if (!event.target.matches(".mirror-control")) {
      return;
    }

    const keyDirections = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    const delta = keyDirections[event.key];
    if (!delta) {
      return;
    }

    event.preventDefault();
    const row = Number(event.target.dataset.row);
    const col = Number(event.target.dataset.col);
    const candidates = Array.from(elements.board.querySelectorAll(".mirror-control"))
      .map((button) => ({
        button,
        row: Number(button.dataset.row),
        col: Number(button.dataset.col),
      }))
      .filter((candidate) => {
        const rowDistance = candidate.row - row;
        const colDistance = candidate.col - col;
        return rowDistance * delta[0] + colDistance * delta[1] > 0
          && (delta[0] === 0 ? rowDistance === 0 : colDistance === 0);
      })
      .sort((a, b) => {
        const distanceA = Math.abs(a.row - row) + Math.abs(a.col - col);
        const distanceB = Math.abs(b.row - row) + Math.abs(b.col - col);
        return distanceA - distanceB;
      });

    if (candidates.length > 0) {
      candidates[0].button.focus();
    }
  }

  elements.board.addEventListener("keydown", moveMirrorFocus);
  elements.hintButton.addEventListener("click", () => {
    elements.hintReveal.hidden = !elements.hintReveal.hidden;
  });
  elements.resetButton.addEventListener("click", () => loadMission(activeMission));
  elements.nextButton.addEventListener("click", () => {
    if (activeMission < missions.length - 1 && missionComplete) {
      loadMission(activeMission + 1);
    }
  });
  elements.soundToggle.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    elements.soundToggle.setAttribute("aria-pressed", String(soundEnabled));
    elements.soundLabel.textContent = soundEnabled ? "SOUND ON" : "SOUND OFF";
    if (soundEnabled) {
      playTone(440, 0.12);
    }
  });

  elements.editorToggle.addEventListener("click", () => {
    setEditorMode(!editorMode);
  });
  elements.editorTools.forEach((button) => {
    button.addEventListener("click", () => chooseEditorTool(button.dataset.tool));
  });
  elements.editorName.addEventListener("input", () => {
    if (!editorDraft) return;
    editorDraft.name = elements.editorName.value;
    elements.missionName.textContent = editorDraft.name || "Untitled transmission";
    updateEditorMapStatus();
    showEditorNotice(editorDraft.id ? "UNSAVED CHANGES · SAVE TO KEEP" : "LOCAL SAVE READY", "");
  });
  elements.editorStory.addEventListener("input", () => {
    if (!editorDraft) return;
    editorDraft.story = elements.editorStory.value;
    elements.missionStory.textContent = editorDraft.story;
    updateEditorMapStatus();
    showEditorNotice(editorDraft.id ? "UNSAVED CHANGES · SAVE TO KEEP" : "LOCAL SAVE READY", "");
  });
  elements.editorDirection.addEventListener("change", () => {
    if (!editorDraft) return;
    editorDraft.direction = elements.editorDirection.value;
    updateSavedMapList();
    updateEditorMapStatus();
    refreshBoard();
    showEditorNotice(editorDraft.id ? "UNSAVED CHANGES · SAVE TO KEEP" : "LOCAL SAVE READY", "");
  });
  elements.editorSave.addEventListener("click", saveEditorMap);
  elements.editorTest.addEventListener("click", () => {
    if (saveEditorMap()) {
      closeEditor();
    }
  });
  elements.editorNew.addEventListener("click", startNewMap);
  elements.editorDelete.addEventListener("click", deleteEditorMap);
  elements.editorCancel.addEventListener("click", closeEditor);

  customMaps = restoreCustomMaps();
  updateSavedMapList();
  if (storageAvailable) {
    showEditorNotice("LOCAL SAVE READY", "");
  }
  loadMission(0);
}());
