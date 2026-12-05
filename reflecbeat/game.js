// ==========================================
// 1. 판정 기준 & 게임 상태 (악보 데이터 없음)
// ==========================================
const JUDGE = {
  JUST: 45,
  GREAT: 90,
  GOOD: 140
};

const el = (id) => document.getElementById(id);
const canvas = el("gameCanvas");
const ctx = canvas.getContext("2d");
const audioEl = new Audio();
audioEl.preload = "auto";

function createPlayerStats() {
  return {
    score: 0,
    combo: 0,
    maxCombo: 0,
    counts: { JUST: 0, GREAT: 0, GOOD: 0, MISS: 0 },
    totalWeight: 0,
    earnedWeight: 0
  };
}

const game = {
  charts: [],
  chart: null,
  mode: "1p",
  audioMode: "mp3", // "demo" | "mp3"
  audioUrl: null,
  audioCtx: null,
  offsetMs: 0,
  isPlaying: false,
  isFinished: false,
  startPerfMs: 0,
  currentMs: 0,
  durationMs: 10000,
  approachMs: 1300,
  demoBeatMs: 60000 / 128,

  hitObjects: [],
  chainGroups: [],
  multiGroups: [],
  activePointers: new Map(),

  ripples: [],
  popups: [],
  wallFlashes: [],

  players: {
    bottom: createPlayerStats(),
    top: createPlayerStats()
  },

  lastSynthStep: -1
};

// ==========================================
// 2. Web Audio 타격음 & 내장 신스 BGM (audio === "__DEMO_SYNTH__" 일 때만 사용)
// ==========================================
function ensureAudioCtx() {
  if (!game.audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    game.audioCtx = new Ctx();
  }
  if (game.audioCtx.state === "suspended") {
    game.audioCtx.resume().catch(() => {});
  }
  return game.audioCtx;
}

