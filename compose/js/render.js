/* ============================================================
   Compose — 악보 렌더러 (VexFlow)
   마디 배치 · 음표/쉼표 · 붙임줄 · 이음줄 · 계이름 · 커서 · 코드 기호
   ============================================================ */
(function (global) {
  'use strict';
  const C = global.ComposeCore;

  function F() { return global.Vex.Flow; }

  const LINE = 10;          // 보표 줄 간격
  const LINE_H = 40;        // 보표 높이(5줄)
  const ABOVE = 38;         // 보표 위 여백 (계이름·코드)
  const BELOW = 30;         // 보표 아래 여백 (가사·셈여림)
  const GRAND_GAP = 72;     // 큰보표 두 보표 사이
  const SYS_GAP = 46;
  const PART_GAP = 14;

  function vfClef(clef) { return clef === 'percussion' ? 'percussion' : clef; }

  let _mctx = null;
  function textWidth(text) {
    try {
      if (!_mctx) _mctx = document.createElement('canvas').getContext('2d');
      _mctx.font = '12px sans-serif';
      return _mctx.measureText(String(text)).width;
    } catch (e) { return String(text).length * 7; }
  }

  function restKey(clef) {
    if (clef === 'bass') return 'd/3';
    if (clef === 'alto') return 'c/4';
    if (clef === 'percussion') return 'b/4';
    return 'b/4';
  }

  function measureBlocks(part) { return part.staves.length > 1; }

  /* ---------- 음표 생성 ---------- */
  function makeStaveNote(ev, clef, drum) {
    const f = F();
    const c = vfClef(clef);
    const isRest = ev.rest;
    let keys;
    if (isRest) keys = [restKey(clef)];
    else keys = ev.keys.slice().sort((a, b) => C.keyToMidi(a) - C.keyToMidi(b));
    const vfDur = C.DUR_VF[ev.dur] + (isRest ? 'r' : '');
    const note = new f.StaveNote({ keys: keys, duration: vfDur, clef: c, auto_stem: true });
    if (ev.dots) {
      try { f.Dot.buildAndAttach([note], { all: true }); } catch (e) { try { note.addDotToAll(); } catch (e2) { } }
    }
    if (!isRest) {
      if (ev.artic) {
        const art = { staccato: 'a.', staccatissimo: 'a-', accent: 'a>', tenuto: 'a-', marcato: 'a^', fermata: 'a@a' }[ev.artic] || 'a.';
        try { note.addModifier(new f.Articulation(art).setPosition(3), 0); } catch (e) { }
      }
      if (ev.dyn) {
        try {
          const td = new f.TextDynamics({ text: ev.dyn, duration: 'q', line: 9 });
          note.addModifier(td, 0);
        } catch (e) { }
      }
      if (ev.lyric) {
        try {
          const an = new f.Annotation(String(ev.lyric)).setFont('sans-serif', 11, 'normal');
          an.setVerticalJustification(f.Annotation.VerticalJustify.BOTTOM);
          note.addModifier(an, 0);
        } catch (e) { }
      }
    }
    return note;
  }

  /* ---------- 한 마디의 음표들 ---------- */
  function buildMeasure(staff, measure, sig, clef, drum) {
    const f = F();
    const cap = C.capacity(sig);
    const evs = (measure.events || []).slice().sort((a, b) => a.start - b.start);
    const items = []; // {ev?, note, start, ticks, isFill}
    let pos = 0;
    evs.forEach(ev => {
      if (ev.start > pos) {
        const gap = ev.start - pos;
        C.decomposeTicks(gap).forEach(d => {
          const fev = { rest: true, dur: d.dur, dots: d.dots, start: pos };
          items.push({ ev: fev, note: makeStaveNote(fev, clef, drum), start: pos, ticks: C.durTicks(d.dur, d.dots), isFill: !ev.rest });
          pos += C.durTicks(d.dur, d.dots);
        });
      }
      items.push({ ev: ev, note: makeStaveNote(ev, clef, drum), start: ev.start, ticks: C.eventTicks(ev), isFill: false });
      pos = Math.max(pos, ev.start + C.eventTicks(ev));
    });
    if (pos < cap - 4) {
      C.decomposeTicks(cap - pos).forEach(d => {
        const fev = { rest: true, dur: d.dur, dots: d.dots, start: pos };
        items.push({ ev: fev, note: makeStaveNote(fev, clef, drum), start: pos, ticks: C.durTicks(d.dur, d.dots), isFill: !evs.length });
        pos += C.durTicks(d.dur, d.dots);
      });
    }
    if (!items.length) {
      const fev = { rest: true, dur: 'w', dots: 0, start: 0 };
      items.push({ ev: fev, note: makeStaveNote(fev, clef, drum), start: 0, ticks: cap, isFill: true });
    }
    // 빔 그룹 — 박자 단위로 묶는다 (6/8 등은 3개씩)
    const beat = C.beatTicks(sig);
    const compound = sig.den === 8 && sig.num % 3 === 0;
    const unit = compound ? beat * 3 : beat;
    const groups = [];
    let cur = [];
    items.forEach(it => {
      const beamable = !it.ev.rest && (it.ev.dur === '8' || it.ev.dur === '16');
      if (!beamable) { if (cur.length > 1) groups.push(cur); cur = []; return; }
      if (it.ev.tup) { if (cur.length > 1) groups.push(cur); cur = []; return; }
      const g = Math.floor((it.start + 1) / unit);
      if (cur.length && Math.floor((cur[0].start + 1) / unit) !== g) { if (cur.length > 1) groups.push(cur); cur = []; }
      cur.push(it);
    });
    if (cur.length > 1) groups.push(cur);
    let beams = [];
    try { groups.forEach(g => { beams.push(new f.Beam(g.map(x => x.note))); }); } catch (e) { beams = []; }
    // 셋잇단음표 그룹
    const tuplets = [];
    try {
      const byGroup = {};
      items.forEach(it => { if (it.ev.tup) { (byGroup[it.ev.tup] = byGroup[it.ev.tup] || []).push(it.note); } });
      Object.keys(byGroup).forEach(k => { if (byGroup[k].length >= 2) tuplets.push({ notes: byGroup[k] }); });
    } catch (e) { }
    return { items: items, beams: beams, tuplets: tuplets };
  }

  function buildVoice(items, sig) {
    const f = F();
    const v = new f.Voice({ num_beats: sig.num, beat_value: sig.den });
    v.setStrict(false);
    v.addTickables(items.map(i => i.note));
    return v;
  }

  /* ---------- 마디 최소 폭 ---------- */
  function minMeasureWidth(score, mi, opts) {
    const f = F();
    let maxW = 0;
    score.parts.forEach((part, pi) => {
      part.staves.forEach((staff, si) => {
        const m = staff.measures[mi];
        if (!m) return;
        try {
          const built = buildMeasure(staff, m, score.timeSig, staff.clef, part.instrument === 'drumset');
          const v = buildVoice(built.items, score.timeSig);
          const keyName = C.keyName(score.keyFifths);
          try { f.Accidental.applyAccidentals([v], keyName); } catch (e) { }
          const fmt = new f.Formatter();
          const w = fmt.preCalculateMinTotalWidth([v]);
          maxW = Math.max(maxW, w);
        } catch (e) { maxW = Math.max(maxW, 90); }
      });
    });
    return Math.max(96, maxW + 26);
  }

  /* ---------- 메인 렌더 ---------- */
  function render(host, score, opts) {
    opts = opts || {};
    const f = F();
    const W = Math.max(300, Math.round(opts.width || host.clientWidth || 880));
    const padL = opts.padL == null ? 22 : opts.padL;
    const padR = opts.padR == null ? 22 : opts.padR;
    const innerW = W - padL - padR;
    const mini = !!opts.mini;
    const compact = W < 560;
    const AB = mini ? 15 : (compact ? 26 : ABOVE);
    const BL = mini ? 10 : (compact ? 16 : BELOW);
    const GAP = mini ? 10 : (compact ? 26 : SYS_GAP);
    const GGAP = mini ? 54 : (compact ? 58 : GRAND_GAP);
    const noteDisplay = opts.noteDisplay || 'none';
    const mc = C.measureCount(score);

    // 렌더러 준비
    host.innerHTML = '';
    const renderer = new f.Renderer(host, f.Renderer.Backends.SVG);
    const ctx = renderer.getContext();
    const svgEl = host.querySelector('svg');

    /* --- 마디 폭 계산 --- */
    const nMeasures = mini ? Math.min(mc, opts.miniMeasures || 2) : mc;
    const minW = [];
    for (let i = 0; i < nMeasures; i++) minW.push(mini ? Math.max(60, Math.floor((innerW - 96) / nMeasures)) : minMeasureWidth(score, i, opts));

    // 시스템(줄) 나누기 — 첫 마디는 클레프·조표·박자 폭을 더 준다
    const CLEF_W = 92;
    const MAX_PER_SYS = mini ? 2 : 4;
    const systems = [];
    let cur = { idx: [], widths: [], width: 0 };
    for (let i = 0; i < nMeasures; i++) {
      const first = cur.idx.length === 0;
      const w = minW[i] + (first ? CLEF_W : 0);
      if (cur.idx.length && (cur.width + w > innerW || cur.idx.length >= MAX_PER_SYS)) {
        systems.push(cur);
        cur = { idx: [], widths: [], width: 0 };
        const w2 = minW[i] + CLEF_W;
        cur.idx.push(i); cur.widths.push(w2); cur.width = w2;
        continue;
      }
      cur.idx.push(i); cur.widths.push(w); cur.width += w;
    }
    if (cur.idx.length) systems.push(cur);
    if (!systems.length) systems = [{ idx: [0], widths: [innerW], width: innerW }];

    /* --- 세로 배치 --- */
    const partHeights = score.parts.map(p => {
      const n = p.staves.length;
      if (n > 1) return AB + LINE_H + GGAP + LINE_H + BL;
      return AB + LINE_H + BL;
    });
    const titleH = (!mini && opts.showTitle !== false) ? 54 : (mini ? 0 : 8);
    let y = mini ? 2 : 16;
    y += titleH;
    const sysTops = [];
    systems.forEach((sys) => {
      sysTops.push(y);
      let ph = 0;
      partHeights.forEach((h, i) => { ph += h + (i < partHeights.length - 1 ? PART_GAP : 0); });
      y += ph + GAP;
    });
    const totalH = y + (mini ? 4 : 34);

    renderer.resize(W, totalH);
    const svgRoot = host.querySelector('svg');
    if (svgRoot) layoutSvg(svgRoot);
    ctx.setFillStyle('#111827');
    ctx.setStrokeStyle('#111827');

    /* --- 제목/작곡가 --- */
    if (!mini && opts.showTitle !== false) {
      const title = opts.titleOverride || score.title || '제목 없는 악보';
      ctx.save();
      ctx.setFont('sans-serif', 22, 'bold');
      ctx.setFillStyle('#0f172a');
      ctx.fillText(title, padL, 34);
      if (score.composer) {
        ctx.setFont('sans-serif', 11, 'normal');
        ctx.setFillStyle('#475569');
        const tw = textWidth(score.composer) * 0.95;
        ctx.fillText(score.composer, W - padR - tw, 33);
      }
      ctx.restore();
    }

    const layout = { width: W, height: totalH, systems: [], measures: [], svg: svgEl };
    const keyName = C.keyName(score.keyFifths, score.keyMode);
    const keySig = C.keyName(score.keyFifths);
    const noteObjs = {}; // evId → {note, staffKey, sys}
    const allEvents = [];   // per staff ordered: {ev, note, sys, mi, staffKey}

    systems.forEach((sys, sysIdx) => {
      const sysTop = sysTops[sysIdx];
      let sy = sysTop;
      const sysLayout = { index: sysIdx, top: sysTop, measures: [] };

      // 마디 x 위치 — 남는 폭은 마디에 고르게
      const totalMin = sys.widths.reduce((a, b) => a + b, 0);
      const extra = Math.max(0, innerW - totalMin);
      const per = sys.idx.length ? extra / sys.idx.length : 0;
      let x = padL;
      const xs = [];
      sys.idx.forEach((i, k) => { const w = sys.widths[k] + per; xs.push({ x: x, w: w }); x += w; });

      // 보표 생성 (마디마다)
      const stavesByMeasure = []; // [{pi,si,x,w,stave,y}]
      score.parts.forEach((part, pi) => {
        const h = partHeights[pi];
        const partTop = sy;
        part.staves.forEach((staff, si) => {
          const gy = partTop + AB + (si === 1 ? LINE_H + GGAP : 0);
          sys.idx.forEach((mi, k) => {
            const mx = xs[k].x, mw = xs[k].w;
            const stave = new f.Stave(mx, gy, mw, { space_above_staff_ln: 0 });
            try { stave.clef = vfClef(staff.clef); } catch (e) { }
            if (k === 0) {
              stave.addClef(vfClef(staff.clef));
              if (si === 0) {
                stave.addKeySignature(keySig);
                stave.addTimeSignature(score.timeSig.num + '/' + score.timeSig.den);
              } else {
                stave.addKeySignature(keySig);
              }
            }
            stave.setContext(ctx).draw();
            stavesByMeasure.push({ pi: pi, si: si, mi: mi, x: mx, w: mw, stave: stave, y: gy, part: part, staff: staff, k: k });
          });
          // 마지막 마디 마무리 세로줄
          const last = sys.idx[sys.idx.length - 1];
          if (last === mc - 1) {
            const st = stavesByMeasure.filter(s => s.pi === pi && s.si === si && s.mi === last)[0];
            if (st) { st.stave.setEndBarType(f.Barline.type.END); st.stave.setContext(ctx).draw(); }
          }
        });
        // 큰보표 연결
        if (part.staves.length > 1) {
          const firstX = xs[0].x;
          const topY = partTop + AB;
          try {
            const brace = new f.StaveConnector(new f.Stave(firstX, topY, 10, { space_above_staff_ln: 0, clef: vfClef(part.staves[0].clef) }), new f.Stave(firstX, topY + LINE_H + GGAP, 10, { space_above_staff_ln: 0, clef: vfClef((part.staves[1] || part.staves[0]).clef) }));
            brace.setType(f.StaveConnector.type.BRACE);
            brace.setContext(ctx).draw();
            const line = new f.StaveConnector(new f.Stave(firstX, topY, 10, { space_above_staff_ln: 0, clef: vfClef(part.staves[0].clef) }), new f.Stave(firstX, topY + LINE_H + GGAP, 10, { space_above_staff_ln: 0, clef: vfClef((part.staves[1] || part.staves[0]).clef) }));
            line.setType(f.StaveConnector.type.SINGLE_LEFT);
            line.setContext(ctx).draw();
          } catch (e) { }
        }
        sy += h + PART_GAP;
      });
      sy += GAP - PART_GAP;

      // 공통 음표 시작 x (보표별 클레프 폭 정렬)
      const startXByMeasure = {};
      sys.idx.forEach(mi => {
        let mx = 0;
        stavesByMeasure.filter(s => s.mi === mi).forEach(s => { mx = Math.max(mx, s.stave.getNoteStartX()); });
        startXByMeasure[mi] = mx;
        stavesByMeasure.filter(s => s.mi === mi).forEach(s => s.stave.setNoteStartX(mx));
      });

      // 각 마디 그리기
      sys.idx.forEach((mi, k) => {
        const mx = xs[k].x, mw = xs[k].w;
        const nx = startXByMeasure[mi];
        const availW = Math.max(60, mx + mw - nx - 12);
        const blocks = stavesByMeasure.filter(s => s.mi === mi);
        const voices = [];
        const builtList = [];

        blocks.forEach(b => {
          const m = b.staff.measures[mi];
          const built = buildMeasure(b.staff, m || { events: [] }, score.timeSig, b.staff.clef, b.part.instrument === 'drumset');
          if (noteDisplay !== 'none') {
            built.items.forEach(it => {
              if (it.ev.rest || !it.ev.keys || !it.ev.keys.length) return;
              const k0 = it.ev.keys[it.ev.keys.length - 1];
              const nm = noteDisplay === 'solfege' ? C.keyNameKo(k0) : C.keyNameLetter(k0).replace(/\d+$/, '');
              try {
                const f2 = F();
                const an = new f2.Annotation(nm).setFont('sans-serif', 8.5, 'normal').setStyle({ fillStyle: '#2563eb', strokeStyle: '#2563eb' });
                an.setVerticalJustification(f2.Annotation.VerticalJustify.TOP);
                it.note.addModifier(an, 0);
              } catch (e) { }
            });
          }
          const v = buildVoice(built.items, score.timeSig);
          voices.push(v);
          builtList.push({ b: b, built: built, v: v });
        });

        // 임시표 자동 처리
        try { f.Accidental.applyAccidentals(voices, keySig); } catch (e) { }

        // 포맷
        try {
          const fmt = new f.Formatter();
          fmt.joinVoices(voices).format(voices, availW);
        } catch (e) {
          try { voices.forEach(v => v.format(availW, voices.length)); } catch (e2) { }
        }

        // 커서/재생 하이라이트 (보표 뒤, 음표 앞)
        const topY = Math.min.apply(null, blocks.map(b => b.y));
        const bottomY = Math.max.apply(null, blocks.map(b => b.y + LINE_H));
        if (opts.playMeasure === mi) {
          ctx.save();
          ctx.setFillStyle('rgba(37,99,235,0.10)');
          ctx.fillRect(mx + 1, topY - 8, mw - 2, bottomY - topY + 16);
          ctx.restore();
        }

        // 그리기
        builtList.forEach(bl => {
          try { bl.v.setStave(bl.b.stave); bl.v.draw(ctx, bl.b.stave); } catch (e) { console.warn(e); }
          try { bl.built.beams.forEach(bm => bm.setContext(ctx).draw()); } catch (e) { }
          try { bl.built.tuplets.forEach(tp => { const f2 = F(); const tut = new f2.Tuplet(tp.notes, { num_notes: 3, notes_occupied: 2 }); tut.setContext(ctx).draw(); }); } catch (e) { }
          bl.built.items.forEach(it => {
            if (!it.ev.rest && it.ev.id) {
              noteObjs[it.ev.id] = { note: it.note, sys: sysIdx, mi: mi, staffKey: bl.b.pi + ':' + bl.b.si };
              allEvents.push({ ev: it.ev, note: it.note, sys: sysIdx, mi: mi, staffKey: bl.b.pi + ':' + bl.b.si });
            }
          });
          // 마디 정보 저장
          const xmap = [{ start: 0, x: nx + 2 }];
          bl.built.items.forEach(it => { if (it.ev && !it.ev.rest) xmap.push({ start: it.start, x: it.note.getAbsoluteX() }); });
          xmap.sort((a, b) => a.start - b.start);
          layout.measures.push({
            pi: bl.b.pi, si: bl.b.si, mi: mi, sys: sysIdx,
            x: mx, w: mw, nx: nx, yTop: bl.b.y, yBottom: bl.b.y + LINE_H,
            sysTop: sysTop, sysBottom: sy,
            xmap: xmap,
            partTop: sysTop + partHeights.slice(0, bl.b.pi).reduce((a, h) => a + h + PART_GAP, 0),
            clef: bl.b.staff.clef
          });
        });

        // 코드 기호
        if (opts.showChords !== false && score.chords) {
          const ch = score.chords.find(c => c.measure === mi);
          if (ch && ch.symbol) drawChordLabel(ctx, svgEl, mx + 4, topY - 30, ch.symbol, mi, !!opts.interactive);
        }

        // 마디 번호
        if (!mini && k === 0 && opts.measureNumbers !== false) {
          ctx.save();
          ctx.setFont('sans-serif', 9, 'normal');
          ctx.setFillStyle('#94a3b8');
          ctx.fillText(String(mi + 1), mx + 3, topY - 7);
          ctx.restore();
        }
      });

      // 이음줄·붙임줄은 마디 그룹이 끝난 뒤 전체에서
      layout.systems.push({ top: sysTop, bottom: sy, idx: sys.idx, xs: xs });
    });

    /* --- 붙임줄 / 이음줄 --- */
    const byStaff = {};
    allEvents.forEach(ae => { (byStaff[ae.staffKey] = byStaff[ae.staffKey] || []).push(ae); });
    Object.keys(byStaff).forEach(k => {
      const arr = byStaff[k].slice().sort((a, b) => (a.mi * 1e6 + a.ev.start) - (b.mi * 1e6 + b.ev.start));
      arr.forEach((ae, i) => {
        if (ae.ev.tie && i + 1 < arr.length) {
          const nx = arr[i + 1];
          if (!nx.ev.rest) {
            const first = [], last = [];
            ae.ev.keys.forEach((key, idx) => {
              const j = nx.ev.keys.indexOf(key);
              if (j >= 0) { first.push(idx); last.push(j); }
            });
            if (first.length) {
              try {
                new f.StaveTie({ first_note: ae.note, last_note: nx.note, first_indices: first, last_indices: last }).setContext(ctx).draw();
              } catch (e) { }
            }
          }
        }
        if (ae.ev.slurStart) {
          for (let j = i + 1; j < arr.length; j++) {
            if (arr[j].ev.slurEnd && !arr[j].ev.rest) {
              try {
                new f.Curve({ first_note: ae.note, last_note: arr[j].note, first_indices: [0], last_indices: [0] }).setContext(ctx).draw();
              } catch (e) { }
              break;
            }
          }
        }
      });
    });

    /* --- 커서 --- */
    if (opts.cursor) {
      const cur = opts.cursor;
      const mm = layout.measures.find(m => m.pi === cur.partIndex && m.si === cur.staffIndex && m.mi === cur.measureIndex);
      if (mm) {
        ctx.save();
        // 마디 하이라이트
        ctx.setFillStyle('rgba(37,99,235,0.07)');
        ctx.fillRect(mm.x + 1, mm.yTop - 6, mm.w - 2, mm.yBottom - mm.yTop + 12);
        // 커서 x
        let cx = mm.nx + 2;
        const exact = (mm.xmap || []).find(p => p.start === cur.start);
        if (exact) cx = exact.x;
        else {
          const before = (mm.xmap || []).filter(p => p.start <= cur.start).pop();
          const after = (mm.xmap || []).find(p => p.start > cur.start);
          if (before) {
            const x2 = after ? after.x : mm.x + mm.w - 8;
            const cap = C.capacity(score.timeSig);
            const t = (cur.start - before.start) / Math.max(1, ((after ? after.start : cap) - before.start));
            cx = before.x + (x2 - before.x) * t;
          }
        }
        ctx.setStrokeStyle('#2563eb');
        ctx.setLineWidth(1.6);
        ctx.beginPath();
        ctx.moveTo(cx, mm.yTop - 6);
        ctx.lineTo(cx, mm.yBottom + 6);
        ctx.stroke();
        ctx.setFillStyle('#2563eb');
        ctx.beginPath();
        ctx.moveTo(cx - 4.5, mm.yTop - 6);
        ctx.lineTo(cx + 4.5, mm.yTop - 6);
        ctx.lineTo(cx, mm.yTop - 1);
        ctx.closePath();
        ctx.fill();
        // 선택된 음표 강조
        const sel = cur.eventId && noteObjs[cur.eventId];
        if (sel) {
          try {
            const bb = sel.note.getBoundingBox();
            ctx.setStrokeStyle('#f59e0b');
            ctx.setLineWidth(2);
            ctx.strokeRect(bb.getX() - 3, bb.getY() - 3, bb.getW() + 6, bb.getH() + 6);
          } catch (e) { }
        }
        ctx.restore();
        layout.cursorX = cx;
      }
    }

    /* --- 푸터 --- */
    if (!mini) {
      ctx.save();
      ctx.setFont('sans-serif', 8.5, 'normal');
      ctx.setFillStyle('#94a3b8');
      const foot = 'Compose · 음악교사 이상미';
      ctx.fillText(foot, padL, totalH - 10);
      if (score.keyFifths != null) {
        const info = C.keyLabel(score.keyFifths, score.keyMode) + ' · ' + score.timeSig.num + '/' + score.timeSig.den + ' · ♩=' + score.tempo;
        const w = textWidth(info) * 0.92;
        ctx.fillText(info, W - padR - w, totalH - 10);
      }
      ctx.restore();
    }

    layout.noteObjs = noteObjs;
    return layout;
  }

  function drawChordLabel(ctx, svg, x, y, symbol, mi, interactive) {
    ctx.save();
    ctx.setFont('sans-serif', 12.5, 'bold');
    ctx.setFillStyle('#1d4ed8');
    ctx.fillText(symbol, x, y);
    const w = textWidth(symbol) + 4;
    ctx.restore();
    if (interactive && svg) {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('class', 'chord-label');
      g.setAttribute('data-chord-measure', String(mi));
      g.setAttribute('style', 'cursor:pointer');
      const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      r.setAttribute('x', x - 3); r.setAttribute('y', y - 13);
      r.setAttribute('width', Math.max(20, w + 8)); r.setAttribute('height', 17);
      r.setAttribute('fill', 'rgba(37,99,235,0.001)');
      r.setAttribute('stroke', 'none');
      g.appendChild(r);
      svg.appendChild(g);
    }
  }

  /* ---------- y → 음높이 ---------- */
  function pitchFromY(clef, staveY, y, keyFifths, drum) {
    const bottomY = staveY + LINE_H;
    const step = Math.round((bottomY - y) / (LINE / 2));
    if (drum) {
      let best = C.DRUM_MAP[0], bd = 1e9;
      C.DRUM_MAP.forEach(d => {
        const p = C.parseKey(d.key);
        const dIdx = p.octave * 7 + C.LETTERS.indexOf(p.letter);
        const dy = (dIdx - (30 + step));
        if (Math.abs(dy) < bd) { bd = Math.abs(dy); best = d; }
      });
      return best.key;
    }
    const anchor = clef === 'bass' ? 18 : clef === 'alto' ? 24 : 30; // 아래 첫 줄의 diatonic index
    const d = anchor + step;
    const letter = C.LETTERS[((d % 7) + 7) % 7];
    const oct = Math.floor(d / 7);
    const alter = C.keyAlter(keyFifths, letter);
    return C.makeKey(letter, alter, oct);
  }

  /* ---------- 미리보기 ---------- */
  function layoutSvg(svg) {
    try { svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); } catch (e) { }
  }

  function renderPreview(host, score, width) {
    return render(host, score, { width: width || 320, mini: true, miniMeasures: 2, showChords: false, measureNumbers: false, padL: 8, padR: 8 });
  }

  global.ComposeRender = { render: render, renderPreview: renderPreview, pitchFromY: pitchFromY };
})(window);
