/* ============================================================
   Compose — 앱 (보관함 · 에디터 · 툴바 · 재생 · 코드 · 내보내기)
   ============================================================ */
(function () {
  'use strict';
  const C = window.ComposeCore;
  const R = window.ComposeRender;
  const CH = window.ComposeChords;
  const IO = window.ComposeIO;
  const A = window.ComposeAudio;

  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const engine = new A.AudioEngine();
  const player = new A.Player(engine);

  const state = {
    view: 'library',
    score: null,
    layout: null,
    sel: { partIndex: 0, staffIndex: 0, measureIndex: 0, start: 0, eventId: null },
    dur: 'q', dots: 0, rest: false, triplet: false, tupGroup: null, tupCount: 0,
    chordMode: false, octave: 4, noteDisplay: 'none', dyn: '',
    history: [], future: [],
    playing: false, paused: false,
    zoom: 1, showChords: true, loop: false,
    playMeasure: -1,
    pianoOpen: false, pianoOct: 3, mixerOpen: false,
    saveTimer: null, lastSaved: 0, dirty: false,
    tplId: 'melody8', modal: null,
    clipboard: null,
    scrollTop: 0
  };

  /* ============================================================
     아이콘
     ============================================================ */
  function svgWrap(inner) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + inner + '</svg>';
  }
  const NOTE_ICON = {
    w: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="16" rx="6.2" ry="4.4" fill="none" stroke="currentColor" stroke-width="1.9"/></svg>',
    h: '<svg viewBox="0 0 24 24"><ellipse cx="9" cy="17" rx="5.3" ry="3.9" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M14.2 17V4" stroke="currentColor" stroke-width="1.9"/></svg>',
    q: '<svg viewBox="0 0 24 24"><ellipse cx="9" cy="17" rx="5.3" ry="3.9" fill="currentColor"/><path d="M14.2 17V4" stroke="currentColor" stroke-width="1.9"/></svg>',
    '8': '<svg viewBox="0 0 24 24"><ellipse cx="9" cy="17" rx="5.3" ry="3.9" fill="currentColor"/><path d="M14.2 17V4c3 1.2 4.8 3.4 4.4 6.6" stroke="currentColor" stroke-width="1.9" fill="none"/></svg>',
    '16': '<svg viewBox="0 0 24 24"><ellipse cx="9" cy="17" rx="5.3" ry="3.9" fill="currentColor"/><path d="M14.2 17V4c3 1.2 4.8 3.4 4.4 6.6M14.2 9.4c3 1.2 4.8 3.4 4.4 6.6" stroke="currentColor" stroke-width="1.9" fill="none"/></svg>'
  };
  const ICO = {
    undo: svgWrap('<path d="M9 7H5V3"/><path d="M5 7c2-2.4 5-4 8-3.4 3.9.8 6.3 4.6 5.4 8.5-.9 3.9-4.7 6.3-8.6 5.4-1.8-.4-3.3-1.4-4.4-2.8"/>'),
    redo: svgWrap('<path d="M15 7h4V3"/><path d="M19 7c-2-2.4-5-4-8-3.4-3.9.8-6.3 4.6-5.4 8.5.9 3.9 4.7 6.3 8.6 5.4 1.8-.4 3.3-1.4 4.4-2.8"/>'),
    dot: svgWrap('<circle cx="12" cy="12" r="3" fill="currentColor"/>'),
    rest: svgWrap('<path d="M10 4c2.6 2.4-2 3.8 0 6.2s-2 3.8 0 6.2"/><circle cx="9" cy="17" r="1.6" fill="currentColor" stroke="none"/>'),
    triplet: '<svg viewBox="0 0 24 24"><path d="M6 9h12" stroke="currentColor" stroke-width="1.7"/><text x="12" y="20" font-size="10" font-weight="700" text-anchor="middle" fill="currentColor">3</text></svg>',
    tie: svgWrap('<path d="M4 9c3 5 13 5 16 0"/><circle cx="4.5" cy="8" r="1.4" fill="currentColor"/><circle cx="19.5" cy="8" r="1.4" fill="currentColor"/>'),
    slur: svgWrap('<path d="M4 15c4-6 12-6 16 0"/>'),
    staccato: svgWrap('<path d="M6 12h12"/><circle cx="12" cy="17" r="1.6" fill="currentColor"/>'),
    accent: svgWrap('<path d="M5 13l7-5 7 5"/>'),
    addMeasure: svgWrap('<path d="M4 6v12M20 6v12M8 12h8M12 8v8"/>'),
    delMeasure: svgWrap('<path d="M4 6v12M20 6v12M8 12h8"/>'),
    copy: svgWrap('<rect x="8" y="8" width="11" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>'),
    paste: svgWrap('<path d="M9 5h6M9 5a2 2 0 0 0-2 2v1h10V7a2 2 0 0 0-2-2"/><rect x="5" y="8" width="14" height="12" rx="2"/>'),
    up: svgWrap('<path d="M12 19V6M6 11l6-6 6 6"/>'),
    down: svgWrap('<path d="M12 5v13M6 13l6 6 6-6"/>'),
    staffAdd: svgWrap('<path d="M4 6h16M4 10h16M4 14h16M4 18h16"/><path d="M19 16v5M16.5 18.5h5" stroke-width="2"/>'),
    zoomIn: svgWrap('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2M8 11h6M11 8v6"/>'),
    zoomOut: svgWrap('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2M8 11h6"/>'),
    chord: svgWrap('<path d="M4 18V9M9 18V6M14 18V10M19 18V7"/>'),
    accomp: svgWrap('<path d="M4 15V6M8 18V9M12 12V4M16 18V8M20 14V6"/>'),
    trash: svgWrap('<path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/>'),
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>',
    pause: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="7" y="5" width="3.6" height="14" rx="1"/><rect x="13.4" y="5" width="3.6" height="14" rx="1"/></svg>',
    stop: '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="6.5" width="11" height="11" rx="1.6"/></svg>',
    metro: svgWrap('<path d="M8 20h8M10 20l2-14M14 20l-2-14M12 6l7 6"/><path d="M6 12h4"/>'),
    loop: svgWrap('<path d="M4 12a8 8 0 0 1 13.6-5.7L20 8"/><path d="M20 4v4h-4"/><path d="M20 12a8 8 0 0 1-13.6 5.7L4 16"/><path d="M4 20v-4h4"/>'),
    piano: svgWrap('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M8 5v8M12 5v8M16 5v8M3 13h18"/>'),
    mixer: svgWrap('<path d="M4 6h10M18 6h2M4 12h2M10 12h10M4 18h8M16 18h4"/><circle cx="16" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="14" cy="18" r="2"/>'),
    trashNote: svgWrap('<path d="M12 4v10"/><ellipse cx="9" cy="16.5" rx="3.4" ry="2.6" fill="currentColor"/><path d="M12 4l7 2v3"/>'),
    help: svgWrap('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.6 2.6 0 1 1 3.4 2.4c-.7.3-1 .9-1 1.6v.4"/><circle cx="12" cy="17" r="1" fill="currentColor"/>')
  };

  /* ============================================================
     보관함
     ============================================================ */
  function renderLibrary() {
    const grid = $('#scoreGrid');
    const list = C.Storage.list() || [];
    const q = ($('#libSearch').value || '').trim().toLowerCase();
    const sort = $('#libSort').value;
    let items = list.slice();
    if (q) items = items.filter(s => (s.title || '').toLowerCase().includes(q) || (s.composer || '').toLowerCase().includes(q));
    items.sort((a, b) => {
      if (sort === 'title') return (a.title || '').localeCompare(b.title || '', 'ko');
      if (sort === 'created') return (b.createdAt || 0) - (a.createdAt || 0);
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    grid.innerHTML = items.map(s => {
      const mc = C.measureCount(s);
      const key = C.keyLabel(s.keyFifths, s.keyMode).match(/\(([^)]+)\)/);
      return '<article class="score-card" data-id="' + s.id + '">' +
        '<div class="card-preview" data-open="' + s.id + '"><span class="card-badge">' + mc + '마디</span></div>' +
        '<div class="card-body" data-open="' + s.id + '">' +
        '<div class="card-title">' + C.esc(s.title || '제목 없는 악보') + '</div>' +
        '<div class="card-meta"><span>' + C.esc(s.composer || '작곡가 없음') + '</span><span>·</span><span>' + (key ? key[1] : 'C') + '</span><span>·</span><span>♩' + (s.tempo || 96) + '</span></div>' +
        '<div class="card-meta"><span>' + C.fmtDate(s.updatedAt || s.createdAt) + '</span></div>' +
        '</div>' +
        '<button class="card-menu-btn" data-menu="' + s.id + '" title="더보기">···</button>' +
        '</article>';
    }).join('');
    $('#libEmpty').classList.toggle('hidden', items.length > 0);

    // 미리보기 렌더
    items.forEach(s => {
      const host = grid.querySelector('.score-card[data-id="' + s.id + '"] .card-preview');
      if (!host) return;
      setTimeout(() => {
        try { R.renderPreview(host, s, Math.max(220, host.clientWidth - 16)); } catch (e) { console.warn('preview', e); }
      }, 10);
    });

    grid.querySelectorAll('[data-open]').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-menu]')) return;
        openScore(el.getAttribute('data-open'));
      });
    });
    grid.querySelectorAll('[data-menu]').forEach(btn => {
      btn.addEventListener('click', (e) => { e.stopPropagation(); openCardMenu(btn, btn.getAttribute('data-menu')); });
    });
  }

  function openCardMenu(btn, id) {
    $$('.card-menu').forEach(m => m.remove());
    const card = btn.closest('.score-card');
    const menu = document.createElement('div');
    menu.className = 'card-menu';
    menu.innerHTML =
      '<button data-m="open">열기</button>' +
      '<button data-m="rename">이름 바꾸기</button>' +
      '<button data-m="dup">복제하기</button>' +
      '<button data-m="export">파일로 저장</button>' +
      '<button data-m="del" class="danger">삭제</button>';
    card.appendChild(menu);
    menu.addEventListener('click', e => {
      const m = e.target.closest('[data-m]');
      if (!m) return;
      e.stopPropagation();
      const act = m.getAttribute('data-m');
      const s = C.Storage.get(id);
      menu.remove();
      if (!s) return;
      if (act === 'open') openScore(id);
      if (act === 'rename') {
        const t = prompt('새 제목', s.title || '');
        if (t != null && t.trim()) { s.title = t.trim(); C.Storage.upsert(s); renderLibrary(); }
      }
      if (act === 'dup') { const c = C.Storage.duplicate(id); if (c) { renderLibrary(); toast('복제했습니다', 'ok'); } }
      if (act === 'del') {
        if (confirm('"' + (s.title || '악보') + '"를 삭제할까요?\n삭제한 악보는 되돌릴 수 없습니다.')) {
          C.Storage.remove(id); renderLibrary(); toast('삭제했습니다');
        }
      }
      if (act === 'export') {
        IO.download(IO.exportMusicXML(s), IO.safeName(s.title) + '.musicxml');
        toast('MusicXML로 저장했습니다', 'ok');
      }
    });
    setTimeout(() => {
      const close = (ev) => { if (!menu.contains(ev.target)) { menu.remove(); document.removeEventListener('click', close); } };
      document.addEventListener('click', close);
    }, 0);
  }

  /* ============================================================
     새 악보 모달
     ============================================================ */
  function openNewScoreModal() {
    state.tplId = 'melody8';
    const tpls = C.TEMPLATES.map(t =>
      '<button class="tpl-card' + (t.id === state.tplId ? ' on' : '') + '" data-tpl="' + t.id + '">' +
      (t.badge ? '<span class="tpl-badge">' + t.badge + '</span>' : '') +
      '<div class="tpl-icon">' + t.icon + '</div><div class="tpl-name">' + t.name + '</div><div class="tpl-desc">' + t.desc + '</div></button>'
    ).join('');
    const keyOptions = (function () {
      let out = '';
      for (let f = -7; f <= 7; f++) out += '<option value="' + f + '|major">' + C.keyLabel(f, 'major') + '</option>';
      out += '<optgroup label="단조">';
      for (let f = -7; f <= 7; f++) out += '<option value="' + f + '|minor">' + C.keyLabel(f, 'minor') + '</option>';
      out += '</optgroup>';
      return out;
    })();
    openModal(
      '<button class="modal-close" data-close="1">✕</button>' +
      '<h2>새 악보 만들기</h2><p class="sub">수업 템플릿을 고르면 바로 작곡을 시작할 수 있어요.</p>' +
      '<div class="tpl-grid">' + tpls + '</div>' +
      '<div class="form-row">' +
      '<div class="form-field" style="flex:2"><label>제목</label><input id="nsTitle" placeholder="예: 나의 첫 멜로디" maxlength="80"></div>' +
      '<div class="form-field" style="flex:2"><label>작곡가 (학번·이름)</label><input id="nsComposer" placeholder="예: 1학년 7반 1번 홍길동" maxlength="60"></div>' +
      '</div>' +
      '<div class="form-row">' +
      '<div class="form-field" id="nsInstWrap"><label>악기</label><select id="nsInst">' +
      Object.keys(C.INSTRUMENTS).map(k => '<option value="' + k + '">' + C.INSTRUMENTS[k].name + '</option>').join('') +
      '</select></div>' +
      '<div class="form-field"><label>조표</label><select id="nsKey">' + keyOptions + '</select></div>' +
      '<div class="form-field"><label>박자표</label><select id="nsSig"><option value="4/4">4/4</option><option value="3/4">3/4</option><option value="2/4">2/4</option><option value="6/8">6/8</option><option value="3/8">3/8</option><option value="2/2">2/2</option></select></div>' +
      '</div>' +
      '<div class="form-row">' +
      '<div class="form-field"><label>기본 템포 (BPM)</label><input id="nsTempo" type="number" min="40" max="220" value="96"></div>' +
      '<div class="form-field"><label>마디 수</label><select id="nsBars"><option>4</option><option>8</option><option>12</option><option>16</option><option>24</option><option>32</option></select></div>' +
      '<div class="form-field" style="justify-content:flex-end"><label style="opacity:0">.</label><button class="btn" id="nsBlankHelp">빈 악보 선택</button></div>' +
      '</div>' +
      '<div class="hint-box" id="nsHint"></div>' +
      '<div class="modal-foot"><button class="btn" data-close="1">취소</button><button class="btn primary" id="nsCreate">악보 만들기</button></div>'
    );
    $('#nsBars').value = '8';
    applyTemplateDefaults();
    $$('#modalBox [data-tpl]').forEach(b => {
      b.addEventListener('click', () => {
        state.tplId = b.getAttribute('data-tpl');
        $$('#modalBox [data-tpl]').forEach(x => x.classList.toggle('on', x === b));
        applyTemplateDefaults();
      });
    });
    $('#nsCreate').addEventListener('click', createFromModal);
    $('#nsBlankHelp').addEventListener('click', () => {
      state.tplId = 'blank';
      $$('#modalBox [data-tpl]').forEach(x => x.classList.toggle('on', x.getAttribute('data-tpl') === 'blank'));
      applyTemplateDefaults();
    });
    $('#nsTitle').focus();
  }

  function applyTemplateDefaults() {
    const tpl = C.TEMPLATES.find(t => t.id === state.tplId) || C.TEMPLATES[0];
    const f = tpl.fixed || {};
    $('#nsTitle').value = '';
    $('#nsTitle').placeholder = tpl.id === 'blank' ? '예: 나의 첫 멜로디' : tpl.name + ' — 제목을 입력하세요';
    if (f.instrument) { $('#nsInst').value = f.instrument; }
    $('#nsInstWrap').style.opacity = f.instrument ? '.55' : '1';
    $('#nsInst').disabled = !!f.instrument || tpl.id === 'duet8';
    const key = (f.keyFifths == null ? 0 : f.keyFifths) + '|' + (f.keyMode || 'major');
    $('#nsKey').value = key;
    $('#nsSig').value = (f.sig ? f.sig.num + '/' + f.sig.den : '4/4');
    $('#nsTempo').value = f.tempo || 96;
    $('#nsBars').value = String(tpl.bars || 8);
    const hints = {
      melody8: '빈 8마디 단선율 악보입니다. 가상 건반이나 A~G 키로 멜로디를 넣고, [코드 자동 완성]을 눌러 보세요.',
      rhythm4: '드럼 세트 4마디입니다. 아래 [건반]을 누르면 드럼 패드가 나와요. 8분음표로 리듬을 만들어 보세요.',
      melodyaccomp: '오른손에 멜로디를 쓰고, [반주 채우기]를 누르면 코드에 맞춰 왼손 반주가 자동으로 채워집니다.',
      song16: '보컬 16마디입니다. 음표를 선택하고 [가사]를 눌러 노랫말을 붙일 수 있어요.',
      duet8: '플루트와 바이올린 2중주입니다. 보표를 클릭해 파트를 바꿔 가며 입력하세요.',
      blank: '원하는 악기·조표·박자를 직접 고르세요. 피아노는 큰보표(오른손·왼손)로 만들어집니다.'
    };
    $('#nsHint').textContent = hints[tpl.id] || '';
  }

  function createFromModal() {
    const tpl = C.TEMPLATES.find(t => t.id === state.tplId) || C.TEMPLATES[0];
    const title = ($('#nsTitle').value || '').trim() || (tpl.id === 'blank' ? '제목 없는 악보' : tpl.name);
    const composer = ($('#nsComposer').value || '').trim();
    const [f, mode] = ($('#nsKey').value || '0|major').split('|');
    const [n, d] = ($('#nsSig').value || '4/4').split('/').map(Number);
    const tempo = Math.max(40, Math.min(220, parseInt($('#nsTempo').value, 10) || 96));
    const bars = parseInt($('#nsBars').value, 10) || 8;
    const instrument = $('#nsInst').value;
    let score;
    if (tpl.id === 'blank') {
      score = C.newScore({ title, composer, tempo, keyFifths: Number(f), keyMode: mode, timeSig: { num: n, den: d }, measures: bars, parts: [{ instrument }] });
      score.chords = [];
    } else {
      score = C.fromTemplate(tpl.id, {
        title, composer, tempo, keyFifths: Number(f), keyMode: mode, timeSig: { num: n, den: d }, measures: bars,
        instrument, parts: [{ instrument }]
      });
    }
    C.Storage.upsert(score);
    closeModal();
    openScore(score.id);
    toast('새 악보를 만들었습니다', 'ok');
  }

  /* ============================================================
     에디터 열기 / 화면 전환
     ============================================================ */
  function showView(name) {
    state.view = name;
    $('#libraryView').classList.toggle('hidden', name !== 'library');
    $('#editorView').classList.toggle('hidden', name !== 'editor');
    if (name === 'library') { document.body.style.overflow = ''; }
    else { document.body.style.overflow = 'hidden'; }
  }

  function openScore(id) {
    const s = C.Storage.get(id);
    if (!s) { toast('악보를 찾을 수 없습니다', 'err'); return; }
    state.score = s;
    state.sel = { partIndex: 0, staffIndex: 0, measureIndex: 0, start: 0, eventId: null };
    state.history = []; state.future = [];
    state.noteDisplay = s.noteDisplay || 'none';
    state.showChords = !!(s.chords && s.chords.length);
    state.playing = false; state.playMeasure = -1;
    player.stop(); player.score = s;
    $('#scoreTitle').value = s.title || '';
    $('#scoreComposer').value = s.composer || '';
    $('#bpmInput').value = s.tempo || 96;
    $('#bpmRange').value = s.tempo || 96;
    document.title = (s.title || '악보') + ' — Compose';
    C.Storage.setSetting('lastScore', id);
    showView('editor');
    syncControls();
    render();
    updateSaveState(true);
    if (location.hash !== '#/score/' + id) history.replaceState(null, '', '#/score/' + id);
    $('#btnPlay').focus({ preventScroll: true });
  }

  function backToLibrary() {
    if (state.score) { C.Storage.upsert(state.score); }
    player.stop();
    state.score = null;
    showView('library');
    history.replaceState(null, '', location.pathname + location.search);
    renderLibrary();
  }

  /* ============================================================
     렌더
     ============================================================ */
  function currentWidth() {
    const sc = $('#scoreScroll');
    const w = Math.max(300, (sc.clientWidth || 900) - 16);
    return Math.round(w * state.zoom);
  }

  function render(opts) {
    opts = opts || {};
    if (!state.score) return;
    const sc = $('#scoreScroll');
    const keepTop = opts.keepScroll ? sc.scrollTop : null;
    const host = $('#scoreHost');
    const notesBefore = (state.score.parts[0] && state.score.parts[0].staves[0].measures[0].events.length) || 0;
    try {
      state.layout = R.render(host, state.score, {
        width: currentWidth(),
        cursor: {
          partIndex: state.sel.partIndex, staffIndex: state.sel.staffIndex,
          measureIndex: state.sel.measureIndex, start: state.sel.start, eventId: state.sel.eventId
        },
        noteDisplay: state.noteDisplay,
        showChords: state.showChords && state.score.chords && state.score.chords.length > 0,
        playMeasure: state.playMeasure,
        interactive: true,
        measureNumbers: !opts.noNumbers,
        padL: 26, padR: 26
      });
      if (opts.scrollToCursor) scrollToCursor();
      if (keepTop != null) sc.scrollTop = keepTop;
    } catch (e) {
      console.error(e);
      toast('악보를 그리는 중 문제가 생겼습니다: ' + e.message, 'err');
    }
    updateStatus();
    updateToolbarState();
  }

  function scrollToCursor() {
    if (!state.layout) return;
    const mm = state.layout.measures.find(m => m.pi === state.sel.partIndex && m.si === state.sel.staffIndex && m.mi === state.sel.measureIndex);
    if (!mm) return;
    const sc = $('#scoreScroll');
    const top = mm.yTop - 60, bottom = mm.yBottom + 60;
    if (top < sc.scrollTop || bottom > sc.scrollTop + sc.clientHeight) {
      sc.scrollTo({ top: Math.max(0, top - 20), behavior: 'smooth' });
    }
  }

  function scrollToMeasure(mi) {
    if (!state.layout) return;
    const mm = state.layout.measures.find(m => m.mi === mi);
    if (!mm) return;
    const sc = $('#scoreScroll');
    const top = mm.sysTop - 10;
    if (top < sc.scrollTop || top + 160 > sc.scrollTop + sc.clientHeight) {
      sc.scrollTo({ top: Math.max(0, top - 10), behavior: 'smooth' });
    }
  }

  function updateStatus() {
    if (!state.score) return;
    const part = state.score.parts[state.sel.partIndex];
    const staff = part && part.staves[state.sel.staffIndex];
    const name = part ? part.name + (part.staves.length > 1 ? (state.sel.staffIndex === 0 ? ' · 오른손' : ' · 왼손') : '') : '';
    const beat = Math.floor(state.sel.start / C.beatTicks(state.score.timeSig)) + 1;
    $('#statusRight').textContent = name + ' · ' + (state.sel.measureIndex + 1) + '마디 ' + beat + '박 · ' + C.DUR_LABEL[state.dur] + (state.dots ? ' (점)' : '') + (state.triplet ? ' 셋잇단' : '');
    $('#posLabel').textContent = (state.sel.measureIndex + 1) + '마디';
    $('#statusHint').textContent = state.playing ? '재생 중…' : (state.score.chords && state.score.chords.length ? '코드 기호를 누르면 다른 코드로 바꿀 수 있어요' : '악보를 클릭하거나 A~G 키로 음을 넣으세요');
  }

  function updateSaveState(saved) {
    const el = $('#saveState');
    if (!el) return;
    el.textContent = saved ? '저장됨' : '저장 중…';
    el.classList.toggle('saving', !saved);
  }

  function scheduleSave() {
    state.dirty = true;
    updateSaveState(false);
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(() => {
      if (!state.score) return;
      C.Storage.upsert(state.score);
      updateSaveState(true);
      state.dirty = false;
    }, 450);
  }

  /* ============================================================
     편집 동작
     ============================================================ */
  function pushUndo() {
    if (!state.score) return;
    state.history.push(JSON.stringify(state.score));
    if (state.history.length > 80) state.history.shift();
    state.future = [];
  }
  function undo() {
    if (!state.history.length) { toast('되돌릴 내용이 없습니다'); return; }
    state.future.push(JSON.stringify(state.score));
    state.score = JSON.parse(state.history.pop());
    player.score = state.score;
    normalizeSel();
    render({ keepScroll: true });
    scheduleSave();
  }
  function redo() {
    if (!state.future.length) { toast('다시 실행할 내용이 없습니다'); return; }
    state.history.push(JSON.stringify(state.score));
    state.score = JSON.parse(state.future.pop());
    player.score = state.score;
    normalizeSel();
    render({ keepScroll: true });
    scheduleSave();
  }

  function normalizeSel() {
    const s = state.score;
    if (!s) return;
    state.sel.partIndex = Math.min(state.sel.partIndex, s.parts.length - 1);
    const part = s.parts[state.sel.partIndex];
    state.sel.staffIndex = Math.min(state.sel.staffIndex, part.staves.length - 1);
    const mc = C.measureCount(s);
    state.sel.measureIndex = Math.min(state.sel.measureIndex, mc - 1);
    state.sel.start = Math.min(state.sel.start, C.capacity(s.timeSig) - 1);
  }

  function active() {
    const part = state.score.parts[state.sel.partIndex];
    const staff = part.staves[state.sel.staffIndex];
    return { part, staff };
  }

  function selectedEvent() {
    if (!state.score) return null;
    const { staff } = active();
    const m = staff.measures[state.sel.measureIndex];
    if (!m) return null;
    if (state.sel.eventId) {
      const byId = m.events.find(e => e.id === state.sel.eventId);
      if (byId) return byId;
    }
    return null;
  }

  function eventAtCursorOrBefore() {
    const { staff } = active();
    const m = staff.measures[state.sel.measureIndex];
    if (!m) return null;
    const sel = selectedEvent();
    if (sel) return sel;
    return C.lastEventAtOrBefore(m, state.sel.start);
  }

  function ensureMeasureAt(mi) {
    const s = state.score;
    const sig = s.timeSig;
    s.parts.forEach(p => p.staves.forEach(st => {
      while (st.measures.length <= mi) st.measures.push(C.newMeasure(sig));
      while (st.measures.length < C.measureCount(s)) st.measures.push(C.newMeasure(sig));
    }));
  }

  function advanceCursor(len, fromMi) {
    const cap = C.capacity(state.score.timeSig);
    let mi = fromMi, start = state.sel.start + len;
    while (start >= cap) { start -= cap; mi++; }
    ensureMeasureAt(mi);
    state.sel.measureIndex = mi;
    state.sel.start = start;
    state.sel.eventId = null;
    if (state.triplet) {
      state.tupCount++;
      if (state.tupCount >= 3) { state.tupGroup = null; state.tupCount = 0; }
    }
  }

  function previewKey(key, inst) {
    try {
      const part = state.score.parts[state.sel.partIndex];
      if (part.instrument === 'drumset') {
        const d = C.drumByKey(key);
        engine.preview('drums', d ? d.midi : 38);
      } else {
        engine.preview(inst || part.synth || 'piano', C.keyToMidi(key));
      }
    } catch (e) { }
  }

  function insertNote(key) {
    if (!state.score) return;
    if (state.rest) { insertRest(); return; }
    const cap = C.capacity(state.score.timeSig);
    let { staff } = active();
    let mi = state.sel.measureIndex;
    let len = C.durTicks(state.dur, state.dots, state.triplet ? 2 / 3 : 1);
    if (state.sel.start + len > cap) {
      mi++; ensureMeasureAt(mi);
      state.sel.measureIndex = mi; state.sel.start = 0; state.sel.eventId = null;
      staff = active().staff;
    }
    const m = staff.measures[mi];
    if (!m) return;
    const tup = state.triplet ? (state.tupGroup || (state.tupGroup = C.uid('t'))) : null;
    pushUndo();
    const ev = C.addNote(m, state.sel.start, [key], state.dur, state.dots, { tup: tup, cap: cap });
    if (!ev) {
      state.history.pop();
      toast('이 자리에 이미 음표가 있습니다. 다른 위치를 눌러 주세요', 'warn');
      return;
    }
    if (state.dyn) ev.dyn = state.dyn;
    previewKey(key);
    const evId = ev.id;
    const fromMi = mi;
    state.sel.eventId = state.chordMode ? evId : null;
    if (!state.chordMode) advanceCursor(len, fromMi);
    afterEdit();
  }

  function insertRest() {
    if (!state.score) return;
    const cap = C.capacity(state.score.timeSig);
    let { staff } = active();
    let mi = state.sel.measureIndex;
    let len = C.durTicks(state.dur, state.dots, state.triplet ? 2 / 3 : 1);
    if (state.sel.start + len > cap) { mi++; ensureMeasureAt(mi); state.sel.measureIndex = mi; state.sel.start = 0; state.sel.eventId = null; staff = active().staff; }
    const m = staff.measures[mi];
    pushUndo();
    const ev = C.addRest(m, state.sel.start, state.dur, state.dots, { tup: state.triplet ? (state.tupGroup || (state.tupGroup = C.uid('t'))) : null, cap: cap });
    if (!ev) { state.history.pop(); toast('이 자리에 이미 음표가 있습니다', 'warn'); return; }
    advanceCursor(len, mi);
    afterEdit();
  }

  function deleteAtCursor() {
    if (!state.score) return;
    const { staff } = active();
    const m = staff.measures[state.sel.measureIndex];
    if (!m) return;
    let ev = selectedEvent();
    if (!ev) ev = C.lastEventAtOrBefore(m, state.sel.start);
    if (!ev) { toast('지울 음표가 없습니다'); return; }
    pushUndo();
    const start = ev.start;
    C.removeEvent(m, ev.id);
    state.sel.start = start;
    state.sel.eventId = null;
    afterEdit();
    toast('음표를 지웠습니다 (실행 취소 가능)');
  }

  function afterEdit(opts) {
    opts = opts || {};
    state.score.updatedAt = Date.now();
    if (state.score.chordMode) {
      // 코드가 있는 상태에서 선율을 고치면 코드 다시 분석 안내
    }
    render({ keepScroll: !opts.scrollToCursor, scrollToCursor: opts.scrollToCursor });
    scheduleSave();
  }

  function setDuration(d) {
    state.dur = d;
    state.rest = false;
    updateToolbarState();
    updateStatus();
  }
  function toggleDot() { state.dots = state.dots ? 0 : 1; updateToolbarState(); updateStatus(); }
  function toggleRest() { state.rest = !state.rest; updateToolbarState(); }
  function toggleTriplet() {
    state.triplet = !state.triplet;
    state.tupGroup = null; state.tupCount = 0;
    updateToolbarState();
    toast(state.triplet ? '셋잇단음표 입력 — 세 개씩 묶입니다' : '셋잇단음표 끔');
  }
  function toggleChordMode() { state.chordMode = !state.chordMode; updateToolbarState(); toast(state.chordMode ? '화음 모드 — 건반을 여러 개 눌러 화음을 만드세요' : '화음 모드 끔'); }

  function applyAccidental(kind) {
    let ev = selectedEvent() || C.lastEventAtOrBefore((active().staff.measures[state.sel.measureIndex] || { events: [] }), state.sel.start);
    if (!ev || ev.rest || !ev.keys.length) { toast('먼저 음표를 선택하세요', 'warn'); return; }
    pushUndo();
    ev.keys = ev.keys.map(k => {
      const p = C.parseKey(k);
      if (!p) return k;
      let a = p.alter;
      if (kind === '#') a = Math.min(2, a + 1);
      if (kind === 'b') a = Math.max(-2, a - 1);
      if (kind === 'n') a = 0;
      return C.makeKey(p.letter, a, p.octave);
    });
    afterEdit();
    try { previewKey(ev.keys[0]); } catch (e) { }
  }

  function toggleTie() {
    const ev = eventAtCursorOrBefore();
    if (!ev || ev.rest) { toast('음표를 선택하세요', 'warn'); return; }
    pushUndo();
    ev.tie = !ev.tie;
    afterEdit();
    toast(ev.tie ? '붙임줄을 붙였습니다' : '붙임줄을 뗐습니다');
  }

  function toggleSlur() {
    const ev = eventAtCursorOrBefore();
    if (!ev || ev.rest) { toast('음표를 선택하세요', 'warn'); return; }
    const { staff } = active();
    const flat = [];
    staff.measures.forEach((m, mi) => m.events.slice().sort((a, b) => a.start - b.start).forEach(e => flat.push({ e, mi })));
    const idx = flat.findIndex(f => f.e === ev);
    if (idx < 0) return;
    pushUndo();
    const already = ev.slurStart;
    flat.forEach(f => { f.e.slurStart = false; f.e.slurEnd = false; });
    if(!already && idx + 1 < flat.length) {
      ev.slurStart = true;
      flat[idx + 1].e.slurEnd = true;
    }
    afterEdit();
    toast(already ? '이음줄을 뗐습니다' : '이음줄: 선택한 음부터 다음 음까지');
  }

  function applyArtic(kind) {
    const ev = eventAtCursorOrBefore();
    if (!ev || ev.rest) { toast('음표를 선택하세요', 'warn'); return; }
    pushUndo();
    ev.artic = ev.artic === kind ? '' : kind;
    afterEdit();
  }

  function setDynamic(v) {
    state.dyn = v;
    const ev = selectedEvent();
    if (ev && !ev.rest) {
      pushUndo();
      ev.dyn = v;
      afterEdit();
    }
    updateToolbarState();
  }

  function editLyric() {
    const ev = eventAtCursorOrBefore();
    if (!ev || ev.rest) { toast('가사를 붙일 음표를 선택하세요', 'warn'); return; }
    const t = prompt('가사 (한 음절)', ev.lyric || '');
    if (t == null) return;
    pushUndo();
    ev.lyric = t.trim();
    afterEdit();
  }

  function transposeScore(semis) {
    if (!semis) return;
    pushUndo();
    state.score.parts.forEach(part => {
      if (part.instrument === 'drumset') return;
      part.staves.forEach(st => st.measures.forEach(m => m.events.forEach(ev => {
        if (ev.rest || !ev.keys) return;
        ev.keys = ev.keys.map(k => C.midiToKey(C.keyToMidi(k) + semis));
      })));
    });
    const map = { 1: 7, 2: 2, 3: -3, 4: 4, 5: -1, 6: 6, 7: 1, 8: -4, 9: 3, 10: -2, 11: 5 };
    let s = ((semis % 12) + 12) % 12;
    const delta = map[s] != null ? map[s] : 0;
    state.score.keyFifths = Math.max(-7, Math.min(7, (state.score.keyFifths || 0) + delta));
    afterEdit();
    toast((semis > 0 ? '+' : '') + semis + '반음 조옮김 · ' + C.keyLabel(state.score.keyFifths, state.score.keyMode));
  }

  function moveCursor(dir) {
    const { staff } = active();
    const m = staff.measures[state.sel.measureIndex];
    const cap = C.capacity(state.score.timeSig);
    if (!m) return;
    if (dir > 0) {
      const nx = C.nextStart(m, state.sel.start);
      if (nx != null) { state.sel.start = nx; }
      else if (state.sel.measureIndex + 1 < C.measureCount(state.score)) { state.sel.measureIndex++; state.sel.start = 0; }
      else { state.sel.start = cap - C.beatTicks(state.score.timeSig); }
    } else {
      const pv = C.prevStart(m, state.sel.start);
      if (pv != null) state.sel.start = pv;
      else if (state.sel.measureIndex > 0) {
        state.sel.measureIndex--;
        const pm = staff.measures[state.sel.measureIndex];
        const last = C.lastEventAtOrBefore(pm, cap);
        state.sel.start = last ? last.start : 0;
      } else state.sel.start = 0;
    }
    state.sel.eventId = null;
    render({ scrollToCursor: true });
  }

  function moveCursorMeasure(delta) {
    const mc = C.measureCount(state.score);
    state.sel.measureIndex = Math.max(0, Math.min(mc - 1, state.sel.measureIndex + delta));
    state.sel.start = 0; state.sel.eventId = null;
    render({ scrollToCursor: true });
  }

  function transposeSelected(semi) {
    const ev = selectedEvent();
    if (!ev) { moveCursor(semi > 0 ? 1 : -1); return; }
    if (ev.rest) return;
    pushUndo();
    ev.keys = ev.keys.map(k => C.midiToKey(C.keyToMidi(k) + semi)).sort((a, b) => C.keyToMidi(a) - C.keyToMidi(b));
    previewKey(ev.keys[0]);
    afterEdit();
  }

  function octaveSelected(delta) {
    state.octave = Math.max(1, Math.min(7, state.octave + delta));
    toast('입력 옥타브: ' + state.octave + '옥타브');
  }

  /* ============================================================
     마디 / 악보 편집
     ============================================================ */
  function addMeasure(afterMi) {
    const mi = afterMi == null ? state.sel.measureIndex + 1 : afterMi + 1;
    pushUndo();
    const sig = state.score.timeSig;
    state.score.parts.forEach(p => p.staves.forEach(st => {
      st.measures.splice(Math.min(mi, st.measures.length), 0, C.newMeasure(sig));
    }));
    afterEdit();
    toast('마디를 추가했습니다');
  }

  function deleteMeasure() {
    if (C.measureCount(state.score) <= 1) { toast('마지막 한 마디는 지울 수 없습니다', 'warn'); return; }
    const mi = state.sel.measureIndex;
    if (!confirm((mi + 1) + '마디를 삭제할까요? 이 마디의 음표도 함께 지워집니다.')) return;
    pushUndo();
    state.score.parts.forEach(p => p.staves.forEach(st => { if (st.measures.length > 1) st.measures.splice(mi, 1); }));
    state.sel.measureIndex = Math.max(0, mi - 1);
    state.sel.start = 0; state.sel.eventId = null;
    afterEdit();
  }

  function copyMeasure() {
    const { staff } = active();
    const m = staff.measures[state.sel.measureIndex];
    if (!m) return;
    state.clipboard = JSON.parse(JSON.stringify(m));
    toast('마디를 복사했습니다 — 붙여넣을 마디를 선택하세요');
  }

  function pasteMeasure() {
    if (!state.clipboard) { toast('복사한 마디가 없습니다', 'warn'); return; }
    pushUndo();
    const { staff } = active();
    const mi = state.sel.measureIndex;
    ensureMeasureAt(mi);
    const copy = JSON.parse(JSON.stringify(state.clipboard));
    copy.id = C.uid('b');
    copy.events = copy.events.map(e => Object.assign({}, e, { id: C.uid('e') }));
    staff.measures[mi] = copy;
    afterEdit();
    toast('마디를 붙여넣었습니다');
  }

  function addPartModal() {
    openModal(
      '<button class="modal-close" data-close="1">✕</button>' +
      '<h2>악기(보표) 추가</h2><p class="sub">여러 악기로 합주 악보를 만들 수 있어요.</p>' +
      '<div class="form-row"><div class="form-field"><label>악기</label><select id="apInst">' +
      Object.keys(C.INSTRUMENTS).map(k => '<option value="' + k + '">' + C.INSTRUMENTS[k].name + '</option>').join('') +
      '</select></div><div class="form-field"><label>이름 (선택)</label><input id="apName" placeholder="예: 1파트"></div></div>' +
      '<div class="form-row"><div class="form-field"><label>마디 수</label><select id="apBars"><option value="' + C.measureCount(state.score) + '">악보와 같게 (' + C.measureCount(state.score) + '마디)</option><option value="8">8마디</option><option value="16">16마디</option></select></div></div>' +
      '<div class="hint-box">피아노·오르간·합창은 오른손/왼손 큰보표로 추가됩니다.</div>' +
      '<div class="modal-foot"><button class="btn" data-close="1">취소</button><button class="btn primary" id="apAdd">추가</button></div>'
    );
    $('#apAdd').addEventListener('click', () => {
      const inst = $('#apInst').value;
      const name = $('#apName').value.trim();
      pushUndo();
      const part = C.makePart(inst, name);
      part.staves.forEach(st => st.measures = []);
      C.ensureMeasures(part, Math.max(C.measureCount(state.score), parseInt($('#apBars').value, 10) || 8), state.score.timeSig);
      state.score.parts.push(part);
      closeModal();
      state.sel.partIndex = state.score.parts.length - 1;
      state.sel.staffIndex = 0; state.sel.measureIndex = 0; state.sel.start = 0;
      afterEdit();
      toast(C.INSTRUMENTS[inst].name + ' 파트를 추가했습니다', 'ok');
    });
  }

  function deletePartModal() {
    if (state.score.parts.length <= 1) { toast('파트가 하나뿐이라 지울 수 없습니다', 'warn'); return; }
    const part = state.score.parts[state.sel.partIndex];
    if (!confirm('"' + part.name + '" 파트를 삭제할까요? 음표도 함께 지워집니다.')) return;
    pushUndo();
    state.score.parts.splice(state.sel.partIndex, 1);
    state.sel.partIndex = 0; state.sel.staffIndex = 0;
    afterEdit();
  }

  function openTimeSigModal() {
    const s = state.score.timeSig;
    openModal(
      '<button class="modal-close" data-close="1">✕</button>' +
      '<h2>박자표</h2><p class="sub">바꾸면 악보의 음표가 새 박자에 맞춰 다시 배치됩니다.</p>' +
      '<div class="chip-grid" id="tsList">' +
      [['4', '4'], ['3', '4'], ['2', '4'], ['6', '8'], ['3', '8'], ['2', '2'], ['12', '8'], ['9', '8']].map(x =>
        '<button class="chip' + (s.num == x[0] && s.den == x[1] ? ' on' : '') + '" data-n="' + x[0] + '" data-d="' + x[1] + '">' + x[0] + '/' + x[1] + '</button>').join('') +
      '</div>' +
      '<div class="modal-foot"><button class="btn" data-close="1">취소</button></div>'
    );
    $$('#tsList .chip').forEach(b => b.addEventListener('click', () => {
      const n = parseInt(b.getAttribute('data-n'), 10), d = parseInt(b.getAttribute('data-d'), 10);
      pushUndo();
      C.setTimeSig(state.score, n, d);
      closeModal();
      afterEdit();
      toast('박자표를 ' + n + '/' + d + '로 바꿨습니다');
    }));
  }

  function openKeyModal() {
    let html = '';
    for (let f = -7; f <= 7; f++) {
      html += '<button class="chip' + (state.score.keyFifths === f && state.score.keyMode !== 'minor' ? ' on' : '') + '" data-f="' + f + '" data-m="major">' + C.keyLabel(f, 'major') + '</button>';
    }
    let html2 = '';
    for (let f = -7; f <= 7; f++) {
      html2 += '<button class="chip' + (state.score.keyFifths === f && state.score.keyMode === 'minor' ? ' on' : '') + '" data-f="' + f + '" data-m="minor">' + C.keyLabel(f, 'minor') + '</button>';
    }
    openModal(
      '<button class="modal-close" data-close="1">✕</button>' +
      '<h2>조표</h2><p class="sub">장조 15개 · 단조 15개</p>' +
      '<div class="tb-label" style="margin-bottom:6px">장조</div><div class="chip-grid" id="keyMajor">' + html + '</div>' +
      '<div class="tb-label" style="margin:14px 0 6px">단조</div><div class="chip-grid" id="keyMinor">' + html2 + '</div>' +
      '<div class="modal-foot"><button class="btn" data-close="1">취소</button></div>'
    );
    $$('#modalBox .chip').forEach(b => b.addEventListener('click', () => {
      pushUndo();
      state.score.keyFifths = parseInt(b.getAttribute('data-f'), 10);
      state.score.keyMode = b.getAttribute('data-m');
      closeModal();
      afterEdit();
      toast('조표: ' + C.keyLabel(state.score.keyFifths, state.score.keyMode));
    }));
  }

  /* ============================================================
     재생
     ============================================================ */
  function play(fromMeasure) {
    if (!state.score) return;
    const cap = C.capacity(state.score.timeSig);
    const mi = fromMeasure == null ? state.sel.measureIndex : fromMeasure;
    player.score = state.score;
    player.loop = state.loop;
    player.loopA = mi * cap;
    player.loopB = state.loop ? C.measureCount(state.score) * cap : null;
    player.chordAccomp = $('#btnChordPlay').classList.contains('on');
    player.metronome = $('#btnMetro').classList.contains('on');
    state.playing = true;
    state.paused = false;
    $('#btnPlay').innerHTML = ICO.pause;
    $('#btnPlay').classList.add('on');
    player.playFrom(mi * cap);
    render({ keepScroll: true });
  }

  function togglePlay() {
    if (state.playing) { player.pause(); state.playing = false; state.paused = true; $('#btnPlay').innerHTML = ICO.play; $('#btnPlay').classList.remove('on'); updateStatus(); return; }
    if (state.paused) {
      state.playing = true; state.paused = false;
      $('#btnPlay').innerHTML = ICO.pause; $('#btnPlay').classList.add('on');
      player.resume();
      return;
    }
    play();
  }

  function stopPlay() {
    player.stop();
    state.playing = false; state.paused = false;
    state.playMeasure = -1;
    $('#btnPlay').innerHTML = ICO.play; $('#btnPlay').classList.remove('on');
    render({ keepScroll: true });
  }

  player.onMeasure = function (mi) {
    if (state.playMeasure === mi) return;
    state.playMeasure = mi;
    const keep = $('#scoreScroll').scrollTop;
    render({ keepScroll: true });
    $('#scoreScroll').scrollTop = keep;
    scrollToMeasure(mi);
    updateStatus();
  };
  player.onEnd = function () {
    state.playing = false; state.paused = false; state.playMeasure = -1;
    $('#btnPlay').innerHTML = ICO.play; $('#btnPlay').classList.remove('on');
    render({ keepScroll: true });
  };

  /* ============================================================
     코드 자동 완성
     ============================================================ */
  function runChordAnalysis() {
    const s = state.score;
    const hasNotes = s.parts.some(p => p.staves.some(st => st.measures.some(m => m.events.some(e => !e.rest))));
    if (!hasNotes) { toast('먼저 선율을 입력한 뒤 코드를 만들 수 있어요', 'warn'); return; }
    pushUndo();
    const chords = CH.applyChords(s);
    state.showChords = true;
    s.chordMode = true;
    afterEdit();
    const prog = chords.map(c => c.symbol).join(' – ');
    toast('코드 자동 완성: ' + prog, 'ok');
  }

  function openChordPopover(mi, evt) {
    closePopover();
    const list = CH.candidatesForMeasure(state.score, mi);
    const cur = (state.score.chords || []).find(c => c.measure === mi);
    const max = Math.max.apply(null, list.map(l => 1));
    const pop = document.createElement('div');
    pop.className = 'popover';
    pop.innerHTML = '<div class="pop-head">' + (mi + 1) + '마디 코드 추천</div>' +
      list.map((c, i) => '<button class="pop-item' + (cur && cur.symbol === c.symbol ? ' on' : '') + '" data-sym="' + c.symbol + '" data-q="' + c.quality + '" data-root="' + c.root + '" data-rom="' + c.roman + '">' +
        '<span><span class="pop-sym">' + c.symbol + '</span> <span class="pop-rom">' + c.roman + '</span></span>' +
        '<span class="pop-bar"><i style="width:' + Math.max(8, 100 - i * 12) + '%"></i></span></button>').join('') +
      '<div class="pop-head" style="border-top:1px solid var(--line);margin-top:4px;padding-top:8px">코드 지우기</div>' +
      '<button class="pop-item" data-clear="1"><span class="pop-rom">이 마디 코드 없음</span></button>';
    document.body.appendChild(pop);
    const r = evt.target.getBoundingClientRect ? evt.target.getBoundingClientRect() : { left: evt.clientX, top: evt.clientY, bottom: evt.clientY };
    let left = Math.min(window.innerWidth - 230, Math.max(8, r.left - 40));
    let top = r.bottom + 6;
    if (top + pop.offsetHeight > window.innerHeight) top = Math.max(8, r.top - pop.offsetHeight - 6);
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
    pop.addEventListener('click', (e) => {
      const item = e.target.closest('[data-sym]');
      const clear = e.target.closest('[data-clear]');
      if (!item && !clear) return;
      pushUndo();
      if (clear) {
        state.score.chords = (state.score.chords || []).filter(c => c.measure !== mi);
      } else {
        const entry = {
          measure: mi, symbol: item.getAttribute('data-sym'), quality: item.getAttribute('data-q'),
          root: parseInt(item.getAttribute('data-root'), 10), roman: item.getAttribute('data-rom')
        };
        const arr = state.score.chords || [];
        const i = arr.findIndex(c => c.measure === mi);
        if (i >= 0) arr[i] = entry; else arr.push(entry);
        state.score.chords = arr;
      }
      closePopover();
      afterEdit();
    });
    setTimeout(() => {
      const close = (e) => { if (!pop.contains(e.target)) { closePopover(); document.removeEventListener('click', close); } };
      document.addEventListener('click', close);
    }, 10);
  }
  function closePopover() { $$('.popover').forEach(p => p.remove()); }

  function openAccompModal() {
    const s = state.score;
    if (!s.chords || !s.chords.length) {
      if (!confirm('아직 코드가 없습니다. 먼저 코드를 자동으로 만들까요?')) return;
      CH.applyChords(s);
      state.showChords = true;
    }
    let grand = -1;
    s.parts.forEach((p, i) => { if (p.staves.length > 1) grand = i; });
    const targetOptions = [];
    if (grand >= 0) {
      targetOptions.push('<option value="' + grand + '|1">' + C.esc(s.parts[grand].name) + ' · 왼손 (낮은음자리표)</option>');
      s.parts.forEach((p, i) => {
        if (i === grand) return;
        p.staves.forEach((st, si) => {
          targetOptions.push('<option value="' + i + '|' + si + '">' + C.esc(p.name) + (p.staves.length > 1 ? (si === 0 ? ' · 오른손' : ' · 왼손') : '') + ' (음표 대체)</option>');
        });
      });
      targetOptions.push('<option value="new|0">＋ 새 피아노 반주 파트 추가</option>');
    } else {
      targetOptions.push('<option value="new|0">＋ 새 피아노 반주 파트 추가 (추천)</option>');
      s.parts.forEach((p, i) => {
        p.staves.forEach((st, si) => {
          targetOptions.push('<option value="' + i + '|' + si + '">' + C.esc(p.name) + (p.staves.length > 1 ? (si === 0 ? ' · 오른손' : ' · 왼손') : '') + ' (기존 음표 대체)</option>');
        });
      });
    }
    openModal(
      '<button class="modal-close" data-close="1">✕</button>' +
      '<h2>반주 자동 채우기</h2><p class="sub">분석한 코드에 맞춰 반주 음을 만들어 넣습니다.</p>' +
      '<div class="form-row"><div class="form-field"><label>넣을 곳</label><select id="acTarget">' + targetOptions.join('') + '</select></div></div>' +
      '<div class="form-row"><div class="form-field"><label>반주 스타일</label><select id="acStyle">' +
      '<option value="block-half">블록 코드 (2분음표)</option><option value="block-whole">블록 코드 (온음표)</option>' +
      '<option value="alberti">알베르티 (8분음표 분산)</option><option value="arpeggio">아르페지오 (펼친 화음)</option>' +
      '<option value="waltz">왈츠 (3박자 베이스+화음)</option></select></div></div>' +
      (grand < 0 ? '<div class="hint-box">큰보표(피아노) 파트가 없어 <b>새 반주 파트</b>가 추가됩니다. 기존 파트에 넣으면 그 보표의 음표는 새로 채워집니다.</div>' :
        '<div class="hint-box">선택한 보표에 이미 음표가 있으면 <b>새 반주로 바꿉니다</b>. 원래 음표는 실행 취소(↶)로 되돌릴 수 있습니다.</div>') +
      '<div class="modal-foot"><button class="btn" data-close="1">취소</button><button class="btn primary" id="acGo">반주 채우기</button></div>'
    );
    $('#acGo').addEventListener('click', () => {
      const [piRaw, siRaw] = $('#acTarget').value.split('|');
      let pi = piRaw === 'new' ? -1 : parseInt(piRaw, 10);
      const si = parseInt(siRaw, 10) || 0;
      const style = $('#acStyle').value;
      if (pi >= 0) {
        const targetStaff = s.parts[pi].staves[si];
        const hasNotes = targetStaff && targetStaff.measures.some(m => m.events.some(e => !e.rest));
        if (hasNotes && !confirm(s.parts[pi].name + ' 보표의 기존 음표를 반주로 바꿀까요? (실행 취소로 되돌릴 수 있습니다)')) return;
      }
      pushUndo();
      if (pi === -1) {
        const res = CH.ensureAccompanimentStaff(s);
        pi = res.partIndex;
      }
      const res = CH.fillAccompaniment(s, { partIndex: pi, staffIndex: pi >= 0 && s.parts[pi].staves.length > 1 ? (si || 1) : si, style: style });
      closeModal();
      state.showChords = true;
      state.sel.partIndex = pi;
      state.sel.staffIndex = s.parts[pi].staves.length > 1 ? Math.min(1, s.parts[pi].staves.length - 1) : 0;
      state.sel.measureIndex = 0; state.sel.start = 0;
      if (!res.ok) { toast(res.msg, 'warn'); return; }
      afterEdit({ scrollToCursor: true });
      toast('반주를 채웠습니다 — ▶ 로 들어 보세요', 'ok');
    });
  }

  /* ============================================================
     툴바
     ============================================================ */
  function buildToolbar() {
    const durationBtns = ['w', 'h', 'q', '8', '16'].map(d =>
      '<button class="tb-btn" data-act="dur" data-dur="' + d + '" title="' + C.DUR_LABEL[d] + ' (키 ' + (C.DUR_ORDER.indexOf(d) + 1) + ')">' + NOTE_ICON[d] + '</button>').join('');

    const html =
      '<div class="tb-row">' +
      '<div class="tb-group">' +
      '<button class="tb-btn" data-act="undo" title="실행 취소 (Ctrl+Z)">' + ICO.undo + '</button>' +
      '<button class="tb-btn" data-act="redo" title="다시 실행 (Ctrl+Shift+Z)">' + ICO.redo + '</button>' +
      '</div>' +
      '<div class="tb-group">' + durationBtns + '</div>' +
      '<div class="tb-group">' +
      '<button class="tb-btn text" data-act="dot" title="점음표 (.)">점 ·</button>' +
      '<button class="tb-btn" data-act="rest" title="쉼표 (R)">' + ICO.rest + '</button>' +
      '<button class="tb-btn" data-act="triplet" title="셋잇단음표 (T)">' + ICO.triplet + '</button>' +
      '</div>' +
      '<div class="tb-group">' +
      '<button class="tb-btn text" data-act="acc" data-acc="#" title="올림표 (↑)">♯</button>' +
      '<button class="tb-btn text" data-act="acc" data-acc="b" title="내림표">♭</button>' +
      '<button class="tb-btn text" data-act="acc" data-acc="n" title="제자리표">♮</button>' +
      '</div>' +
      '<div class="tb-group">' +
      '<button class="tb-btn" data-act="tie" title="붙임줄 — 같은 높이의 두 음을 잇기">' + ICO.tie + '</button>' +
      '<button class="tb-btn" data-act="slur" title="이음줄 — 다른 높이의 두 음을 부드럽게">' + ICO.slur + '</button>' +
      '<button class="tb-btn" data-act="artic" data-art="staccato" title="스타카토">' + ICO.staccato + '</button>' +
      '<button class="tb-btn" data-act="artic" data-art="accent" title="악센트">' + ICO.accent + '</button>' +
      '</div>' +
      '<div class="tb-group">' +
      '<span class="tb-label">셈여림</span><select class="tb-select" id="dynSel" title="셈여림">' +
      '<option value="">없음</option><option>pp</option><option>p</option><option>mp</option><option>mf</option><option>f</option><option>ff</option></select>' +
      '<button class="tb-btn text" data-act="lyric" title="가사 입력">가사</button>' +
      '</div>' +
      '<div class="tb-group">' +
      '<button class="tb-btn" data-act="chordmode" title="화음 모드 — 건반으로 여러 음 동시 입력">화음</button>' +
      '<button class="tb-btn" data-act="delnote" title="선택한 음표 삭제 (Delete)">' + ICO.trashNote + '</button>' +
      '</div>' +
      '</div>' +

      '<div class="tb-row">' +
      '<div class="tb-group">' +
      '<button class="tb-btn" data-act="addmeasure" title="마디 추가">' + ICO.addMeasure + '</button>' +
      '<button class="tb-btn" data-act="delmeasure" title="마디 삭제">' + ICO.delMeasure + '</button>' +
      '<button class="tb-btn" data-act="copymeasure" title="마디 복사">' + ICO.copy + '</button>' +
      '<button class="tb-btn" data-act="pastemeasure" title="마디 붙여넣기">' + ICO.paste + '</button>' +
      '</div>' +
      '<div class="tb-group">' +
      '<button class="tb-btn text" data-act="timesig" id="btnTimeSig" title="박자표 바꾸기">박자 4/4</button>' +
      '<button class="tb-btn text" data-act="keysig" id="btnKeySig" title="조표 바꾸기">조표 C</button>' +
      '</div>' +
      '<div class="tb-group">' +
      '<span class="tb-label">조옮김</span>' +
      '<button class="tb-btn text" data-act="transpose" data-semi="-2" title="온음 아래로">−온음</button>' +
      '<button class="tb-btn text" data-act="transpose" data-semi="-1" title="반음 아래로">−반음</button>' +
      '<button class="tb-btn text" data-act="transpose" data-semi="1" title="반음 위로">+반음</button>' +
      '<button class="tb-btn text" data-act="transpose" data-semi="2" title="온음 위로">+온음</button>' +
      '</div>' +
      '<div class="tb-group">' +
      '<button class="tb-btn" data-act="addpart" title="악기(보표) 추가">' + ICO.staffAdd + '</button>' +
      '<button class="tb-btn text" data-act="delpart" title="현재 파트 삭제">파트삭제</button>' +
      '</div>' +
      '<div class="tb-group">' +
      '<span class="tb-label">계이름</span><select class="tb-select" id="nameSel" title="음표 위에 계이름/음이름 표시">' +
      '<option value="none">끔</option><option value="solfege">도레미</option><option value="letter">C D E</option></select>' +
      '</div>' +
      '<div class="tb-group">' +
      '<button class="tb-btn" data-act="zoomout" title="작게">' + ICO.zoomOut + '</button>' +
      '<button class="tb-btn" data-act="zoomin" title="크게">' + ICO.zoomIn + '</button>' +
      '</div>' +
      '<div class="tb-group">' +
      '<button class="tb-btn text accent-btn" data-act="chords" title="선율을 분석해 마디마다 어울리는 코드를 붙입니다">' + ICO.chord + ' 코드 자동 완성</button>' +
      '<button class="tb-btn text" data-act="accomp" title="코드에 맞춰 반주 음을 채웁니다">' + ICO.accomp + ' 반주 채우기</button>' +
      '</div>' +
      '<div class="tb-group">' +
      '<button class="tb-btn" data-act="help" title="도움말 · 단축키">' + ICO.help + '</button>' +
      '</div>' +
      '</div>';

    $('#toolbar').innerHTML = html;

    $('#toolbar').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const act = btn.getAttribute('data-act');
      switch (act) {
        case 'undo': undo(); break;
        case 'redo': redo(); break;
        case 'dur': setDuration(btn.getAttribute('data-dur')); break;
        case 'dot': toggleDot(); break;
        case 'rest': toggleRest(); break;
        case 'triplet': toggleTriplet(); break;
        case 'acc': applyAccidental(btn.getAttribute('data-acc')); break;
        case 'tie': toggleTie(); break;
        case 'slur': toggleSlur(); break;
        case 'artic': applyArtic(btn.getAttribute('data-art')); break;
        case 'lyric': editLyric(); break;
        case 'chordmode': toggleChordMode(); break;
        case 'delnote': deleteAtCursor(); break;
        case 'addmeasure': addMeasure(); break;
        case 'delmeasure': deleteMeasure(); break;
        case 'copymeasure': copyMeasure(); break;
        case 'pastemeasure': pasteMeasure(); break;
        case 'timesig': openTimeSigModal(); break;
        case 'keysig': openKeyModal(); break;
        case 'transpose': transposeScore(parseInt(btn.getAttribute('data-semi'), 10)); break;
        case 'addpart': addPartModal(); break;
        case 'delpart': deletePartModal(); break;
        case 'zoomin': setZoom(state.zoom + 0.15); break;
        case 'zoomout': setZoom(state.zoom - 0.15); break;
        case 'chords': runChordAnalysis(); break;
        case 'accomp': openAccompModal(); break;
        case 'help': openHelp(); break;
      }
    });
    $('#dynSel').addEventListener('change', (e) => setDynamic(e.target.value));
    $('#nameSel').addEventListener('change', (e) => {
      state.noteDisplay = e.target.value;
      if (state.score) state.score.noteDisplay = state.noteDisplay;
      render({ keepScroll: true });
      scheduleSave();
    });
  }

  function updateToolbarState() {
    if (!state.score) return;
    $$('#toolbar [data-act="dur"]').forEach(b => b.classList.toggle('active', b.getAttribute('data-dur') === state.dur));
    const dot = $('#toolbar [data-act="dot"]'); if (dot) dot.classList.toggle('active', !!state.dots);
    const rest = $('#toolbar [data-act="rest"]'); if (rest) rest.classList.toggle('active', state.rest);
    const tri = $('#toolbar [data-act="triplet"]'); if (tri) tri.classList.toggle('active', state.triplet);
    const cm = $('#toolbar [data-act="chordmode"]'); if (cm) cm.classList.toggle('active', state.chordMode);
    const ts = $('#btnTimeSig'); if (ts) ts.textContent = '박자 ' + state.score.timeSig.num + '/' + state.score.timeSig.den;
    const ks = $('#btnKeySig'); if (ks) {
      const m = C.keyLabel(state.score.keyFifths, state.score.keyMode).match(/\(([^)]+)\)/);
      ks.textContent = '조표 ' + (m ? m[1] : 'C');
    }
    const ns = $('#nameSel'); if (ns) ns.value = state.noteDisplay;
    const ds = $('#dynSel'); if (ds) ds.value = state.dyn || '';
    const b = $('#btnChordPlay'); if (b) b.classList.toggle('on', !!(state.score.chordAccomp));
  }

  function setZoom(z) {
    state.zoom = Math.max(0.6, Math.min(2.2, Math.round(z * 100) / 100));
    render({ keepScroll: true });
    toast('확대 ' + Math.round(state.zoom * 100) + '%');
  }

  /* ============================================================
     악보 클릭 → 음 입력 / 선택
     ============================================================ */
  function onScorePointer(e) {
    if (!state.score || !state.layout) return;
    const chordEl = e.target.closest && e.target.closest('[data-chord-measure]');
    if (chordEl) {
      openChordPopover(parseInt(chordEl.getAttribute('data-chord-measure'), 10), e);
      return;
    }
    const host = $('#scoreHost');
    const rect = host.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const meas = findMeasure(x, y);
    if (!meas) return;
    const part = state.score.parts[meas.pi];
    const staff = part.staves[meas.si];
    state.sel.partIndex = meas.pi;
    state.sel.staffIndex = meas.si;
    state.sel.measureIndex = meas.mi;
    // x → 시작 위치
    const info = startForX(meas, x);
    const drum = part.instrument === 'drumset';
    const key = R.pitchFromY(meas.clef, meas.yTop, y, state.score.keyFifths, drum);
    const cap = C.capacity(state.score.timeSig);

    // 기존 음표를 눌렀으면 선택
    let hit = null;
    if (info.nearEvent) hit = info.nearEvent;
    if (hit) {
      state.sel.start = hit.start;
      state.sel.eventId = hit.eventId;
      render({ keepScroll: true });
      previewKey((hit.keys && hit.keys[0]) || key, part.synth);
      updateStatus();
      return;
    }
    state.sel.start = Math.max(0, Math.min(cap - 1, info.start));
    state.sel.eventId = null;
    // 음표 입력
    if (state.rest) { insertRest(); return; }
    insertNoteAt(key, meas.pi, meas.si, meas.mi, state.sel.start);
  }

  function insertNoteAt(key, pi, si, mi, start) {
    const cap = C.capacity(state.score.timeSig);
    const part = state.score.parts[pi];
    const staff = part.staves[si];
    const len = C.durTicks(state.dur, state.dots, state.triplet ? 2 / 3 : 1);
    if (start + len > cap) { toast('마디 끝에는 들어가지 않습니다 — 다음 마디를 눌러 주세요', 'warn'); return; }
    const m = staff.measures[mi];
    if (!m) return;
    pushUndo();
    const tup = state.triplet ? (state.tupGroup || (state.tupGroup = C.uid('t'))) : null;
    const ev = C.addNote(m, start, [key], state.dur, state.dots, { tup: tup, cap: cap });
    if (!ev) { state.history.pop(); toast('이 자리에 이미 음표가 있습니다', 'warn'); return; }
    if (state.dyn) ev.dyn = state.dyn;
    previewKey(key, part.synth);
    if (state.chordMode) {
      state.sel.eventId = ev.id;
    } else {
      const c2 = { mi: mi };
      advanceCursor(len, mi);
    }
    afterEdit({ scrollToCursor: false });
  }

  function findMeasure(x, y) {
    const list = (state.layout.measures || []).filter(m => x >= m.x - 2 && x <= m.x + m.w + 2 && y >= m.yTop - 16 && y <= m.yBottom + 16);
    if (!list.length) return null;
    // y에 가장 가까운 보표
    list.sort((a, b) => Math.abs(y - (a.yTop + 20)) - Math.abs(y - (b.yTop + 20)));
    return list[0];
  }

  function startForX(meas, x) {
    const cap = C.capacity(state.score.timeSig);
    const grid = Math.max(30, C.durTicks(state.dur, state.dots, state.triplet ? 2 / 3 : 1));
    const xmap = meas.xmap || [];
    let near = null;
    xmap.forEach(p => { if (Math.abs(p.x - x) <= 9) near = p; });
    if (near) {
      const m = state.score.parts[meas.pi].staves[meas.si].measures[meas.mi];
      const ev = m && m.events.find(e => e.start === near.start);
      return { start: near.start, nearEvent: ev ? { start: ev.start, eventId: ev.id, keys: ev.keys } : null };
    }
    const left = meas.nx + 2, right = meas.x + meas.w - 8;
    const t = Math.max(0, Math.min(1, (x - left) / Math.max(1, right - left)));
    let start = Math.round((t * cap) / grid) * grid;
    start = Math.max(0, Math.min(cap - grid, start));
    return { start: start, nearEvent: null };
  }

  /* ============================================================
     가상 건반
     ============================================================ */
  function buildPiano() {
    renderPianoPanel();
  }

  function renderPianoPanel() {
    const panel = $('#pianoPanel');
    if (!panel) return;
    const part = state.score ? state.score.parts[state.sel.partIndex] : null;
    const isDrum = part && part.instrument === 'drumset';
    if (isDrum) {
      panel.innerHTML =
        '<div class="piano-top"><div class="piano-info"><b>드럼 패드</b><span class="piano-help">누르면 현재 위치에 드럼 음이 들어갑니다</span></div>' +
        '<div class="piano-btns"><button data-pact="chord" class="' + (state.chordMode ? 'active' : '') + '">화음</button><button data-pact="close">닫기</button></div></div>' +
        '<div class="drum-pads">' + C.DRUM_MAP.filter((d, i, arr) => arr.findIndex(x => x.name === d.name) === i).map(d =>
          '<button class="drum-pad" data-drum="' + d.key + '">' + d.name + '</button>').join('') + '</div>';
      panel.querySelectorAll('[data-drum]').forEach(b => b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const k = b.getAttribute('data-drum');
        insertNote(k);
      }));
    } else {
      const startOct = state.pianoOct;
      const octaves = 2;
      const keys = [];
      for (let o = 0; o < octaves; o++) {
        for (let i = 0; i < 12; i++) keys.push({ midi: (startOct + o) * 12 + i, black: [1, 3, 6, 8, 10].includes(i) });
      }
      keys.push({ midi: (startOct + octaves) * 12, black: false });
      const whites = keys.filter(k => !k.black);
      const wW = 100 / whites.length;
      let whiteIdx = 0;
      let html = '';
      const labels = [];
      keys.forEach(k => {
        const pc = ((k.midi % 12) + 12) % 12;
        const letter = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B'][pc];
        const ko = { C: '도', D: '레', E: '미', F: '파', G: '솔', A: '라', B: '시' }[letter];
        let label = '';
        if (state.noteDisplay === 'letter') label = letter + (Math.floor(k.midi / 12) - 1);
        else if (state.noteDisplay === 'solfege') label = ko;
        else label = '';
        if (!k.black) {
          html += '<div class="pk-white" data-midi="' + k.midi + '" style="left:' + (whiteIdx * wW) + '%;width:' + wW + '%">' + label + '</div>';
          whiteIdx++;
        } else {
          const leftPct = whiteIdx * wW - wW * 0.3;
          html += '<div class="pk-black" data-midi="' + k.midi + '" style="left:' + leftPct + '%;width:' + (wW * 0.6) + '%">' + (state.noteDisplay === 'solfege' ? '' : label) + '</div>';
        }
      });
      panel.innerHTML =
        '<div class="piano-top"><div class="piano-info"><b>가상 건반</b><span class="piano-help">건반을 누르면 커서 위치에 음이 들어갑니다 · 화음 모드에서 여러 개를 함께</span></div>' +
        '<div class="piano-btns">' +
        '<button data-pact="octdown">−옥타브</button><span style="font-size:11px;color:var(--muted)">C' + startOct + '–C' + (startOct + octaves) + '</span><button data-pact="octup">+옥타브</button>' +
        '<button data-pact="chord" class="' + (state.chordMode ? 'active' : '') + '">화음</button><button data-pact="close">닫기</button></div></div>' +
        '<div class="piano-keys">' + html + '</div>';
      panel.querySelectorAll('[data-midi]').forEach(el => {
        el.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          const midi = parseInt(el.getAttribute('data-midi'), 10);
          const key = C.midiToKey(midi);
          el.classList.add('down');
          setTimeout(() => el.classList.remove('down'), 130);
          engine.preview(part ? part.synth : 'piano', midi);
          insertNote(key);
        });
      });
    }
    panel.querySelectorAll('[data-pact]').forEach(b => b.addEventListener('click', () => {
      const a = b.getAttribute('data-pact');
      if (a === 'close') { state.pianoOpen = false; panel.classList.add('hidden'); $('#btnPiano').classList.remove('on'); }
      if (a === 'octup') { state.pianoOct = Math.min(6, state.pianoOct + 1); renderPianoPanel(); }
      if (a === 'octdown') { state.pianoOct = Math.max(1, state.pianoOct - 1); renderPianoPanel(); }
      if (a === 'chord') { toggleChordMode(); renderPianoPanel(); }
    }));
  }

  /* ============================================================
     믹서
     ============================================================ */
  function renderMixer() {
    const el = $('#mixerPanel');
    if (!state.score) return;
    el.innerHTML = '<h3>파트 믹서 <button class="icon-btn" data-mix="close" style="width:24px;height:24px">✕</button></h3>' +
      state.score.parts.map((p, i) =>
        '<div class="mixer-part">' +
        '<div class="mp-head"><div><div class="mp-name">' + C.esc(p.name) + '</div><div class="mp-inst">' + (C.INSTRUMENTS[p.instrument] ? C.INSTRUMENTS[p.instrument].name : p.instrument) + '</div></div>' +
        '<div class="mp-btns"><button class="mp-btn' + (p.mute ? ' on' : '') + '" data-mute="' + i + '">M</button><button class="mp-btn solo' + (p.solo ? ' on' : '') + '" data-solo="' + i + '">S</button></div></div>' +
        '<input type="range" min="0" max="100" value="' + Math.round((p.volume == null ? 0.9 : p.volume) * 100) + '" data-vol="' + i + '">' +
        '</div>').join('');
    el.querySelectorAll('[data-vol]').forEach(inp => inp.addEventListener('input', () => {
      const i = parseInt(inp.getAttribute('data-vol'), 10);
      state.score.parts[i].volume = parseInt(inp.value, 10) / 100;
      player.buildPartNodes();
      scheduleSave();
    }));
    el.querySelectorAll('[data-mute]').forEach(b => b.addEventListener('click', () => {
      const i = parseInt(b.getAttribute('data-mute'), 10);
      state.score.parts[i].mute = !state.score.parts[i].mute;
      renderMixer(); player.buildPartNodes(); scheduleSave();
    }));
    el.querySelectorAll('[data-solo]').forEach(b => b.addEventListener('click', () => {
      const i = parseInt(b.getAttribute('data-solo'), 10);
      state.score.parts[i].solo = !state.score.parts[i].solo;
      renderMixer(); player.buildPartNodes(); scheduleSave();
    }));
    el.querySelectorAll('[data-mix]').forEach(b => b.addEventListener('click', () => {
      state.mixerOpen = false; el.classList.add('hidden'); $('#btnMixer').classList.remove('on');
    }));
  }

  /* ============================================================
     인쇄 / PDF
     ============================================================ */
  function printScore() {
    if (!state.score) return;
    const area = $('#printArea');
    area.innerHTML = '';
    const PW = 720;
    const host = document.createElement('div');
    host.style.width = PW + 'px';
    area.appendChild(host);
    const layout = R.render(host, state.score, {
      width: PW, noteDisplay: state.noteDisplay, showChords: state.showChords && state.score.chords && state.score.chords.length > 0,
      measureNumbers: false, padL: 30, padR: 30, showTitle: true
    });
    const svg = layout.svg;
    const pageH = 1010;
    const systems = layout.systems || [];
    let pages = [];
    let startY = 0;
    let cur = { start: 0 };
    let bottom = 0;
    systems.forEach((sys, i) => {
      if (sys.bottom - startY > pageH - 20) {
        pages.push({ start: startY, end: Math.max(bottom, sys.top) });
        startY = sys.top - 10;
      }
      bottom = sys.bottom;
    });
    pages.push({ start: startY, end: layout.height });
    if (!systems.length) pages = [{ start: 0, end: layout.height }];

    area.innerHTML = '';
    pages.forEach((pg, idx) => {
      const page = document.createElement('div');
      page.className = 'print-page';
      page.style.width = PW + 'px';
      page.style.height = pageH + 'px';
      const inner = document.createElement('div');
      inner.className = 'print-inner';
      inner.style.transform = 'translateY(-' + pg.start + 'px)';
      inner.style.width = PW + 'px';
      const clone = svg.cloneNode(true);
      clone.setAttribute('viewBox', '0 0 ' + PW + ' ' + pageH);
      clone.removeAttribute('width'); clone.removeAttribute('height'); clone.removeAttribute('style');
      clone.setAttribute('width', '718');
      clone.setAttribute('height', String(Math.round(pageH * 718 / PW)));
      inner.appendChild(clone);
      page.appendChild(inner);
      const foot = document.createElement('div');
      foot.className = 'print-foot';
      foot.innerHTML = '<span>' + C.esc(state.score.title || '') + ' · ' + C.esc(state.score.composer || '') + '</span><span>' + (idx + 1) + ' / ' + pages.length + ' · Compose</span>';
      page.appendChild(foot);
      area.appendChild(page);
    });
    setTimeout(() => {
      window.print();
      toast('인쇄 대화상자에서 "PDF로 저장"을 선택하세요', 'ok');
    }, 250);
  }

  /* ============================================================
     모달 · 토스트
     ============================================================ */
  function openModal(html) {
    $('#modalBox').innerHTML = html;
    $('#modalRoot').classList.remove('hidden');
    $('#modalRoot').querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeModal));
    state.modal = true;
  }
  function closeModal() { $('#modalRoot').classList.add('hidden'); $('#modalBox').innerHTML = ''; state.modal = false; }

  function toast(msg, kind) {
    const root = $('#toastRoot');
    const t = document.createElement('div');
    t.className = 'toast ' + (kind || '');
    t.textContent = msg;
    root.appendChild(t);
    setTimeout(() => { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; }, Math.max(1600, 900 + msg.length * 28));
    setTimeout(() => t.remove(), Math.max(2100, 1400 + msg.length * 28));
  }

  function openHelp() {
    openModal(
      '<button class="modal-close" data-close="1">✕</button>' +
      '<h2>사용법 · 단축키</h2><p class="sub">수업에서 바로 쓰는 작곡 스튜디오입니다.</p>' +
      '<div class="hint-box" style="margin-bottom:12px">' +
      '<b>1. 새 악보</b> — 보관함에서 템플릿을 고르고 제목·작곡가(학번 이름)를 입력하세요.<br>' +
      '<b>2. 음 입력</b> — 오선보를 클릭하거나, 아래 <b>건반</b>을 누르거나, 키보드 <b>A~G</b>로 음을 넣습니다.<br>' +
      '<b>3. 코드</b> — [코드 자동 완성]을 누르면 마디마다 어울리는 코드가 붙습니다. 코드를 눌러 다른 후보로 바꿀 수 있어요.<br>' +
      '<b>4. 반주</b> — [반주 채우기]로 피아노 왼손에 코드 반주를 넣습니다.<br>' +
      '<b>5. 제출</b> — [제출·저장]에서 PDF 인쇄, MusicXML, 프로젝트(.json) 파일로 저장합니다.' +
      '</div>' +
      '<div class="tb-label" style="margin-bottom:6px">키보드</div>' +
      '<div class="hint-box" style="line-height:1.9">' +
      'A B C D E F G — 음이름 입력 (현재 옥타브)<br>' +
      '1 2 3 4 5 — 온음표 · 2분 · 4분 · 8분 · 16분<br>' +
      '← → — 커서 이동 · Shift+←/→ — 마디 이동<br>' +
      '↑ ↓ — 선택한 음 반음 올리기/내리기<br>' +
      '. — 점음표 · R — 쉼표 · T — 셋잇단 · Delete — 음표 삭제<br>' +
      'Space — 재생/일시정지 · Esc — 선택 해제' +
      '</div>' +
      '<div class="hint-box" style="margin-top:12px">🔒 모든 악보는 이 기기 브라우저에만 저장되며 외부 서버로 전송되지 않습니다.</div>' +
      '<div class="modal-foot"><button class="btn primary" data-close="1">확인</button></div>'
    );
  }

  /* ============================================================
     내보내기 / 가져오기
     ============================================================ */
  function ensureSaved() {
    if (!state.score) return;
    C.Storage.upsert(state.score);
  }

  function doSubmit(kind) {
    if (!state.score) return;
    ensureSaved();
    const name = IO.safeName(state.score.title);
    if (kind === 'print') { printScore(); return; }
    if (kind === 'musicxml') { IO.download(IO.exportMusicXML(state.score), name + '.musicxml'); toast('MusicXML로 저장했습니다', 'ok'); }
    if (kind === 'midi') { IO.download(IO.exportMIDI(state.score), name + '.mid'); toast('MIDI로 저장했습니다', 'ok'); }
    if (kind === 'json') { IO.download(IO.exportJSON(state.score), name + '.compose.json'); toast('프로젝트 파일로 저장했습니다', 'ok'); }
    if (kind === 'import') { $('#fileInput').click(); }
  }

  function handleFile(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || '');
        let score;
        if (/\.json$/i.test(file.name) || text.trim().startsWith('{')) {
          score = IO.importJSON(text);
        } else {
          score = IO.importMusicXML(text);
        }
        score.id = C.uid('sc');
        score.createdAt = Date.now(); score.updatedAt = Date.now();
        C.Storage.upsert(score);
        toast('"' + (score.title || file.name) + '"을 불러왔습니다', 'ok');
        openScore(score.id);
      } catch (e) {
        console.error(e);
        toast('파일을 불러오지 못했습니다: ' + e.message, 'err');
      }
    };
    reader.readAsText(file);
  }

  /* ============================================================
     이벤트 연결
     ============================================================ */
  function bindEvents() {
    $('#btnNewScore').addEventListener('click', openNewScoreModal);
    $('#btnImportLib').addEventListener('click', () => $('#fileInput').click());
    $('#libSearch').addEventListener('input', renderLibrary);
    $('#libSort').addEventListener('change', renderLibrary);
    $('#btnHelp').addEventListener('click', openHelp);

    $('#btnBack').addEventListener('click', backToLibrary);
    $('#btnSubmit').addEventListener('click', (e) => { e.stopPropagation(); $('#submitMenu').classList.toggle('open'); });
    $('#submitMenu').addEventListener('click', (e) => {
      const b = e.target.closest('[data-sub]');
      if (!b) return;
      $('#submitMenu').classList.remove('open');
      doSubmit(b.getAttribute('data-sub'));
    });
    document.addEventListener('click', (e) => {
      if (!e.target.closest('.ed-actions')) $('#submitMenu').classList.remove('open');
    });
    $('#btnPrintTop').addEventListener('click', () => doSubmit('print'));

    $('#scoreTitle').addEventListener('input', (e) => {
      if (!state.score) return;
      state.score.title = e.target.value;
      document.title = (state.score.title || '악보') + ' — Compose';
      clearTimeout(state._titleTimer);
      state._titleTimer = setTimeout(() => { render({ keepScroll: true }); scheduleSave(); }, 450);
    });
    $('#scoreComposer').addEventListener('input', (e) => {
      if (!state.score) return;
      state.score.composer = e.target.value;
      clearTimeout(state._compTimer);
      state._compTimer = setTimeout(() => { render({ keepScroll: true }); scheduleSave(); }, 450);
    });

    const host = $('#scoreHost');
    host.addEventListener('click', onScorePointer);

    $('#btnPlay').addEventListener('click', () => { if (!state.score) return; togglePlay(); });
    $('#btnStop').addEventListener('click', stopPlay);
    $('#btnFromCursor').addEventListener('click', () => { if (state.score) { stopPlay(); play(state.sel.measureIndex); } });
    $('#bpmInput').addEventListener('change', (e) => {
      const v = Math.max(40, Math.min(220, parseInt(e.target.value, 10) || 96));
      state.score.tempo = v; e.target.value = v; $('#bpmRange').value = v;
      if (state.playing) { stopPlay(); play(state.sel.measureIndex); }
      render({ keepScroll: true }); scheduleSave();
    });
    $('#bpmRange').addEventListener('input', (e) => {
      const v = parseInt(e.target.value, 10);
      state.score.tempo = v; $('#bpmInput').value = v;
      if (state.playing) { stopPlay(); play(state.sel.measureIndex); }
      scheduleSave();
    });
    $('#btnMetro').addEventListener('click', (e) => {
      e.currentTarget.classList.toggle('on');
      player.metronome = e.currentTarget.classList.contains('on');
      if (state.playing) { stopPlay(); play(state.sel.measureIndex); }
    });
    $('#btnLoop').addEventListener('click', (e) => {
      e.currentTarget.classList.toggle('on');
      state.loop = e.currentTarget.classList.contains('on');
      player.loop = state.loop;
      toast(state.loop ? '선택한 마디부터 끝까지 반복합니다' : '반복 끔');
    });
    $('#btnChordPlay').addEventListener('click', (e) => {
      e.currentTarget.classList.toggle('on');
      const on = e.currentTarget.classList.contains('on');
      state.score.chordAccomp = on;
      player.chordAccomp = on;
      if (on && (!state.score.chords || !state.score.chords.length)) {
        try { CH.applyChords(state.score); state.showChords = true; render({ keepScroll: true }); } catch (err) { }
      }
      scheduleSave();
      toast(on ? '재생할 때 코드 반주가 함께 울립니다' : '코드 반주 끔');
    });
    $('#btnPiano').addEventListener('click', () => {
      state.pianoOpen = !state.pianoOpen;
      $('#pianoPanel').classList.toggle('hidden', !state.pianoOpen);
      $('#btnPiano').classList.toggle('on', state.pianoOpen);
      if (state.pianoOpen) { renderPianoPanel(); }
    });
    $('#btnMixer').addEventListener('click', () => {
      state.mixerOpen = !state.mixerOpen;
      $('#mixerPanel').classList.toggle('hidden', !state.mixerOpen);
      $('#btnMixer').classList.toggle('on', state.mixerOpen);
      if (state.mixerOpen) renderMixer();
    });

    $('#fileInput').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) handleFile(f);
      e.target.value = '';
    });

    document.addEventListener('keydown', onKeyDown);

    let rz;
    window.addEventListener('resize', () => {
      clearTimeout(rz);
      rz = setTimeout(() => { if (state.view === 'editor') { render({ keepScroll: true }); } }, 200);
    });

    window.addEventListener('beforeunload', () => { if (state.score) C.Storage.upsert(state.score); });

    $('#modalRoot').addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) closeModal();
    });

    window.addEventListener('hashchange', route);
  }

  function onKeyDown(e) {
    if (state.view !== 'editor' || !state.score) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
    if (state.modal) { if (e.key === 'Escape') closeModal(); return; }
    const k = e.key;
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 's') { e.preventDefault(); ensureSaved(); toast('저장했습니다', 'ok'); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    const letter = k.toLowerCase();
    if (k === ' ') { e.preventDefault(); togglePlay(); return; }
    if (k === 'ArrowRight') { e.preventDefault(); e.shiftKey ? moveCursorMeasure(1) : moveCursor(1); return; }
    if (k === 'ArrowLeft') { e.preventDefault(); e.shiftKey ? moveCursorMeasure(-1) : moveCursor(-1); return; }
    if (k === 'ArrowUp') { e.preventDefault(); e.shiftKey ? octaveSelected(1) : transposeSelected(1); return; }
    if (k === 'ArrowDown') { e.preventDefault(); e.shiftKey ? octaveSelected(-1) : transposeSelected(-1); return; }
    if (k === 'Backspace' || k === 'Delete') { e.preventDefault(); deleteAtCursor(); return; }
    if (k === 'Escape') { state.sel.eventId = null; render({ keepScroll: true }); return; }
    if (k === '.' || k === '>') { toggleDot(); return; }
    if (letter === 'r') { e.preventDefault(); insertRest(); return; }
    if (letter === 't') { toggleTriplet(); return; }
    if (/^[1-5]$/.test(k)) { setDuration(['w', 'h', 'q', '8', '16'][parseInt(k, 10) - 1]); return; }
    if (/^[a-g]$/.test(letter)) {
      e.preventDefault();
      const letterName = letter.toUpperCase();
      const key = C.makeKey(letterName, C.keyAlter(state.score.keyFifths, letterName), state.octave);
      insertNote(key);
      return;
    }
  }

  function syncControls() {
    if (!state.score) return;
    $('#bpmInput').value = state.score.tempo;
    $('#bpmRange').value = state.score.tempo;
    $('#btnChordPlay').classList.toggle('on', !!state.score.chordAccomp);
    updateToolbarState();
  }

  /* ============================================================
     시작
     ============================================================ */
  function route() {
    const m = /#\/score\/(.+)$/.exec(location.hash);
    if (m && (!state.score || state.score.id !== m[1])) {
      openScore(decodeURIComponent(m[1]));
    }
  }

  function init() {
    C.Storage.initSamples();
    buildToolbar();
    buildPiano();
    $('#btnStop').innerHTML = ICO.stop;
    bindEvents();
    renderLibrary();
    showView('library');
    const last = C.Storage.settings().lastScore;
    const m = /#\/score\/(.+)$/.exec(location.hash);
    if (m) openScore(decodeURIComponent(m[1]));
    document.addEventListener('visibilitychange', () => { if (document.hidden && state.score) C.Storage.upsert(state.score); });
    window.ComposeApp = { state: state, openScore: openScore, render: render, player: player, engine: engine };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
