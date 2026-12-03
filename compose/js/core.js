/* ============================================================
   Compose — 웹 작곡·사보 프로그램 (core)
   악보 데이터 모델 · 악기 · 조표 · 템플릿 · 저장소
   ============================================================ */
(function (global) {
  'use strict';

  const TICKS = 1920; // 한 온음표 = 1920 tick (3의 배수라 셋잇단음표도 정수)

  /* ---------- 기본 유틸 ---------- */
  let _uid = 0;
  function uid(p) {
    _uid++;
    return (p || 'id') + '_' + Date.now().toString(36) + '_' + _uid.toString(36);
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function fmtDate(ts) {
    const d = new Date(ts);
    if (isNaN(d)) return '';
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '.' + p(d.getMonth() + 1) + '.' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /* ---------- 조표 ---------- */
  // fifths: -7(Cb) ~ +7(C#)
  const KEY_SIG_NAMES = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
  const MAJOR_TONIC = { '-7': 11, '-6': 6, '-5': 1, '-4': 8, '-3': 3, '-2': 10, '-1': 5, '0': 0, '1': 7, '2': 2, '3': 9, '4': 4, '5': 11, '6': 6, '7': 1 };
  const KEY_KO = {
    '-7': '내림다장조 (C♭)', '-6': '내림사장조 (G♭)', '-5': '내림라장조 (D♭)', '-4': '내림가장조 (A♭)',
    '-3': '내림마장조 (E♭)', '-2': '내림나장조 (B♭)', '-1': '바장조 (F)', '0': '다장조 (C)',
    '1': '사장조 (G)', '2': '라장조 (D)', '3': '가장조 (A)', '4': '마장조 (E)',
    '5': '나장조 (B)', '6': '올림바장조 (F♯)', '7': '올림다장조 (C♯)'
  };
  const MINOR_KO = {
    '-7': '내림가단조 (A♭m)', '-6': '내림마단조 (E♭m)', '-5': '내림나단조 (B♭m)', '-4': '바단조 (Fm)',
    '-3': '다단조 (Cm)', '-2': '사단조 (Gm)', '-1': '라단조 (Dm)', '0': '가단조 (Am)',
    '1': '마단조 (Em)', '2': '나단조 (Bm)', '3': '올림바단조 (F♯m)', '4': '올림다단조 (C♯m)',
    '5': '올림사단조 (G♯m)', '6': '올림라단조 (D♯m)', '7': '올림가단조 (A♯m)'
  };
  const MINOR_TONIC = { '-7': 8, '-6': 3, '-5': 10, '-4': 5, '-3': 0, '-2': 7, '-1': 2, '0': 9, '1': 4, '2': 11, '3': 6, '4': 1, '5': 8, '6': 3, '7': 10 };

  function keyName(fifths, mode) {
    fifths = clamp(parseInt(fifths, 10) || 0, -7, 7);
    return KEY_SIG_NAMES[fifths + 7];
  }
  function keyTonicPc(fifths, mode) {
    fifths = clamp(parseInt(fifths, 10) || 0, -7, 7);
    return mode === 'minor' ? MINOR_TONIC[String(fifths)] : MAJOR_TONIC[String(fifths)];
  }
  function keyLabel(fifths, mode) {
    fifths = clamp(parseInt(fifths, 10) || 0, -7, 7);
    return (mode === 'minor' ? MINOR_KO : KEY_KO)[String(fifths)];
  }

  const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const LETTER_SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const SHARP_ORDER = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
  const FLAT_ORDER = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

  // 조표가 이미 올림/내림하는 음인지 (-1,0,1)
  function keyAlter(fifths, letter) {
    fifths = clamp(parseInt(fifths, 10) || 0, -7, 7);
    if (fifths > 0) return SHARP_ORDER.indexOf(letter) < fifths ? 1 : 0;
    if (fifths < 0) return FLAT_ORDER.indexOf(letter) < -fifths ? -1 : 0;
    return 0;
  }

  // 'f#/4' → {letter:'F', alter:1, octave:4}
  function parseKey(k) {
    const m = /^([a-gA-G])(#{1,2}|b{1,2}|n)?\/(-?\d+)$/.exec(String(k).trim());
    if (!m) return null;
    const letter = m[1].toUpperCase();
    let alter = 0;
    if (m[2] === 'n') alter = 0;
    else if (m[2]) alter = m[2][0] === '#' ? m[2].length : -m[2].length;
    return { letter: letter, alter: alter, octave: parseInt(m[3], 10) };
  }
  function makeKey(letter, alter, octave) {
    let a = alter > 0 ? '#'.repeat(alter) : alter < 0 ? 'b'.repeat(-alter) : '';
    return letter.toLowerCase() + a + '/' + octave;
  }
  // 실제(연주) 음높이 MIDI 번호 — 모델의 keys는 조표가 반영된 표기 음높이
  function keyToMidi(k) {
    const p = parseKey(k);
    if (!p) return 60;
    return (p.octave + 1) * 12 + LETTER_SEMI[p.letter] + p.alter;
  }
  function midiToKey(midi) {
    const oct = Math.floor(midi / 12) - 1;
    const pc = ((midi % 12) + 12) % 12;
    const table = [['C', 0], ['C', 1], ['D', 0], ['E', -1], ['E', 0], ['F', 0], ['F', 1], ['G', 0], ['A', -1], ['A', 0], ['B', -1], ['B', 0]];
    const t = table[pc];
    return makeKey(t[0], t[1], oct);
  }
  function keyNameKo(k, mode) { // 계이름 (고정도)
    const p = parseKey(k);
    if (!p) return '';
    const sol = { C: '도', D: '레', E: '미', F: '파', G: '솔', A: '라', B: '시' }[p.letter];
    if (p.alter > 0) return sol + '♯'.repeat(p.alter);
    if (p.alter < 0) return sol + '♭'.repeat(-p.alter);
    return sol;
  }
  function keyNameLetter(k) {
    const p = parseKey(k);
    if (!p) return '';
    return p.letter + (p.alter > 0 ? '♯'.repeat(p.alter) : p.alter < 0 ? '♭'.repeat(-p.alter) : '') + p.octave;
  }

  /* ---------- 음가 ---------- */
  const DUR_TICKS = { w: 1920, h: 960, q: 480, '8': 240, '16': 120, '32': 60 };
  const DUR_LABEL = { w: '온음표', h: '2분음표', q: '4분음표', '8': '8분음표', '16': '16분음표', '32': '32분음표' };
  const DUR_VF = { w: 'w', h: 'h', q: 'q', '8': '8', '16': '16', '32': '32' };
  const DUR_ORDER = ['w', 'h', 'q', '8', '16', '32'];
  function durTicks(dur, dots, tupletRatio) {
    let t = DUR_TICKS[dur] || 480;
    if (dots) t = t + t / 2;
    if (tupletRatio) t = t * tupletRatio;
    return Math.round(t);
  }
  function eventTicks(ev) { return durTicks(ev.dur, ev.dots, ev.tup ? 2 / 3 : 1); }
  function capacity(sig) { return Math.round(TICKS * sig.num / sig.den); }
  function beatTicks(sig) { return Math.round(TICKS / sig.den); }
  function beatsPerBar(sig) { return sig.num; }

  // tick → 표준 음가(점 포함) 분해
  const DECOMP = [1920, 1440, 960, 720, 480, 360, 240, 180, 120, 90, 60, 30];
  const DECOMP_DUR = {
    1920: ['w', 0], 1440: ['h', 1], 960: ['h', 0], 720: ['q', 1], 480: ['q', 0],
    360: ['8', 1], 240: ['8', 0], 180: ['16', 1], 120: ['16', 0], 90: ['32', 1], 60: ['32', 0], 30: ['32', 0]
  };
  function decomposeTicks(ticks) {
    const out = [];
    let left = ticks;
    let guard = 0;
    while (left > 4 && guard++ < 40) {
      let found = null;
      for (const d of DECOMP) { if (d <= left) { found = d; break; } }
      if (!found) break;
      const dd = DECOMP_DUR[found] || ['32', 0];
      out.push({ dur: dd[0], dots: dd[1] });
      left -= found;
    }
    if (left > 4) out.push({ dur: '32', dots: 0 });
    return out;
  }

  /* ---------- 악기 ---------- */
  const INSTRUMENTS = {
    piano:      { name: '피아노', clef: 'grand', vfClef: 'treble', program: 0, synth: 'piano', group: '건반', range: [21, 108] },
    organ:      { name: '오르간', clef: 'grand', vfClef: 'treble', program: 19, synth: 'organ', group: '건반', range: [36, 96] },
    vocal:      { name: '보컬', clef: 'treble', vfClef: 'treble', program: 53, synth: 'voice', group: '성악', range: [48, 79] },
    violin:     { name: '바이올린', clef: 'treble', vfClef: 'treble', program: 40, synth: 'strings', group: '현악', range: [55, 103] },
    viola:      { name: '비올라', clef: 'alto', vfClef: 'alto', program: 41, synth: 'strings', group: '현악', range: [48, 88] },
    cello:      { name: '첼로', clef: 'bass', vfClef: 'bass', program: 42, synth: 'strings', group: '현악', range: [36, 76] },
    flute:      { name: '플루트', clef: 'treble', vfClef: 'treble', program: 73, synth: 'flute', group: '목관', range: [60, 96] },
    clarinet:   { name: '클라리넷', clef: 'treble', vfClef: 'treble', program: 71, synth: 'clarinet', group: '목관', range: [50, 94] },
    recorder:   { name: '리코더', clef: 'treble', vfClef: 'treble', program: 74, synth: 'flute', group: '목관', range: [60, 96] },
    trumpet:    { name: '트럼펫', clef: 'treble', vfClef: 'treble', program: 56, synth: 'brass', group: '금관', range: [54, 82] },
    guitar:     { name: '기타', clef: 'treble', vfClef: 'treble', program: 24, synth: 'guitar', group: '현악', range: [40, 88] },
    eguitar:    { name: '일렉기타', clef: 'treble', vfClef: 'treble', program: 27, synth: 'eguitar', group: '현악', range: [40, 88] },
    bass:       { name: '베이스', clef: 'bass', vfClef: 'bass', program: 33, synth: 'bass', group: '현악', range: [28, 67] },
    drumset:    { name: '드럼 세트', clef: 'percussion', vfClef: 'percussion', program: 0, synth: 'drums', group: '타악', range: [35, 81] },
    synth:      { name: '신스 패드', clef: 'treble', vfClef: 'treble', program: 88, synth: 'pad', group: '건반', range: [36, 96] },
    choir:      { name: '합창', clef: 'grand', vfClef: 'treble', program: 52, synth: 'choir', group: '성악', range: [36, 84] }
  };

  const DRUM_MAP = [
    { key: 'f/4', midi: 36, name: '킥', x: false },
    { key: 'c/5', midi: 38, name: '스네어', x: false },
    { key: 'a/4', midi: 42, name: '하이햇', x: true },
    { key: 'g/5', midi: 46, name: '오픈 하이햇', x: true },
    { key: 'f/5', midi: 42, name: '하이햇', x: true },
    { key: 'd/5', midi: 43, name: '플로어 톰', x: false },
    { key: 'e/5', midi: 45, name: '로 톰', x: false },
    { key: 'b/5', midi: 49, name: '크래시', x: true },
    { key: 'c/6', midi: 49, name: '크래시', x: true },
    { key: 'a/5', midi: 51, name: '라이드', x: true },
    { key: 'd/4', midi: 38, name: '스네어', x: false },
    { key: 'e/4', midi: 43, name: '플로어 톰', x: false },
    { key: 'g/4', midi: 45, name: '로 톰', x: false }
  ];
  function drumByKey(k) {
    const p = parseKey(k);
    if (!p) return null;
    let best = null, bd = 99;
    const yy = p.octave * 7 + LETTERS.indexOf(p.letter);
    for (const d of DRUM_MAP) {
      const q = parseKey(d.key);
      const dy = q.octave * 7 + LETTERS.indexOf(q.letter);
      if (Math.abs(dy - yy) < bd) { bd = Math.abs(dy - yy); best = d; }
    }
    return best;
  }

  /* ---------- 악보 모델 ---------- */
  function newMeasure(sig) { return { id: uid('b'), events: [] }; }

  function makeStaff(instrument, clef) {
    const inst = INSTRUMENTS[instrument] || INSTRUMENTS.piano;
    return {
      id: uid('s'),
      clef: clef || (inst.clef === 'grand' ? 'treble' : inst.clef),
      measures: [newMeasure({ num: 4, den: 4 })]
    };
  }

  function makePart(instrument, name, opts) {
    opts = opts || {};
    const inst = INSTRUMENTS[instrument] ? instrument : 'piano';
    const info = INSTRUMENTS[inst];
    const staves = [];
    if (info.clef === 'grand') {
      staves.push({ id: uid('s'), clef: 'treble', measures: [] });
      staves.push({ id: uid('s'), clef: 'bass', measures: [] });
    } else {
      staves.push({ id: uid('s'), clef: info.clef, measures: [] });
    }
    return {
      id: uid('p'),
      instrument: inst,
      name: name || info.name,
      midiProgram: info.program,
      synth: info.synth,
      volume: 0.9,
      mute: false,
      solo: false,
      staves: staves
    };
  }

  function ensureMeasures(part, count, sig) {
    part.staves.forEach(st => {
      while (st.measures.length < count) st.measures.push(newMeasure(sig));
    });
    return part;
  }

  function newScore(opts) {
    opts = opts || {};
    const sig = opts.timeSig || { num: 4, den: 4 };
    const bars = opts.measures || 8;
    const score = {
      id: opts.id || uid('sc'),
      title: opts.title || '제목 없는 악보',
      composer: opts.composer || '',
      tempo: opts.tempo || 96,
      timeSig: { num: sig.num, den: sig.den },
      keyFifths: opts.keyFifths == null ? 0 : opts.keyFifths,
      keyMode: opts.keyMode || 'major',
      noteDisplay: 'none',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      parts: [],
      chords: [],
      chordMode: false,
      version: 1
    };
    const parts = opts.parts || [{ instrument: 'piano' }];
    parts.forEach(p => {
      const part = makePart(p.instrument, p.name);
      part.staves.forEach(st => { st.measures = []; });
      ensureMeasures(part, bars, sig);
      score.parts.push(part);
    });
    return score;
  }

  function allStaves(score) {
    const out = [];
    score.parts.forEach((p, pi) => p.staves.forEach((st, si) => out.push({ part: p, partIndex: pi, staff: st, staffIndex: si })));
    return out;
  }
  function measureCount(score) {
    let n = 1;
    score.parts.forEach(p => p.staves.forEach(st => { n = Math.max(n, st.measures.length); }));
    return n;
  }
  function scoreTicks(score) { return measureCount(score) * capacity(score.timeSig); }

  /* ---------- 이벤트 조작 ---------- */
  function sortEvents(m) { m.events.sort((a, b) => a.start - b.start || (a.id > b.id ? 1 : -1)); }

  function eventAt(m, start) { return m.events.find(e => e.start === start); }

  function addNote(m, start, keys, dur, dots, opts) {
    opts = opts || {};
    const cap = opts.cap || 1920 * 4;
    const len = durTicks(dur, dots, opts.tup ? 2 / 3 : 1);
    // 같은 위치에 이미 음이 있으면 화음으로 합친다
    let ev = m.events.find(e => e.start === start && !e.rest);
    if (ev) {
      keys.forEach(k => { if (!ev.keys.includes(k)) ev.keys.push(k); });
      ev.keys.sort((a, b) => keyToMidi(a) - keyToMidi(b));
      return ev;
    }
    // 겹침 검사
    for (const e of m.events) {
      const eEnd = e.start + eventTicks(e);
      if (start < eEnd && start + len > e.start) {
        if (e.start === start) return e;
        return null;
      }
    }
    ev = {
      id: uid('e'), start: start, dur: dur, dots: dots || 0, rest: false,
      keys: keys.slice().sort((a, b) => keyToMidi(a) - keyToMidi(b)),
      artic: opts.artic || '', dyn: opts.dyn || '', lyric: opts.lyric || '',
      tie: false, slurStart: false, slurEnd: false, tup: opts.tup || null
    };
    m.events.push(ev);
    sortEvents(m);
    return ev;
  }

  function addRest(m, start, dur, dots, opts) {
    opts = opts || {};
    const len = durTicks(dur, dots, opts.tup ? 2 / 3 : 1);
    for (const e of m.events) {
      const eEnd = e.start + eventTicks(e);
      if (start < eEnd && start + len > e.start) return null;
    }
    const ev = { id: uid('e'), start: start, dur: dur, dots: dots || 0, rest: true, keys: [], artic: '', dyn: '', lyric: '', tie: false, tup: opts.tup || null };
    m.events.push(ev); sortEvents(m); return ev;
  }

  function removeEvent(m, id) {
    const i = m.events.findIndex(e => e.id === id);
    if (i >= 0) { m.events.splice(i, 1); return true; }
    return false;
  }

  function nextStart(m, start) {
    let best = null;
    m.events.forEach(e => { if (e.start > start && (best == null || e.start < best)) best = e.start; });
    return best;
  }
  function prevStart(m, start) {
    let best = null;
    m.events.forEach(e => { if (e.start < start && (best == null || e.start > best)) best = e.start; });
    return best;
  }
  function lastEventAtOrBefore(m, start) {
    let best = null;
    m.events.forEach(e => { if (e.start <= start && (!best || e.start > best.start)) best = e; });
    return best;
  }

  // 마디 끝을 넘는 음표를 다음 마디로 옮겨 모든 음을 보존
  function reflow(score) {
    const cap = capacity(score.timeSig);
    score.parts.forEach(p => p.staves.forEach(st => {
      const flat = [];
      st.measures.forEach((m, mi) => m.events.slice().sort((a, b) => a.start - b.start).forEach(e => flat.push({ e: e, abs: mi * cap + e.start })));
      flat.sort((a, b) => a.abs - b.abs);
      const count = Math.max(st.measures.length, Math.ceil((Math.max(0, ...flat.map(f => f.abs + eventTicks(f.e))) || cap) / cap), 1);
      const measures = [];
      for (let i = 0; i < count; i++) measures.push({ id: (st.measures[i] && st.measures[i].id) || uid('b'), events: [] });
      flat.forEach(f => {
        const e = f.e;
        let mi = Math.floor(f.abs / cap + 1e-6);
        let start = f.abs - mi * cap;
        if (start + eventTicks(e) > cap + 1e-6) { // 넘치면 다음 마디 머리로
          mi += 1; start = 0;
        }
        if (!measures[mi]) measures[mi] = { id: uid('b'), events: [] };
        // 겹치면 건너뜀
        const clash = measures[mi].events.some(x => start < x.start + eventTicks(x) && start + eventTicks(e) > x.start);
        if (!clash) { e.start = start; measures[mi].events.push(e); }
        else { e.start = start; measures[mi].events.push(e); }
      });
      measures.forEach(m => sortEvents(m));
      while (measures.length < 1) measures.push({ id: uid('b'), events: [] });
      st.measures = measures;
    }));
    score.updatedAt = Date.now();
  }

  function setTimeSig(score, num, den) {
    const newSig = { num: num, den: den };
    const newCap = capacity(newSig);
    const oldCap = capacity(score.timeSig);
    // 마디 수를 비율에 맞춰 유지하고 tick은 그대로 → reflow
    if (newCap !== oldCap) {
      const bars = measureCount(score);
      const totalTicks = bars * oldCap;
      const newBars = Math.max(1, Math.ceil(totalTicks / newCap));
      score.timeSig = newSig;
      score.parts.forEach(p => p.staves.forEach(st => {
        while (st.measures.length < newBars) st.measures.push(newMeasure(newSig));
      }));
      reflow(score);
    } else {
      score.timeSig = newSig;
    }
  }

  /* ---------- 템플릿 ---------- */
  const TEMPLATES = [
    {
      id: 'blank', name: '빈 악보', desc: '악기·조표·박자를 직접 고르는 기본 악보',
      icon: '♪', bars: 8, parts: null
    },
    {
      id: 'melody8', name: '8마디 멜로디 작곡', desc: '피아노 단선율 · 다장조 4/4 · 96 BPM', badge: '수업 추천',
      icon: '🎵', bars: 8, fixed: { instrument: 'piano', single: true, keyFifths: 0, tempo: 96, sig: { num: 4, den: 4 } }
    },
    {
      id: 'rhythm4', name: '4마디 리듬 작곡', desc: '드럼 세트 · 4/4 · 100 BPM', badge: '수업 추천',
      icon: '🥁', bars: 4, fixed: { instrument: 'drumset', keyFifths: 0, tempo: 100, sig: { num: 4, den: 4 } }
    },
    {
      id: 'melodyaccomp', name: '멜로디 + 반주 2단', desc: '피아노 오른손 멜로디 · 왼손 반주 8마디', badge: '수업 추천',
      icon: '🎹', bars: 8, fixed: { instrument: 'piano', keyFifths: 0, tempo: 88, sig: { num: 4, den: 4 } }
    },
    {
      id: 'song16', name: '16마디 노래 작곡', desc: '보컬 선율 + 가사 입력 · 3/4 · 84 BPM',
      icon: '🎤', bars: 16, fixed: { instrument: 'vocal', keyFifths: 0, tempo: 84, sig: { num: 3, den: 4 } }
    },
    {
      id: 'duet8', name: '2중주 악보', desc: '플루트 + 바이올린 8마디',
      icon: '🎻', bars: 8, fixed: { instrument: 'flute', second: 'violin', keyFifths: 0, tempo: 92, sig: { num: 4, den: 4 } }
    }
  ];

  function fromTemplate(tplId, opts) {
    opts = opts || {};
    const tpl = TEMPLATES.find(t => t.id === tplId) || TEMPLATES[0];
    const fixed = tpl.fixed || {};
    const sig = opts.timeSig || fixed.sig || { num: 4, den: 4 };
    const parts = [];
    if (tpl.id === 'melody8') parts.push({ instrument: 'piano', single: true });
    else if (tpl.id === 'melodyaccomp') parts.push({ instrument: 'piano' });
    else if (tpl.id === 'rhythm4') parts.push({ instrument: 'drumset' });
    else if (tpl.id === 'song16') parts.push({ instrument: 'vocal' });
    else if (tpl.id === 'duet8') { parts.push({ instrument: 'flute' }); parts.push({ instrument: 'violin' }); }
    else if (opts.parts && opts.parts.length) parts.push.apply(parts, opts.parts);
    else parts.push({ instrument: opts.instrument || 'piano' });

    const score = newScore({
      title: opts.title || (tpl.id === 'blank' ? '제목 없는 악보' : tpl.name),
      composer: opts.composer || '',
      tempo: opts.tempo || fixed.tempo || 96,
      timeSig: sig,
      keyFifths: opts.keyFifths != null ? opts.keyFifths : (fixed.keyFifths || 0),
      keyMode: opts.keyMode || 'major',
      measures: opts.measures || tpl.bars || 8,
      parts: parts
    });
    if (tpl.id === 'melody8' || tpl.id === 'melodyaccomp') {
      // 피아노 단선율 템플릿은 오른손 보표만 사용
      if (tpl.id === 'melody8') {
        const p = score.parts[0];
        p.staves = [p.staves[0]];
        p.staves[0].clef = 'treble';
        p.instrument = 'piano';
      }
    }
    if (opts.chords) score.chords = [];
    return score;
  }

  /* ---------- 샘플 악보 ---------- */
  function ms(notes) { // 순차 음표 목록 → 마디
    const m = { id: uid('b'), events: [] };
    let pos = 0;
    notes.forEach(n => {
      const ev = { id: uid('e'), start: pos, dur: n[0], dots: n[2] ? 1 : 0, rest: n[1] === 'r', keys: n[1] === 'r' ? [] : (Array.isArray(n[1]) ? n[1] : [n[1]]), artic: n[3] || '', dyn: n[4] || '', lyric: n[5] || '', tie: !!n[6], tup: n[7] || null };
      m.events.push(ev);
      pos += durTicks(ev.dur, ev.dots, ev.tup ? 2 / 3 : 1);
    });
    return m;
  }

  function sampleScores() {
    const out = [];
    // 1) 작은 별 — 피아노
    (function () {
      const s = newScore({ title: '작은 별', composer: '작곡: 전래 동요', tempo: 100, keyFifths: 0, measures: 12, parts: [{ instrument: 'piano', single: true }] });
      s.parts[0].staves = [s.parts[0].staves[0]];
      s.parts[0].staves[0].clef = 'treble';
      const mel = [
        [['q', 'c/4'], ['q', 'c/4'], ['q', 'g/4'], ['q', 'g/4']],
        [['q', 'a/4'], ['q', 'a/4'], ['h', 'g/4']],
        [['q', 'f/4'], ['q', 'f/4'], ['q', 'e/4'], ['q', 'e/4']],
        [['q', 'd/4'], ['q', 'd/4'], ['h', 'c/4']],
        [['q', 'g/4'], ['q', 'g/4'], ['q', 'f/4'], ['q', 'f/4']],
        [['q', 'e/4'], ['q', 'e/4'], ['h', 'd/4']],
        [['q', 'g/4'], ['q', 'g/4'], ['q', 'f/4'], ['q', 'f/4']],
        [['q', 'e/4'], ['q', 'e/4'], ['h', 'd/4']],
        [['q', 'c/4'], ['q', 'c/4'], ['q', 'g/4'], ['q', 'g/4']],
        [['q', 'a/4'], ['q', 'a/4'], ['h', 'g/4']],
        [['q', 'f/4'], ['q', 'f/4'], ['q', 'e/4'], ['q', 'e/4']],
        [['q', 'd/4'], ['q', 'd/4'], ['h', 'c/4']]
      ];
      s.parts[0].staves[0].measures = mel.map(m => ms(m));
      s.chords = [{ measure: 0, symbol: 'C', roman: 'I' }, { measure: 1, symbol: 'C', roman: 'I' }, { measure: 2, symbol: 'F', roman: 'IV' }, { measure: 3, symbol: 'C', roman: 'I' }, { measure: 4, symbol: 'C', roman: 'I' }, { measure: 5, symbol: 'G7', roman: 'V7' }, { measure: 6, symbol: 'C', roman: 'I' }, { measure: 7, symbol: 'G7', roman: 'V7' }, { measure: 8, symbol: 'C', roman: 'I' }, { measure: 9, symbol: 'F', roman: 'IV' }, { measure: 10, symbol: 'G7', roman: 'V7' }, { measure: 11, symbol: 'C', roman: 'I' }];
      out.push(s);
    })();
    // 2) 봄날의 왈츠 — 피아노 2단
    (function () {
      const s = newScore({ title: '봄날의 왈츠', composer: '작곡: 음악교사 이상미', tempo: 132, timeSig: { num: 3, den: 4 }, keyFifths: 1, measures: 8, parts: [{ instrument: 'piano' }] });
      const rh = [
        [['h', ['d/5', 'b/4']], ['q', 'g/4']],
        [['h', ['e/5', 'c/5']], ['q', 'a/4']],
        [['q', 'd/5'], ['q', 'c/5'], ['q', 'b/4']],
        [['h', 'a/4'], ['q', 'd/4']],
        [['h', ['d/5', 'b/4']], ['q', 'g/4']],
        [['h', ['e/5', 'c/5']], ['q', 'a/4']],
        [['q', 'b/4'], ['q', 'a/4'], ['q', 'g/4']],
        [['h', ['d/5', 'b/4'], 1]]
      ];
      const lh = [
        [['q', 'g/2'], ['q', ['b/3', 'd/4']], ['q', ['b/3', 'd/4']]],
        [['q', 'a/2'], ['q', ['c/4', 'e/4']], ['q', ['c/4', 'e/4']]],
        [['q', 'b/2'], ['q', ['d/4', 'f#/4']], ['q', ['d/4', 'f#/4']]],
        [['q', 'd/3'], ['q', ['f#/3', 'a/3']], ['q', ['f#/3', 'a/3']]],
        [['q', 'g/2'], ['q', ['b/3', 'd/4']], ['q', ['b/3', 'd/4']]],
        [['q', 'a/2'], ['q', ['c/4', 'e/4']], ['q', ['c/4', 'e/4']]],
        [['q', 'd/3'], ['q', ['f#/3', 'a/3']], ['q', ['f#/3', 'a/3']]],
        [['h', ['g/2', 'b/2', 'd/3']]]
      ];
      s.parts[0].staves[0].measures = rh.map(m => ms(m));
      s.parts[0].staves[1].measures = lh.map(m => ms(m));
      s.chords = [{ measure: 0, symbol: 'G', roman: 'I' }, { measure: 1, symbol: 'Am', roman: 'ii' }, { measure: 2, symbol: 'Bm', roman: 'iii' }, { measure: 3, symbol: 'D', roman: 'V' }, { measure: 4, symbol: 'G', roman: 'I' }, { measure: 5, symbol: 'Am', roman: 'ii' }, { measure: 6, symbol: 'D7', roman: 'V7' }, { measure: 7, symbol: 'G', roman: 'I' }];
      out.push(s);
    })();
    // 3) 드럼 리듬 4마디
    (function () {
      const s = newScore({ title: '4마디 리듬 연습', composer: '음악교사 이상미', tempo: 100, keyFifths: 0, measures: 4, parts: [{ instrument: 'drumset' }] });
      const drums = [
        [['8', 'c/5'], ['8', 'a/4'], ['8', 'c/5'], ['8', 'a/4'], ['8', 'c/5'], ['8', 'a/4'], ['8', 'c/5'], ['8', 'a/4']],
        [['8', 'c/5'], ['8', 'a/4'], ['8', 'c/5'], ['8', 'a/4'], ['8', 'c/5'], ['8', 'c/5'], ['8', 'd/5'], ['8', 'd/5']],
        [['q', 'c/5'], ['q', 'c/5'], ['8', 'c/5'], ['8', 'c/5'], ['8', 'e/5'], ['8', 'd/5']],
        [['q', 'f/4'], ['8', 'c/5'], ['8', 'c/5'], ['q', 'f/4'], ['8', 'c/5'], ['8', 'a/4']]
      ];
      const bars = [];
      drums.forEach(d => {
        const m = { id: uid('b'), events: [] };
        let pos = 0;
        d.forEach(n => {
          m.events.push({ id: uid('e'), start: pos, dur: n[0], dots: 0, rest: false, keys: [n[1]], artic: '', dyn: '', lyric: '', tie: false });
          if (n[0] === 'q' && pos % 480 === 0) { /* kick under */ }
          pos += durTicks(n[0], 0);
        });
        // 킥 추가 (같은 위치에 화음)
        [0, 960].forEach(st => {
          let ev = m.events.find(e => e.start === st && !e.rest);
          if (ev) { if (!ev.keys.includes('f/4')) ev.keys.push('f/4'); }
        });
        m.events.forEach(e => e.keys.sort((a, b) => keyToMidi(b) - keyToMidi(a)));
        bars.push(m);
      });
      s.parts[0].staves[0].measures = bars;
      out.push(s);
    })();
    // 4) 2중주 — 플루트 + 바이올린
    (function () {
      const s = newScore({ title: '작은 2중주', composer: '음악교사 이상미', tempo: 92, keyFifths: 0, measures: 8, parts: [{ instrument: 'flute' }, { instrument: 'violin' }] });
      const a = [
        [['q', 'e/5'], ['q', 'g/5'], ['q', 'a/5'], ['q', 'g/5']],
        [['h', 'f/5'], ['h', 'e/5']],
        [['q', 'd/5'], ['q', 'e/5'], ['q', 'f/5'], ['q', 'd/5']],
        [['w', 'c/5']],
        [['q', 'e/5'], ['q', 'g/5'], ['q', 'a/5'], ['q', 'b/5']],
        [['h', 'c/6'], ['h', 'b/5']],
        [['q', 'a/5'], ['q', 'f/5'], ['q', 'e/5'], ['q', 'd/5']],
        [['w', 'c/5']]
      ];
      const b = [
        [['w', 'c/4']], [['w', 'c/4']], [['w', 'b/3']], [['w', 'c/4']],
        [['w', 'c/4']], [['w', 'a/3']], [['w', 'g/3']], [['w', 'c/4']]
      ];
      s.parts[0].staves[0].measures = a.map(m => ms(m));
      s.parts[1].staves[0].measures = b.map(m => ms(m));
      out.push(s);
    })();
    return out;
  }

  /* ---------- 저장소 ---------- */
  const STORE_KEY = 'compose.scores.v1';
  const SETTINGS_KEY = 'compose.settings.v1';
  const Storage = {
    list() {
      try {
        const raw = localStorage.getItem(STORE_KEY);
        const arr = raw ? JSON.parse(raw) : null;
        if (!arr || !Array.isArray(arr)) return null;
        return arr;
      } catch (e) { return null; }
    },
    saveAll(list) {
      try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); return true; } catch (e) { return false; }
    },
    upsert(score) {
      const list = Storage.list() || [];
      score.updatedAt = Date.now();
      const i = list.findIndex(s => s.id === score.id);
      if (i >= 0) list[i] = clone(score); else list.unshift(clone(score));
      return Storage.saveAll(list);
    },
    get(id) {
      const list = Storage.list() || [];
      const s = list.find(x => x.id === id);
      return s ? clone(s) : null;
    },
    remove(id) {
      const list = (Storage.list() || []).filter(s => s.id !== id);
      Storage.saveAll(list);
    },
    duplicate(id) {
      const s = Storage.get(id);
      if (!s) return null;
      const copy = clone(s);
      copy.id = uid('sc');
      copy.title = s.title + ' (사본)';
      copy.createdAt = Date.now(); copy.updatedAt = Date.now();
      const list = Storage.list() || [];
      list.unshift(copy);
      Storage.saveAll(list);
      return copy;
    },
    settings() {
      try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'); } catch (e) { return {}; }
    },
    setSetting(k, v) {
      const s = Storage.settings(); s[k] = v;
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch (e) { }
    },
    initSamples() {
      const list = Storage.list();
      if (list && list.length) return list;
      const samples = sampleScores();
      Storage.saveAll(samples);
      return samples;
    }
  };

  global.ComposeCore = {
    TICKS, uid, clone, clamp, esc, fmtDate,
    KEY_SIG_NAMES, KEY_KO, MINOR_KO, keyName, keyTonicPc, keyLabel, keyAlter,
    LETTERS, LETTER_SEMI, parseKey, makeKey, keyToMidi, midiToKey, keyNameKo, keyNameLetter,
    DUR_TICKS, DUR_LABEL, DUR_VF, DUR_ORDER, durTicks, eventTicks, capacity, beatTicks, decomposeTicks,
    INSTRUMENTS, DRUM_MAP, drumByKey,
    newScore, newMeasure, makePart, ensureMeasures, allStaves, measureCount, scoreTicks,
    sortEvents, eventAt, addNote, addRest, removeEvent, nextStart, prevStart, lastEventAtOrBefore,
    reflow, setTimeSig, TEMPLATES, fromTemplate, sampleScores, ms, Storage
  };
})(window);
