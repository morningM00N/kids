window.REFLEC_CHARTS = window.REFLEC_CHARTS || [];

(() => {
  const BEAT = 60000 / 128; // 468.75ms
  const b = (n) => Math.round(1800 + n * BEAT);

  window.REFLEC_CHARTS.push({
    meta: {
      id: "tmp1",
      title: "DEMO - Cross Rally (128 BPM)",
      audio: "__DEMO_SYNTH__", // 실제 곡은 "./audio/song1.mp3" 형태로 지정
      bpm: 128,
      approachMs: 1300,
      durationMs: Math.round(1800 + 48 * BEAT)
    },
    notes: [
      // 1~8박: 양쪽 교차 사선 랠리
      { id: "d1", side: "bottom", type: "single", zone: "line", startPos: 0.80, pos: 0.25, bounce: "none", timeMs: b(0) },
      { id: "d2", side: "top",    type: "single", zone: "line", startPos: 0.25, pos: 0.78, bounce: "none", timeMs: b(1) },
      { id: "d3", side: "bottom", type: "single", zone: "line", startPos: 0.78, pos: 0.30, bounce: "none", timeMs: b(2) },
      { id: "d4", side: "top",    type: "single", zone: "line", startPos: 0.30, pos: 0.70, bounce: "none", timeMs: b(3) },

      // 벽 반사(bounce) 왕복 랠리
      { id: "d5", side: "bottom", type: "single", zone: "line", startPos: 0.35, pos: 0.35, bounce: "left",  timeMs: b(4) },
      { id: "d6", side: "top",    type: "single", zone: "line", startPos: 0.65, pos: 0.65, bounce: "right", timeMs: b(5) },
      { id: "d7", side: "bottom", type: "single", zone: "line", startPos: 0.75, pos: 0.60, bounce: "right", timeMs: b(6) },
      { id: "d8", side: "top",    type: "single", zone: "line", startPos: 0.25, pos: 0.40, bounce: "left",  timeMs: b(7) },

      // 9~12박: 삼각형 2-TOP
      { id: "d9",  side: "bottom", type: "single", zone: "front_left",  startPos: 0.75, pos: 0.14, bounce: "none", timeMs: b(8) },
      { id: "d10", side: "top",    type: "single", zone: "front_right", startPos: 0.25, pos: 0.86, bounce: "none", timeMs: b(9) },
      { id: "d11", side: "bottom", type: "single", zone: "front_right", startPos: 0.20, pos: 0.86, bounce: "none", timeMs: b(10) },
      { id: "d12", side: "top",    type: "single", zone: "front_left",  startPos: 0.80, pos: 0.14, bounce: "none", timeMs: b(11) },

      // 13~16박: 동시치기 (1->2 갈라지기)
      {
        id: "d13", side: "bottom", type: "multi", scope: "line", timeMs: b(12),
        targets: [
          { zone: "line", startPos: 0.70, pos: 0.25, bounce: "none" },
          { zone: "line", startPos: 0.30, pos: 0.75, bounce: "none" }
        ]
      },
      {
        id: "d14", side: "top", type: "multi", scope: "line", timeMs: b(13),
        targets: [
          { zone: "line", startPos: 0.25, pos: 0.75, bounce: "none" },
          { zone: "line", startPos: 0.75, pos: 0.25, bounce: "none" }
        ]
      },
      {
        id: "d15", side: "bottom", type: "multi", scope: "front", timeMs: b(14),
        targets: [
          { zone: "front_left",  startPos: 0.45, pos: 0.14, bounce: "none" },
          { zone: "front_right", startPos: 0.55, pos: 0.86, bounce: "none" }
        ]
      },
      {
        id: "d16", side: "top", type: "multi", scope: "front", timeMs: b(15),
        targets: [
          { zone: "front_left",  startPos: 0.45, pos: 0.14, bounce: "none" },
          { zone: "front_right", startPos: 0.55, pos: 0.86, bounce: "none" }
        ]
      },

      // 17~24박: 양쪽 동시 사선 롱 노트 + 단타
      { id: "d17", side: "bottom", type: "long",   zone: "line", startPos: 0.75, pos: 0.25, bounce: "none", timeMs: b(16), endMs: b(19) },
      { id: "d18", side: "top",    type: "long",   zone: "line", startPos: 0.25, pos: 0.75, bounce: "none", timeMs: b(16), endMs: b(19) },
      { id: "d19", side: "bottom", type: "single", zone: "line", startPos: 0.30, pos: 0.75, bounce: "none", timeMs: b(17.5) },
      { id: "d20", side: "top",    type: "single", zone: "line", startPos: 0.70, pos: 0.25, bounce: "none", timeMs: b(17.5) },

      { id: "d21", side: "bottom", type: "long",   zone: "line", startPos: 0.20, pos: 0.75, bounce: "none", timeMs: b(20), endMs: b(23) },
      { id: "d22", side: "top",    type: "long",   zone: "line", startPos: 0.80, pos: 0.25, bounce: "none", timeMs: b(20), endMs: b(23) },
      { id: "d23", side: "bottom", type: "single", zone: "front_left",  startPos: 0.65, pos: 0.14, bounce: "none", timeMs: b(21.5) },
      { id: "d24", side: "top",    type: "single", zone: "front_right", startPos: 0.35, pos: 0.86, bounce: "none", timeMs: b(21.5) },

      // 25~30박: 사선 체인 연타
      { id: "d25", side: "bottom", type: "chain", zone: "line", startPos: 0.80, pos: 0.25, bounce: "none", timeMs: b(24), intervalMs: Math.round(BEAT / 2), count: 3 },
      { id: "d26", side: "top",    type: "chain", zone: "line", startPos: 0.20, pos: 0.75, bounce: "none", timeMs: b(26), intervalMs: Math.round(BEAT / 2), count: 3 },
      { id: "d27", side: "bottom", type: "single", zone: "front_right", startPos: 0.25, pos: 0.86, bounce: "right", timeMs: b(28) },
      { id: "d28", side: "top",    type: "single", zone: "front_left",  startPos: 0.75, pos: 0.14, bounce: "left",  timeMs: b(29) },

      // 31~38박: 멀티 + 롱
      {
        id: "d29", side: "bottom", type: "multi", scope: "line", timeMs: b(30), endMs: b(33), isLong: true,
        targets: [
          { zone: "line", startPos: 0.40, pos: 0.20, bounce: "none" },
          { zone: "line", startPos: 0.60, pos: 0.80, bounce: "none" }
        ]
      },
      {
        id: "d30", side: "top", type: "multi", scope: "line", timeMs: b(34), endMs: b(37), isLong: true,
        targets: [
          { zone: "line", startPos: 0.40, pos: 0.20, bounce: "none" },
          { zone: "line", startPos: 0.60, pos: 0.80, bounce: "none" }
        ]
      },

      // 39~44박: 피날레
      { id: "d31", side: "bottom", type: "single", zone: "line", startPos: 0.20, pos: 0.30, bounce: "left",  timeMs: b(38) },
      { id: "d32", side: "top",    type: "single", zone: "line", startPos: 0.80, pos: 0.70, bounce: "right", timeMs: b(38) },
      { id: "d33", side: "bottom", type: "single", zone: "line", startPos: 0.80, pos: 0.70, bounce: "right", timeMs: b(39) },
      { id: "d34", side: "top",    type: "single", zone: "line", startPos: 0.20, pos: 0.30, bounce: "left",  timeMs: b(39) },
      { id: "d35", side: "bottom", type: "single", zone: "front_left",  startPos: 0.75, pos: 0.14, bounce: "none", timeMs: b(40) },
      { id: "d36", side: "top",    type: "single", zone: "front_right", startPos: 0.25, pos: 0.86, bounce: "none", timeMs: b(40) },
      { id: "d37", side: "bottom", type: "single", zone: "front_right", startPos: 0.25, pos: 0.86, bounce: "none", timeMs: b(41) },
      { id: "d38", side: "top",    type: "single", zone: "front_left",  startPos: 0.75, pos: 0.14, bounce: "none", timeMs: b(41) },
      {
        id: "d39", side: "bottom", type: "multi", scope: "line", timeMs: b(42),
        targets: [
          { zone: "line", startPos: 0.80, pos: 0.25, bounce: "none" },
          { zone: "line", startPos: 0.20, pos: 0.75, bounce: "none" }
        ]
      },
      {
        id: "d40", side: "top", type: "multi", scope: "line", timeMs: b(42),
        targets: [
          { zone: "line", startPos: 0.80, pos: 0.25, bounce: "none" },
          { zone: "line", startPos: 0.20, pos: 0.75, bounce: "none" }
        ]
      }
    ]
  });
})();