function playHitSound(kind = "normal", isTopZone = false) {
  const actx = ensureAudioCtx();
  const now = actx.currentTime;
  const osc = actx.createOscillator();
  const gain = actx.createGain();

  if (isTopZone) {
    osc.type = "triangle";
    osc.frequency.setValueAtTime(1320, now);
    osc.frequency.exponentialRampToValueAtTime(660, now + 0.065);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
  } else if (kind === "multi") {
    osc.type = "triangle";
    osc.frequency.setValueAtTime(1120, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.07);
    gain.gain.setValueAtTime(0.23, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
  } else if (kind === "longEnd") {
    osc.type = "sine";
    osc.frequency.setValueAtTime(1480, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.07);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
  } else {
    osc.type = "sine";
    osc.frequency.setValueAtTime(860, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.055);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
  }

  osc.connect(gain);
  gain.connect(actx.destination);
  osc.start(now);
  osc.stop(now + 0.085);
}

function updateDemoSynth(nowMs) {
  if (game.audioMode !== "demo" || !game.isPlaying) return;
  const stepMs = game.demoBeatMs / 2;
  if (nowMs < 1800) return;
  const step = Math.floor((nowMs - 1800) / stepMs);
  if (step <= game.lastSynthStep || step > 90) return;
  game.lastSynthStep = step;

  const actx = ensureAudioCtx();
  const t = actx.currentTime;

  if (step % 2 === 0) {
    const osc = actx.createOscillator();
    const g = actx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(135, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.11);
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    osc.connect(g);
    g.connect(actx.destination);
    osc.start(t);
    osc.stop(t + 0.14);
  } else {
    const osc = actx.createOscillator();
    const g = actx.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(4200, t);
    g.gain.setValueAtTime(0.025, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    osc.connect(g);
    g.connect(actx.destination);
    osc.start(t);
    osc.stop(t + 0.035);
  }

  const scale = [261.63, 329.63, 392.0, 493.88, 523.25, 392.0, 329.63, 293.66];
  const bar = Math.floor(step / 8) % 4;
  const transpose = [1, 1.122, 1.26, 1.335][bar];
  const freq = scale[step % scale.length] * transpose;

  const osc = actx.createOscillator();
  const g = actx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.08, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
  osc.connect(g);
  g.connect(actx.destination);
  osc.start(t);
  osc.stop(t + 0.19);
}

// ==========================================
// 3. 채보 파싱 & 자동 랠리 페어링 / 1->N 분열
// ==========================================
function pickDiagonalStartPos(destPos, idx, bounce) {
  const p = destPos ?? 0.5;
  if (bounce === "left") {
    return Math.max(0.22, Math.min(0.82, 0.35 + ((idx * 17) % 40) / 100));
  }
  if (bounce === "right") {
    return Math.max(0.18, Math.min(0.78, 0.25 + ((idx * 17) % 40) / 100));
  }
  const offset = (idx % 2 === 0 ? 1 : -1) * (0.28 + ((idx * 13) % 25) / 100);
  let sp = p + offset;
  if (sp < 0.12 || sp > 0.88) sp = 1 - p;
  if (Math.abs(sp - p) < 0.15) sp = p < 0.5 ? 0.78 : 0.22;
  return Number(Math.max(0.1, Math.min(0.9, sp)).toFixed(2));
}

function normalizeChartNotes(rawNotes) {
  const hasExplicitTop = rawNotes.some((n) => n.side === "top");
  if (hasExplicitTop) {
    return rawNotes.map((n) => ({ ...n, side: n.side || "bottom" }));
  }

  const expanded = [];
  rawNotes.forEach((n, idx) => {
    expanded.push({ ...n, side: "bottom" });

    const mirrorZone =
      n.zone === "front_left" ? "front_right" : n.zone === "front_right" ? "front_left" : n.zone;
    const mirrorBounce =
      n.bounce === "left" ? "right" : n.bounce === "right" ? "left" : "none";
    const mirrorPos = typeof n.pos === "number" ? Number((1 - n.pos).toFixed(2)) : 0.5;

    const mirrored = {
      ...n,
      id: `${n.id || idx}_p2`,
      side: "top",
      zone: mirrorZone,
      pos: mirrorPos,
      bounce: mirrorBounce
    };

    if (n.type === "multi" && Array.isArray(n.targets)) {
      mirrored.targets = n.targets.map((t) => ({
        ...t,
        zone: t.zone === "front_left" ? "front_right" : t.zone === "front_right" ? "front_left" : t.zone,
        pos: typeof t.pos === "number" ? Number((1 - t.pos).toFixed(2)) : 0.5,
        bounce: t.bounce === "left" ? "right" : t.bounce === "right" ? "left" : "none"
      }));
    }
    expanded.push(mirrored);
  });

  return expanded;
}

function buildRallyLinks(objs) {
  const WINDOW_MS = 420;
  const MAX_SPLIT = 3;

  for (const obj of objs) {
    obj.parent = null;
    obj.children = [];
    obj.launched = true;
    obj.actualLaunchMs = obj.timeMs - game.approachMs;
    obj.flightDurationMs = game.approachMs;
  }

  const sorted = [...objs].sort((a, b) => a.timeMs - b.timeMs);

  for (const B of sorted) {
    const idealSpawn = B.timeMs - game.approachMs;
    let bestUnused = null;
    let bestUnusedDiff = Infinity;

    let bestSplit = null;
    let bestSplitScore = Infinity;

    for (const A of sorted) {
      if (A.side === B.side) continue;
      const aRefTime = A.isLong ? A.endMs : A.timeMs;
      if (aRefTime > B.timeMs - 350) continue;

      const diff = Math.abs(aRefTime - idealSpawn);
      if (diff > WINDOW_MS) continue;

      if (A.children.length === 0) {
        if (diff < bestUnusedDiff) {
          bestUnusedDiff = diff;
          bestUnused = A;
        }
      } else if (A.children.length < MAX_SPLIT) {
        const score = diff + A.children.length * 60;
        if (score < bestSplitScore) {
          bestSplitScore = score;
          bestSplit = A;
        }
      }
    }

    const chosenParent = bestUnused || bestSplit;
    if (chosenParent) {
      B.parent = chosenParent;
      chosenParent.children.push(B);
      B.launched = false;
      B.startPos = chosenParent.pos;
    }
  }
}

function launchChildrenOf(parentObj, nowMs) {
  if (!parentObj.children || parentObj.children.length === 0) return;
  for (const child of parentObj.children) {
    if (child.launched) continue;
    child.launched = true;
    const launchMs = Math.min(nowMs, child.timeMs - 260);
    child.actualLaunchMs = launchMs;
    child.flightDurationMs = Math.max(260, child.timeMs - launchMs);
  }
}

function loadChartData(chartObj) {
  if (!chartObj) return;
  game.chart = chartObj;
  game.approachMs = Math.max(400, Number(chartObj.meta?.approachMs) || 1300);
  game.demoBeatMs = 60000 / (Number(chartObj.meta?.bpm) || 128);

  const audioPath = chartObj.meta?.audio;
  if (audioPath === "__DEMO_SYNTH__") {
    game.audioMode = "demo";
  } else if (typeof audioPath === "string" && audioPath.trim()) {
    game.audioMode = "mp3";
    audioEl.src = audioPath;
  }

  el("overlayTitle").textContent = chartObj.meta?.title || "Untitled";
  el("overlayDesc").textContent =
    game.audioMode === "demo"
      ? "내장 신스 BGM으로 바로 플레이할 수 있습니다."
      : `오디오 경로: ${audioPath || "미지정 (상단에서 MP3를 불러오세요)"}`;

  resetGameState();
}

function buildHitObjects() {
  if (!game.chart) return;
  const rawNotes = normalizeChartNotes(game.chart.notes || []).sort((a, b) => a.timeMs - b.timeMs);
  const objs = [];
  const chains = [];
  const multis = [];

  game.players.bottom = createPlayerStats();
  game.players.top = createPlayerStats();

  let maxEndMs = 0;

  rawNotes.forEach((n, idx) => {
    const baseId = n.id || `n_${idx}`;
    const side = n.side === "top" ? "top" : "bottom";

    if (n.type === "chain") {
      const count = Math.max(2, n.count || 3);
      const interval = Math.max(20, n.intervalMs || 150);
      const destPos = n.zone === "front_left" ? 0.14 : n.zone === "front_right" ? 0.86 : (n.pos ?? 0.5);
      const startPos = typeof n.startPos === "number" ? n.startPos : pickDiagonalStartPos(destPos, idx, n.bounce);
      const members = [];

      for (let k = 0; k < count; k++) {
        const t = n.timeMs + k * interval;
        const obj = {
          uid: `${baseId}_c${k}`,
          side,
          kind: "chain",
          zone: n.zone || "line",
          startPos,
          pos: destPos,
          bounce: n.bounce || "none",
          timeMs: t,
          endMs: t,
          isLong: false,
          isMulti: false,
          state: "pending",
          wallFlashed: false
        };
        objs.push(obj);
        members.push(obj);
        game.players[side].totalWeight++;
        if (t > maxEndMs) maxEndMs = t;
      }
      chains.push(members);
      return;
    }

    if (n.type === "multi") {
      const targets = Array.isArray(n.targets) && n.targets.length > 0
        ? n.targets
        : [{ zone: "line", pos: 0.25, bounce: "none" }, { zone: "line", pos: 0.75, bounce: "none" }];
      const isLong = Boolean(n.isLong);
      const endMs = isLong ? Math.max(n.timeMs + 100, n.endMs ?? n.timeMs + 600) : n.timeMs;
      const members = [];

      targets.forEach((t, ti) => {
        const z = t.zone || "line";
        const destPos = z === "front_left" ? 0.14 : z === "front_right" ? 0.86 : (t.pos ?? 0.5);
        const startPos = typeof t.startPos === "number" ? t.startPos : pickDiagonalStartPos(destPos, idx + ti, t.bounce);
        const obj = {
          uid: `${baseId}_m${ti}`,
          side,
          kind: isLong ? "multi_long" : "multi",
          zone: z,
          startPos,
          pos: destPos,
          bounce: t.bounce || "none",
          timeMs: n.timeMs,
          endMs,
          isLong,
          isMulti: true,
          state: "pending",
          wallFlashed: false
        };
        objs.push(obj);
        members.push(obj);
        game.players[side].totalWeight++;
      });
      multis.push(members);
      if (endMs > maxEndMs) maxEndMs = endMs;
      return;
    }

    const z = n.zone || "line";
    const destPos = z === "front_left" ? 0.14 : z === "front_right" ? 0.86 : (n.pos ?? 0.5);
    const startPos = typeof n.startPos === "number" ? n.startPos : pickDiagonalStartPos(destPos, idx, n.bounce);

    if (n.type === "long") {
      const endMs = Math.max(n.timeMs + 100, n.endMs ?? n.timeMs + 600);
      objs.push({
        uid: baseId,
        side,
        kind: "long",
        zone: z,
        startPos,
        pos: destPos,
        bounce: n.bounce || "none",
        timeMs: n.timeMs,
        endMs,
        isLong: true,
        isMulti: false,
        state: "pending",
        wallFlashed: false
      });
      game.players[side].totalWeight++;
      if (endMs > maxEndMs) maxEndMs = endMs;
      return;
    }

    objs.push({
      uid: baseId,
      side,
      kind: "single",
      zone: z,
      startPos,
      pos: destPos,
      bounce: n.bounce || "none",
      timeMs: n.timeMs,
      endMs: n.timeMs,
      isLong: false,
      isMulti: false,
      state: "pending",
      wallFlashed: false
    });
    game.players[side].totalWeight++;
    if (n.timeMs > maxEndMs) maxEndMs = n.timeMs;
  });

  buildRallyLinks(objs);

  game.hitObjects = objs;
  game.chainGroups = chains;
  game.multiGroups = multis;
  game.durationMs = Math.max(
    game.chart.meta?.durationMs || 0,
    maxEndMs + 1600,
    audioEl.src && Number.isFinite(audioEl.duration) ? Math.round(audioEl.duration * 1000) : 0
  );
}

function resetGameState() {
  game.isPlaying = false;
  game.isFinished = false;
  game.currentMs = 0;
  game.lastSynthStep = -1;
  game.activePointers.clear();
  game.ripples = [];
  game.popups = [];
  game.wallFlashes = [];

  audioEl.pause();
  if (audioEl.src) audioEl.currentTime = 0;

  buildHitObjects();
  el("resultOverlay").classList.add("hidden");
  el("startOverlay").classList.remove("hidden");
  el("btnStart").textContent = "시작";
}

function startGame() {
  if (!game.chart) return;
  ensureAudioCtx();
  if (game.isFinished) resetGameState();
  el("startOverlay").classList.add("hidden");
  el("resultOverlay").classList.add("hidden");

  game.isPlaying = true;
  game.startPerfMs = performance.now() - game.currentMs;

  if (game.audioMode === "mp3" && audioEl.src) {
    audioEl.currentTime = game.currentMs / 1000;
    audioEl.play().catch(() => {});
  }
  el("btnStart").textContent = "일시정지";
}

function pauseGame() {
  game.isPlaying = false;
  if (game.audioMode === "mp3") audioEl.pause();
  el("btnStart").textContent = "계속";
}

// ==========================================
// 4. 대칭 필드 기하학 & 물리 사선/벽반사 수학
// ==========================================
function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.max(300, Math.round(rect.width * dpr));
  canvas.height = Math.max(440, Math.round(rect.height * dpr));
}
window.addEventListener("resize", resizeCanvas);
resizeCanvas();

function getGeom() {
  const w = canvas.width;
  const h = canvas.height;
  const padX = w * 0.06;
  const fieldW = w - padX * 2;

  const topLineY = h * 0.14;
  const bottomLineY = h * 0.86;
  const padR = w * 0.068;

  const topLeft = { x: padX + fieldW * 0.12, y: h * 0.295, r: padR };
  const topRight = { x: padX + fieldW * 0.88, y: h * 0.295, r: padR };
  const bottomLeft = { x: padX + fieldW * 0.12, y: h * 0.705, r: padR };
  const bottomRight = { x: padX + fieldW * 0.88, y: h * 0.705, r: padR };

  return {
    w,
    h,
    padX,
    fieldW,
    topLineY,
    bottomLineY,
    bandHalf: h * 0.036,
    pads: {
      top: { front_left: topLeft, front_right: topRight },
      bottom: { front_left: bottomLeft, front_right: bottomRight }
    },
    noteR: w * 0.039
  };
}

function getDestCoord(side, zone, pos, geom) {
  if (zone === "front_left" || zone === "front_right") {
    const pad = geom.pads[side][zone];
    return { x: pad.x, y: pad.y };
  }
  return {
    x: geom.padX + geom.fieldW * (pos ?? 0.5),
    y: side === "bottom" ? geom.bottomLineY : geom.topLineY
  };
}

function getStartCoord(obj, geom) {
  if (obj.parent) {
    return getDestCoord(obj.parent.side, obj.parent.zone, obj.parent.pos, geom);
  }
  return {
    x: geom.padX + geom.fieldW * (obj.startPos ?? 0.5),
    y: obj.side === "bottom" ? geom.topLineY : geom.bottomLineY
  };
}

function getNoteProgress(obj, nowMs) {
  const flightMs = obj.flightDurationMs || game.approachMs;
  const launchMs = obj.actualLaunchMs ?? (obj.timeMs - game.approachMs);
  return (nowMs - launchMs) / flightMs;
}

function getNotePositionAndAngle(obj, progress, geom) {
  const start = getStartCoord(obj, geom);
  const dest = getDestCoord(obj.side, obj.zone, obj.pos, geom);
  const y = start.y + (dest.y - start.y) * progress;

  const leftWall = geom.padX + geom.noteR * 0.4;
  const rightWall = geom.w - geom.padX - geom.noteR * 0.4;

  if (!obj.bounce || obj.bounce === "none") {
    const x = start.x + (dest.x - start.x) * progress;
    const angle = Math.atan2(dest.y - start.y, dest.x - start.x);
    return { x, y, angle, hitWall: false };
  }

  const wallX = obj.bounce === "left" ? leftWall : rightWall;
  const virtualDestX = 2 * wallX - dest.x;
  const rawX = start.x + (virtualDestX - start.x) * progress;

  let x = rawX;
  let vx = virtualDestX - start.x;
  let hitWall = false;

  if (obj.bounce === "left" && rawX < wallX) {
    x = 2 * wallX - rawX;
    vx = -vx;
    hitWall = true;
  } else if (obj.bounce === "right" && rawX > wallX) {
    x = 2 * wallX - rawX;
    vx = -vx;
    hitWall = true;
  }

  const angle = Math.atan2(dest.y - start.y, vx);
  return { x, y, angle, hitWall };
}

// ==========================================
// 5. 판정 & 자식 노트 반사 트리거
// ==========================================
function applyJudgment(side, label, x, y, obj, nowMs) {
  const st = game.players[side];
  st.counts[label]++;

  launchChildrenOf(obj, nowMs);

  if (label === "MISS") {
    st.combo = 0;
  } else {
    st.combo++;
    if (st.combo > st.maxCombo) st.maxCombo = st.combo;

    const weight = label === "JUST" ? 1.0 : label === "GREAT" ? 0.7 : 0.4;
    const basePts = label === "JUST" ? 3 : label === "GREAT" ? 2 : 1;
    st.earnedWeight += weight;
    st.score += basePts;

    game.ripples.push({
      x,
      y,
      r: 14,
      maxR: obj.children.length > 1 ? 115 : 92,
      color: label === "JUST" ? "#fde047" : side === "bottom" ? "#38bdf8" : "#f472b6",
      alpha: 1
    });
  }

  game.popups.push({
    x,
    y: side === "bottom" ? y - 28 : y + 28,
    side,
    text: label,
    comboText: label !== "MISS" && st.combo >= 2 ? `${st.combo}` : "",
    color:
      label === "JUST"
        ? "#fde047"
        : label === "GREAT"
        ? "#38bdf8"
        : label === "GOOD"
        ? "#34d399"
        : "#f87171",
    life: 1.0
  });
}

function judgeTimeDiff(absDiff) {
  if (absDiff <= JUDGE.JUST) return "JUST";
  if (absDiff <= JUDGE.GREAT) return "GREAT";
  if (absDiff <= JUDGE.GOOD) return "GOOD";
  return null;
}

// ==========================================
// 6. 2인 동시 멀티터치 입력 처리
// ==========================================
function getCanvasCoords(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (canvas.width / rect.width),
    y: (e.clientY - rect.top) * (canvas.height / rect.height)
  };
}

