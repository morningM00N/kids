const STORAGE_KEY = "reflec_chart_editor_v1";

const state = {
  notes: [],
  checkedIds: [],
  selectedIds: [],
  primarySelectedId: null,
  audioUrl: null,
  audioCtx: null,
  isPlaying: false,
  isScrubbing: false,
  playbackRate: 1,
  currentMs: 0,
  prevMs: 0,
  lastPerfNow: null,
  touchScrollActive: false,
  lastTouchY: 0
};

const el = (id) => document.getElementById(id);
const audioEl = new Audio();
audioEl.preload = "auto";

function ensureAudioContext() {
  if (!state.audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    state.audioCtx = new Ctx();
  }
  if (state.audioCtx.state === "suspended") {
    state.audioCtx.resume().catch(() => {});
  }
  return state.audioCtx;
}

function playJustBeep(freq = 1046) {
  const ctx = ensureAudioContext();
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.exponentialRampToValueAtTime(0.2, now + 0.003);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.06);
}

function setStatus(msg) {
  el("statusBar").textContent = msg;
}

function makeId() {
  return "n_" + Math.random().toString(36).slice(2, 7);
}

function getSortedNotes() {
  return [...state.notes].sort((a, b) => a.timeMs - b.timeMs);
}

function getNoteNumberMap() {
  const sorted = getSortedNotes();
  const map = new Map();
  sorted.forEach((n, idx) => map.set(n.id, idx + 1));
  return map;
}

function scrollListToNote(noteId) {
  if (!noteId) return;
  const itemEl = el("noteList")?.querySelector(`[data-note-id="${noteId}"]`);
  if (itemEl) {
    itemEl.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

function setCurrentTimeMs(targetMs) {
  const maxMs = getSongDurationMs();
  const clamped = Math.max(0, Math.min(maxMs, Math.round(targetMs)));
  state.currentMs = clamped;
  state.prevMs = clamped;
  if (audioEl.src) {
    audioEl.currentTime = clamped / 1000;
  }
}

function movePlaybackTime(deltaMs) {
  if (state.isPlaying) {
    setPlayState(false);
  }
  setCurrentTimeMs(state.currentMs + deltaMs);
  syncSeekBar();
  saveToLocalStorage();
  renderStage();
  setStatus(`재생 시간 이동: ${state.currentMs}ms (${deltaMs > 0 ? "+" : ""}${deltaMs}ms)`);
}

function syncSelectionValidity() {
  const validSet = new Set(state.notes.map((n) => n.id));
  state.checkedIds = [...new Set(state.checkedIds.filter((id) => validSet.has(id)))];
  state.selectedIds = [...new Set(state.selectedIds.filter((id) => validSet.has(id)))];
  if (!state.primarySelectedId || !validSet.has(state.primarySelectedId)) {
    state.primarySelectedId = state.selectedIds[state.selectedIds.length - 1] || null;
  }
}

function jumpToNoteTime(note) {
  if (!note) return;
  state.selectedIds = [note.id];
  state.primarySelectedId = note.id;
  setPlayState(false);
  setCurrentTimeMs(note.timeMs);
}

function saveToLocalStorage() {
  try {
    syncSelectionValidity();
    const data = {
      meta: {
        title: el("metaTitle").value,
        audio: el("metaAudioPath").value,
        approachMs: Number(el("metaApproachMs").value) || 2200
      },
      span: {
        startMs: Number(el("spanStartMs").value) || 0,
        endMs: Number(el("spanEndMs").value) || 0,
        count: parseInt(el("spanCount").value, 10) || 1,
        defaultType: el("defaultType").value,
        defaultZone: el("defaultZone").value,
        defaultPos: Number(el("defaultPos").value) || 0.5,
        defaultBounce: el("defaultBounce").value,
        defaultMultiScope: el("defaultMultiScope").value,
        defaultMultiTargets: el("defaultMultiTargets").value
      },
      currentMs: state.currentMs,
      checkedIds: state.checkedIds,
      selectedIds: state.selectedIds,
      primarySelectedId: state.primarySelectedId,
      notes: state.notes
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (err) {
    console.warn("localStorage 저장 실패:", err);
  }
}

function loadFromLocalStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const data = JSON.parse(raw);

    if (data.meta) {
      if (typeof data.meta.title === "string") el("metaTitle").value = data.meta.title;
      if (typeof data.meta.audio === "string") el("metaAudioPath").value = data.meta.audio;
      if (typeof data.meta.approachMs === "number") el("metaApproachMs").value = String(data.meta.approachMs);
    }

    if (data.span) {
      if (typeof data.span.startMs === "number") el("spanStartMs").value = String(data.span.startMs);
      if (typeof data.span.endMs === "number") el("spanEndMs").value = String(data.span.endMs);
      if (typeof data.span.count === "number") el("spanCount").value = String(data.span.count);
      if (data.span.defaultType) el("defaultType").value = data.span.defaultType;
      if (data.span.defaultZone) el("defaultZone").value = data.span.defaultZone;
      if (typeof data.span.defaultPos === "number") el("defaultPos").value = data.span.defaultPos.toFixed(2);
      if (data.span.defaultBounce) el("defaultBounce").value = data.span.defaultBounce;
      if (data.span.defaultMultiScope) el("defaultMultiScope").value = data.span.defaultMultiScope;
      if (typeof data.span.defaultMultiTargets === "string") {
        el("defaultMultiTargets").value = data.span.defaultMultiTargets;
      }
    }

    if (Array.isArray(data.notes)) {
      state.notes = data.notes;
    }
    if (typeof data.currentMs === "number") {
      state.currentMs = Math.max(0, Math.round(data.currentMs));
      state.prevMs = state.currentMs;
    }
    state.checkedIds = Array.isArray(data.checkedIds) ? data.checkedIds : [];
    if (Array.isArray(data.selectedIds)) {
      state.selectedIds = data.selectedIds;
    } else if (typeof data.selectedId === "string") {
      state.selectedIds = [data.selectedId];
    }
    state.primarySelectedId = typeof data.primarySelectedId === "string"
      ? data.primarySelectedId
      : state.selectedIds[state.selectedIds.length - 1] || null;
    syncSelectionValidity();
    return true;
  } catch (err) {
    console.warn("localStorage 불러오기 실패:", err);
    return false;
  }
}

function clearLocalStorage() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (err) {
    console.warn("localStorage 삭제 실패:", err);
  }
}

function getSongDurationMs() {
  const audioDurMs =
    audioEl.src && Number.isFinite(audioEl.duration) && audioEl.duration > 0
      ? Math.round(audioEl.duration * 1000)
      : 0;

  let maxNoteMs = 0;
  for (const n of state.notes) {
    const endCandidate =
      n.type === "long"
        ? (n.endMs ?? n.timeMs)
        : n.type === "chain"
        ? n.timeMs + ((n.count || 1) - 1) * (n.intervalMs || 0)
        : n.timeMs;
    if (endCandidate > maxNoteMs) maxNoteMs = endCandidate;
  }

  return Math.max(audioDurMs, maxNoteMs, 95321);
}

function syncSeekBar() {
  const bar = el("seekBar");
  if (!bar) return;
  const maxMs = getSongDurationMs();
  bar.max = String(maxMs);
  bar.value = String(Math.min(maxMs, Math.max(0, Math.round(state.currentMs))));
  if (el("seekMaxMs")) {
    el("seekMaxMs").textContent = `/ ${maxMs} ms`;
  }
}

[
  "metaTitle",
  "metaAudioPath",
  "metaApproachMs",
  "spanStartMs",
  "spanEndMs",
  "spanCount",
  "defaultType",
  "defaultZone",
  "defaultPos",
  "defaultBounce",
  "defaultMultiScope",
  "defaultMultiTargets"
].forEach((id) => {
  el(id).addEventListener("input", () => {
    saveToLocalStorage();
    refreshJsPreview();
    renderStage();
  });
  el(id).addEventListener("change", () => {
    saveToLocalStorage();
    refreshJsPreview();
    renderStage();
  });
});

el("audioFile").addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  if (state.audioUrl) URL.revokeObjectURL(state.audioUrl);
  state.audioUrl = URL.createObjectURL(file);
  audioEl.src = state.audioUrl;
  audioEl.playbackRate = state.playbackRate;
  audioEl.currentTime = state.currentMs / 1000;
  if (!el("metaAudioPath").value.includes("/")) {
    el("metaAudioPath").value = `./audio/${file.name}`;
  }
  setStatus(`MP3 로드됨: ${file.name} (저장된 ${state.currentMs}ms 위치 동기화)`);
  refreshAll();
});

