(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  // UI elements
  const hud = document.getElementById("hud");
  const hudScore = document.getElementById("hud-score");
  const hudCombo = document.getElementById("hud-combo");
  const hudShift = document.getElementById("hud-shift");
  const hudChargeText = document.getElementById("hud-charge-text");
  const hudChargeFill = document.getElementById("hud-charge-fill");
  const hudTime = document.getElementById("hud-time");
  const hudSpool = document.getElementById("hud-spool");
  const hudLives = document.getElementById("hud-lives");
  const btnMute = document.getElementById("btn-mute");

  const overlayStart = document.getElementById("overlay-start");
  const overlayLevelComplete = document.getElementById("overlay-level-complete");
  const overlayVictory = document.getElementById("overlay-victory");
  const overlayGameOver = document.getElementById("overlay-gameover");
  const btnStart = document.getElementById("btn-start");
  const btnContinue = document.getElementById("btn-continue");
  const btnVictoryRestart = document.getElementById("btn-victory-restart");
  const btnRestart = document.getElementById("btn-restart");
  const vicScore = document.getElementById("vic-score");
  const vicBest = document.getElementById("vic-best");
  const vicPhases = document.getElementById("vic-phases");
  const vicSeams = document.getElementById("vic-seams");
  const lcScore = document.getElementById("lc-score");
  const lcBest = document.getElementById("lc-best");
  const lcSeams = document.getElementById("lc-seams");
  const lcCores = document.getElementById("lc-cores");
  const startBest = document.getElementById("start-best");
  const goScore = document.getElementById("go-score");
  const goBest = document.getElementById("go-best");
  const goShift = document.getElementById("go-shift");
  const goCores = document.getElementById("go-cores");
  const goTitle = document.getElementById("go-title");
  const shiftBanner = document.getElementById("shift-banner");

  // Persistent best score
  const BEST_KEY = "crucible_bobbin_best_v1";
  let bestScore = parseInt(localStorage.getItem(BEST_KEY) || "0", 10) || 0;
  startBest.textContent = bestScore;

  // Audio synthesizer (Web Audio API)
  let audioCtx = null;
  let muted = false;

  function ensureAudio() {
    if (muted) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone(freq, endFreq, duration, type = "sine", vol = 0.08) {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  function playLatch() {
    playTone(320, 680, 0.11, "triangle", 0.11);
    playTone(180, 120, 0.08, "square", 0.04);
  }

  function playPour(combo) {
    const boost = Math.min(combo, 6) * 45;
    playTone(260 + boost, 520 + boost, 0.18, "sawtooth", 0.07);
    playTone(520 + boost, 780 + boost, 0.22, "triangle", 0.08);
  }

  function playExplosion() {
    playTone(140, 36, 0.35, "sawtooth", 0.16);
    playTone(95, 28, 0.42, "square", 0.1);
  }

  function playShiftUp() {
    playTone(330, 330, 0.12, "triangle", 0.1);
    setTimeout(() => playTone(440, 440, 0.12, "triangle", 0.1), 90);
    setTimeout(() => playTone(660, 660, 0.28, "triangle", 0.12), 180);
  }

  btnMute.addEventListener("click", () => {
    muted = !muted;
    btnMute.textContent = muted ? "🔇" : "🔊";
  });

  // Viewport sizing
  let W = 1280;
  let H = 720;
  let dpr = 1;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resize);
  resize();

  // Game state
  let mode = "title"; // "title" | "playing" | "gameover"
  let score = 0;
  let combo = 1;
  let shift = 1;
  let charge = 0;
  let chargeGoal = 100;
  let timeLeft = 120;
  let lives = 5;
  let coresDelivered = 0;
  let seamsCompleted = 0;
  let level2Seams = 0;
  let level1Done = false;
  let finalChallengeDone = false;
  let currentLevel = 1;
  const MAX_LEVEL = 5;
  const LEVEL_THEMES = [
    { name: "AMBER FOUNDRY",       bg: ["#140b08", "#26120a", "#4a1b0c", "#7d2608"] },
    { name: "INFERNO FOUNDRY",     bg: ["#12060c", "#380d14", "#6e1912", "#a8240b"] },
    { name: "COBALT FORGE",        bg: ["#050b16", "#0b2242", "#0f3f6e", "#146b9e"] },
    { name: "EMERALD SMELTER",     bg: ["#05140c", "#0c3320", "#135935", "#1c8a4b"] },
    { name: "ROYAL GOLD CRUCIBLE", bg: ["#14081c", "#2f1142", "#5e1e6b", "#b87a14"] },
  ];
  const spoolMax = 15;
  let spoolThread = spoolMax;

  const FUNNY_QUIPS = ["YUM! +", "SHINY! +", "CHA-CHING! +", "OOOH! +", "CRISPY! +", "BOSS MOVE! +"];
  function funnyQuip(points) {
    return FUNNY_QUIPS[Math.floor(Math.random() * FUNNY_QUIPS.length)] + points;
  }
  let shakeTime = 0;
  let shakeMag = 0;
  let hitStop = 0;
  let worldTime = 0;
  let spawnTimer = 0;

  // Input state
  const keys = { left: false, right: false, up: false, drop: false };
  let pointerActive = false;
  let pointerX = W * 0.5;
  let pointerDown = false;

  // Controllable Foundry Worker (Player)
  const player = {
    x: W * 0.5,
    y: 0,
    vx: 0,
    vy: 0,
    w: 28,
    h: 44,
    facing: 1,
    grounded: true,
    anim: 0,
  };

  function catwalkY() {
    return lavaY() - 14;
  }

  // Trolley & Bobbin
  const trolley = {
    x: W * 0.5,
    vx: 0,
    cableLen: 48,
    minLen: 48,
    bobbinRadius: 20,
    angle: 0,
    angVel: 0,
    carried: null,
    flash: 0,
  };

  // Entities
  let items = [];
  let particles = [];
  let embers = [];
  let popups = [];
  let slagCrusts = [];
  let crustTimer = 2.5;

  // Central Molten-Slag Bobbin Mechanism
  const slagCore = {
    gearAngle: 0,
    coilPhase: 0,
    dripTimer: 0.8,
    hitCooldown: 0,
    flash: 0,
    woundThreads: [], // colours wound around the central bobbin
  };

  // Two auxiliary bobbin mechanisms requiring separate thread connections
  let auxBobbins = [];
  function initAuxBobbins() {
    auxBobbins = [
      { id: "left",  label: "L-BOBBIN", offsetX: -320, color: "#38d9a9", connected: false, linkFrom: null },
      { id: "right", label: "R-BOBBIN", offsetX:  320, color: "#68d8ff", connected: false, linkFrom: null },
    ];
  }

  function getAuxBobbinPos(ab) {
    const sc = slagCorePos();
    const clampedOffset = Math.max(-W * 0.38, Math.min(W * 0.38, ab.offsetX));
    return { x: sc.x + clampedOffset, y: sc.y, r: 30 };
  }

  function findAuxBobbinAt(mx, my) {
    for (const ab of auxBobbins) {
      const pos = getAuxBobbinPos(ab);
      const dx = mx - pos.x;
      const dy = my - pos.y;
      if (dx * dx + dy * dy <= (pos.r + 10) * (pos.r + 10)) return ab;
    }
    return null;
  }

  // Multiple mirror panels & 4 independent 45-degree rotary switches
  let mirrorAnglesDeg = [0, 0, 0, 0]; // [TL, BL, TR, BR] in degrees (multiples of 45)
  let mirrorDisplayAngles = [0, 0, 0, 0]; // smoothed angles in radians
  let switchFlashes = [0, 0, 0, 0];

  function mirrorSwitchPositions() {
    const sc = slagCorePos();
    return [
      { id: 0, label: "SW-1", key: "1", x: sc.x - 275, y: sc.y - 42, r: 17, group: [0] },
      { id: 1, label: "SW-2", key: "2", x: sc.x - 275, y: sc.y + 34, r: 17, group: [1] },
      { id: 2, label: "SW-3", key: "3", x: sc.x + 275, y: sc.y - 42, r: 17, group: [2] },
      { id: 3, label: "SW-4", key: "4", x: sc.x + 275, y: sc.y + 34, r: 17, group: [3] },
    ];
  }

  function toggleMirrorSwitch(swIdx) {
    const switches = mirrorSwitchPositions();
    const sw = switches[swIdx];
    if (!sw) return;
    for (const mIdx of sw.group) {
      mirrorAnglesDeg[mIdx] = (mirrorAnglesDeg[mIdx] + 45) % 360;
    }
    switchFlashes[swIdx] = 0.35;
    addParticles(sw.x, sw.y, "#7fe9ff", 14, 160, 0.4);
    addPopup(sw.x, sw.y - 24, `${sw.label}: ${mirrorAnglesDeg[sw.group[0]]}°`, "#7fe9ff");
    playTone(320 + swIdx * 55, 460 + swIdx * 65, 0.09, "square", 0.06);
    checkFinalChallengeComplete();
  }

  // Interactive Thread Anchor Points around the central bobbin (mouse connect)
  let threadPoints = [];
  let threadLinks = []; // { a, b, color }
  let selectedPoint = null;
  let pointerY = H * 0.5;

  // Target Seam Patterns (pairs of thread point IDs to connect)
  const SEAM_PATTERNS = [
    { name: "CROSS",       edges: [[0, 3], [1, 4], [2, 5]] },
    { name: "TRIANGLE",    edges: [[0, 2], [2, 4], [4, 0]] },
    { name: "HOURGLASS",   edges: [[0, 3], [1, 2], [4, 5]] },
    { name: "HEX LOCK",    edges: [[0, 1], [2, 3], [4, 5]] },
    { name: "STAR WEAVE",  edges: [[0, 2], [2, 4], [4, 0], [1, 3], [3, 5], [5, 1]] },
    { name: "DIAMOND WEB", edges: [[0, 1], [1, 3], [3, 4], [4, 0], [2, 5]] },
    { name: "IRON KNOT",   edges: [[0, 3], [1, 4], [2, 5], [0, 2], [2, 4], [4, 0]] },
    { name: "HEXAGRAM",    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0]] },
  ];
  let patternIndex = 0;
  let patternTimeLeft = 25;

  function getPatternTimeLimit(pat) {
    const complex = pat.edges.length >= 5;
    if (currentLevel >= 2) return complex ? 65 : 55;
    return complex ? 75 : 60;
  }

  function currentPattern() {
    return SEAM_PATTERNS[patternIndex % SEAM_PATTERNS.length];
  }

  function hasLink(a, b) {
    return threadLinks.some(
      (l) => (l.a === a && l.b === b) || (l.a === b && l.b === a)
    );
  }

  function getPatternProgress() {
    const pat = currentPattern();
    let done = 0;
    for (const [a, b] of pat.edges) {
      if (hasLink(a, b)) done += 1;
    }
    return { done, total: pat.edges.length, name: pat.name };
  }

  function checkPatternComplete() {
    const prog = getPatternProgress();
    if (prog.done < prog.total) return;

    const sc = slagCorePos();
    const bonus = 500 * combo;
    score += bonus;
    charge += 35;
    coresDelivered += 1;
    seamsCompleted += 1;
    if (currentLevel >= 2) level2Seams += 1;
    combo = Math.min(8, combo + 1);
    slagCore.flash = 0.7;
    triggerShake(7, 0.28);
    playShiftUp();
    addParticles(sc.x, sc.y, "#ffd166", 32, 260, 0.7);
    addPopup(sc.x, sc.y - sc.r - 22, `FANCY SEAM! +${bonus}`, "#ffd166");

    // Advance to next seam pattern
    patternIndex = (patternIndex + 1) % SEAM_PATTERNS.length;
    patternTimeLeft = getPatternTimeLimit(currentPattern());
    spoolThread = Math.min(spoolMax, spoolThread + 2);
    threadLinks = [];
    selectedPoint = null;
    updateHUD();
    checkLevel1Complete();
    checkFinalChallengeComplete();
  }

  function getFinalChallengeStatus() {
    const bobbinsDone = auxBobbins.length > 0 && auxBobbins.every((ab) => ab.connected);
    const mirrorsDone = mirrorAnglesDeg.every((a) => a % 90 === 45);
    const seamDone = level2Seams >= 1;
    return { bobbinsDone, mirrorsDone, seamDone };
  }

  function checkFinalChallengeComplete() {
    if (finalChallengeDone || currentLevel < MAX_LEVEL || mode !== "playing") return;
    const st = getFinalChallengeStatus();
    if (st.bobbinsDone && st.mirrorsDone && st.seamDone) {
      finalChallengeDone = true;
      mode = "victory";
      if (score > bestScore) {
        bestScore = score;
        localStorage.setItem(BEST_KEY, String(bestScore));
      }
      if (vicScore) vicScore.textContent = score.toLocaleString();
      if (vicBest) vicBest.textContent = bestScore.toLocaleString();
      if (vicPhases) vicPhases.textContent = `${MAX_LEVEL} / ${MAX_LEVEL}`;
      if (vicSeams) vicSeams.textContent = seamsCompleted;
      startBest.textContent = bestScore.toLocaleString();
      hud.classList.add("hidden");
      overlayLevelComplete.classList.add("hidden");
      if (overlayVictory) overlayVictory.classList.remove("hidden");
      playShiftUp();
    }
  }

  function checkLevel1Complete() {
    if (level1Done || currentLevel >= MAX_LEVEL || mode !== "playing") return;
    const ready = currentLevel === 1
      ? (seamsCompleted >= 1 || coresDelivered >= 2)
      : (level2Seams >= 1 || (auxBobbins.length > 0 && auxBobbins.every((ab) => ab.connected)));
    if (ready) {
      level1Done = true;
      mode = "levelcomplete";
      if (score > bestScore) {
        bestScore = score;
        localStorage.setItem(BEST_KEY, String(bestScore));
      }
      const nextLv = currentLevel + 1;
      const badge = overlayLevelComplete.querySelector(".badge");
      const title = overlayLevelComplete.querySelector("h2");
      const sub = overlayLevelComplete.querySelector(".subtitle");
      if (badge) badge.textContent = `LEVEL ${currentLevel} COMPLETE`;
      if (title) title.textContent = `${LEVEL_THEMES[currentLevel - 1].name} CLEARED!`;
      if (sub) sub.textContent = `Nice work, boss! Next up: Level ${nextLv} — ${LEVEL_THEMES[nextLv - 1].name}.`;
      lcScore.textContent = score.toLocaleString();
      lcBest.textContent = bestScore.toLocaleString();
      lcSeams.textContent = seamsCompleted;
      lcCores.textContent = coresDelivered;
      startBest.textContent = bestScore.toLocaleString();
      if (btnContinue) btnContinue.textContent = `ENTER LEVEL ${nextLv}`;
      hud.classList.add("hidden");
      overlayLevelComplete.classList.remove("hidden");
      playShiftUp();
    }
  }

  function initThreadPoints() {
    threadPoints = [];
    threadLinks = [];
    selectedPoint = null;
    const colors = [
      THREAD_COLORS[0].color,
      THREAD_COLORS[1].color,
      THREAD_COLORS[2].color,
      THREAD_COLORS[0].color,
      THREAD_COLORS[1].color,
      THREAD_COLORS[2].color,
    ];
    for (let i = 0; i < 6; i++) {
      threadPoints.push({
        id: i,
        angle: (i / 6) * Math.PI * 2 - Math.PI * 0.5,
        dist: 112,
        color: colors[i],
      });
    }
  }

  function getThreadPointPos(pt) {
    const sc = slagCorePos();
    return {
      x: sc.x + Math.cos(pt.angle) * pt.dist,
      y: sc.y + Math.sin(pt.angle) * pt.dist,
    };
  }

  function findThreadPointAt(mx, my) {
    for (const pt of threadPoints) {
      const pos = getThreadPointPos(pt);
      const dx = mx - pos.x;
      const dy = my - pos.y;
      if (dx * dx + dy * dy <= 22 * 22) return pt;
    }
    return null;
  }

  function slagCorePos() {
    return { x: W * 0.5, y: H * 0.42, r: 44 };
  }

  // Foundry layout helpers
  function railY() { return Math.max(88, H * 0.14); }
  function pitTopY() { return H * 0.56; }
  function lavaY() { return H - Math.max(54, H * 0.085); }

  // Coloured thread types
  const THREAD_COLORS = [
    { name: "CRIMSON", color: "#ff5e7e", glow: "#ff2a5f" },
    { name: "EMERALD", color: "#38d9a9", glow: "#12b886" },
    { name: "COBALT",  color: "#68d8ff", glow: "#0099ff" },
    { name: "VIOLET",  color: "#c77dff", glow: "#9d4edd" },
    { name: "GOLD",    color: "#ffe066", glow: "#ffae00" },
  ];

  // Item types
  const ORE_TYPES = [
    { kind: "iron",   color: "#d4dde6", glow: "#9fb1c4", points: 100, charge: 16, radius: 20, weight: 0.45 },
    { kind: "copper", color: "#ff9b42", glow: "#ff6b1a", points: 200, charge: 24, radius: 19, weight: 0.30 },
    { kind: "gold",   color: "#ffe073", glow: "#ffae00", points: 350, charge: 34, radius: 17, weight: 0.16 },
    { kind: "cobalt", color: "#68d8ff", glow: "#0099ff", points: 500, charge: 42, radius: 16, weight: 0.09 },
  ];

  function pickOreType() {
    let r = Math.random();
    let acc = 0;
    for (const t of ORE_TYPES) {
      acc += t.weight;
      if (r <= acc) return t;
    }
    return ORE_TYPES[0];
  }

  function initEmbers() {
    embers = [];
    for (let i = 0; i < 55; i++) {
      embers.push({
        x: Math.random() * W,
        y: Math.random() * H,
        r: 1 + Math.random() * 2.4,
        vy: 18 + Math.random() * 44,
        vx: (Math.random() - 0.5) * 18,
        alpha: 0.25 + Math.random() * 0.65,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }
  initEmbers();
  initThreadPoints();
  initAuxBobbins();

  function spawnItem() {
    const laneCount = 3;
    const lane = Math.floor(Math.random() * laneCount);
    const laneSpacing = Math.max(58, (lavaY() - pitTopY() - 56) / laneCount);
    const y = pitTopY() + 26 + lane * laneSpacing;
    const fromLeft = Math.random() < 0.5;
    const speedBase = 85 + shift * 22 + (currentLevel >= 2 ? 45 : 0) + Math.random() * 65;
    const vx = fromLeft ? speedBase : -speedBase;
    const x = fromLeft ? -40 : W + 40;

    const slagChance = Math.min(0.16, 0.08 + shift * 0.015 + (currentLevel >= 2 ? 0.04 : 0));
    const threadChance = 0.32;
    const roll = Math.random();
    if (roll < slagChance) {
      items.push({
        kind: "slag",
        color: "#2b1c1a",
        glow: "#ff3b30",
        points: 0,
        charge: 0,
        radius: 21,
        x,
        y,
        vx,
        lane,
        wobble: Math.random() * Math.PI * 2,
      });
    } else if (roll < slagChance + threadChance) {
      const th = THREAD_COLORS[Math.floor(Math.random() * THREAD_COLORS.length)];
      items.push({
        kind: "thread",
        name: th.name,
        color: th.color,
        glow: th.glow,
        points: 150,
        charge: 18,
        radius: 17,
        x,
        y,
        vx,
        lane,
        wobble: Math.random() * Math.PI * 2,
      });
    } else {
      const ore = pickOreType();
      items.push({
        kind: ore.kind,
        color: ore.color,
        glow: ore.glow,
        points: ore.points,
        charge: ore.charge,
        radius: ore.radius,
        x,
        y,
        vx,
        lane,
        wobble: Math.random() * Math.PI * 2,
      });
    }
  }

  function addParticles(x, y, color, count, speed = 180, life = 0.55) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.9) * speed;
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        r: 2 + Math.random() * 3.5,
        color,
        life,
        maxLife: life,
      });
    }
  }

  function addPopup(x, y, text, color = "#ffd166") {
    popups.push({ x, y, text, color, life: 0.9, maxLife: 0.9 });
  }

  function triggerShake(mag, dur = 0.22) {
    shakeMag = Math.max(shakeMag, mag);
    shakeTime = Math.max(shakeTime, dur);
  }

  function showShiftBanner(text) {
    shiftBanner.textContent = text;
    shiftBanner.classList.remove("hidden");
    // Restart animation
    shiftBanner.style.animation = "none";
    void shiftBanner.offsetWidth;
    shiftBanner.style.animation = "";
    setTimeout(() => {
      shiftBanner.classList.add("hidden");
    }, 1650);
  }

  function updateHUD() {
    hudScore.textContent = score.toLocaleString();
    hudCombo.textContent = `x${combo}`;
    hudShift.textContent = shift;
    const pct = Math.min(100, Math.round((charge / chargeGoal) * 100));
    hudChargeText.textContent = `${pct}%`;
    hudChargeFill.style.width = `${pct}%`;
    hudTime.textContent = Math.max(0, Math.ceil(timeLeft));
    if (hudSpool) {
      hudSpool.textContent = `${spoolThread}/${spoolMax}`;
      hudSpool.style.color = spoolThread === 0 ? "#ff5e57" : spoolThread <= 2 ? "#ff9c2a" : "#ffd166";
    }
    hudLives.textContent = "♥".repeat(Math.max(0, lives)) + "♡".repeat(Math.max(0, 5 - lives));
  }

  function startGame() {
    ensureAudio();
    mode = "playing";
    score = 0;
    combo = 1;
    shift = 1;
    charge = 0;
    chargeGoal = 100;
    timeLeft = 120;
    lives = 5;
    coresDelivered = 0;
    seamsCompleted = 0;
    level2Seams = 0;
    level1Done = false;
    finalChallengeDone = false;
    currentLevel = 1;
    spoolThread = spoolMax;
    spawnTimer = 0.3;
    items = [];
    particles = [];
    popups = [];
    slagCrusts = [];
    crustTimer = 2.2;
    trolley.x = W * 0.5;
    trolley.vx = 0;
    trolley.cableLen = trolley.minLen;
    trolley.angle = 0;
    trolley.angVel = 0;
    trolley.carried = null;
    trolley.flash = 0;
    slagCore.woundThreads = [];
    patternIndex = 0;
    patternTimeLeft = getPatternTimeLimit(currentPattern());
    initThreadPoints();
    initAuxBobbins();

    player.x = W * 0.5;
    player.y = catwalkY();
    player.vx = 0;
    player.vy = 0;
    player.facing = 1;
    player.grounded = true;
    player.anim = 0;
    player.invuln = 0;

    // Seed a couple of initial cores
    for (let i = 0; i < 4; i++) {
      spawnItem();
      const it = items[items.length - 1];
      it.x = W * (0.2 + Math.random() * 0.6);
    }

    overlayStart.classList.add("hidden");
    overlayLevelComplete.classList.add("hidden");
    if (overlayVictory) overlayVictory.classList.add("hidden");
    overlayGameOver.classList.add("hidden");
    hud.classList.remove("hidden");
    updateHUD();
  }

  if (btnVictoryRestart) {
    btnVictoryRestart.addEventListener("click", startGame);
  }

  if (btnContinue) {
    btnContinue.addEventListener("click", () => {
      if (finalChallengeDone) {
        startGame();
        return;
      }
      currentLevel = Math.min(MAX_LEVEL, currentLevel + 1);
      level1Done = false;
      level2Seams = 0;
      mode = "playing";
      shift = Math.max(currentLevel, shift);
      timeLeft = 120;
      crustTimer = 2.6;
      slagCrusts = [];
      items = [];
      initAuxBobbins();
      patternTimeLeft = getPatternTimeLimit(currentPattern());
      overlayLevelComplete.classList.add("hidden");
      hud.classList.remove("hidden");
      updateHUD();
      showShiftBanner(`LEVEL ${currentLevel} — ${LEVEL_THEMES[currentLevel - 1].name}`);
      triggerShake(8, 0.35);
      playShiftUp();
    });
  }

  function endGame(reason) {
    mode = "gameover";
    if (score > bestScore) {
      bestScore = score;
      localStorage.setItem(BEST_KEY, String(bestScore));
    }
    goTitle.textContent = reason === "hull" ? "BOBBIN SHATTERED" : "CRUCIBLE COOLED";
    goScore.textContent = score.toLocaleString();
    goBest.textContent = bestScore.toLocaleString();
    goShift.textContent = shift;
    goCores.textContent = coresDelivered;
    startBest.textContent = bestScore.toLocaleString();
    hud.classList.add("hidden");
    overlayGameOver.classList.remove("hidden");
  }

  btnStart.addEventListener("click", startGame);
  btnRestart.addEventListener("click", startGame);

  // Keyboard listeners
  window.addEventListener("keydown", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") keys.left = true;
    if (e.code === "ArrowRight" || e.code === "KeyD") keys.right = true;
    if (e.code === "ArrowUp" || e.code === "KeyW") {
      if (mode === "playing") e.preventDefault();
      keys.up = true;
    }
    if (e.code === "Space" || e.code === "ArrowDown" || e.code === "KeyS") {
      if (mode === "playing") e.preventDefault();
      keys.drop = true;
    }
    if ((mode === "gameover" || mode === "victory") && (e.code === "KeyR" || e.code === "Space")) {
      e.preventDefault();
      startGame();
    }
    if (mode === "playing" && (e.code === "Digit1" || e.code === "KeyQ")) toggleMirrorSwitch(0);
    if (mode === "playing" && e.code === "Digit2") toggleMirrorSwitch(1);
    if (mode === "playing" && (e.code === "Digit3" || e.code === "KeyE")) toggleMirrorSwitch(2);
    if (mode === "playing" && e.code === "Digit4") toggleMirrorSwitch(3);
    if (mode === "title" && (e.code === "Space" || e.code === "Enter")) {
      e.preventDefault();
      startGame();
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "ArrowLeft" || e.code === "KeyA") keys.left = false;
    if (e.code === "ArrowRight" || e.code === "KeyD") keys.right = false;
    if (e.code === "ArrowUp" || e.code === "KeyW") keys.up = false;
    if (e.code === "Space" || e.code === "ArrowDown" || e.code === "KeyS") keys.drop = false;
  });

  // Pointer / touch listeners
  canvas.addEventListener("pointermove", (e) => {
    pointerActive = true;
    pointerX = e.clientX;
    pointerY = e.clientY;
  });
  canvas.addEventListener("pointerdown", (e) => {
    pointerActive = true;
    pointerX = e.clientX;
    pointerY = e.clientY;

    if (mode === "playing") {
      const switches = mirrorSwitchPositions();
      for (const sw of switches) {
        const swDx = e.clientX - sw.x;
        const swDy = e.clientY - sw.y;
        if (swDx * swDx + swDy * swDy <= (sw.r + 8) * (sw.r + 8)) {
          toggleMirrorSwitch(sw.id);
          return;
        }
      }

      // Check clicking an auxiliary bobbin to connect a separate thread from selectedPoint
      const hitAux = findAuxBobbinAt(e.clientX, e.clientY);
      if (hitAux && selectedPoint) {
        if (!hitAux.connected) {
          if (spoolThread <= 0) {
            const ap = getAuxBobbinPos(hitAux);
            addPopup(ap.x, ap.y - 36, "SPOOL EMPTY!", "#ff5e57");
            playTone(150, 90, 0.14, "square", 0.08);
            selectedPoint = null;
            return;
          }
          spoolThread = Math.max(0, spoolThread - 1);
          hitAux.connected = true;
          hitAux.linkFrom = selectedPoint.id;
          const bonus = 300 * combo;
          score += bonus;
          charge += 20;
          combo = Math.min(8, combo + 1);
          const ap = getAuxBobbinPos(hitAux);
          addParticles(ap.x, ap.y, hitAux.color, 22, 220, 0.55);
          addPopup(ap.x, ap.y - 38, `${hitAux.label} LINKED +${bonus}`, hitAux.color);
          playPour(combo);
          updateHUD();
          checkFinalChallengeComplete();
        }
        selectedPoint = null;
        return;
      }

      const hitPt = findThreadPointAt(e.clientX, e.clientY);
      if (hitPt) {
        if (!selectedPoint) {
          selectedPoint = hitPt;
          playTone(420, 560, 0.08, "triangle", 0.07);
        } else if (selectedPoint.id !== hitPt.id) {
          const exists = threadLinks.some(
            (l) => (l.a === selectedPoint.id && l.b === hitPt.id) || (l.a === hitPt.id && l.b === selectedPoint.id)
          );
          if (!exists) {
            if (spoolThread <= 0) {
              const pA = getThreadPointPos(hitPt);
              addPopup(pA.x, pA.y - 16, "SPOOL EMPTY!", "#ff5e57");
              playTone(150, 90, 0.14, "square", 0.08);
              selectedPoint = null;
              return;
            }
            spoolThread = Math.max(0, spoolThread - 1);
            threadLinks.push({ a: selectedPoint.id, b: hitPt.id, color: selectedPoint.color });
            const matched = selectedPoint.color === hitPt.color;
            const bonus = (matched ? 250 : 75) * combo;
            score += bonus;
            if (matched) {
              charge += 16;
              slagCore.woundThreads.push(selectedPoint.color);
              if (slagCore.woundThreads.length > 7) slagCore.woundThreads.shift();
              combo = Math.min(8, combo + 1);
            }
            const pA = getThreadPointPos(hitPt);
            addParticles(pA.x, pA.y, selectedPoint.color, matched ? 20 : 10, 180, 0.45);
            addPopup(pA.x, pA.y - 16, matched ? `THREAD MATCH +${bonus}` : `LINKED +${bonus}`, selectedPoint.color);
            playPour(matched ? combo : 1);
            updateHUD();
            checkPatternComplete();
          }
          selectedPoint = null;
        } else {
          selectedPoint = null;
        }
        return;
      } else {
        selectedPoint = null;
      }
    }

    pointerDown = true;
  });
  window.addEventListener("pointerup", () => { pointerDown = false; });
  window.addEventListener("pointercancel", () => { pointerDown = false; });

  // Bobbin world position
  function getBobbinPos() {
    const rY = railY() + 18;
    const x = trolley.x + Math.sin(trolley.angle) * trolley.cableLen;
    const y = rY + Math.cos(trolley.angle) * trolley.cableLen;
    return { x, y };
  }

  // Update loop
  function update(dt) {
    worldTime += dt;

    // Ambient embers always rise
    for (const em of embers) {
      em.y -= em.vy * dt;
      em.x += (em.vx + Math.sin(worldTime * 1.4 + em.phase) * 14) * dt;
      if (em.y < -10) {
        em.y = lavaY() + Math.random() * 25;
        em.x = Math.random() * W;
      }
      if (em.x < -10) em.x = W + 10;
      if (em.x > W + 10) em.x = -10;
    }

    // Central molten-slag bobbin mechanism animation
    slagCore.gearAngle += dt * 0.7;
    slagCore.coilPhase += dt * 3.4;
    // Smooth rotation for all 4 mirror panels toward their target 45-degree step
    for (let i = 0; i < 4; i++) {
      const targetRad = (mirrorAnglesDeg[i] * Math.PI) / 180;
      let diff = targetRad - mirrorDisplayAngles[i];
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      mirrorDisplayAngles[i] += diff * Math.min(1, dt * 12);
    }
    for (let i = 0; i < 4; i++) {
      if (switchFlashes[i] > 0) switchFlashes[i] = Math.max(0, switchFlashes[i] - dt);
    }
    if (slagCore.hitCooldown > 0) slagCore.hitCooldown = Math.max(0, slagCore.hitCooldown - dt);
    if (slagCore.flash > 0) slagCore.flash = Math.max(0, slagCore.flash - dt);
    slagCore.dripTimer -= dt;
    if (slagCore.dripTimer <= 0) {
      slagCore.dripTimer = 0.55 + Math.random() * 0.7;
      const sc = slagCorePos();
      particles.push({
        x: sc.x + (Math.random() - 0.5) * 34,
        y: sc.y + sc.r * 0.65,
        vx: (Math.random() - 0.5) * 18,
        vy: 30 + Math.random() * 40,
        r: 2.5 + Math.random() * 2.5,
        color: Math.random() < 0.5 ? "#ff9c2a" : "#ffe066",
        life: 0.7,
        maxLife: 0.7,
      });
    }

    if (hitStop > 0) {
      hitStop -= dt;
      return;
    }

    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      if (shakeTime === 0) shakeMag = 0;
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vy += 420 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    // Popups
    for (let i = popups.length - 1; i >= 0; i--) {
      const p = popups[i];
      p.life -= dt;
      if (p.life <= 0) { popups.splice(i, 1); continue; }
      p.y -= 55 * dt;
    }

    if (mode !== "playing") {
      // Gentle idle sway on title screen
      trolley.x = W * 0.5 + Math.sin(worldTime * 0.45) * (W * 0.18);
      trolley.cableLen = 90 + Math.sin(worldTime * 0.8) * 32;
      trolley.angle = Math.sin(worldTime * 1.1) * 0.08;
      player.x = trolley.x;
      player.y = catwalkY();
      player.facing = Math.cos(worldTime * 0.45) >= 0 ? 1 : -1;
      player.anim += dt * 4;
      return;
    }

    // Timer
    timeLeft -= dt;
    if (timeLeft <= 0) {
      timeLeft = 0;
      updateHUD();
      endGame("time");
      return;
    }

    // Seam pattern countdown timer
    patternTimeLeft -= dt;
    if (patternTimeLeft <= 0) {
      const sc = slagCorePos();
      threadLinks = [];
      selectedPoint = null;
      combo = 1;
      lives -= 1;
      triggerShake(9, 0.3);
      playExplosion();
      addPopup(sc.x, sc.y - 160, "SEAM TIMEOUT!", "#ff5e57");
      patternTimeLeft = getPatternTimeLimit(currentPattern());
      updateHUD();
      if (lives <= 0) {
        endGame("hull");
        return;
      }
    }

    // Player horizontal movement along foundry catwalk
    const margin = 44;
    const playerMaxSpeed = 420;
    let moveDir = 0;
    if (keys.left) moveDir -= 1;
    if (keys.right) moveDir += 1;

    if (moveDir !== 0) {
      pointerActive = false;
      player.vx += moveDir * 2400 * dt;
      player.facing = moveDir;
    } else if (pointerActive) {
      const dx = pointerX - player.x;
      player.vx += Math.max(-2400, Math.min(2400, dx * 12)) * dt;
      if (Math.abs(dx) > 6) player.facing = dx >= 0 ? 1 : -1;
    }
    player.vx *= Math.pow(0.002, dt);
    player.vx = Math.max(-playerMaxSpeed, Math.min(playerMaxSpeed, player.vx));
    player.x += player.vx * dt;
    if (player.x < margin) { player.x = margin; player.vx = 0; }
    if (player.x > W - margin) { player.x = W - margin; player.vx = 0; }

    // Player jump & gravity
    const floorY = catwalkY();
    if (keys.up && player.grounded) {
      player.vy = -560;
      player.grounded = false;
      addParticles(player.x, floorY, "#ffae42", 8, 120, 0.35);
      addPopup(player.x, player.y - 54, "BOING!", "#ffe066");
      playTone(210, 440, 0.12, "triangle", 0.06);
    }
    player.vy += 1350 * dt;
    player.y += player.vy * dt;
    if (player.y >= floorY) {
      player.y = floorY;
      player.vy = 0;
      player.grounded = true;
    }
    player.anim += dt * (Math.abs(player.vx) > 20 ? Math.abs(player.vx) * 0.032 : 2.2);
    if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - dt);

    // Cooling slag crust obstacles along the catwalk
    crustTimer -= dt;
    if (crustTimer <= 0) {
      const fromLeft = Math.random() < 0.5;
      const spd = 65 + shift * 10 + (currentLevel >= 2 ? 25 : 0) + Math.random() * 35;
      slagCrusts.push({
        x: fromLeft ? -48 : W + 48,
        y: floorY,
        w: 36 + Math.random() * 14,
        h: 20 + Math.random() * 6,
        vx: fromLeft ? spd : -spd,
        cool: 0, // 0 = hot, 1 = cooled dark crust
        bouncer: Math.random() < (currentLevel >= 2 ? 0.35 : 0.2),
        phase: Math.random() * Math.PI * 2,
      });
      const baseCrust = currentLevel >= 2 ? 3.2 : 4.2;
      crustTimer = baseCrust + Math.random() * 1.4;
    }

    for (let i = slagCrusts.length - 1; i >= 0; i--) {
      const sc = slagCrusts[i];
      sc.x += sc.vx * dt;
      sc.cool = Math.min(1, sc.cool + dt * 0.12);
      if (sc.bouncer) {
        sc.phase += dt * 4.2;
        sc.y = floorY - Math.abs(Math.sin(sc.phase)) * 46;
      } else {
        sc.y = floorY;
      }
      if (sc.x < -90 || sc.x > W + 90) {
        slagCrusts.splice(i, 1);
        continue;
      }

      // Check collision with player
      if (player.invuln <= 0) {
        const hitX = Math.abs(player.x - sc.x) < (sc.w * 0.45 + 10);
        const hitY = player.y > sc.y - sc.h + 4;
        if (hitX && hitY) {
          lives -= 1;
          combo = 1;
          player.invuln = 1.2;
          player.vy = -340;
          player.grounded = false;
          triggerShake(10, 0.3);
          playExplosion();
          addParticles(player.x, player.y - 12, "#ff5722", 22, 240, 0.55);
          addPopup(player.x, player.y - 52, "SLAG CRUST!", "#ff5e57");
          slagCrusts.splice(i, 1);
          updateHUD();
          if (lives <= 0) {
            endGame("hull");
            return;
          }
        }
      }
    }

    // Overhead trolley smoothly tracks above the player
    const txDiff = player.x - trolley.x;
    trolley.vx = txDiff * 7.5;
    trolley.x += trolley.vx * dt;
    trolley.x = Math.max(56, Math.min(W - 56, trolley.x));

    // Pendulum physics
    const accelInfluence = -trolley.vx * 0.00055;
    trolley.angVel += (-9.5 * Math.sin(trolley.angle) + accelInfluence) * dt;
    trolley.angVel *= Math.pow(0.18, dt);
    trolley.angle += trolley.angVel * dt;
    trolley.angle = Math.max(-0.55, Math.min(0.55, trolley.angle));

    // Winch cable extend / retract
    const dropping = (keys.drop || pointerDown) && !trolley.carried;
    const maxLen = lavaY() - railY() - 32;
    if (dropping) {
      trolley.cableLen += 640 * dt;
    } else {
      const reelSpeed = trolley.carried ? 560 : 720;
      trolley.cableLen -= reelSpeed * dt;
    }
    trolley.cableLen = Math.max(trolley.minLen, Math.min(maxLen, trolley.cableLen));

    if (trolley.flash > 0) trolley.flash = Math.max(0, trolley.flash - dt);

    const bob = getBobbinPos();

    // Superheat bonus / wind thread onto the central molten-slag bobbin
    if (trolley.cableLen > trolley.minLen + 14) {
      const sc = slagCorePos();
      const sdx = bob.x - sc.x;
      const sdy = bob.y - sc.y;
      if (sdx * sdx + sdy * sdy <= (sc.r + trolley.bobbinRadius) * (sc.r + trolley.bobbinRadius)) {
        if (trolley.carried && trolley.carried.kind === "thread") {
          const th = trolley.carried;
          trolley.carried = null;
          slagCore.woundThreads.push(th.color);
          if (slagCore.woundThreads.length > 7) slagCore.woundThreads.shift();
          spoolThread = Math.min(spoolMax, spoolThread + 3);
          slagCore.flash = 0.5;
          const bonus = th.points * combo;
          score += bonus;
          charge += th.charge;
          coresDelivered += 1;
          addParticles(sc.x, sc.y, th.color, 24, 240, 0.6);
          addPopup(sc.x, sc.y - sc.r - 12, `WOUND ${th.name} +${bonus}`, th.color);
          playPour(combo);
          combo = Math.min(8, combo + 1);
          updateHUD();
        } else if (slagCore.hitCooldown <= 0) {
          slagCore.hitCooldown = 1.6;
          slagCore.flash = 0.4;
          const bonus = 50 * combo;
          score += bonus;
          addParticles(sc.x, sc.y, "#ff9c2a", 18, 210, 0.5);
          addPopup(sc.x, sc.y - sc.r - 8, `SLAG BOOST +${bonus}`, "#ffd166");
          playTone(220, 480, 0.16, "sawtooth", 0.06);
        }
      }
    }

    // Deliver carried ore when reeled back up to the crucible
    if (trolley.carried && trolley.cableLen <= trolley.minLen + 6) {
      const ore = trolley.carried;
      trolley.carried = null;
      const gained = ore.points * combo;
      score += gained;
      charge += ore.charge;
      coresDelivered += 1;
      trolley.flash = 0.25;
      addParticles(bob.x, railY() + 18, ore.glow, 20, 220, 0.55);
      addPopup(bob.x, railY() + 26, funnyQuip(gained), ore.color);
      playPour(combo);
      combo = Math.min(8, combo + 1);

      if (charge >= chargeGoal) {
        charge -= chargeGoal;
        shift += 1;
        chargeGoal = Math.round(chargeGoal * 1.18);
        timeLeft += 20;
        playShiftUp();
        triggerShake(6, 0.3);
        showShiftBanner(`SHIFT ${shift} — +20s`);
        addParticles(trolley.x, railY() + 14, "#ffd166", 34, 290, 0.75);
      }
      updateHUD();
      checkLevel1Complete();
    }

    // Spawn items
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnItem();
      const baseInterval = Math.max(0.58, 1.38 - shift * 0.11);
      spawnTimer = baseInterval + Math.random() * 0.35;
    }

    // Move items & check collisions with bobbin
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      it.x += it.vx * dt;
      it.wobble += dt * 3;
      const iy = it.y + Math.sin(it.wobble) * 5;

      if (it.x < -80 || it.x > W + 80) {
        items.splice(i, 1);
        continue;
      }

      if (!trolley.carried && trolley.cableLen > trolley.minLen + 14) {
        const dx = bob.x - it.x;
        const dy = bob.y - iy;
        const hitDist = trolley.bobbinRadius + it.radius + 4;
        if (dx * dx + dy * dy <= hitDist * hitDist) {
          if (it.kind === "slag") {
            // Hazard hit!
            items.splice(i, 1);
            lives -= 1;
            combo = 1;
            hitStop = 0.06;
            triggerShake(12, 0.35);
            playExplosion();
            addParticles(bob.x, bob.y, "#ff5722", 28, 300, 0.65);
            addParticles(bob.x, bob.y, "#ffd166", 12, 190, 0.45);
            addPopup(bob.x, bob.y - 16, "SLAG HIT!", "#ff5e57");
            trolley.cableLen = Math.max(trolley.minLen, trolley.cableLen - 90);
            updateHUD();
            if (lives <= 0) {
              endGame("hull");
              return;
            }
          } else {
            // Latch onto ore core!
            trolley.carried = it;
            items.splice(i, 1);
            hitStop = 0.03;
            playLatch();
            addParticles(bob.x, bob.y, it.glow, 12, 160, 0.4);
          }
        }
      }
    }

    updateHUD();
  }

  // Rendering
  function drawFoundryBackground() {
    const theme = LEVEL_THEMES[Math.min(LEVEL_THEMES.length - 1, currentLevel - 1)];
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, theme.bg[0]);
    bgGrad.addColorStop(0.45, theme.bg[1]);
    bgGrad.addColorStop(0.82, theme.bg[2]);
    bgGrad.addColorStop(1, theme.bg[3]);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Subtle brickwork arches
    const archCount = Math.max(3, Math.floor(W / 240));
    const archW = W / archCount;
    for (let i = 0; i < archCount; i++) {
      const cx = i * archW + archW * 0.5;
      const pulse = 0.55 + 0.15 * Math.sin(worldTime * 1.3 + i * 1.7);
      const glow = ctx.createRadialGradient(cx, H * 0.58, 10, cx, H * 0.58, archW * 0.6);
      glow.addColorStop(0, `rgba(255, 110, 30, ${0.24 * pulse})`);
      glow.addColorStop(1, "rgba(255, 70, 10, 0)");
      ctx.fillStyle = glow;
      ctx.fillRect(i * archW, H * 0.18, archW, H * 0.72);

      // Steel pillar between arches
      ctx.fillStyle = "#180f0b";
      ctx.fillRect(i * archW - 14, 0, 28, H);
      ctx.fillStyle = "#332119";
      ctx.fillRect(i * archW - 4, 0, 8, H);
    }

    // Horizontal conveyor / forge rails
    const laneSpacing = Math.max(58, (lavaY() - pitTopY() - 56) / 3);
    for (let l = 0; l < 3; l++) {
      const ry = pitTopY() + 26 + l * laneSpacing + 22;
      ctx.fillStyle = "rgba(18, 11, 8, 0.72)";
      ctx.fillRect(0, ry, W, 6);
      ctx.fillStyle = "rgba(255, 145, 60, 0.18)";
      ctx.fillRect(0, ry, W, 1.5);
    }

    // Overhead steel I-beam rail for trolley
    const rY = railY();
    ctx.fillStyle = "#1f1612";
    ctx.fillRect(0, rY - 12, W, 24);
    ctx.fillStyle = "#523a2c";
    ctx.fillRect(0, rY - 12, W, 4);
    ctx.fillStyle = "#3d2b21";
    ctx.fillRect(0, rY + 8, W, 4);

    // Steel grated catwalk bridge for the player
    const cY = catwalkY();
    ctx.fillStyle = "#261a14";
    ctx.fillRect(0, cY, W, 10);
    ctx.fillStyle = "#6e4e3a";
    ctx.fillRect(0, cY, W, 2.5);
    ctx.fillStyle = "#453024";
    for (let gx = 0; gx < W; gx += 32) {
      ctx.fillRect(gx, cY + 2, 16, 4);
    }

    // Molten lava river at bottom
    const lY = lavaY();
    const lavaGrad = ctx.createLinearGradient(0, lY - 10, 0, H);
    lavaGrad.addColorStop(0, "#ffe066");
    lavaGrad.addColorStop(0.28, "#ff6d1f");
    lavaGrad.addColorStop(1, "#a11d08");
    ctx.fillStyle = lavaGrad;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 28) {
      const wave = Math.sin(x * 0.018 + worldTime * 2.2) * 5 + Math.cos(x * 0.031 - worldTime * 1.6) * 3;
      ctx.lineTo(x, lY + wave);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();

    // Embers
    for (const em of embers) {
      ctx.globalAlpha = em.alpha;
      ctx.fillStyle = em.r > 2.4 ? "#ffe073" : "#ff8c2a";
      ctx.beginPath();
      ctx.arc(em.x, em.y, em.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawItems() {
    for (const it of items) {
      const iy = it.y + Math.sin(it.wobble) * 5;
      ctx.save();
      ctx.translate(it.x, iy);

      if (it.kind === "slag") {
        // Volatile slag barrel
        const glow = ctx.createRadialGradient(0, 0, 6, 0, 0, it.radius + 14);
        glow.addColorStop(0, "rgba(255, 59, 48, 0.55)");
        glow.addColorStop(1, "rgba(255, 59, 48, 0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, it.radius + 14, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#291b1a";
        ctx.strokeStyle = "#ff453a";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, it.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Hazard X mark
        ctx.strokeStyle = "#ff6b60";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-7, -7); ctx.lineTo(7, 7);
        ctx.moveTo(7, -7); ctx.lineTo(-7, 7);
        ctx.stroke();
      } else if (it.kind === "thread") {
        // Coloured thread spool ribbon
        const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, it.radius + 16);
        glow.addColorStop(0, it.glow);
        glow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, it.radius + 16, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = it.color;
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.arc(0, 0, it.radius - 4, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-it.radius - 6, Math.sin(it.wobble) * 5);
        ctx.quadraticCurveTo(-4, -8, it.radius + 6, -Math.sin(it.wobble) * 5);
        ctx.stroke();
      } else {
        // Glowing ore core
        const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, it.radius + 18);
        glow.addColorStop(0, it.glow);
        glow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, it.radius + 18, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = it.color;
        ctx.beginPath();
        ctx.arc(0, 0, it.radius, 0, Math.PI * 2);
        ctx.fill();

        // Specular highlight
        ctx.fillStyle = "rgba(255,255,255,0.65)";
        ctx.beginPath();
        ctx.arc(-it.radius * 0.28, -it.radius * 0.3, it.radius * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  function drawTrolleyAndBobbin() {
    const rY = railY();
    const bob = getBobbinPos();

    // Superheat bonus / wind thread onto the central molten-slag bobbin
    if (trolley.cableLen > trolley.minLen + 14) {
      const sc = slagCorePos();
      const sdx = bob.x - sc.x;
      const sdy = bob.y - sc.y;
      if (sdx * sdx + sdy * sdy <= (sc.r + trolley.bobbinRadius) * (sc.r + trolley.bobbinRadius)) {
        if (trolley.carried && trolley.carried.kind === "thread") {
          const th = trolley.carried;
          trolley.carried = null;
          slagCore.woundThreads.push(th.color);
          if (slagCore.woundThreads.length > 7) slagCore.woundThreads.shift();
          spoolThread = Math.min(spoolMax, spoolThread + 3);
          slagCore.flash = 0.5;
          const bonus = th.points * combo;
          score += bonus;
          charge += th.charge;
          coresDelivered += 1;
          addParticles(sc.x, sc.y, th.color, 24, 240, 0.6);
          addPopup(sc.x, sc.y - sc.r - 12, `WOUND ${th.name} +${bonus}`, th.color);
          playPour(combo);
          combo = Math.min(8, combo + 1);
          updateHUD();
        } else if (slagCore.hitCooldown <= 0) {
          slagCore.hitCooldown = 1.6;
          slagCore.flash = 0.4;
          const bonus = 50 * combo;
          score += bonus;
          addParticles(sc.x, sc.y, "#ff9c2a", 18, 210, 0.5);
          addPopup(sc.x, sc.y - sc.r - 8, `SLAG BOOST +${bonus}`, "#ffd166");
          playTone(220, 480, 0.16, "sawtooth", 0.06);
        }
      }
    }

    // Overhead crucible hopper mounted on the trolley
    ctx.save();
    ctx.translate(trolley.x, rY);

    // Hopper glow on delivery
    if (trolley.flash > 0) {
      ctx.fillStyle = `rgba(255, 200, 90, ${trolley.flash * 2.2})`;
      ctx.beginPath();
      ctx.arc(0, 12, 46, 0, Math.PI * 2);
      ctx.fill();
    }

    // Trolley chassis
    ctx.fillStyle = "#3c2a21";
    ctx.strokeStyle = "#8f6545";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-34, -18, 68, 36, 8);
    ctx.fill();
    ctx.stroke();

    // Glowing crucible funnel
    ctx.fillStyle = "#ff7b24";
    ctx.beginPath();
    ctx.roundRect(-20, -6, 40, 16, 4);
    ctx.fill();

    ctx.restore();

    // Cable
    ctx.strokeStyle = "#d8c3b0";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(trolley.x, rY + 18);
    ctx.lineTo(bob.x, bob.y);
    ctx.stroke();

    // Magnetic Bobbin
    ctx.save();
    ctx.translate(bob.x, bob.y);
    ctx.rotate(trolley.angle);

    // Outer spool glow
    const bGlow = ctx.createRadialGradient(0, 0, 6, 0, 0, 34);
    bGlow.addColorStop(0, "rgba(255, 160, 50, 0.55)");
    bGlow.addColorStop(1, "rgba(255, 120, 20, 0)");
    ctx.fillStyle = bGlow;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.fill();

    // Bobbin spool body
    ctx.fillStyle = "#c98b49";
    ctx.strokeStyle = "#ffe09a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-14, -16, 28, 32, 6);
    ctx.fill();
    ctx.stroke();

    // Flanges
    ctx.fillStyle = "#593e2e";
    ctx.fillRect(-19, -16, 38, 6);
    ctx.fillRect(-19, 10, 38, 6);

    // Carried ore core
    if (trolley.carried) {
      const ore = trolley.carried;
      ctx.fillStyle = ore.color;
      ctx.shadowColor = ore.glow;
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.arc(0, 24, ore.radius * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    ctx.restore();
  }

  function drawSlagBobbinMechanism() {
    const sc = slagCorePos();
    const pulse = 0.78 + 0.22 * Math.sin(slagCore.coilPhase);

    ctx.save();
    ctx.translate(sc.x, sc.y);

    // Ambient molten halo
    const halo = ctx.createRadialGradient(0, 0, 12, 0, 0, 110 + slagCore.flash * 60);
    halo.addColorStop(0, `rgba(255, 130, 30, ${0.42 * pulse + slagCore.flash * 0.4})`);
    halo.addColorStop(0.55, `rgba(255, 70, 15, ${0.14 * pulse})`);
    halo.addColorStop(1, "rgba(255, 50, 0, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 110 + slagCore.flash * 60, 0, Math.PI * 2);
    ctx.fill();

    // Vertical support chains connecting to the overhead rail
    ctx.strokeStyle = "#3a281f";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-48, -(sc.y - railY()));
    ctx.lineTo(-48, -28);
    ctx.moveTo(48, -(sc.y - railY()));
    ctx.lineTo(48, -28);
    ctx.stroke();

    // Rotating cast-iron outer gear ring
    ctx.save();
    ctx.rotate(slagCore.gearAngle);
    ctx.fillStyle = "#2b1d17";
    ctx.strokeStyle = "#6e4c36";
    ctx.lineWidth = 3;
    const teeth = 12;
    const outerR = sc.r + 12;
    const innerR = sc.r + 2;
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const a = (i / (teeth * 2)) * Math.PI * 2;
      const r = i % 2 === 0 ? outerR : innerR;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Inner glowing molten-slag bobbin spool
    ctx.fillStyle = "#1e130e";
    ctx.beginPath();
    ctx.arc(0, 0, sc.r - 2, 0, Math.PI * 2);
    ctx.fill();

    // Glowing slag coil bands + player-wound coloured threads
    ctx.lineCap = "round";
    for (let i = -3; i <= 3; i++) {
      const cy = i * 8;
      const halfW = Math.sqrt(Math.max(0, (sc.r - 10) * (sc.r - 10) - cy * cy));
      const bandIdx = i + 3;
      const woundColor = slagCore.woundThreads[bandIdx];
      if (woundColor) {
        ctx.strokeStyle = woundColor;
        ctx.shadowColor = woundColor;
        ctx.shadowBlur = 10;
        ctx.lineWidth = 6;
      } else {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = i % 2 === 0
          ? `rgba(255, 210, 90, ${0.75 + 0.25 * pulse})`
          : `rgba(255, 95, 25, ${0.85})`;
        ctx.lineWidth = 4.5;
      }
      ctx.beginPath();
      ctx.moveTo(-halfW, cy);
      ctx.lineTo(halfW, cy);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;

    // Left & right steel bobbin flanges
    ctx.fillStyle = "#4d3528";
    ctx.strokeStyle = "#9e704c";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-sc.r - 8, -28, 12, 56, 4);
    ctx.roundRect(sc.r - 4, -28, 12, 56, 4);
    ctx.fill();
    ctx.stroke();

    // Center axle bolt
    ctx.fillStyle = "#ffd166";
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#2b1d17";
    ctx.beginPath();
    ctx.arc(0, 0, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawAuxBobbins() {
    for (const ab of auxBobbins) {
      const pos = getAuxBobbinPos(ab);

      // Draw separate thread connection line if linked
      if (ab.connected && ab.linkFrom !== null && threadPoints[ab.linkFrom]) {
        const fromPos = getThreadPointPos(threadPoints[ab.linkFrom]);
        ctx.save();
        ctx.strokeStyle = ab.color;
        ctx.shadowColor = ab.color;
        ctx.shadowBlur = 12;
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(fromPos.x, fromPos.y);
        ctx.lineTo(pos.x, pos.y);
        ctx.stroke();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(pos.x, pos.y);

      // Rotating outer gear ring
      ctx.save();
      ctx.rotate(-slagCore.gearAngle * 1.15);
      ctx.fillStyle = "#261a14";
      ctx.strokeStyle = ab.connected ? ab.color : "#6e4c36";
      ctx.lineWidth = 2;
      const teeth = 8;
      ctx.beginPath();
      for (let i = 0; i < teeth * 2; i++) {
        const a = (i / (teeth * 2)) * Math.PI * 2;
        const r = i % 2 === 0 ? pos.r + 8 : pos.r;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Core spool
      ctx.fillStyle = ab.connected ? ab.color : "#3a281f";
      ctx.beginPath();
      ctx.arc(0, 0, pos.r - 8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#1c120d";
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();

      // Label
      ctx.font = "800 10px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = ab.connected ? ab.color : "#c9a98d";
      ctx.fillText(ab.connected ? `${ab.label} ✓` : ab.label, 0, pos.r + 22);

      ctx.restore();
    }
  }

  function drawMirrorsAndSwitch() {
    const sc = slagCorePos();
    const positions = [
      { x: sc.x - 215, y: sc.y - 42, angle: mirrorDisplayAngles[0] },
      { x: sc.x - 215, y: sc.y + 34, angle: mirrorDisplayAngles[1] },
      { x: sc.x + 215, y: sc.y - 42, angle: mirrorDisplayAngles[2] },
      { x: sc.x + 215, y: sc.y + 34, angle: mirrorDisplayAngles[3] },
    ];

    for (const p of positions) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);

      // Subtle reflective beam flare
      const beam = ctx.createRadialGradient(0, 0, 4, 0, 0, 38);
      beam.addColorStop(0, "rgba(127, 233, 255, 0.35)");
      beam.addColorStop(1, "rgba(127, 233, 255, 0)");
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.arc(0, 0, 38, 0, Math.PI * 2);
      ctx.fill();

      // Steel mirror housing
      ctx.fillStyle = "#2d211b";
      ctx.strokeStyle = "#8a6850";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-7, -28, 14, 56, 4);
      ctx.fill();
      ctx.stroke();

      // Polished reflective mirror surface
      ctx.fillStyle = "#9beeff";
      ctx.shadowColor = "#38cfff";
      ctx.shadowBlur = 10;
      ctx.fillRect(-2.5, -23, 5, 46);
      ctx.shadowBlur = 0;

      ctx.restore();
    }

    // Dual clickable rotary switches
    const switches = mirrorSwitchPositions();
    for (const sw of switches) {
      ctx.save();
      ctx.translate(sw.x, sw.y);

      const flash = switchFlashes[sw.id];
      if (flash > 0) {
        ctx.fillStyle = `rgba(127, 233, 255, ${flash * 1.4})`;
        ctx.beginPath();
        ctx.arc(0, 0, sw.r + 12, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = "#231914";
      ctx.strokeStyle = "#68d8ff";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, sw.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Rotate arrow glyph
      ctx.strokeStyle = "#e3faff";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 8, -Math.PI * 0.7, Math.PI * 0.8);
      ctx.stroke();

      ctx.font = "800 10px 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#7fe9ff";
      ctx.fillText(`${sw.label} (${mirrorAnglesDeg[sw.group[0]]}°)`, 0, sw.r + 14);
      ctx.restore();
    }
  }

  function drawThreadPointsAndLinks() {
    if (mode !== "playing" && mode !== "title") return;

    // Target seam pattern guide lines (dashed)
    const pat = currentPattern();
    ctx.save();
    ctx.lineCap = "round";
    ctx.setLineDash([7, 7]);
    for (const [a, b] of pat.edges) {
      if (hasLink(a, b)) continue;
      const pA = getThreadPointPos(threadPoints[a]);
      const pB = getThreadPointPos(threadPoints[b]);
      ctx.strokeStyle = "rgba(255, 224, 102, 0.55)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Seam pattern label & countdown timer badge above the bobbin ring
    const sc = slagCorePos();
    const prog = getPatternProgress();
    const pSec = Math.max(0, Math.ceil(patternTimeLeft));
    const urgent = pSec <= 5;
    ctx.font = "800 13px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(20, 12, 8, 0.85)";
    ctx.beginPath();
    ctx.roundRect(sc.x - 118, sc.y - 150, 236, 24, 12);
    ctx.fill();
    ctx.strokeStyle = urgent ? "#ff5e57" : "rgba(255, 209, 102, 0.55)";
    ctx.lineWidth = urgent ? 2 : 1.5;
    ctx.stroke();
    ctx.fillStyle = urgent ? "#ff6b60" : pSec <= 10 ? "#ff9c2a" : "#ffe066";
    ctx.fillText(`SEAM: ${prog.name} (${prog.done}/${prog.total}) • ${pSec}s`, sc.x, sc.y - 134);

    // Final Challenge compact checklist in Level 2
    if (currentLevel >= 2 && mode === "playing") {
      const st = getFinalChallengeStatus();
      const label =
        `FINAL:  ${st.bobbinsDone ? "✓" : "○"} Bobbins   ` +
        `${st.mirrorsDone ? "✓" : "○"} Mirrors (45°)   ` +
        `${st.seamDone ? "✓" : "○"} Seam`;
      ctx.font = "800 12px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = "rgba(20, 10, 12, 0.85)";
      ctx.beginPath();
      ctx.roundRect(sc.x - 165, sc.y + 132, 330, 24, 12);
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 130, 70, 0.55)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = "#ffe6d5";
      ctx.fillText(label, sc.x, sc.y + 148);
    }

    // Connected thread lines
    for (const l of threadLinks) {
      const pA = getThreadPointPos(threadPoints[l.a]);
      const pB = getThreadPointPos(threadPoints[l.b]);
      ctx.strokeStyle = l.color;
      ctx.shadowColor = l.color;
      ctx.shadowBlur = 12;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(pA.x, pA.y);
      ctx.lineTo(pB.x, pB.y);
      ctx.stroke();
    }

    // Active preview line while selecting
    if (selectedPoint && mode === "playing") {
      const pS = getThreadPointPos(selectedPoint);
      ctx.strokeStyle = selectedPoint.color;
      ctx.shadowColor = selectedPoint.color;
      ctx.shadowBlur = 14;
      ctx.lineWidth = 3.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(pS.x, pS.y);
      ctx.lineTo(pointerX, pointerY);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.shadowBlur = 0;

    // Anchor nodes around the central bobbin
    for (const pt of threadPoints) {
      const pos = getThreadPointPos(pt);
      const isSelected = selectedPoint && selectedPoint.id === pt.id;
      const r = isSelected ? 14 : 11;

      ctx.fillStyle = "#1c120d";
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = isSelected ? 4 : 3;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, isSelected ? 6 : 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawSlagCrusts() {
    for (const sc of slagCrusts) {
      ctx.save();
      ctx.translate(sc.x, sc.y);
      const halfW = sc.w * 0.5;
      const heat = 1 - sc.cool;

      // Subtle heat aura while still hot
      if (heat > 0.15) {
        const g = ctx.createRadialGradient(0, -sc.h * 0.4, 4, 0, -sc.h * 0.4, sc.w * 0.8);
        g.addColorStop(0, `rgba(255, 90, 20, ${0.38 * heat})`);
        g.addColorStop(1, "rgba(255, 60, 0, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, -sc.h * 0.4, sc.w * 0.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Jagged cooling slag crust silhouette
      ctx.fillStyle = "#2b1d19";
      ctx.strokeStyle = heat > 0.35 ? "#ff6d1f" : "#5c4338";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-halfW, 0);
      ctx.lineTo(-halfW + 6, -sc.h * 0.72);
      ctx.lineTo(-halfW * 0.25, -sc.h);
      ctx.lineTo(halfW * 0.2, -sc.h * 0.78);
      ctx.lineTo(halfW - 6, -sc.h * 0.92);
      ctx.lineTo(halfW, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Cooling magma fissure cracks
      ctx.strokeStyle = `rgba(255, 160, 45, ${0.25 + 0.75 * heat})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-halfW * 0.4, -4);
      ctx.lineTo(-halfW * 0.15, -sc.h * 0.55);
      ctx.lineTo(halfW * 0.15, -sc.h * 0.35);
      ctx.lineTo(halfW * 0.35, -sc.h * 0.7);
      ctx.stroke();

      ctx.restore();
    }
  }

  function drawPlayer() {
    if (player.invuln > 0 && Math.floor(worldTime * 16) % 2 === 0) return;
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.scale(player.facing, 1);

    const running = Math.abs(player.vx) > 20 && player.grounded;
    const stride = running ? Math.sin(player.anim) * 7 : 0;
    const bob = running ? Math.abs(Math.cos(player.anim)) * 2.5 : Math.sin(player.anim) * 1;

    // Ground shadow
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.beginPath();
    ctx.ellipse(0, 2, 15, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Boots / Legs
    ctx.strokeStyle = "#2e211b";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-4, -14 - bob);
    ctx.lineTo(-4 + stride, -2);
    ctx.moveTo(4, -14 - bob);
    ctx.lineTo(4 - stride, -2);
    ctx.stroke();

    // Foundry suit torso
    ctx.fillStyle = "#d96b27";
    ctx.strokeStyle = "#3b2316";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-11, -34 - bob, 22, 22, 5);
    ctx.fill();
    ctx.stroke();

    // Reflective chest strap
    ctx.fillStyle = "#ffd166";
    ctx.fillRect(-10, -25 - bob, 20, 4);

    // Remote controller arm
    ctx.strokeStyle = "#c95b1e";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(8, -28 - bob);
    ctx.lineTo(17, -26 - bob);
    ctx.stroke();
    if (keys.drop || pointerDown) {
      ctx.fillStyle = "#ffd166";
      ctx.shadowColor = "#ff9c2a";
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(19, -28 - bob, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // Hardhat helmet
    ctx.fillStyle = "#f2c14e";
    ctx.strokeStyle = "#5c3d14";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -40 - bob, 11, Math.PI, 0);
    ctx.lineTo(13, -38 - bob);
    ctx.lineTo(-13, -38 - bob);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing visor
    ctx.fillStyle = "#7fe9ff";
    ctx.shadowColor = "#38cfff";
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.roundRect(1, -40 - bob, 9, 5, 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.restore();
  }

  function drawParticlesAndPopups() {
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.font = "900 20px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    for (const p of popups) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.globalAlpha = 1;
  }

  function render() {
    ctx.save();
    if (shakeTime > 0) {
      const sx = (Math.random() - 0.5) * shakeMag * 2;
      const sy = (Math.random() - 0.5) * shakeMag * 2;
      ctx.translate(sx, sy);
    }

    drawFoundryBackground();
    drawSlagBobbinMechanism();
    drawAuxBobbins();
    drawMirrorsAndSwitch();
    drawThreadPointsAndLinks();
    drawItems();
    drawTrolleyAndBobbin();
    drawSlagCrusts();
    drawPlayer();
    drawParticlesAndPopups();

    ctx.restore();
  }

  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