canvas.addEventListener("pointerdown", (e) => {
  if (!game.isPlaying) return;
  canvas.setPointerCapture(e.pointerId);
  const pt = getCanvasCoords(e);
  const geom = getGeom();
  const nowMs = game.currentMs + game.offsetMs;

  const touchSide = pt.y < geom.h * 0.5 ? "top" : "bottom";
  if (touchSide === "top" && game.mode === "1p") return;

  let bestObj = null;
  let bestScore = Infinity;

  for (const obj of game.hitObjects) {
    if (obj.side !== touchSide || obj.state !== "pending" || !obj.launched) continue;
    const absDiff = Math.abs(nowMs - obj.timeMs);
    if (absDiff > JUDGE.GOOD) continue;

    const dest = getDestCoord(obj.side, obj.zone, obj.pos, geom);
    let spatialDist;

    if (obj.zone === "front_left" || obj.zone === "front_right") {
      spatialDist = Math.hypot(pt.x - dest.x, pt.y - dest.y);
      if (spatialDist > geom.pads[touchSide].front_left.r * 2.2) continue;
    } else {
      const targetLineY = touchSide === "bottom" ? geom.bottomLineY : geom.topLineY;
      if (Math.abs(pt.y - targetLineY) > geom.h * 0.16) continue;
      spatialDist = Math.abs(pt.x - dest.x);
      if (spatialDist > geom.w * 0.18) continue;
    }

    const metric = absDiff * 1.5 + spatialDist * 0.45;
    if (metric < bestScore) {
      bestScore = metric;
      bestObj = obj;
    }
  }

  if (!bestObj) {
    game.activePointers.set(e.pointerId, { x: pt.x, y: pt.y, holdObj: null });
    return;
  }

  const dest = getDestCoord(bestObj.side, bestObj.zone, bestObj.pos, geom);
  const label = judgeTimeDiff(Math.abs(nowMs - bestObj.timeMs)) || "GOOD";
  const isTopZone = bestObj.zone === "front_left" || bestObj.zone === "front_right";

  if (bestObj.isLong) {
    bestObj.state = "holding";
    bestObj.holdStartLabel = label;
    game.activePointers.set(e.pointerId, { x: pt.x, y: pt.y, holdObj: bestObj });
    playHitSound(bestObj.isMulti ? "multi" : "normal", isTopZone);
    game.ripples.push({ x: dest.x, y: dest.y, r: 14, maxR: 76, color: "#34d399", alpha: 0.9 });
  } else {
    bestObj.state = "done";
    game.activePointers.set(e.pointerId, { x: pt.x, y: pt.y, holdObj: null });
    playHitSound(bestObj.isMulti ? "multi" : "normal", isTopZone);
    applyJudgment(bestObj.side, label, dest.x, dest.y, bestObj, nowMs);
  }
});