audioEl.addEventListener("loadedmetadata", () => {
  syncSeekBar();
});

el("btnSetSpanStart").addEventListener("click", () => {
  const t = Math.round(state.currentMs);
  el("spanStartMs").value = String(t);
  saveToLocalStorage();
  setStatus(`구간 시작 시간을 ${t}ms로 설정했습니다.`);
});

el("btnSetSpanEnd").addEventListener("click", () => {
  const t = Math.round(state.currentMs);
  el("spanEndMs").value = String(t);
  saveToLocalStorage();
  setStatus(`구간 끝 시간을 ${t}ms로 설정했습니다.`);
});

el("seekBar").addEventListener("input", (e) => {
  state.isScrubbing = true;
  if (state.isPlaying) {
    setPlayState(false);
  }
  setCurrentTimeMs(Number(e.target.value) || 0);
  el("clockMs").textContent = `${state.currentMs} ms`;
  el("clockSec").textContent = `${(state.currentMs / 1000).toFixed(3)} s`;
  renderStage();
});

el("seekBar").addEventListener("change", () => {
  state.isScrubbing = false;
  refreshAll();
});

function setPlayState(play) {
  if (play) {
    ensureAudioContext();
    state.isPlaying = true;
    state.lastPerfNow = performance.now();
    state.prevMs = state.currentMs;
    if (audioEl.src) {
      audioEl.playbackRate = state.playbackRate;
      audioEl.currentTime = state.currentMs / 1000;
      audioEl.play().catch(() => {});
    }
    el("playStateBadge").textContent = "PLAYING";
    el("playStateBadge").style.color = "var(--long)";
  } else {
    state.isPlaying = false;
    state.lastPerfNow = null;
    audioEl.pause();
    if (audioEl.src) {
      state.currentMs = Math.max(0, Math.round(audioEl.currentTime * 1000));
    }
    state.prevMs = state.currentMs;
    el("playStateBadge").textContent = "PAUSED";
    el("playStateBadge").style.color = "var(--accent)";
    refreshAll();
  }
}

el("btnTogglePlay").addEventListener("click", () => setPlayState(!state.isPlaying));

function setPlaybackRate(rate) {
  state.playbackRate = rate;
  audioEl.playbackRate = rate;
  document.querySelectorAll(".speed-btn").forEach((btn) => {
    const isCurrent = Number(btn.dataset.rate) === rate;
    btn.classList.toggle("primary", isCurrent);
  });
  setStatus(`재생 배속: ${rate}x`);
}

document.querySelectorAll(".speed-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    setPlaybackRate(Number(btn.dataset.rate) || 1);
  });
});

function buildMultiTargets(scope, rawLinePosStr, fallbackPos = 0.5, bounce = "none") {
  if (scope === "front") {
    return [
      { zone: "front_left", pos: 0.25, bounce },
      { zone: "front_right", pos: 0.75, bounce }
    ];
  }
  const parsed = String(rawLinePosStr || "")
    .split(",")
    .map((s) => Number(s.trim()))
    .filter((v) => !Number.isNaN(v))
    .map((v) => Math.max(0, Math.min(1, Number(v.toFixed(2)))));
  const list = parsed.length > 0 ? parsed : [fallbackPos];
  return list.map((p, idx) => ({
    zone: "line",
    pos: p,
    bounce: idx === 0 ? bounce : "none"
  }));
}

function createNoteAtTime(tMs, forceSingle = false) {
  const type = forceSingle ? "single" : el("defaultType").value;
  const zone = forceSingle ? "line" : el("defaultZone").value;
  const pos = Math.max(0, Math.min(1, Number(el("defaultPos").value) || 0.5));
  const bounce = forceSingle ? "none" : el("defaultBounce").value;

  if (type === "single") {
    return { id: makeId(), type: "single", zone, pos, bounce, timeMs: tMs, lyric: "" };
  }
  if (type === "multi") {
    const scope = el("defaultMultiScope").value === "front" ? "front" : "line";
    const targets = buildMultiTargets(scope, el("defaultMultiTargets").value, pos, bounce);
    return {
      id: makeId(),
      type: "multi",
      scope,
      zone: scope === "front" ? "front_left" : "line",
      pos: targets[0]?.pos ?? pos,
      bounce,
      timeMs: tMs,
      sparkle: true,
      targets,
      lyric: ""
    };
  }
  if (type === "long") {
    return { id: makeId(), type: "long", zone, pos, bounce, timeMs: tMs, endMs: tMs + 600, lyric: "" };
  }
  return {
    id: makeId(),
    type: "chain",
    zone,
    pos,
    bounce,
    timeMs: tMs,
    intervalMs: 150,
    count: 3,
    connectSegments: true,
    lyric: ""
  };
}

