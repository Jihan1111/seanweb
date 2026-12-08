(function () {
  "use strict";

  const BOARD_SIZE = 7;
  const directions = {
    east: { row: 0, col: 1, label: "EAST" },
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
  };

  let activeMission = 0;
  let unlockedMissions = 0;
  let turns = 0;
  let completedCount = 0;
  let soundEnabled = false;
  let audioContext = null;
  let mirrors = [];
  let missionComplete = false;

  function getMirrorAt(row, col) {
    return mirrors.find((mirror) => mirror.row === row && mirror.col === col);
  }

  function traceBeam() {
    const mission = missions[activeMission];
    let row = mission.source.row;
    let col = mission.source.col;
    let direction = { ...directions.east };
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

      const mirror = getMirrorAt(row, col);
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
      control.tabIndex = mirrors.findIndex((item) => item.row === row && item.col === col) === 0 ? 0 : -1;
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

  function renderBoard(trace) {
    const mission = missions[activeMission];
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

    if (missionComplete) {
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
      if (index === activeMission) {
        choice.setAttribute("aria-current", "step");
      }

      const mark = index < completedCount ? "✦" : index > unlockedMissions ? "·" : "↗";
      choice.innerHTML = `<span class="choice-number">0${index + 1}</span><span class="choice-name">${mission.name}</span><span class="choice-mark" aria-hidden="true">${mark}</span>`;
      choice.addEventListener("click", () => loadMission(index));
      elements.missionList.appendChild(choice);
    });

    elements.restoredCount.innerHTML = `${completedCount} <small>/ 3</small>`;
    elements.transmissionCount.textContent = String(completedCount).padStart(2, "0");
    elements.nextButton.disabled = activeMission >= missions.length - 1 || !missionComplete;
    elements.nextButton.textContent = activeMission >= missions.length - 1 ? "ALL SIGNALS FOUND" : "NEXT SIGNAL";
    if (activeMission < missions.length - 1) {
      elements.nextButton.innerHTML = "NEXT SIGNAL <span aria-hidden=\"true\">↗</span>";
    }
  }

  function updateMissionCopy() {
    const mission = missions[activeMission];
    elements.missionName.textContent = mission.name;
    elements.missionStory.textContent = mission.story;
    elements.missionClue.textContent = mission.clue;
    elements.logNumber.textContent = `0${activeMission + 1}`;
    elements.missionKicker.textContent = `TRANSMISSION 0${activeMission + 1} / 0${missions.length}`;
    elements.transmissionTitle.textContent = mission.title;
    elements.hintCopy.textContent = mission.hint;
    elements.hintReveal.hidden = true;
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
    if (missionComplete) {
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
      completedCount = Math.max(completedCount, activeMission + 1);
      unlockedMissions = Math.max(unlockedMissions, Math.min(activeMission + 1, missions.length - 1));
      renderBoard(trace);
      updateReadout(trace);
      updateMissionList();
      elements.completePanel.hidden = false;
      if (activeMission === missions.length - 1) {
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
    turns = 0;
    missionComplete = false;
    mirrors = missions[index].mirrors.map((mirror) => ({ ...mirror, orientation: mirror.initial }));
    elements.turnCount.textContent = "0";
    elements.completePanel.hidden = true;
    updateMissionCopy();
    updateMissionList();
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

  loadMission(0);
}());