canvas.addEventListener("pointermove", (e) => {
  const p = game.activePointers.get(e.pointerId);
  if (!p) return;
  const pt = getCanvasCoords(e);
  p.x = pt.x;
  p.y = pt.y;
});

function handlePointerEnd(e) {
  const p = game.activePointers.get(e.pointerId);
  if (!p) return;
  game.activePointers.delete(e.pointerId);

  if (p.holdObj && p.holdObj.state === "holding") {
    const obj = p.holdObj;
    const nowMs = game.currentMs + game.offsetMs;
    const geom = getGeom();
    const dest = getDestCoord(obj.side, obj.zone, obj.pos, geom);

    if (nowMs >= obj.endMs - JUDGE.GOOD) {
      obj.state = "done";
      playHitSound("longEnd");
      applyJudgment(obj.side, obj.holdStartLabel || "JUST", dest.x, dest.y, obj, nowMs);
    } else {
      obj.state = "missed";
      applyJudgment(obj.side, "MISS", dest.x, dest.y, obj, nowMs);
    }
  }
}

canvas.addEventListener("pointerup", handlePointerEnd);
canvas.addEventListener("pointercancel", handlePointerEnd);

// ==========================================
// 7. 게임 로직 & 렌더링
// ==========================================
function updateGameLogic(dtSec) {
  const nowMs = game.currentMs + game.offsetMs;
  const geom = getGeom();

  for (const obj of game.hitObjects) {
    if (!obj.launched && nowMs >= obj.timeMs - game.approachMs + JUDGE.GOOD + 80) {
      obj.launched = true;
      obj.actualLaunchMs = Math.min(nowMs, obj.timeMs - 260);
      obj.flightDurationMs = Math.max(260, obj.timeMs - obj.actualLaunchMs);
    }

    if (!obj.launched) continue;

    if (obj.state === "pending" && obj.bounce !== "none" && !obj.wallFlashed) {
      const prog = getNoteProgress(obj, nowMs);
      if (prog >= 0 && prog <= 1) {
        const info = getNotePositionAndAngle(obj, prog, geom);
        if (info.hitWall) {
          obj.wallFlashed = true;
          game.wallFlashes.push({ side: obj.bounce, alpha: 0.9 });
        }
      }
    }

    if (game.mode === "1p" && obj.side === "top") {
      if (obj.state === "pending" && nowMs >= obj.timeMs) {
        const dest = getDestCoord(obj.side, obj.zone, obj.pos, geom);
        const r = Math.random();
        const cpuLabel = r < 0.65 ? "JUST" : r < 0.9 ? "GREAT" : "GOOD";
        if (obj.isLong) {
          obj.state = "holding";
          obj.holdStartLabel = cpuLabel;
        } else {
          obj.state = "done";
          applyJudgment("top", cpuLabel, dest.x, dest.y, obj, nowMs);
        }
        continue;
      }
      if (obj.state === "holding" && nowMs >= obj.endMs) {
        obj.state = "done";
        const dest = getDestCoord(obj.side, obj.zone, obj.pos, geom);
        applyJudgment("top", obj.holdStartLabel || "JUST", dest.x, dest.y, obj, nowMs);
        continue;
      }
    }

    if (obj.state === "pending") {
      if (nowMs - obj.timeMs > JUDGE.GOOD) {
        obj.state = "missed";
        const dest = getDestCoord(obj.side, obj.zone, obj.pos, geom);
        applyJudgment(obj.side, "MISS", dest.x, dest.y, obj, nowMs);
      }
    } else if (obj.state === "holding") {
      if (nowMs >= obj.endMs) {
        obj.state = "done";
        const dest = getDestCoord(obj.side, obj.zone, obj.pos, geom);
        playHitSound("longEnd");
        applyJudgment(obj.side, obj.holdStartLabel || "JUST", dest.x, dest.y, obj, nowMs);
      }
    }
  }

  for (let i = game.ripples.length - 1; i >= 0; i--) {
    const rp = game.ripples[i];
    rp.r += (rp.maxR - rp.r) * Math.min(1, dtSec * 12);
    rp.alpha -= dtSec * 3.2;
    if (rp.alpha <= 0) game.ripples.splice(i, 1);
  }

  for (let i = game.popups.length - 1; i >= 0; i--) {
    const pp = game.popups[i];
    pp.y += (pp.side === "bottom" ? -1 : 1) * dtSec * 36;
    pp.life -= dtSec * 2.2;
    if (pp.life <= 0) game.popups.splice(i, 1);
  }

  for (let i = game.wallFlashes.length - 1; i >= 0; i--) {
    game.wallFlashes[i].alpha -= dtSec * 3.5;
    if (game.wallFlashes[i].alpha <= 0) game.wallFlashes.splice(i, 1);
  }

  const allDone = game.hitObjects.every((o) => o.state === "done" || o.state === "missed");
  if ((allDone && nowMs > game.durationMs - 600) || nowMs >= game.durationMs) {
    finishGame();
  }
}