function stampSingleAtCurrentTime() {
  const tMs = Math.max(0, Math.round(state.currentMs));
  const note = createNoteAtTime(tMs, true);
  state.notes.push(note);
  state.selectedIds = [note.id];
  state.primarySelectedId = note.id;
  refreshAll();
  const num = getNoteNumberMap().get(note.id) || "";
  setStatus(`현재 시간(${tMs}ms)에 #${num} single 노트 생성됨`);
}

function nudgeSelectedNotesArrivalTime(deltaMs) {
  if (state.selectedIds.length === 0) {
    setStatus("먼저 도착 시간을 조정할 노트를 선택하세요.");
    return;
  }
  const selSet = new Set(state.selectedIds);
  let count = 0;
  for (const n of state.notes) {
    if (!selSet.has(n.id)) continue;
    const prevTime = n.timeMs;
    const nextTime = Math.max(0, n.timeMs + deltaMs);
    const actualDelta = nextTime - prevTime;
    n.timeMs = nextTime;
    if (n.type === "long" && typeof n.endMs === "number") {
      n.endMs = Math.max(n.timeMs + 10, n.endMs + actualDelta);
    }
    count++;
  }
  refreshAll();
  setStatus(`선택 노트 ${count}개 도착 시간 조정 (${deltaMs > 0 ? "+" : ""}${deltaMs}ms)`);
}

el("btnNudgeNoteLeft").addEventListener("click", (e) => {
  nudgeSelectedNotesArrivalTime(e.shiftKey ? -100 : -10);
});
el("btnNudgeNoteRight").addEventListener("click", (e) => {
  nudgeSelectedNotesArrivalTime(e.shiftKey ? 100 : 10);
});

window.addEventListener("keydown", (e) => {
  const tag = document.activeElement?.tagName;
  const isFormField = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";

  if (e.code === "Space") {
    if (isFormField) return;
    e.preventDefault();
    stampSingleAtCurrentTime();
    return;
  }

  if (e.key === "ArrowUp") {
    if (isFormField) return;
    e.preventDefault();
    movePlaybackTime(e.shiftKey ? 500 : 50);
    return;
  }

  if (e.key === "ArrowDown") {
    if (isFormField) return;
    e.preventDefault();
    movePlaybackTime(e.shiftKey ? -500 : -50);
    return;
  }

  if (e.key === "ArrowLeft") {
    if (isFormField) return;
    e.preventDefault();
    nudgeSelectedNotesArrivalTime(e.shiftKey ? -100 : -10);
    return;
  }

  if (e.key === "ArrowRight") {
    if (isFormField) return;
    e.preventDefault();
    nudgeSelectedNotesArrivalTime(e.shiftKey ? 100 : 10);
    return;
  }

  const primary = getPrimaryNote();
  if (!isFormField && primary && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (e.key === "Backspace") {
      e.preventDefault();
      primary.lyric = (primary.lyric || "").slice(0, -1);
      refreshAll();
      setStatus(`#${getNoteNumberMap().get(primary.id)} 가사 메모: "${primary.lyric}"`);
      return;
    }
    if (e.key.length === 1) {
      e.preventDefault();
      primary.lyric = (primary.lyric || "") + e.key;
      refreshAll();
      setStatus(`#${getNoteNumberMap().get(primary.id)} 가사 메모: "${primary.lyric}"`);
    }
  }
});

el("btnGenerateEven").addEventListener("click", () => {
  const startMs = Math.max(0, Math.round(Number(el("spanStartMs").value) || 0));
  const endMs = Math.max(startMs, Math.round(Number(el("spanEndMs").value) || startMs));
  const count = Math.max(1, Math.min(512, parseInt(el("spanCount").value, 10) || 1));

  const times = [];
  if (count === 1) {
    times.push(startMs);
  } else {
    for (let k = 0; k < count; k++) {
      const t = Math.round(startMs + (k * (endMs - startMs)) / (count - 1));
      times.push(t);
    }
  }

  let lastCreated = null;
  for (const tMs of times) {
    const note = createNoteAtTime(tMs, false);
    state.notes.push(note);
    lastCreated = note;
  }
  if (lastCreated) {
    state.selectedIds = [lastCreated.id];
    state.primarySelectedId = lastCreated.id;
  }

  refreshAll();
  setStatus(`${startMs}ms ~ ${endMs}ms 구간에 ${count}개 균등 생성 완료`);
});

function applyTypeToNote(n, newType, zoneOverride = null) {
  const zone = zoneOverride || n.zone || "line";
  const pos = n.pos ?? 0.5;
  const bounce = n.bounce || "none";
  n.type = newType;
  n.zone = zone;
  n.pos = pos;
  n.bounce = bounce;

  if (newType === "long") {
    n.endMs = Math.max(n.timeMs + 10, n.endMs ?? n.timeMs + 600);
    delete n.intervalMs;
    delete n.count;
    delete n.connectSegments;
    delete n.scope;
    delete n.targets;
    delete n.sparkle;
  } else if (newType === "chain") {
    n.intervalMs = n.intervalMs ?? 150;
    n.count = n.count ?? 3;
    n.connectSegments = true;
    delete n.endMs;
    delete n.scope;
    delete n.targets;
    delete n.sparkle;
  } else if (newType === "multi") {
    const scope = zone === "front_left" || zone === "front_right"
      ? "front"
      : (el("attrMultiScope").value === "front" ? "front" : "line");
    const targets = buildMultiTargets(scope, el("attrMultiLinePos").value, pos, bounce);
    n.scope = scope;
    n.zone = targets[0]?.zone || zone;
    n.sparkle = true;
    n.targets = targets;
    delete n.endMs;
    delete n.intervalMs;
    delete n.count;
    delete n.connectSegments;
  } else {
    delete n.endMs;
    delete n.intervalMs;
    delete n.count;
    delete n.connectSegments;
    delete n.scope;
    delete n.targets;
    delete n.sparkle;
  }
}

