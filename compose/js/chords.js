/* ============================================================
   Compose — 화성 분석 · 코드 자동 완성 · 반주 자동 채우기
   ============================================================ */
(function (global) {
  'use strict';
  const C = global.ComposeCore;

  const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const QUALITY_INTERVALS = {
    maj: [0, 4, 7], min: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8],
    '7': [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], dim7: [0, 3, 6, 9], sus4: [0, 5, 7]
  };
  const QUALITY_SUFFIX = { maj: '', min: 'm', dim: 'dim', aug: 'aug', '7': '7', maj7: 'maj7', m7: 'm7', dim7: 'dim7', sus4: 'sus4' };

  function noteName(pc, fifths) {
    const arr = fifths >= 0 ? SHARP_NAMES : FLAT_NAMES;
    return arr[((pc % 12) + 12) % 12];
  }
  function symbolOf(root, quality, fifths) {
    return noteName(root, fifths) + (QUALITY_SUFFIX[quality] || '');
  }

  /* ---------- 조성 안의 후보 화음 ---------- */
  function candidates(score) {
    const fifths = score.keyFifths || 0;
    const minor = score.keyMode === 'minor';
    const tonic = C.keyTonicPc(fifths, score.keyMode);
    const out = [];
    const push = (rootPc, quality, roman, degree, extra) => {
      out.push({
        root: ((rootPc % 12) + 12) % 12, quality: quality, roman: roman, degree: degree,
        symbol: symbolOf(rootPc, quality, fifths), intervals: QUALITY_INTERVALS[quality] || QUALITY_INTERVALS.maj,
        sec: extra || null
      });
    };
    if (!minor) {
      const deg = [0, 2, 4, 5, 7, 9, 11];
      const qual = ['maj', 'min', 'min', 'maj', 'maj', 'min', 'dim'];
      const rom = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'];
      deg.forEach((d, i) => push(tonic + d, qual[i], rom[i], i + 1));
      push(tonic + 7, '7', 'V7', 5);
      push(tonic + 5, 'min', 'iv', 4);        // 차용화음 (단조 iv)
      push(tonic + 2, '7', 'V7/V', 2, 'V');   // 부속화음은 V/V만
    } else {
      const deg = [0, 2, 3, 5, 7, 8, 10];
      const qual = ['min', 'dim', 'maj', 'min', 'min', 'maj', 'maj'];
      const rom = ['i', 'ii°', 'III', 'iv', 'v', 'VI', 'VII'];
      deg.forEach((d, i) => push(tonic + d, qual[i], rom[i], i + 1));
      push(tonic + 7, 'maj', 'V', 5);
      push(tonic + 7, '7', 'V7', 5);
    }
    return out;
  }

  function functionOf(roman, degree) {
    if (!degree) return 'S';
    if (degree === 1 || degree === 3 || degree === 6) return 'T';
    if (degree === 2 || degree === 4) return 'S';
    return 'D';
  }

  const TRANS = {
    'T>T': 0.55, 'T>S': 1.0, 'T>D': 0.9,
    'S>T': 0.45, 'S>S': 0.35, 'S>D': 1.2,
    'D>T': 1.35, 'D>S': 0.18, 'D>D': 0.4
  };

  function fnOf(c) {
    if (c.sec) return 'D';
    return functionOf(c.roman, c.degree);
  }
  function transitionScore(prev, cur) {
    if (!prev) return 0;
    let s = TRANS[fnOf(prev) + '>' + fnOf(cur)] || 0.4;
    // 구체적 진행 보정
    const pr = prev.roman.replace('7', ''), cr = cur.roman.replace('7', '');
    if (pr === 'IV' && cr === 'V') s += 0.35;
    if (pr === 'ii' && cr === 'V') s += 0.3;
    if (pr === 'V' && cr === 'I') s += 0.2;
    if (pr === 'V' && cr === 'vi') s += 0.2;
    if (pr === 'I' && cr === 'IV') s += 0.12;
    if (pr === 'I' && cr === 'V') s += 0.15;
    if (prev.symbol === cur.symbol) s -= 0.4;
    if (cur.sec) s -= 0.5; // 부속화음은 보수적으로
    return s;
  }

  /* ---------- 마디별 음 정보 ---------- */
  function measureInfo(score, mi) {
    const cap = C.capacity(score.timeSig);
    const beat = C.beatTicks(score.timeSig);
    const notes = [];
    const partStats = [];
    score.parts.forEach((part, pi) => {
      if (part.instrument === 'drumset') return;
      let sum = 0, n = 0;
      part.staves.forEach((staff, si) => {
        const m = staff.measures[mi];
        if (!m) return;
        m.events.forEach(ev => {
          if (ev.rest || !ev.keys || !ev.keys.length) return;
          const w0 = C.eventTicks(ev) / 480;
          const posInBeat = ev.start % beat;
          let strength = posInBeat === 0 ? (ev.start % cap === 0 ? 1.45 : 0.9) : 0.45;
          ev.keys.forEach(k => {
            const midi = C.keyToMidi(k);
            notes.push({
              pc: ((midi % 12) + 12) % 12, midi: midi,
              weight: w0 * strength * (si === 0 ? 1 : 0.85),
              start: ev.start, partIndex: pi, staffIndex: si
            });
            sum += midi; n++;
          });
        });
      });
      partStats.push({ pi: pi, avg: n ? sum / n : 0 });
    });
    partStats.sort((a, b) => b.avg - a.avg);
    const melodyPi = partStats.length ? partStats[0].pi : 0;
    // 선율 가중치
    notes.forEach(n => { if (n.partIndex === melodyPi) n.weight *= 1.55; });
    // 마지막 음 (선율)
    let last = null;
    const melNotes = notes.filter(n => n.partIndex === melodyPi).sort((a, b) => a.start - b.start);
    if (melNotes.length) last = melNotes[melNotes.length - 1];
    // 가장 낮은 음 (선율 파트가 아닌 반주가 있을 때만 화음의 근음 판단에 사용)
    let bass = null;
    notes.forEach(n => { if (n.partIndex !== melodyPi && (!bass || n.midi < bass.midi)) bass = n; });
    return { notes: notes, last: last, bass: bass, melodyPi: melodyPi, total: notes.reduce((a, n) => a + n.weight, 0) };
  }

  function emission(score, mi, cand, info) {
    if (!info.total) return -1.2; // 빈 마디
    let scoreV = 0;
    const tones = cand.intervals.map(iv => (cand.root + iv) % 12);
    let inW = 0, outW = 0, rootW = 0;
    info.notes.forEach(n => {
      if (tones.includes(n.pc)) inW += n.weight; else outW += n.weight;
      if (n.pc === cand.root) rootW += n.weight;
    });
    const cov = info.notes.length ? inW / (inW + outW) : 0;
    scoreV += cov * 3.4;
    if (cov > 0.99) scoreV += 0.45;
    if (inW < 0.5) scoreV -= 0.8;           // 화음 구성음이 거의 없음
    if (info.bass) {
      if (info.bass.pc === cand.root) scoreV += 0.45;
      else if (tones.includes(info.bass.pc)) scoreV += 0.12;
      else if (info.bass.weight > 1.2) scoreV -= 0.18;
    }
    if (info.last) {
      if (info.last.pc === cand.root) scoreV += 0.5;
      else if (tones.includes(info.last.pc)) scoreV += 0.2;
      else scoreV -= 0.35;
    }
    // 첫 박(강박)의 음이 근음이면 크게 가점
    const firsts = info.notes.filter(n => n.start === 0);
    if (firsts.length) {
      if (firsts.some(n => n.pc === cand.root)) scoreV += 0.45;
      else if (firsts.some(n => tones.includes(n.pc))) scoreV += 0.1;
      else scoreV -= 0.25;
    }
    if (rootW < 0.3) scoreV -= 0.45;   // 근음이 거의 안 나오는 화음은 감점
    // 7화음은 구성음이 더 많아 유리해지지 않도록 감점
    if (cand.quality === '7' || cand.quality === 'maj7' || cand.quality === 'm7' || cand.quality === 'dim7') scoreV -= 0.7;
    if (cand.sec) scoreV -= 0.75;  // 부속화음은 정말 잘 맞을 때만
    if (cand.quality === 'dim') scoreV -= 0.9;  // 감화음은 초보 작곡에서 거의 쓰지 않음
    return scoreV;
  }

  /* ---------- 메인 분석 ---------- */
  function analyze(score) {
    const mc = C.measureCount(score);
    const cands = candidates(score);
    const infos = [];
    for (let i = 0; i < mc; i++) infos.push(measureInfo(score, i));
    const finalMi = mc - 1;

    // 마디별 상위 후보
    const topPer = infos.map((info, mi) => {
      const list = cands.map(c => {
        let sc = emission(score, mi, c, info);
        if (mi === finalMi) {
          if (c.degree === 1) sc += 1.25;
          if (info.last && info.last.pc === C.keyTonicPc(score.keyFifths, score.keyMode)) {
            if (c.degree === 1) sc += 0.9; else sc -= 0.45;
          }
          if (c.quality === '7' || c.quality === 'dim') sc -= 0.5;
        }
        if (mi === finalMi - 1 && (c.roman === 'V' || c.roman === 'V7')) sc += 0.35;
        if (mi === 0 && c.degree === 1) sc += 0.4;
        if (candDupFilter(c, score)) sc -= 10;
        return { c: c, sc: sc };
      }).sort((a, b) => b.sc - a.sc);
      return list.slice(0, 8);
    });

    // 동적 계획법(DP)으로 코드 진행의 자연스러움까지 반영
    const byMeasure = [];
    let prevMap = null;
    for (let mi = 0; mi < mc; mi++) {
      const list = topPer[mi];
      const cur = {};
      list.forEach(x => {
        const c = x.c;
        if (!prevMap) {
          cur[c.symbol] = { total: x.sc, prev: null, cand: c };
          return;
        }
        let best = -1e9, bp = null;
        Object.keys(prevMap).forEach(pk => {
          const prev = prevMap[pk];
          const t = transitionScore(prev.cand, c);
          const total = prev.total + t * 0.55 + x.sc;
          if (total > best) { best = total; bp = pk; }
        });
        cur[c.symbol] = { total: best, prev: bp, cand: c };
      });
      byMeasure.push(cur);
      prevMap = cur;
    }
    let bestKey = null, bestTotal = -1e9;
    Object.keys(prevMap || {}).forEach(k => { if (prevMap[k].total > bestTotal) { bestTotal = prevMap[k].total; bestKey = k; } });
    const path = [];
    let kk = bestKey;
    for (let mi = mc - 1; mi >= 0; mi--) {
      const node = kk ? byMeasure[mi][kk] : null;
      if (!node) { path.unshift({ measure: mi, cand: topPer[mi][0].c }); kk = null; continue; }
      path.unshift({ measure: mi, cand: node.cand });
      kk = node.prev;
    }

    // 후보 목록 (마디별)
    return path.map((p, mi) => {
      const ranked = topPer[mi].slice(0, 6).map(x => ({
        symbol: x.c.symbol, roman: x.c.roman, quality: x.c.quality, root: x.c.root, degree: x.c.degree
      }));
      const chosenC = p.cand;
      if (!ranked.find(r => r.symbol === chosenC.symbol)) {
        ranked.unshift({ symbol: chosenC.symbol, roman: chosenC.roman, quality: chosenC.quality, root: chosenC.root, degree: chosenC.degree });
      }
      return {
        measure: mi,
        symbol: chosenC.symbol,
        roman: chosenC.roman,
        quality: chosenC.quality,
        root: chosenC.root,
        candidates: ranked.slice(0, 6)
      };
    });
  }

  function candDupFilter(c, score) { return false; }

  function applyChords(score) {
    const res = analyze(score);
    score.chords = res.map(r => ({ measure: r.measure, symbol: r.symbol, roman: r.roman, quality: r.quality, root: r.root, candidates: r.candidates }));
    return score.chords;
  }

  function candidatesForMeasure(score, mi) {
    const cands = candidates(score);
    const info = measureInfo(score, mi);
    const mc = C.measureCount(score);
    return cands.map(c => ({ c: c, sc: emission(score, mi, c, info) + (mi === mc - 1 && c.degree === 1 ? 1.5 : 0) }))
      .sort((a, b) => b.sc - a.sc).slice(0, 8).map(x => ({ symbol: x.c.symbol, roman: x.c.roman, quality: x.c.quality, root: x.c.root, degree: x.c.degree }));
  }

  /* ---------- 반주 자동 채우기 ---------- */
  function voicing(rootPc, quality, baseOct) {
    const ivs = QUALITY_INTERVALS[quality] || QUALITY_INTERVALS.maj;
    let base = (baseOct || 3) * 12 + rootPc; // C3 = 48
    return ivs.map(iv => base + iv);
  }

  const LETTER_SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const QUALITY_STEPS = {
    maj: [0, 2, 4], min: [0, 2, 4], dim: [0, 2, 4], aug: [0, 2, 4],
    '7': [0, 2, 4, 6], maj7: [0, 2, 4, 6], m7: [0, 2, 4, 6], dim7: [0, 2, 4, 6]
  };
  // 코드 기호를 음이름 표기(예: E7 → E G# B D)로 정확히 풀어 준다
  function spelledChord(symbol, baseOct) {
    const m = /^([A-G])([#b]?)(.*)$/.exec(String(symbol || 'C').trim());
    if (!m) return null;
    const rootLetter = m[1];
    const rootAlter = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
    const rest = m[3];
    let quality = 'maj';
    if (/maj7|M7/.test(rest)) quality = 'maj7';
    else if (/m7|min7/.test(rest)) quality = 'm7';
    else if (/dim/.test(rest)) quality = 'dim';
    else if (/aug/.test(rest)) quality = 'aug';
    else if (/7/.test(rest)) quality = '7';
    else if (/^m/.test(rest)) quality = 'min';
    const ivs = QUALITY_INTERVALS[quality] || QUALITY_INTERVALS.maj;
    const steps = QUALITY_STEPS[quality] || QUALITY_STEPS.maj;
    const li = C.LETTERS.indexOf(rootLetter);
    const rootPc = ((LETTER_SEMI[rootLetter] + rootAlter) % 12 + 12) % 12;
    let baseMidi = (baseOct == null ? 3 : baseOct) * 12 + rootPc;
    const out = [];
    for (let i = 0; i < ivs.length; i++) {
      const letterIdx = li + steps[i];
      const letter = C.LETTERS[((letterIdx % 7) + 7) % 7];
      const octShift = Math.floor(letterIdx / 7);
      const target = baseMidi + ivs[i];
      const natural = (baseOct + octShift + 1) * 12 + LETTER_SEMI[letter];
      let alter = target - natural;
      while (alter > 2) alter -= 12;
      while (alter < -2) alter += 12;
      out.push(C.makeKey(letter, alter, baseOct + octShift));
    }
    return { keys: out, quality: quality, root: rootPc };
  }

  function measureDurFor(sig) {
    const cap = C.capacity(sig);
    if (cap === 1920) return { dur: 'w', dots: 0 };
    if (cap === 1440) return { dur: 'h', dots: 1 };
    if (cap === 960) return { dur: 'h', dots: 0 };
    if (cap === 720) return { dur: 'q', dots: 1 };
    if (cap === 480) return { dur: 'q', dots: 0 };
    return { dur: 'w', dots: 0 };
  }

  function makeEvent(start, dur, dots, keys, dyn) {
    return {
      id: C.uid('e'), start: start, dur: dur, dots: dots || 0, rest: false,
      keys: keys.slice().sort((a, b) => C.keyToMidi(a) - C.keyToMidi(b)),
      artic: '', dyn: dyn || '', lyric: '', tie: false
    };
  }

  function fillAccompaniment(score, opts) {
    opts = opts || {};
    const style = opts.style || 'block-half';
    const pi = opts.partIndex;
    const si = opts.staffIndex || 0;
    const part = score.parts[pi];
    if (!part) return { ok: false, msg: '반주를 넣을 파트가 없습니다.' };
    const staff = part.staves[si];
    if (!staff) return { ok: false, msg: '반주를 넣을 보표가 없습니다.' };
    if (!score.chords || !score.chords.length) applyChords(score);
    const mc = C.measureCount(score);
    const cap = C.capacity(score.timeSig);
    const sig = score.timeSig;

    for (let mi = 0; mi < mc; mi++) {
      const ch = score.chords.find(c => c.measure === mi);
      if (!ch || !ch.symbol) continue;
      const parsed = global.ComposeAudio.parseChordSymbol(ch.symbol);
      if (!parsed) continue;
      const baseOct = staff.clef === 'bass' ? 3 : 4;
      const sp = spelledChord(ch.symbol, baseOct);
      if (!sp) continue;
      const keys = sp.keys;
      const rootK = keys[0], thirdK = keys[1] || keys[0], fifthK = keys[2] || keys[0];
      const octK = (spelledChord(ch.symbol, baseOct + 1) || { keys: [rootK] }).keys[0];
      const m = staff.measures[mi] || (staff.measures[mi] = C.newMeasure(sig));
      m.events = [];
      if (style === 'block-whole') {
        const d = measureDurFor(sig);
        m.events.push(makeEvent(0, d.dur, d.dots, keys, 'p'));
      } else if (style === 'block-half') {
        const halfTicks = Math.round(cap / 2);
        const d = C.decomposeTicks(halfTicks)[0] || { dur: 'h', dots: 0 };
        m.events.push(makeEvent(0, d.dur, d.dots, keys, 'p'));
        m.events.push(makeEvent(halfTicks, d.dur, d.dots, keys, 'p'));
      } else if (style === 'alberti') {
        const step = 240;
        const pattern = [rootK, fifthK, thirdK, fifthK, octK, fifthK, thirdK, fifthK];
        let t = 0, i = 0;
        while (t + step <= cap + 1) {
          m.events.push(makeEvent(t, '8', 0, [pattern[i % pattern.length]], i === 0 ? 'mf' : ''));
          t += step; i++;
        }
      } else if (style === 'arpeggio') {
        const step = 240;
        const pattern = [rootK, thirdK, fifthK, octK];
        let t = 0, i = 0;
        while (t + step <= cap + 1) {
          m.events.push(makeEvent(t, '8', 0, [pattern[i % pattern.length]], i === 0 ? 'mf' : ''));
          t += step; i++;
        }
      } else if (style === 'waltz') {
        const b = Math.round(cap / 3);
        m.events.push(makeEvent(0, 'q', 0, [rootK], 'mf'));
        m.events.push(makeEvent(b, 'q', 0, [thirdK, fifthK], 'p'));
        m.events.push(makeEvent(b * 2, 'q', 0, [thirdK, fifthK], 'p'));
      } else {
        const d = measureDurFor(sig);
        m.events.push(makeEvent(0, d.dur, d.dots, keys, 'p'));
      }
      m.events.sort((a, b) => a.start - b.start);
    }
    // 보표가 짧으면 마디 확보
    while (staff.measures.length < mc) staff.measures.push(C.newMeasure(sig));
    score.updatedAt = Date.now();
    score.chordAccomp = false;
    return { ok: true, count: mc };
  }

  function ensureAccompanimentStaff(score) {
    // 피아노 큰보표의 왼손이 있으면 사용
    const piano = score.parts.find(p => p.staves.length >= 2);
    if (piano) return { partIndex: score.parts.indexOf(piano), staffIndex: 1, added: false };
    // 없으면 낮은음자리표 한 단짜리 '피아노 반주' 파트를 새로 추가
    const mc = C.measureCount(score);
    const part = C.makePart('piano', '피아노 반주');
    part.staves = [{ id: C.uid('s'), clef: 'bass', measures: [] }];
    C.ensureMeasures(part, mc, score.timeSig);
    score.parts.push(part);
    return { partIndex: score.parts.length - 1, staffIndex: 0, added: true };
  }

  global.ComposeChords = {
    analyze, applyChords, candidatesForMeasure, fillAccompaniment, ensureAccompanimentStaff,
    QUALITY_INTERVALS, noteName, symbolOf, voicing, spelledChord,
    _debug: { candidates, measureInfo, emission, transitionScore, capacity: C.capacity }
  };
})(window);