function finishGame() {
  game.isPlaying = false;
  game.isFinished = true;
  if (game.audioMode === "mp3") audioEl.pause();

  const p1 = game.players.bottom;
  const p2 = game.players.top;
  const r1 = p1.totalWeight > 0 ? (p1.earnedWeight / p1.totalWeight) * 100 : 0;
  const r2 = p2.totalWeight > 0 ? (p2.earnedWeight / p2.totalWeight) * 100 : 0;

  let banner = "DRAW";
  if (p1.score > p2.score) banner = game.mode === "2p" ? "P1 WIN!!" : "YOU WIN!!";
  else if (p2.score > p1.score) banner = game.mode === "2p" ? "P2 WIN!!" : "CPU WIN";

  el("resultBanner").textContent = banner;
  el("resLabelP2").textContent = game.mode === "2p" ? "P2 (PINK)" : "CPU (PINK)";

  el("resScoreP1").textContent = String(p1.score);
  el("resRateP1").textContent = `${r1.toFixed(1)}%`;
  el("resJustP1").textContent = String(p1.counts.JUST);
  el("resGreatP1").textContent = String(p1.counts.GREAT);
  el("resGoodP1").textContent = String(p1.counts.GOOD);
  el("resMissP1").textContent = String(p1.counts.MISS);
  el("resComboP1").textContent = String(p1.maxCombo);

  el("resScoreP2").textContent = String(p2.score);
  el("resRateP2").textContent = `${r2.toFixed(1)}%`;
  el("resJustP2").textContent = String(p2.counts.JUST);
  el("resGreatP2").textContent = String(p2.counts.GREAT);
  el("resGoodP2").textContent = String(p2.counts.GOOD);
  el("resMissP2").textContent = String(p2.counts.MISS);
  el("resComboP2").textContent = String(p2.maxCombo);

  el("resultOverlay").classList.remove("hidden");
  el("btnStart").textContent = "시작";
}