el("btnApplyBatch").addEventListener("click", () => {
  if (state.checkedIds.length === 0) return;

  const bType = el("batchType").value;
  const bZone = el("batchZone").value;
  const bBounce = el("batchBounce").value;

  const rawPos = el("batchPos").value.trim();
  const hasPos = rawPos !== "" && !Number.isNaN(Number(rawPos));
  const bPos = hasPos ? Math.max(0, Math.min(1, Number(rawPos))) : null;

  const bTimeShift = Math.round(Number(el("batchTimeShift").value) || 0);

  const rawLongDur = el("batchLongDur").value.trim();
  const hasLongDur = rawLongDur !== "" && !Number.isNaN(Number(rawLongDur));
  const bLongDur = hasLongDur ? Math.max(10, Math.round(Number(rawLongDur))) : null;

  const rawChainInterval = el("batchChainInterval").value.trim();
  const hasChainInterval = rawChainInterval !== "" && !Number.isNaN(Number(rawChainInterval));
  const bChainInterval = hasChainInterval ? Math.max(10, Math.round(Number(rawChainInterval))) : null;

  const rawChainCount = el("batchChainCount").value.trim();
  const hasChainCount = rawChainCount !== "" && !Number.isNaN(parseInt(rawChainCount, 10));
  const bChainCount = hasChainCount ? Math.max(2, Math.min(64, parseInt(rawChainCount, 10))) : null;

  const bMultiScope = el("batchMultiScope").value;
  const rawMultiLinePos = el("batchMultiLinePos").value.trim();
  const hasMultiLinePos = rawMultiLinePos !== "";

  const checkedSet = new Set(state.checkedIds);
  let count = 0;

  for (const n of state.notes) {
    if (!checkedSet.has(n.id)) continue;

    if (bTimeShift !== 0) {
      const prevTime = n.timeMs;
      const nextTime = Math.max(0, n.timeMs + bTimeShift);
      const actualDelta = nextTime - prevTime;
      n.timeMs = nextTime;
      if (n.type === "long" && typeof n.endMs === "number") {
        n.endMs = Math.max(n.timeMs + 10, n.endMs + actualDelta);
      }
    }

    if (bZone !== "__keep__") {
      n.zone = bZone;
    }
    if (hasPos) {
      n.pos = bPos;
    }
    if (bBounce !== "__keep__") {
      n.bounce = bBounce;
      if (n.type === "multi" && Array.isArray(n.targets) && n.targets[0]) {
        n.targets[0].bounce = bBounce;
      }
    }

    if (bType !== "__keep__") {
      applyTypeToNote(n, bType, bZone !== "__keep__" ? bZone : null);
    }

    if (n.type === "long" && hasLongDur) {
      n.endMs = n.timeMs + bLongDur;
    }

    if (n.type === "chain") {
      if (hasChainInterval) n.intervalMs = bChainInterval;
      if (hasChainCount) n.count = bChainCount;
    }

    if (n.type === "multi" && (bMultiScope !== "__keep__" || hasMultiLinePos)) {
      const scope = bMultiScope !== "__keep__" ? bMultiScope : (n.scope || "line");
      const currentLineStr = (n.targets || [])
        .filter((t) => t.zone === "line")
        .map((t) => t.pos ?? 0.5)
        .join(", ");
      const lineStr = hasMultiLinePos ? rawMultiLinePos : (currentLineStr || "0.25, 0.75");
      n.scope = scope;
      n.zone = scope === "front" ? "front_left" : "line";
      n.targets = buildMultiTargets(scope, lineStr, n.pos ?? 0.5, n.bounce || "none");
    }

    count++;
  }

  el("batchTimeShift").value = "0";

  refreshAll();
  setStatus(`체크된 ${count}개 노트에 일괄 속성을 적용했습니다.`);
});

// --- 랜덤 일괄 설정 (벽 반사 랜덤 / 라인 도착 위치 랜덤) ---
function getBatchTargetSet() {
  const ids = state.checkedIds.length > 0 ? state.checkedIds : state.selectedIds;
  return new Set(ids);
}

function pickRandomBounce() {
  const opts = ["none", "left", "right"];
  return opts[Math.floor(Math.random() * opts.length)];
}

function pickRandomLinePos(excludeList = []) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const val = Number((0.1 + Math.random() * 0.8).toFixed(2));
    if (excludeList.every((p) => Math.abs(p - val) >= 0.15)) {
      return val;
    }
  }
  return Number((0.1 + Math.random() * 0.8).toFixed(2));
}

el("btnBatchRandomBounce")?.addEventListener("click", () => {
  const targetSet = getBatchTargetSet();
  if (targetSet.size === 0) return;

  let count = 0;
  for (const n of state.notes) {
    if (!targetSet.has(n.id)) continue;
    const b = pickRandomBounce();
    n.bounce = b;
    if (n.type === "multi" && Array.isArray(n.targets)) {
      n.targets.forEach((t) => {
        t.bounce = pickRandomBounce();
      });
    }
    count++;
  }

  refreshAll();
  setStatus(`${count}개 노트의 벽 반사를 랜덤으로 설정했습니다.`);
});

el("btnBatchRandomPos")?.addEventListener("click", () => {
  const targetSet = getBatchTargetSet();
  if (targetSet.size === 0) return;

  let count = 0;
  for (const n of state.notes) {
    if (!targetSet.has(n.id)) continue;

    if (n.type === "multi" && Array.isArray(n.targets)) {
      const used = [];
      let changed = false;
      n.targets.forEach((t) => {
        if ((t.zone || "line") === "line") {
          const p = pickRandomLinePos(used);
          used.push(p);
          t.pos = p;
          changed = true;
        }
      });
      if (changed) {
        n.pos = used[0];
        count++;
      }
    } else if ((n.zone || "line") === "line") {
      n.pos = pickRandomLinePos();
      count++;
    }
  }

  refreshAll();
  setStatus(`라인 노트 ${count}개의 도착 위치(pos)를 랜덤으로 설정했습니다.`);
});

el("btnDeleteChecked").addEventListener("click", () => {
  if (state.checkedIds.length === 0) return;
  const delSet = new Set(state.checkedIds);
  const delCount = delSet.size;
  state.notes = state.notes.filter((n) => !delSet.has(n.id));
  state.checkedIds = [];
  state.selectedIds = state.selectedIds.filter((id) => !delSet.has(id));
  if (state.primarySelectedId && delSet.has(state.primarySelectedId)) {
    state.primarySelectedId = state.selectedIds[0] || null;
  }
  refreshAll();
  setStatus(`체크된 ${delCount}개 노트를 삭제했습니다.`);
});

el("btnDeleteSingle").addEventListener("click", () => {
  const targetId = state.primarySelectedId || state.selectedIds[0];
  if (!targetId) return;
  state.notes = state.notes.filter((n) => n.id !== targetId);
  state.checkedIds = state.checkedIds.filter((id) => id !== targetId);
  state.selectedIds = state.selectedIds.filter((id) => id !== targetId);
  if (state.primarySelectedId === targetId) {
    state.primarySelectedId = state.selectedIds[0] || null;
  }
  refreshAll();
  setStatus("선택된 노트를 삭제했습니다.");
});

