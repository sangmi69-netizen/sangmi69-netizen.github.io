/* ============================================================
   Compose — 내보내기/가져오기
   MIDI(SMF) · MusicXML · JSON 프로젝트
   ============================================================ */
(function (global) {
  'use strict';
  const C = global.ComposeCore;

  /* ---------- 공통 ---------- */
  function download(blob, filename) {
    if (typeof blob === 'string') {
      const type = /\.midi?$/i.test(filename) ? 'audio/midi' : /\.json$/i.test(filename) ? 'application/json' : /\.xml$/i.test(filename) ? 'application/vnd.recordare.musicxml+xml' : 'text/plain;charset=utf-8';
      blob = new Blob([blob], { type: type });
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }
  function safeName(s) {
    return String(s || 'score').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'score';
  }

  /* ============================================================
     MIDI
     ============================================================ */
  function varlen(n) {
    let buf = [n & 0x7f];
    n >>= 7;
    while (n > 0) { buf.unshift((n & 0x7f) | 0x80); n >>= 7; }
    return buf;
  }
  function str(s) { return Array.from(s).map(c => c.charCodeAt(0) & 0xff); }
  function u32(n) { return [(n >> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function u16(n) { return [(n >> 8) & 255, n & 255]; }

  function trackChunk(events) {
    // events: [{tick, bytes:[...]}]
    events.sort((a, b) => a.tick - b.tick || (a.order || 0) - (b.order || 0));
    const data = [];
    let last = 0;
    events.forEach(ev => {
      const d = Math.max(0, Math.round(ev.tick - last));
      data.push.apply(data, varlen(d));
      data.push.apply(data, ev.bytes);
      last = ev.tick;
    });
    data.push(0x00, 0xFF, 0x2F, 0x00);
    return [].concat(str('MTrk'), u32(data.length), data);
  }

  function exportMIDI(score) {
    const DIV = 480;
    const toT = ticks => Math.round(ticks / 4); // 모델 1920/온음표 → 480/4분음표
    const cap = C.capacity(score.timeSig);
    const mc = C.measureCount(score);

    const meta = [];
    meta.push({ tick: 0, bytes: [0xFF, 0x03].concat(varlen(str(score.title).length), str(score.title)), order: 0 });
    meta.push({ tick: 0, bytes: [0xFF, 0x02, 0x00].concat(str('Compose')), order: 0 });
    const usq = Math.round(60000000 / (score.tempo || 96));
    meta.push({ tick: 0, bytes: [0xFF, 0x51, 0x03, (usq >> 16) & 255, (usq >> 8) & 255, usq & 255], order: 0 });
    meta.push({ tick: 0, bytes: [0xFF, 0x58, 0x04, score.timeSig.num, Math.round(Math.log2(score.timeSig.den)), 24, 8], order: 0 });
    meta.push({ tick: 0, bytes: [0xFF, 0x59, 0x02, (score.keyFifths & 0xff), score.keyMode === 'minor' ? 1 : 0], order: 0 });
    const tracks = [trackChunk(meta)];

    score.parts.forEach((part, pi) => {
      const ch = part.instrument === 'drumset' ? 9 : Math.min(15, pi === 9 ? 10 : pi);
      const evs = [];
      evs.push({ tick: 0, bytes: [0xFF, 0x03].concat(varlen(str(part.name).length), str(part.name)), order: 0 });
      evs.push({ tick: 0, bytes: [0xC0 | ch, (part.midiProgram || 0) & 127], order: 0 });
      part.staves.forEach(staff => {
        staff.measures.forEach((m, mi) => {
          m.events.forEach(ev => {
            if (ev.rest) return;
            const start = mi * cap + ev.start;
            let len = C.eventTicks(ev);
            const keys = ev.keys.map(k => {
              if (part.instrument === 'drumset') { const d = C.drumByKey(k); return d ? d.midi : 38; }
              return C.keyToMidi(k);
            });
            keys.forEach(midi => {
              const vel = ev.dyn === 'pp' ? 45 : ev.dyn === 'p' ? 62 : ev.dyn === 'mp' ? 75 : ev.dyn === 'mf' ? 85 : ev.dyn === 'f' ? 100 : ev.dyn === 'ff' ? 115 : 88;
              evs.push({ tick: toT(start), bytes: [0x90 | ch, midi & 127, vel], order: 1 });
              evs.push({ tick: toT(start + len), bytes: [0x80 | ch, midi & 127, 0], order: 0 });
            });
          });
        });
      });
      tracks.push(trackChunk(evs));
    });

    const header = [].concat(str('MThd'), u32(6), u16(1), u16(tracks.length), u16(DIV));
    const bytes = new Uint8Array([].concat(header, ...tracks));
    return new Blob([bytes], { type: 'audio/midi' });
  }

  /* ============================================================
     MusicXML 내보내기
     ============================================================ */
  const TYPE_BY_DUR = { w: 'whole', h: 'half', q: 'quarter', '8': 'eighth', '16': '16th', '32': '32nd' };
  const STEP = { C: 'C', D: 'D', E: 'E', F: 'F', G: 'G', A: 'A', B: 'B' };

  function xmlEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  }
  function keyFifthsOf(score) { return score.keyFifths || 0; }
  function clefXml(clef, num) {
    const sign = clef === 'bass' ? 'F' : clef === 'alto' ? 'C' : 'G';
    const line = clef === 'bass' ? 4 : clef === 'alto' ? 3 : 2;
    const staffAttr = num ? ' number="' + num + '"' : '';
    if (clef === 'percussion') return '      <clef' + staffAttr + '><sign>percussion</sign><line>2</line></clef>';
    return '      <clef' + staffAttr + '><sign>' + sign + '</sign><line>' + line + '</line></clef>';
  }

  function exportMusicXML(score) {
    const DIV = 480;
    const cap = C.capacity(score.timeSig);
    const mc = C.measureCount(score);
    const toD = t => Math.round(t);
    let out = [];
    out.push('<?xml version="1.0" encoding="UTF-8"?>');
    out.push('<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">');
    out.push('<score-partwise version="4.0">');
    out.push('  <work><work-title>' + xmlEsc(score.title) + '</work-title></work>');
    out.push('  <identification>');
    out.push('    <creator type="composer">' + xmlEsc(score.composer) + '</creator>');
    out.push('    <encoding><software>Compose</software><encoding-date>' + new Date().toISOString().slice(0, 10) + '</encoding-date></encoding>');
    out.push('  </identification>');
    out.push('  <part-list>');
    score.parts.forEach((p, i) => {
      out.push('    <score-part id="P' + (i + 1) + '"><part-name>' + xmlEsc(p.name) + '</part-name><score-instrument id="P' + (i + 1) + '-I1"><instrument-name>' + xmlEsc(p.name) + '</instrument-name></score-instrument><midi-instrument id="P' + (i + 1) + '-I1"><midi-channel>' + (p.instrument === 'drumset' ? 10 : Math.min(16, i + 1)) + '</midi-channel><midi-program>' + ((p.midiProgram || 0) + 1) + '</midi-program></midi-instrument></score-part>');
    });
    out.push('  </part-list>');

    score.parts.forEach((part, pi) => {
      out.push('  <part id="P' + (pi + 1) + '">');
      for (let mi = 0; mi < mc; mi++) {
        out.push('    <measure number="' + (mi + 1) + '">');
        if (mi === 0) {
          out.push('      <attributes>');
          out.push('        <divisions>480</divisions>');
          out.push('        <key><fifths>' + keyFifthsOf(score) + '</fifths><mode>' + (score.keyMode === 'minor' ? 'minor' : 'major') + '</mode></key>');
          out.push('        <time><beats>' + score.timeSig.num + '</beats><beat-type>' + score.timeSig.den + '</beat-type></time>');
          if (part.staves.length > 1) out.push('        <staves>' + part.staves.length + '</staves>');
          part.staves.forEach((st, si) => out.push(clefXml(st.clef, part.staves.length > 1 ? si + 1 : 0)));
          out.push('      </attributes>');
          out.push('      <direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>' + score.tempo + '</per-minute></metronome></direction-type><sound tempo="' + score.tempo + '"/></direction>');
          const ch = score.chords && score.chords.find(c => c.measure === 0);
          if (ch) out.push(chordXml(ch.symbol));
        }
        // 코드 기호 (첫 마디 외)
        if (mi > 0 && score.chords) {
          const ch = score.chords.find(c => c.measure === mi);
          if (ch) out.push(chordXml(ch.symbol));
        }
        // 마디의 음표를 staff별로, 시간순으로
        const rows = [];
        part.staves.forEach((staff, si) => {
          const m = staff.measures[mi] || { events: [] };
          m.events.slice().sort((a, b) => a.start - b.start).forEach(ev => {
            rows.push({ ev: ev, staff: si });
          });
        });
        rows.sort((a, b) => a.ev.start - b.ev.start || a.staff - b.staff);
        const lastStartByStaff = {};
        let lastDyn = '';
        rows.forEach(row => {
          const ev = row.ev;
          const dur = Math.round(C.eventTicks(ev));
          const isChord = !ev.rest && lastStartByStaff[row.staff] === ev.start;
          const type = TYPE_BY_DUR[ev.dur] || 'quarter';
          const staffTag = part.staves.length > 1 ? '<staff>' + (row.staff + 1) + '</staff>' : '';
          if (ev.dyn && ev.dyn !== lastDyn && !ev.rest) {
            out.push('        <direction placement="below"><direction-type><dynamics><' + dynTag(ev.dyn) + '/></dynamics></direction-type><staff>' + (row.staff + 1) + '</staff></direction>');
            lastDyn = ev.dyn;
          }
          if (ev.rest) {
            out.push('        <note><rest/><duration>' + dur + '</duration><voice>1</voice><type>' + type + '</type>' + (ev.dots ? '<dot/>' : '') + staffTag + '</note>');
          } else {
            const keys = ev.keys.slice().sort((a, b) => C.keyToMidi(b) - C.keyToMidi(a)); // 높은 음부터 (MusicXML 관례)
            keys.forEach((k, ki) => {
              const p = C.parseKey(k);
              const alter = p.alter;
              const tieAttr = ev.tie ? ' tie="start"' : '';
              out.push('        <note>' + (isChord || ki > 0 ? '<chord/>' : '') + '<pitch><step>' + p.letter + '</step>' + (alter ? '<alter>' + alter + '</alter>' : '') + '<octave>' + p.octave + '</octave></pitch><duration>' + dur + '</duration>' + tieAttr + '<voice>1</voice><type>' + type + '</type>' + (ev.dots ? '<dot/>' : '') + staffTag);
              const notations = [];
              if (ev.tie) notations.push('<tied type="start"/>');
              if (ev.artic) {
                const a = { staccato: 'staccato', accent: 'accent', tenuto: 'tenuto', marcato: 'strong-accent' }[ev.artic];
                notations.push('<articulations><' + a + '/></articulations>');
              }
              if (ev.slurStart) notations.push('<slur type="start" number="1"/>');
              if (ev.slurEnd) notations.push('<slur type="stop" number="1"/>');
              if (notations.length) out.push('          <notations>' + notations.join('') + '</notations>');
              if (ev.lyric && ki === 0) out.push('          <lyric number="1"><syllabic>single</syllabic><text>' + xmlEsc(ev.lyric) + '</text></lyric>');
              out.push('        </note>');
            });
          }
          lastStartByStaff[row.staff] = ev.start;
        });
        out.push('    </measure>');
      }
      out.push('  </part>');
    });
    out.push('</score-partwise>');
    return out.join('\n');
  }

  function dynTag(d) {
    return { pp: 'pp', p: 'p', mp: 'mp', mf: 'mf', f: 'f', ff: 'ff' }[d] || 'mf';
  }
  function chordXml(symbol) {
    const m = /^([A-G])([#b]?)(.*)$/.exec(symbol || 'C');
    const step = m ? m[1] : 'C';
    const alter = m && m[2] === '#' ? 1 : m && m[2] === 'b' ? -1 : 0;
    const rest = m ? m[3] : '';
    const kind = /maj7/.test(rest) ? 'major-seventh' : /m7/.test(rest) ? 'minor-seventh' : /dim/.test(rest) ? 'diminished' : /^m/.test(rest) ? 'minor' : /7/.test(rest) ? 'dominant' : 'major';
    return '        <harmony><root><root-step>' + step + '</root-step>' + (alter ? '<root-alter>' + alter + '</root-alter>' : '') + '</root><kind>' + kind + '</kind></harmony>';
  }

  /* ============================================================
     MusicXML 가져오기
     ============================================================ */
  const DUR_BY_TYPE = { whole: 'w', half: 'h', quarter: 'q', eighth: '8', '16th': '16', '32nd': '32', breve: 'w' };
  const DUR_BY_TICKS = [[1920, 'w'], [1440, 'h'], [960, 'h'], [720, 'q'], [480, 'q'], [360, '8'], [240, '8'], [180, '16'], [120, '16'], [90, '32'], [60, '32']];

  function importMusicXML(text) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(text, 'application/xml');
    const err = doc.querySelector('parsererror');
    if (err) throw new Error('MusicXML 파일을 읽을 수 없습니다. 형식을 확인해 주세요.');
    const root = doc.documentElement;
    if (!root || root.nodeName !== 'score-partwise') {
      throw new Error('partwise 형식의 MusicXML만 불러올 수 있습니다.');
    }
    const titleEl = doc.querySelector('work > work-title') || doc.querySelector('movement-title');
    const composerEl = doc.querySelector('identification creator[type="composer"]') || doc.querySelector('identification creator');
    const partList = doc.querySelectorAll('part-list > score-part');
    const partEls = doc.querySelectorAll('score-partwise > part');
    const parts = [];
    let sig = { num: 4, den: 4 }, fifths = 0, mode = 'major';

    partEls.forEach((partEl, pi) => {
      const nameEl = partList[pi] && partList[pi].querySelector('part-name');
      const name = nameEl ? nameEl.textContent.trim() : '파트 ' + (pi + 1);
      let staves = 1;
      let clefs = [];
      let divisions = 480;
      const measures = [];
      const noteStaves = [];

      const measureEls = partEl.querySelectorAll(':scope > measure');
      measureEls.forEach((mEl, mi) => {
        const attrs = mEl.querySelector(':scope > attributes');
        if (attrs) {
          const dEl = attrs.querySelector('divisions');
          if (dEl) divisions = parseInt(dEl.textContent, 10) || 480;
          if (mi === 0) {
            const kEl = attrs.querySelector('key fifths');
            if (kEl) fifths = parseInt(kEl.textContent, 10) || 0;
            const mEl2 = attrs.querySelector('key mode');
            if (mEl2) mode = mEl2.textContent.trim() === 'minor' ? 'minor' : 'major';
            const tEl = attrs.querySelector('time beats');
            const btEl = attrs.querySelector('time beat-type');
            if (tEl && btEl) sig = { num: parseInt(tEl.textContent, 10) || 4, den: parseInt(btEl.textContent, 10) || 4 };
            const stEl = attrs.querySelector('staves');
            if (stEl) staves = parseInt(stEl.textContent, 10) || 1;
            clefs = [];
            attrs.querySelectorAll('clef').forEach(c => {
              const sign = (c.querySelector('sign') || {}).textContent;
              const num = parseInt(c.getAttribute('number') || '1', 10);
              clefs[num - 1] = sign === 'F' ? 'bass' : sign === 'C' ? 'alto' : sign === 'percussion' ? 'percussion' : 'treble';
            });
          }
        }
        // 마디 내 음표 (보표별로 위치를 따로 센다)
        const m = { id: C.uid('b'), events: [] };
        const posByStaff = {}, lastStartByStaff = {}, lastEvByStaff = {};
        const children = Array.from(mEl.children);
        children.forEach(ch => {
          if (ch.nodeName !== 'note') return;
          const isRest = !!ch.querySelector(':scope > rest');
          const isChord = !!ch.querySelector(':scope > chord');
          const durDiv = parseInt((ch.querySelector(':scope > duration') || {}).textContent || '0', 10) || 0;
          const ticks = Math.round(durDiv / divisions * 480);
          let dur = null;
          const typeEl = ch.querySelector(':scope > type');
          if (typeEl && DUR_BY_TYPE[typeEl.textContent.trim()]) dur = DUR_BY_TYPE[typeEl.textContent.trim()];
          if (!dur) {
            for (let i = 0; i < DUR_BY_TICKS.length; i++) { if (ticks >= DUR_BY_TICKS[i][0] - 10) { dur = DUR_BY_TICKS[i][1]; break; } }
          }
          dur = dur || 'q';
          const dots = ch.querySelector(':scope > dot') ? 1 : 0;
          const staffEl = ch.querySelector(':scope > staff');
          const staffIdx = staffEl ? (parseInt(staffEl.textContent, 10) || 1) - 1 : 0;
          const pos = posByStaff[staffIdx] || 0;
          const isChordNote = isChord && lastEvByStaff[staffIdx] != null;
          const start = isChordNote ? lastStartByStaff[staffIdx] : pos;
          let ev = m.events.find(e => e.start === start && !e.rest && staffIdx === (e.staffIndex || 0));
          if (isRest) {
            if (!m.events.some(e => e.start === start && e.rest && staffIdx === (e.staffIndex || 0))) {
              m.events.push({ id: C.uid('e'), start: start, dur: dur, dots: dots, rest: true, keys: [], artic: '', dyn: '', lyric: '', tie: false, staffIndex: staffIdx });
            }
          } else {
            const step = (ch.querySelector('pitch > step') || {}).textContent || 'C';
            const alter = parseInt((ch.querySelector('pitch > alter') || {}).textContent || '0', 10) || 0;
            const oct = parseInt((ch.querySelector('pitch > octave') || {}).textContent || '4', 10) || 4;
            const key = C.makeKey(step.trim().toUpperCase(), alter, oct);
            const lyric = (ch.querySelector('lyric text') || {}).textContent || '';
            const art = ch.querySelector('articulations staccato') ? 'staccato' : ch.querySelector('articulations accent') ? 'accent' : ch.querySelector('articulations tenuto') ? 'tenuto' : '';
            const tieEl = ch.querySelector(':scope > tie');
            const tied = ch.querySelector('notations tied[type="start"]');
            if (!ev) {
              ev = {
                id: C.uid('e'), start: start, dur: dur, dots: dots, rest: false, keys: [key],
                artic: art, dyn: '', lyric: lyric.trim(), tie: !!(tieEl && tieEl.getAttribute('type') === 'start') || !!tied,
                staffIndex: staffIdx
              };
              m.events.push(ev);
            } else if (!ev.keys.includes(key)) {
              ev.keys.push(key);
              if (lyric) ev.lyric = lyric.trim();
            }
            if (ch.querySelector('notations slur[type="start"]')) ev.slurStart = true;
            if (ch.querySelector('notations slur[type="stop"]')) ev.slurEnd = true;
            lastEvByStaff[staffIdx] = ev;
          }
          if (!isChord) { lastStartByStaff[staffIdx] = start; posByStaff[staffIdx] = start + ticks; }
        });
        // 셈여림 direction
        mEl.querySelectorAll(':scope > direction').forEach(dir => {
          const dynEl = dir.querySelector('dynamics > *');
          if (!dynEl) return;
          const offset = parseInt((dir.querySelector('offset') || {}).textContent || '0', 10) || 0;
          const at = Math.round(offset / divisions * 1920);
          const target = m.events.slice().sort((a, b) => a.start - b.start).find(e => e.start >= at);
          if (target) target.dyn = dynEl.nodeName.toLowerCase();
        });
        m.events.sort((a, b) => a.start - b.start);
        measures.push(m);
      });

      // staff별로 분리
      const staffList = [];
      for (let si = 0; si < Math.max(1, staves); si++) {
        staffList.push({ id: C.uid('s'), clef: clefs[si] || (si === 0 ? 'treble' : 'bass'), measures: measures.map(m => ({ id: m.id + '_' + si, events: m.events.filter(e => (e.staffIndex || 0) === si).map(e => { const c2 = Object.assign({}, e); delete c2.staffIndex; return c2; }) })) });
      }
      const inst = guessInstrument(name, staffList, pi);
      parts.push({
        id: C.uid('p'),
        instrument: inst,
        name: name || C.INSTRUMENTS[inst].name,
        midiProgram: C.INSTRUMENTS[inst].program,
        synth: C.INSTRUMENTS[inst].synth,
        volume: 0.9, mute: false, solo: false,
        staves: staffList
      });
    });

    if (!parts.length) throw new Error('악보에 파트가 없습니다.');
    const score = C.newScore({
      title: (titleEl && titleEl.textContent.trim()) || '가져온 악보',
      composer: (composerEl && composerEl.textContent.trim()) || '',
      tempo: 96, timeSig: sig, keyFifths: fifths, keyMode: mode, measures: 1,
      parts: [{ instrument: 'piano' }]
    });
    score.parts = parts;
    // 코드 기호
    score.chords = [];
    const chordsEls = doc.querySelectorAll('harmony');
    // 마디별 harmony 위치를 정확히 찾기
    partEls[0] && partEls[0].querySelectorAll(':scope > measure').forEach((mEl, mi) => {
      const h = mEl.querySelector('harmony');
      if (!h) return;
      const step = (h.querySelector('root-step') || {}).textContent || 'C';
      const alter = parseInt((h.querySelector('root-alter') || {}).textContent || '0', 10) || 0;
      const kind = (h.querySelector('kind') || {}).textContent || 'major';
      const q = kind === 'minor' ? 'm' : kind === 'dominant' ? '7' : kind === 'major-seventh' ? 'maj7' : kind === 'minor-seventh' ? 'm7' : kind === 'diminished' ? 'dim' : '';
      score.chords.push({ measure: mi, symbol: C.noteName ? '' : '', root: 0, roman: '' , _step: step, _alter: alter, _q: q });
    });
    score.chords = score.chords.map(c => {
      const pc = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[c._step] + (c._alter || 0);
      return { measure: c.measure, symbol: c._step + (c._alter ? (c._alter > 0 ? '#' : 'b') : '') + (c._q || ''), root: ((pc % 12) + 12) % 12, roman: '' };
    });
    return score;
  }

  function guessInstrument(name, staves, index) {
    const n = (name || '').toLowerCase();
    if (/drum|percussion|드럼/.test(n)) return 'drumset';
    if (/flute|플루트/.test(n)) return 'flute';
    if (/violin|바이올린/.test(n)) return 'violin';
    if (/viola|비올라/.test(n)) return 'viola';
    if (/cello|첼로/.test(n)) return 'cello';
    if (/clarinet|클라리넷/.test(n)) return 'clarinet';
    if (/trumpet|트럼펫/.test(n)) return 'trumpet';
    if (/guitar|기타/.test(n)) return 'guitar';
    if (/bass|베이스/.test(n)) return 'bass';
    if (/voice|vocal|보컬|노래/.test(n)) return 'vocal';
    if (/piano|피아노/.test(n) || staves.length > 1) return 'piano';
    if (staves[0] && staves[0].clef === 'bass') return 'cello';
    return 'piano';
  }

  /* ============================================================
     JSON 프로젝트
     ============================================================ */
  function exportJSON(score) {
    const data = { app: 'Compose', version: 1, exportedAt: new Date().toISOString(), score: score };
    return new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  }
  function importJSON(text) {
    const data = JSON.parse(text);
    const score = data.score || data;
    if (!score || !score.parts) throw new Error('Compose 프로젝트 파일이 아닙니다.');
    if (!score.id) score.id = C.uid('sc');
    // 필드 보정
    score.timeSig = score.timeSig || { num: 4, den: 4 };
    score.parts.forEach(p => { p.volume = p.volume == null ? 0.9 : p.volume; p.staves.forEach(s => { s.measures = s.measures || []; }); });
    return score;
  }

  global.ComposeIO = {
    download, safeName, exportMIDI, exportMusicXML, importMusicXML, exportJSON, importJSON
  };
})(window);