function drawTopPad(pad, sideColor, side) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(pad.x, pad.y, pad.r, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "rgba(134, 239, 172, 0.8)";
  ctx.stroke();

  ctx.strokeStyle = sideColor;
  ctx.shadowColor = sideColor;
  ctx.shadowBlur = 10;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(pad.x - pad.r * 0.78, pad.y);
  ctx.lineTo(pad.x + pad.r * 0.78, pad.y);
  ctx.stroke();

  ctx.shadowBlur = 0;
  const dir = side === "bottom" ? 1 : -1;
  ctx.fillStyle = side === "bottom" ? "rgba(56, 189, 248, 0.25)" : "rgba(244, 114, 182, 0.25)";
  ctx.beginPath();
  ctx.moveTo(pad.x, pad.y + dir * pad.r * 0.65);
  ctx.lineTo(pad.x - pad.r * 0.45, pad.y - dir * pad.r * 0.15);
  ctx.lineTo(pad.x + pad.r * 0.45, pad.y - dir * pad.r * 0.15);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPuck(x, y, r, side, isTopTarget, isMulti, isHolding, angle, nowSec) {
  const mainColor = side === "bottom" ? "#38bdf8" : "#f472b6";

  ctx.save();
  if (isHolding) {
    ctx.shadowColor = "#fde047";
    ctx.shadowBlur = 22;
  } else if (isMulti) {
    const pulse = 0.65 + 0.35 * Math.sin(nowSec * 24);
    ctx.shadowColor = "#fde047";
    ctx.shadowBlur = 18 * pulse;
  } else if (isTopTarget) {
    ctx.shadowColor = "#4ade80";
    ctx.shadowBlur = 14;
  } else {
    ctx.shadowColor = mainColor;
    ctx.shadowBlur = 10;
  }

  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  if (isTopTarget) {
    ctx.fillStyle = "rgba(10, 28, 22, 0.92)";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = isMulti ? "#fde047" : "#4ade80";
    ctx.stroke();

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    const tr = r * 0.62;
    ctx.beginPath();
    ctx.moveTo(tr, 0);
    ctx.lineTo(-tr * 0.65, -tr * 0.72);
    ctx.lineTo(-tr * 0.65, tr * 0.72);
    ctx.closePath();
    ctx.fillStyle = isHolding ? "#fde047" : mainColor;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.restore();
  } else {
    ctx.fillStyle = isHolding ? "#fde047" : mainColor;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(x, y, r * 0.58, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  if (isMulti) {
    ctx.beginPath();
    ctx.arc(x, y, r + 4.5, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(253, 224, 71, 0.92)";
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }

  ctx.restore();
}

function drawGame() {
  const geom = getGeom();
  const nowMs = game.currentMs + game.offsetMs;
  const nowSec = nowMs / 1000;

  ctx.clearRect(0, 0, geom.w, geom.h);

  ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(geom.padX, geom.h * 0.5);
  ctx.lineTo(geom.w - geom.padX, geom.h * 0.5);
  ctx.stroke();

  ctx.strokeStyle = "rgba(148, 163, 184, 0.35)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(geom.padX, geom.topLineY);
  ctx.lineTo(geom.padX, geom.bottomLineY);
  ctx.moveTo(geom.w - geom.padX, geom.topLineY);
  ctx.lineTo(geom.w - geom.padX, geom.bottomLineY);
  ctx.stroke();

  for (const wf of game.wallFlashes) {
    const wx = wf.side === "left" ? geom.padX : geom.w - geom.padX;
    ctx.save();
    ctx.strokeStyle = `rgba(253, 224, 71, ${wf.alpha})`;
    ctx.shadowColor = "#fde047";
    ctx.shadowBlur = 18;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(wx, geom.topLineY);
    ctx.lineTo(wx, geom.bottomLineY);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.textAlign = "center";
  ctx.font = `800 ${Math.round(geom.w * 0.11)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = "rgba(244, 114, 182, 0.24)";
  ctx.fillText(String(game.players.top.score), geom.w / 2, geom.h * 0.465);

  ctx.fillStyle = "rgba(56, 189, 248, 0.26)";
  ctx.fillText(String(game.players.bottom.score), geom.w / 2, geom.h * 0.575);
  ctx.restore();

  drawTopPad(geom.pads.top.front_left, "#f472b6", "top");
  drawTopPad(geom.pads.top.front_right, "#f472b6", "top");
  drawTopPad(geom.pads.bottom.front_left, "#38bdf8", "bottom");
  drawTopPad(geom.pads.bottom.front_right, "#38bdf8", "bottom");

  ctx.save();
  ctx.fillStyle = "rgba(244, 114, 182, 0.08)";
  ctx.fillRect(geom.padX, geom.topLineY - geom.bandHalf, geom.fieldW, geom.bandHalf * 2);
  ctx.strokeStyle = "#f472b6";
  ctx.shadowColor = "#f472b6";
  ctx.shadowBlur = 14;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(geom.padX, geom.topLineY);
  ctx.lineTo(geom.w - geom.padX, geom.topLineY);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.fillStyle = "rgba(56, 189, 248, 0.08)";
  ctx.fillRect(geom.padX, geom.bottomLineY - geom.bandHalf, geom.fieldW, geom.bandHalf * 2);
  ctx.strokeStyle = "#38bdf8";
  ctx.shadowColor = "#38bdf8";
  ctx.shadowBlur = 14;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(geom.padX, geom.bottomLineY);
  ctx.lineTo(geom.w - geom.padX, geom.bottomLineY);
  ctx.stroke();
  ctx.restore();

  for (const members of game.chainGroups) {
    const visiblePts = [];
    for (const m of members) {
      if (m.state !== "pending" || !m.launched) continue;
      const prog = getNoteProgress(m, nowMs);
      if (prog >= 0 && prog <= 1.1) {
        visiblePts.push(getNotePositionAndAngle(m, prog, geom));
      }
    }
    if (visiblePts.length >= 2) {
      ctx.save();
      ctx.strokeStyle = "rgba(251, 146, 60, 0.8)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(visiblePts[0].x, visiblePts[0].y);
      for (let i = 1; i < visiblePts.length; i++) ctx.lineTo(visiblePts[i].x, visiblePts[i].y);
      ctx.stroke();
      ctx.restore();
    }
  }

  for (const obj of game.hitObjects) {
    if (obj.state === "done" || obj.state === "missed" || !obj.launched) continue;
    const isTopTarget = obj.zone === "front_left" || obj.zone === "front_right";

    if (obj.isLong) {
      const flightMs = obj.flightDurationMs || game.approachMs;
      const progStart = obj.state === "holding" ? 1 : getNoteProgress(obj, nowMs);
      const progEnd = 1 - (obj.endMs - nowMs) / flightMs;
      if (progEnd > 1.05 || progStart < 0) continue;

      const pA = Math.max(0, Math.min(1, progEnd));
      const pB = Math.max(0, Math.min(1, progStart));

      const steps = 16;
      ctx.save();
      ctx.strokeStyle =
        obj.state === "holding"
          ? "rgba(253, 224, 71, 0.82)"
          : obj.side === "bottom"
          ? "rgba(56, 189, 248, 0.72)"
          : "rgba(244, 114, 182, 0.72)";
      ctx.lineWidth = geom.noteR * 1.35;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (let s = 0; s <= steps; s++) {
        const p = pA + ((pB - pA) * s) / steps;
        const pos = getNotePositionAndAngle(obj, p, geom);
        if (s === 0) ctx.moveTo(pos.x, pos.y);
        else ctx.lineTo(pos.x, pos.y);
      }
      ctx.stroke();
      ctx.restore();

      const head = getNotePositionAndAngle(obj, pB, geom);
      drawPuck(head.x, head.y, geom.noteR, obj.side, isTopTarget, obj.isMulti, obj.state === "holding", head.angle, nowSec);
      continue;
    }

    const prog = getNoteProgress(obj, nowMs);
    if (prog < 0 || prog > 1.12) continue;

    const pos = getNotePositionAndAngle(obj, prog, geom);
    drawPuck(pos.x, pos.y, geom.noteR, obj.side, isTopTarget, obj.isMulti, false, pos.angle, nowSec);
  }

  for (const rp of game.ripples) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, rp.alpha);
    ctx.beginPath();
    ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
    ctx.strokeStyle = rp.color;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  for (const pp of game.popups) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, pp.life);
    ctx.translate(pp.x, pp.y);
    if (pp.side === "top" && game.mode === "2p") {
      ctx.rotate(Math.PI);
    }
    ctx.textAlign = "center";
    ctx.fillStyle = pp.color;
    ctx.font = `900 ${Math.round(geom.w * 0.045)}px sans-serif`;
    ctx.fillText(pp.text, 0, 0);
    if (pp.comboText) {
      ctx.font = `700 ${Math.round(geom.w * 0.032)}px sans-serif`;
      ctx.fillText(pp.comboText, 0, geom.w * 0.038);
    }
    ctx.restore();
  }
}

let lastFrameTime = performance.now();
function loop(now) {
  const dtSec = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  if (game.isPlaying) {
    if (game.audioMode === "mp3" && audioEl.src && !audioEl.paused) {
      game.currentMs = audioEl.currentTime * 1000;
    } else {
      game.currentMs = now - game.startPerfMs;
    }
    updateDemoSynth(game.currentMs);
    updateGameLogic(dtSec);
  }

  drawGame();
  requestAnimationFrame(loop);
}

// ==========================================
// 8. 악보 레지스트리 초기화 & UI 바인딩
// ==========================================
function refreshSongSelect(selectIndex = 0) {
  const sel = el("songSelect");
  sel.innerHTML = "";

  if (game.charts.length === 0) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = "등록된 악보 없음";
    sel.appendChild(opt);
    return;
  }

  game.charts.forEach((c, idx) => {
    const opt = document.createElement("option");
    opt.value = String(idx);
    opt.textContent = c.meta?.title || `Song ${idx + 1}`;
    sel.appendChild(opt);
  });

  const targetIdx = Math.max(0, Math.min(game.charts.length - 1, selectIndex));
  sel.value = String(targetIdx);
  loadChartData(game.charts[targetIdx]);
}

function initChartRegistry() {
  const list = Array.isArray(window.REFLEC_CHARTS) ? [...window.REFLEC_CHARTS] : [];
  // 기존 에디터 포맷(window.SONG_CHART_A)을 <script>로 넣은 경우도 자동 인식
  if (window.SONG_CHART_A) {
    list.push(window.SONG_CHART_A);
  }
  game.charts = list;
  refreshSongSelect(0);
}

el("songSelect").addEventListener("change", (e) => {
  const idx = parseInt(e.target.value, 10);
  if (!Number.isNaN(idx) && game.charts[idx]) {
    loadChartData(game.charts[idx]);
  }
});

el("modeSelect").addEventListener("change", (e) => {
  game.mode = e.target.value === "2p" ? "2p" : "1p";
  resetGameState();
});

el("btnStart").addEventListener("click", () => {
  if (game.isPlaying) pauseGame();
  else startGame();
});

el("btnOverlayPlay").addEventListener("click", startGame);
el("btnRestart").addEventListener("click", () => {
  resetGameState();
  startGame();
});
el("btnResultReplay").addEventListener("click", () => {
  resetGameState();
  startGame();
});

el("btnOffsetMinus").addEventListener("click", () => {
  game.offsetMs -= 10;
  el("offsetVal").textContent = `${game.offsetMs}ms`;
});
el("btnOffsetPlus").addEventListener("click", () => {
  game.offsetMs += 10;
  el("offsetVal").textContent = `${game.offsetMs}ms`;
});

el("chartFileInput").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  try {
    const text = await file.text();
    let parsed;
    const eqIdx = text.indexOf("=");
    if (file.name.endsWith(".js") && eqIdx !== -1) {
      const jsonPart = text.slice(eqIdx + 1).trim().replace(/;\s*$/, "");
      parsed = JSON.parse(jsonPart);
    } else {
      parsed = JSON.parse(text);
    }
    game.charts.push(parsed);
    refreshSongSelect(game.charts.length - 1);
    el("overlayDesc").textContent = `${file.name} 채보 로드 완료! MP3도 함께 선택 후 PLAY를 누르세요.`;
  } catch (err) {
    alert("채보 파일(a.js / json)을 읽는 중 오류가 발생했습니다.");
    console.error(err);
  }
});

el("audioFileInput").addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (game.audioUrl) URL.revokeObjectURL(game.audioUrl);
  game.audioUrl = URL.createObjectURL(file);
  audioEl.src = game.audioUrl;
  game.audioMode = "mp3";
  audioEl.addEventListener(
    "loadedmetadata",
    () => {
      buildHitObjects();
    },
    { once: true }
  );
  el("overlayDesc").textContent = `MP3(${file.name}) 연결 완료! PLAY를 누르세요.`;
});

initChartRegistry();
requestAnimationFrame(loop);