el("btnCheckAll").addEventListener("click", () => {
  state.checkedIds = state.notes.map((n) => n.id);
  refreshAll();
  setStatus(`전체 ${state.checkedIds.length}개 노트를 체크했습니다.`);
});

el("btnUncheckAll").addEventListener("click", () => {
  state.checkedIds = [];
  refreshAll();
  setStatus("모든 체크를 해제했습니다.");
});

el("btnClearAll").addEventListener("click", () => {
  state.notes = [];
  state.checkedIds = [];
  state.selectedIds = [];
  state.primarySelectedId = null;
  clearLocalStorage();
  refreshAll();
  setStatus("모든 노트를 삭제하고 localStorage 저장본도 비웠습니다.");
});

function getPrimaryNote() {
  return state.notes.find((n) => n.id === state.primarySelectedId) || null;
}

function syncAttrForm() {
  const chkCount = state.checkedIds.length;
  const batchPanel = el("batchPanel");
  if (chkCount >= 1) {
    batchPanel.style.display = "flex";
    el("batchCountText").textContent = String(chkCount);
  } else {
    batchPanel.style.display = "none";
  }

  const n = getPrimaryNote();
  if (!n) {
    el("noSelectionMsg").style.display = "block";
    el("attrForm").style.display = "none";
    return;
  }
  el("noSelectionMsg").style.display = "none";
  el("attrForm").style.display = "flex";

  el("attrType").value = n.type;
  el("attrZone").value = n.zone || "line";
  el("attrTimeMs").value = String(n.timeMs);
  el("attrPos").value = String(n.pos ?? 0.5);
  el("attrBounce").value = n.bounce || "none";
  el("attrLyric").value = n.lyric || "";

  el("attrLongGroup").style.display = n.type === "long" ? "grid" : "none";
  el("attrChainGroup").style.display = n.type === "chain" ? "grid" : "none";
  el("attrMultiGroup").style.display = n.type === "multi" ? "block" : "none";

  if (n.type === "long") {
    el("attrEndMs").value = String(n.endMs ?? n.timeMs + 600);
    el("attrLongDur").value = String((n.endMs ?? n.timeMs + 600) - n.timeMs);
  } else if (n.type === "chain") {
    el("attrIntervalMs").value = String(n.intervalMs ?? 150);
    el("attrCount").value = String(n.count ?? 3);
  } else if (n.type === "multi") {
    const hasFront = (n.targets || []).some((t) => t.zone === "front_left" || t.zone === "front_right");
    const scope = n.scope === "front" || hasFront ? "front" : "line";
    el("attrMultiScope").value = scope;
    const lineTargets = (n.targets || []).filter((t) => t.zone === "line");
    el("attrMultiLinePos").value = (lineTargets.length ? lineTargets : [{ pos: 0.25 }, { pos: 0.75 }])
      .map((t) => t.pos ?? 0.5)
      .join(", ");
  }
}

function applyAttrChangesFromForm() {
  const n = getPrimaryNote();
  if (!n) return;

  const newType = el("attrType").value;
  const newZone = el("attrZone").value;
  const newTimeMs = Math.max(0, Math.round(Number(el("attrTimeMs").value) || 0));
  const newPos = Math.max(0, Math.min(1, Number(el("attrPos").value) || 0.5));
  const newBounce = el("attrBounce").value;
  const newLyric = el("attrLyric").value;

  n.type = newType;
  n.timeMs = newTimeMs;
  n.zone = newZone;
  n.pos = newPos;
  n.bounce = newBounce;
  n.lyric = newLyric;

  if (newType === "long") {
    const endVal = Math.round(Number(el("attrEndMs").value) || newTimeMs + 600);
    n.endMs = Math.max(newTimeMs + 10, endVal);
    delete n.intervalMs;
    delete n.count;
    delete n.connectSegments;
    delete n.scope;
    delete n.targets;
    delete n.sparkle;
  } else if (newType === "chain") {
    n.intervalMs = Math.max(10, Math.round(Number(el("attrIntervalMs").value) || 150));
    n.count = Math.max(2, Math.min(64, parseInt(el("attrCount").value, 10) || 3));
    n.connectSegments = true;
    delete n.endMs;
    delete n.scope;
    delete n.targets;
    delete n.sparkle;
  } else if (newType === "multi") {
    const scope = el("attrMultiScope").value === "front" ? "front" : "line";
    const targets = buildMultiTargets(scope, el("attrMultiLinePos").value, newPos, newBounce);
    n.scope = scope;
    n.zone = scope === "front" ? "front_left" : "line";
    n.sparkle = true;
    n.targets = targets;
    delete n.endMs;
    delete n.intervalMs;
    delete n.count;
    delete n.connectSegments;
  } else {
    delete n.endMs;
    delete n.intervalMs;
    delete n.count;
    delete n.connectSegments;
    delete n.scope;
    delete n.targets;
    delete n.sparkle;
  }

  refreshAll();
}

[
  "attrType",
  "attrZone",
  "attrTimeMs",
  "attrPos",
  "attrBounce",
  "attrLyric",
  "attrEndMs",
  "attrIntervalMs",
  "attrCount",
  "attrMultiScope",
  "attrMultiLinePos"
].forEach((id) => {
  el(id).addEventListener("input", applyAttrChangesFromForm);
  el(id).addEventListener("change", applyAttrChangesFromForm);
});

el("attrLongDur").addEventListener("input", () => {
  const n = getPrimaryNote();
  if (!n || n.type !== "long") return;
  const dur = Math.max(10, Math.round(Number(el("attrLongDur").value) || 600));
  n.endMs = n.timeMs + dur;
  el("attrEndMs").value = String(n.endMs);
  refreshAll();
});

el("btnAttrMinus10").addEventListener("click", (e) => nudgeSelectedNotesArrivalTime(e.shiftKey ? -100 : -10));
el("btnAttrPlus10").addEventListener("click", (e) => nudgeSelectedNotesArrivalTime(e.shiftKey ? 100 : 10));

el("btnAttrJumpToNote").addEventListener("click", () => {
  const n = getPrimaryNote();
  if (!n) return;
  jumpToNoteTime(n);
  refreshAll();
  scrollListToNote(n.id);
  setStatus(`${n.timeMs}ms 위치로 이동했습니다.`);
});

// --- 캔버스 렌더링 ---
const canvas = el("stage");
const ctx = canvas.getContext("2d");

function getGeometry() {
  const w = canvas.width;
  const h = canvas.height;
  const padX = 36;
  const lineY = h * 0.84;
  const bandHalf = 18;
  const frontY = h * 0.44;
  const frontLeft = { x: w * 0.25, y: frontY, r: 26 };
  const frontRight = { x: w * 0.75, y: frontY, r: 26 };
  const spawnY = 48;
  return { w, h, padX, lineY, bandHalf, frontLeft, frontRight, spawnY };
}

function targetCoord(zone, pos, bounce, progress, geom) {
  let destX;
  let destY;

  if (zone === "front_left") {
    destX = geom.frontLeft.x;
    destY = geom.frontLeft.y;
  } else if (zone === "front_right") {
    destX = geom.frontRight.x;
    destY = geom.frontRight.y;
  } else {
    destX = geom.padX + (geom.w - geom.padX * 2) * (pos ?? 0.5);
    destY = geom.lineY;
  }

  const startX = destX;
  const startY = geom.spawnY;

  if (!bounce || bounce === "none") {
    return {
      x: startX + (destX - startX) * progress,
      y: startY + (destY - startY) * progress
    };
  }

  const wallX = bounce === "left" ? geom.padX : geom.w - geom.padX;
  const wallY = geom.spawnY + (destY - geom.spawnY) * 0.5;
  if (progress <= 0.5) {
    const t = progress / 0.5;
    return { x: startX + (wallX - startX) * t, y: startY + (wallY - startY) * t };
  } else {
    const t = (progress - 0.5) / 0.5;
    return { x: wallX + (destX - wallX) * t, y: wallY + (destY - wallY) * t };
  }
}

function drawDotLabel(x, y, radius, seqNum, lyric, isSelected) {
  const lyricTrim = (lyric || "").trim();
  const label = lyricTrim ? `#${seqNum} · ${lyricTrim}` : `#${seqNum}`;
  ctx.save();
  ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";

  const textX = x + radius + 6;
  const textY = y;
  const metrics = ctx.measureText(label);
  const padX = 4;
  const boxW = metrics.width + padX * 2;
  const boxH = 16;

  ctx.fillStyle = isSelected ? "rgba(253, 224, 71, 0.2)" : "rgba(11, 15, 23, 0.78)";
  ctx.strokeStyle = isSelected ? "rgba(253, 224, 71, 0.8)" : "rgba(148, 163, 184, 0.28)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(textX - padX, textY - boxH / 2, boxW, boxH, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isSelected ? "#fde047" : "#e2e8f0";
  ctx.fillText(label, textX, textY);
  ctx.restore();
}

function drawDot(x, y, opts) {
  const {
    radius = 12,
    isSelected = false,
    isJustHit = false,
    isSparkle = false,
    baseColor = "#38bdf8",
    timeSec = 0,
    seqNum = null,
    lyric = "",
    showLabel = false
  } = opts;

  ctx.save();
  if (isJustHit) {
    ctx.shadowColor = "#fde047";
    ctx.shadowBlur = 22;
  } else if (isSparkle) {
    const pulse = 0.65 + 0.35 * Math.sin(timeSec * 24);
    ctx.shadowColor = "#f472b6";
    ctx.shadowBlur = 16 * pulse;
  } else if (isSelected) {
    ctx.shadowColor = "#fde047";
    ctx.shadowBlur = 14;
  }

  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = isJustHit ? "#fde047" : baseColor;
  ctx.fill();

  ctx.lineWidth = isJustHit ? 3 : isSelected ? 2.5 : 1.5;
  ctx.strokeStyle = isJustHit ? "#ffffff" : isSelected ? "#fde047" : isSparkle ? "#fbcfe8" : "#e2e8f0";
  ctx.stroke();

  if (isSparkle) {
    ctx.beginPath();
    ctx.arc(x, y, radius + 5, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(244, 114, 182, 0.8)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  ctx.restore();

  if (showLabel && seqNum !== null) {
    drawDotLabel(x, y, radius, seqNum, lyric, isSelected);
  }
}

function renderStage() {
  const geom = getGeometry();
  const approachMs = Math.max(200, Number(el("metaApproachMs").value) || 2200);
  const nowMs = state.currentMs;
  const nowSec = nowMs / 1000;
  const selectedSet = new Set(state.selectedIds);
  const checkedSet = new Set(state.checkedIds);
  const seqMap = getNoteNumberMap();

  ctx.clearRect(0, 0, geom.w, geom.h);

  ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(geom.padX, geom.spawnY);
  ctx.lineTo(geom.padX, geom.lineY);
  ctx.moveTo(geom.w - geom.padX, geom.spawnY);
  ctx.lineTo(geom.w - geom.padX, geom.lineY);
  ctx.stroke();

  [geom.frontLeft, geom.frontRight].forEach((fz, idx) => {
    ctx.beginPath();
    ctx.arc(fz.x, fz.y, fz.r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(56, 189, 248, 0.08)";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(125, 211, 252, 0.55)";
    ctx.stroke();

    ctx.fillStyle = "rgba(226, 232, 240, 0.65)";
    ctx.font = "11px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(idx === 0 ? "FRONT L" : "FRONT R", fz.x, fz.y + 4);
  });

  ctx.fillStyle = "rgba(56, 189, 248, 0.09)";
  ctx.fillRect(geom.padX, geom.lineY - geom.bandHalf, geom.w - geom.padX * 2, geom.bandHalf * 2);

  ctx.strokeStyle = "rgba(148, 163, 184, 0.65)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(geom.padX, geom.lineY - geom.bandHalf);
  ctx.lineTo(geom.w - geom.padX, geom.lineY - geom.bandHalf);
  ctx.moveTo(geom.padX, geom.lineY + geom.bandHalf);
  ctx.lineTo(geom.w - geom.padX, geom.lineY + geom.bandHalf);
  ctx.stroke();

  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(geom.padX, geom.lineY);
  ctx.lineTo(geom.w - geom.padX, geom.lineY);
  ctx.stroke();

  state.notes.forEach((n) => {
    const seqNum = seqMap.get(n.id) ?? null;
    const isSelected = selectedSet.has(n.id) || checkedSet.has(n.id);
    const isJustHit = Math.abs(nowMs - n.timeMs) <= 25 && (state.isPlaying || selectedSet.has(n.id));

    if (n.type === "chain") {
      const pts = [];
      for (let k = 0; k < n.count; k++) {
        const hitMs = n.timeMs + k * n.intervalMs;
        const prog = 1 - (hitMs - nowMs) / approachMs;
        if (prog >= -0.25 && prog <= 1.15) {
          const c = targetCoord(n.zone, n.pos, n.bounce, prog, geom);
          pts.push({ ...c, hitMs });
        }
      }
      if (pts.length >= 2) {
        ctx.save();
        ctx.strokeStyle = "#fb923c";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();
        ctx.restore();
      }
      pts.forEach((p, idx) => {
        const hitNow = Math.abs(nowMs - p.hitMs) <= 25 && (state.isPlaying || selectedSet.has(n.id));
        drawDot(p.x, p.y, {
          radius: 10,
          isSelected,
          isJustHit: hitNow,
          baseColor: "#fb923c",
          timeSec: nowSec,
          seqNum,
          lyric: n.lyric,
          showLabel: idx === 0
        });
      });
      return;
    }

    if (n.type === "long") {
      const progStart = 1 - (n.timeMs - nowMs) / approachMs;
      const progEnd = 1 - ((n.endMs ?? n.timeMs + 600) - nowMs) / approachMs;
      if (progEnd >= -0.25 && progStart <= 1.15) {
        const cStart = targetCoord(n.zone, n.pos, n.bounce, Math.max(0, progStart), geom);
        const cEnd = targetCoord(n.zone, n.pos, n.bounce, Math.max(0, progEnd), geom);
        ctx.save();
        ctx.strokeStyle = "rgba(52, 211, 153, 0.75)";
        ctx.lineWidth = 10;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(cStart.x, cStart.y);
        ctx.lineTo(cEnd.x, cEnd.y);
        ctx.stroke();
        ctx.restore();

        drawDot(cStart.x, cStart.y, {
          radius: 12,
          isSelected,
          isJustHit,
          baseColor: "#34d399",
          timeSec: nowSec,
          seqNum,
          lyric: n.lyric,
          showLabel: true
        });
      }
      return;
    }

    if (n.type === "multi") {
      const prog = 1 - (n.timeMs - nowMs) / approachMs;
      if (prog >= -0.25 && prog <= 1.15) {
        const targetList = Array.isArray(n.targets) && n.targets.length > 0
          ? n.targets
          : [{ zone: "line", pos: 0.25, bounce: "none" }, { zone: "line", pos: 0.75, bounce: "none" }];
        const coords = targetList.map((t) => targetCoord(t.zone || "line", t.pos, t.bounce, prog, geom));
        if (coords.length >= 2) {
          ctx.save();
          ctx.strokeStyle = "rgba(244, 114, 182, 0.65)";
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(coords[0].x, coords[0].y);
          for (let i = 1; i < coords.length; i++) ctx.lineTo(coords[i].x, coords[i].y);
          ctx.stroke();
          ctx.restore();
        }
        coords.forEach((c, idx) => {
          drawDot(c.x, c.y, {
            radius: 12,
            isSelected,
            isJustHit,
            isSparkle: true,
            baseColor: "#f472b6",
            timeSec: nowSec,
            seqNum,
            lyric: n.lyric,
            showLabel: idx === 0
          });
        });
      }
      return;
    }

    const prog = 1 - (n.timeMs - nowMs) / approachMs;
    if (prog >= -0.25 && prog <= 1.15) {
      const c = targetCoord(n.zone, n.pos, n.bounce, prog, geom);
      drawDot(c.x, c.y, {
        radius: 12,
        isSelected,
        isJustHit,
        baseColor: "#38bdf8",
        timeSec: nowSec,
        seqNum,
        lyric: n.lyric,
        showLabel: true
      });
    }
  });

  el("clockMs").textContent = `${nowMs} ms`;
  el("clockSec").textContent = `${(nowMs / 1000).toFixed(3)} s`;
}

canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const stepMs = e.shiftKey ? 500 : 50;
    const dir = e.deltaY > 0 ? 1 : -1;
    movePlaybackTime(dir * stepMs);
  },
  { passive: false }
);

canvas.addEventListener(
  "touchstart",
  (e) => {
    if (e.touches.length === 1) {
      state.touchScrollActive = true;
      state.lastTouchY = e.touches[0].clientY;
    }
  },
  { passive: true }
);

canvas.addEventListener(
  "touchmove",
  (e) => {
    if (!state.touchScrollActive || e.touches.length !== 1) return;
    const curY = e.touches[0].clientY;
    const dy = state.lastTouchY - curY;
    state.lastTouchY = curY;
    if (Math.abs(dy) >= 2) {
      movePlaybackTime(Math.round(dy * 4));
    }
  },
  { passive: true }
);

canvas.addEventListener("touchend", () => {
  state.touchScrollActive = false;
});

canvas.addEventListener("pointerdown", (e) => {
  const rect = canvas.getBoundingClientRect();
  const px = (e.clientX - rect.left) * (canvas.width / rect.width);
  const py = (e.clientY - rect.top) * (canvas.height / rect.height);
  const geom = getGeometry();
  const approachMs = Math.max(200, Number(el("metaApproachMs").value) || 2200);
  const seqMap = getNoteNumberMap();

  for (const n of state.notes) {
    const candidateCoords = [];

    if (n.type === "chain") {
      for (let k = 0; k < (n.count || 1); k++) {
        const hitMs = n.timeMs + k * (n.intervalMs || 0);
        const prog = 1 - (hitMs - state.currentMs) / approachMs;
        if (prog >= -0.25 && prog <= 1.15) {
          candidateCoords.push(targetCoord(n.zone, n.pos, n.bounce, prog, geom));
        }
      }
    } else if (n.type === "multi") {
      const prog = 1 - (n.timeMs - state.currentMs) / approachMs;
      if (prog >= -0.25 && prog <= 1.15) {
        const tList = Array.isArray(n.targets) && n.targets.length > 0
          ? n.targets
          : [{ zone: "line", pos: 0.25, bounce: "none" }, { zone: "line", pos: 0.75, bounce: "none" }];
        for (const t of tList) {
          candidateCoords.push(targetCoord(t.zone || "line", t.pos, t.bounce, prog, geom));
        }
      }
    } else {
      const prog = 1 - (n.timeMs - state.currentMs) / approachMs;
      if (prog >= -0.25 && prog <= 1.15) {
        candidateCoords.push(targetCoord(n.zone, n.pos, n.bounce, prog, geom));
      }
    }

    const hit = candidateCoords.some((c) => Math.hypot(px - c.x, py - c.y) <= 22);
    if (hit) {
      const nextSel = new Set(e.shiftKey ? state.selectedIds : []);
      if (e.shiftKey && nextSel.has(n.id)) {
        nextSel.delete(n.id);
      } else {
        nextSel.add(n.id);
      }
      state.selectedIds = [...nextSel];
      state.primarySelectedId = state.selectedIds.includes(n.id)
        ? n.id
        : (state.selectedIds[state.selectedIds.length - 1] || null);
      refreshAll();
      if (state.primarySelectedId) {
        scrollListToNote(state.primarySelectedId);
      }
      const num = seqMap.get(n.id) || "";
      setStatus(`${n.type} #${num} 선택 (총 ${state.selectedIds.length}개 선택됨) · 타이핑으로 가사 입력 가능`);
      return;
    }
  }
});

function refreshNoteList() {
  syncSelectionValidity();
  const sorted = getSortedNotes();
  el("noteCountLabel").textContent = String(sorted.length);
  el("checkedCountLabel").textContent = String(state.checkedIds.length);
  const checkedSet = new Set(state.checkedIds);
  const selectedSet = new Set(state.selectedIds);
  const wrap = el("noteList");
  wrap.innerHTML = "";

  sorted.forEach((n, idx) => {
    const seqNum = idx + 1;
    const div = document.createElement("div");
    div.className = "note-item" + (selectedSet.has(n.id) ? " active" : "");
    div.setAttribute("data-note-id", n.id);

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = checkedSet.has(n.id);
    checkbox.title = "일괄 변경 대상 체크";
    checkbox.addEventListener("change", (e) => {
      const next = new Set(state.checkedIds);
      if (e.target.checked) {
        next.add(n.id);
      } else {
        next.delete(n.id);
      }
      state.checkedIds = [...next];
      refreshAll();
    });

    const desc =
      n.type === "multi"
        ? n.scope === "front"
          ? "multi(front L/R)"
          : `multi(${(n.targets || []).map((t) => t.pos).join(",")})`
        : n.zone === "line"
        ? `line@${(n.pos ?? 0.5).toFixed(2)}`
        : n.zone;

    const metaBtn = document.createElement("button");
    metaBtn.type = "button";
    metaBtn.className = "note-meta-btn";
    metaBtn.innerHTML = `
      <span>#${seqNum}</span>
      <span class="tag tag-${n.type}">${n.type}</span>
      <b>${n.timeMs}ms</b>
      <span style="color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">· ${desc}${n.bounce && n.bounce !== "none" ? ` [${n.bounce}]` : ""}</span>
    `;
    metaBtn.addEventListener("click", () => {
      jumpToNoteTime(n);
      refreshAll();
      scrollListToNote(n.id);
      setStatus(`노트 #${seqNum} (${n.timeMs}ms) 위치로 이동했습니다.`);
    });

    const lyricInput = document.createElement("input");
    lyricInput.type = "text";
    lyricInput.className = "note-lyric-input";
    lyricInput.placeholder = "가사 메모...";
    lyricInput.value = n.lyric || "";
    lyricInput.addEventListener("input", (e) => {
      n.lyric = e.target.value;
      if (n.id === state.primarySelectedId && el("attrLyric")) {
        el("attrLyric").value = n.lyric;
      }
      saveToLocalStorage();
      refreshJsPreview();
      renderStage();
    });

    div.appendChild(checkbox);
    div.appendChild(metaBtn);
    div.appendChild(lyricInput);
    wrap.appendChild(div);
  });
}

function refreshJsPreview() {
  const payload = {
    meta: {
      title: el("metaTitle").value.trim() || "Song A",
      audio: el("metaAudioPath").value.trim() || "./audio/a.mp3",
      approachMs: Math.max(200, Math.round(Number(el("metaApproachMs").value) || 2200))
    },
    notes: getSortedNotes()
  };
  el("jsPreview").value = `window.SONG_CHART_A = ${JSON.stringify(payload, null, 2)};\n`;
}

function refreshAll() {
  syncSeekBar();
  refreshNoteList();
  syncAttrForm();
  refreshJsPreview();
  saveToLocalStorage();
  renderStage();
}

el("btnRefreshJs").addEventListener("click", refreshJsPreview);

el("btnCopyJs").addEventListener("click", async () => {
  refreshJsPreview();
  try {
    await navigator.clipboard.writeText(el("jsPreview").value);
    setStatus("a.js 코드를 클립보드에 복사했습니다.");
  } catch {
    setStatus("클립보드 복사에 실패했습니다.");
  }
});

el("btnDownloadJs").addEventListener("click", () => {
  refreshJsPreview();
  const blob = new Blob([el("jsPreview").value], { type: "application/javascript;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "a.js";
  a.click();
  URL.revokeObjectURL(url);
  setStatus("a.js 파일을 다운로드했습니다.");
});

function triggerCrossedNoteBeeps(fromMs, toMs) {
  if (toMs <= fromMs) return;
  for (const n of state.notes) {
    if (n.type === "chain") {
      const count = Math.max(1, n.count || 1);
      const interval = Math.max(1, n.intervalMs || 0);
      for (let k = 0; k < count; k++) {
        const hitMs = n.timeMs + k * interval;
        if (hitMs > fromMs && hitMs <= toMs) {
          playJustBeep(k === 0 ? 1180 : 920);
        }
      }
    } else {
      if (n.timeMs > fromMs && n.timeMs <= toMs) {
        playJustBeep(n.type === "multi" ? 1320 : 1046);
      }
    }
  }
}

function tick(now) {
  if (state.isPlaying) {
    state.prevMs = state.currentMs;
    if (audioEl.src && !audioEl.paused && !audioEl.ended) {
      state.currentMs = Math.round(audioEl.currentTime * 1000);
    } else if (state.lastPerfNow !== null) {
      state.currentMs += Math.round((now - state.lastPerfNow) * state.playbackRate);
    }
    state.lastPerfNow = now;

    triggerCrossedNoteBeeps(state.prevMs, state.currentMs);

    el("clockMs").textContent = `${state.currentMs} ms`;
    el("clockSec").textContent = `${(state.currentMs / 1000).toFixed(3)} s`;
    if (!state.isScrubbing) {
      syncSeekBar();
    }
  }
  renderStage();
  requestAnimationFrame(tick);
}

const restored = loadFromLocalStorage();
refreshAll();
if (state.primarySelectedId) {
  scrollListToNote(state.primarySelectedId);
}
if (restored && state.notes.length > 0) {
  setStatus(`localStorage에서 저장된 노트 ${state.notes.length}개를 복원했습니다.`);
}
requestAnimationFrame(tick);