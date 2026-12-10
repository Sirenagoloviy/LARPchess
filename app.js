/* ============================================================
   LARPchess app — UI, game flow, memes, clocks, AI, media.
   ============================================================ */
(function () {
  'use strict';

  /* ------------------------------------------------------------
     CONFIG — swap these asset files to customize the chaos.
       openingSound      1-in-5 chance to play when a game starts
       brilliantPicture  teal "!!" badge shown on a real brilliant move
       brilliantSound    played with the brilliant picture; when it ends,
                         afterBrilliantSound plays
       blunderPicture    red "??" badge shown on a blunder
       blunderSound      played with the blunder picture
       edits             checkmate edit pool — one is chosen at random
     ------------------------------------------------------------ */
  const CONFIG = {
    openingPool: [
      'assets/sounds/opening-scam.mp3',
      'assets/sounds/gothamchess.mp3',
      'assets/sounds/rizz-sound-effect.mp3'
    ],
    moveSound: 'assets/sounds/move-piece.mp3',
    brilliantPicture: 'assets/meme-image.svg',
    brilliantSound: 'assets/sounds/brilliant-scream.mp3',
    afterBrilliantSound: 'assets/sounds/hikaru-edit.mp3',
    blunderPicture: 'assets/blunder-image.png',
    blunderSound: 'assets/sounds/blunder-pt-2.mp3',
    fkuhSound: 'assets/sounds/f-kuh.mp3',
    fkuhChance: 0.05,                 // 1 in 20 blunders get the alternate roast
    strongPicture: 'assets/strong-image.png',
    strongSound: 'assets/sounds/very-interesting.mp3',
    stalemateVideo: 'assets/edits/stalemate.mp4',
    loseVideo: 'assets/edits/you-lose.mp4',
    edits: [
      'assets/edits/bobby-fischer.mp4',
      'assets/edits/magnus-carlsen.mp4',
      'assets/edits/gothamchess.mp4',
      'assets/edits/hikaru.mp4',
      'assets/edits/witty-alien.mp4'
    ]
  };

  const { Game, AI, sqName, FILES } = window.LARP.engine;

  const GLYPH = { k: 'king', q: 'queen', r: 'rook', b: 'bishop', n: 'knight', p: 'pawn' };
  const PIECE_NAMES = GLYPH;

  function pieceHTML(p, extraClass) {
    return `<span class="piece ${p[0]}${extraClass ? ' ' + extraClass : ''}">` +
      `<img class="piece-img" src="assets/pieces/${p[0]}${p[1].toUpperCase()}.svg" alt="" aria-hidden="true" draggable="false"></span>`;
  }

  /* ------------------------------ settings ------------------------------ */
  const DEFAULTS = {
    volume: 70, boardTheme: 'classic', pieceTheme: 'bold', reduced: false
  };
  let settings = loadSettings();
  function loadSettings() {
    try {
      const raw = localStorage.getItem('larpchess-settings');
      const s = raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS };
      if (s.boardTheme === 'forest') s.boardTheme = 'classic';
      return s;
    } catch { return { ...DEFAULTS }; }
  }
  function saveSettings() {
    try { localStorage.setItem('larpchess-settings', JSON.stringify(settings)); } catch { /* private mode */ }
  }

  /* ------------------------------ dom ------------------------------ */
  const $ = (id) => document.getElementById(id);
  const boardEl = $('board');
  const boardFrame = document.querySelector('.board-frame');
  const memeOverlay = $('memeOverlay');
  const editOverlay = $('editOverlay');
  const editVideo = $('editVideo');
  const toasts = $('toasts');
  const sidebar = $('sidebar');
  const sidebarBackdrop = $('sidebarBackdrop');

  /* ------------------------------ flow state ------------------------------ */
  let game = new Game();
  let orientation = 'w';
  let mode = 'local';                 // 'local' | 'computer'
  let playerColor = 'w';              // human's color in computer mode / bottom seat in local
  let timeCtrl = null;
  let clocks = { w: 0, b: 0 };
  let clockTimer = null;
  let selected = -1;
  let legalCache = [];
  let legalFromSel = [];
  let pendingPromo = null;
  let lastMove = null;
  let aiTimer = null;
  let botThinking = false;
  let gameOver = false;
  let resignArmTimer = null;
  let kbSq = -1;

  const BOTS = {
    gotham: { name: 'Gothamchess',     elo: 169,  profile: { depth: 1, jitter: 60, randomChance: .45 } },
    witty:  { name: 'Witty Alien',     elo: 588,  profile: { depth: 1, jitter: 30, randomChance: .2 } },
    hikaru: { name: 'Hikaru Nakamura', elo: 1069, profile: { depth: 2, jitter: 12, randomChance: .05 } },
    bobby:  { name: 'Bobby Fiher',     elo: 2067, profile: { depth: 3, jitter: 4,  randomChance: 0 } }
  };
  let botChoice = { bot: 'gotham', side: 'r', time: '600' };
  let friendChoice = { side: 'w', time: 'unlimited' };

  /* visual <-> board coordinate mapping */
  const visualOf = (i) => {
    const r = i >> 3, f = i % 8;
    return orientation === 'w' ? { vr: 7 - r, vc: f } : { vr: r, vc: 7 - f };
  };
  const boardCell = (vr, vc) =>
    orientation === 'w' ? (7 - vr) * 8 + vc : vr * 8 + (7 - vc);

  /* ------------------------------ toasts ------------------------------ */
  function toast(msg, kind) {
    const t = document.createElement('div');
    t.className = 'toast' + (kind ? ' ' + kind : '');
    t.textContent = msg;
    toasts.appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; }, 2400);
    setTimeout(() => t.remove(), 2800);
  }

  /* ------------------------------ screens & modals ------------------------------ */
  /* keep the big LARPchess wordmark exactly as wide as its column */
  function fitLarp() {
    const el = document.querySelector('.home-larp');
    const base = el.querySelector('.hl-base');
    if (!el || !base || !el.offsetParent) return;         // only when home is visible
    const parent = el.parentElement;
    const cs = getComputedStyle(parent);
    const avail = parent.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 12;
    if (avail <= 0) return;
    el.style.fontSize = '100px';
    const w = base.getBoundingClientRect().width;          // real text width at 100px
    if (w <= 0) return;
    el.style.fontSize = Math.max(64, Math.min(560, Math.floor(100 * avail / w))) + 'px';
  }
  window.addEventListener('resize', fitLarp);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitLarp);

  function showScreen(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    $(id).classList.add('active');
    $('navHome').classList.toggle('active', id === 'screen-home');
    $('navOnline').classList.toggle('active', id === 'screen-online');
    $('navPlay').classList.toggle('active', id === 'screen-bots' || id === 'screen-game');
    $('navFriends').classList.toggle('active', id === 'screen-friends');
    closeSidebar();
    window.scrollTo(0, 0);
    if (id === 'screen-home') fitLarp();
  }
  function openModal(id) { $(id).hidden = false; }
  function closeModal(id) { $(id).hidden = true; }

  /* sidebar (mobile drawer) */
  function openSidebar() { sidebar.classList.add('open'); sidebarBackdrop.hidden = false; }
  function closeSidebar() { sidebar.classList.remove('open'); sidebarBackdrop.hidden = true; }
  $('btnMenu').addEventListener('click', openSidebar);
  sidebarBackdrop.addEventListener('click', closeSidebar);

  $('navHome').addEventListener('click', () => { stopClock(); cancelAI(); onlineLeave(); showScreen('screen-home'); });
  $('navOnline').addEventListener('click', () => showScreen('screen-online'));
  $('navPlay').addEventListener('click', () => showScreen('screen-bots'));
  $('navFriend').addEventListener('click', () => openModal('setupModal'));
  $('navFriends').addEventListener('click', () => showScreen('screen-friends'));
  $('navHow').addEventListener('click', () => openModal('howModal'));
  $('navSettings').addEventListener('click', () => openModal('settingsModal'));
  $('btnSettingsM').addEventListener('click', () => openModal('settingsModal'));
  $('brandHome').addEventListener('click', () => { stopClock(); cancelAI(); showScreen('screen-home'); });
  $('brandHomeM').addEventListener('click', () => { stopClock(); cancelAI(); showScreen('screen-home'); });

  /* home mode cards */
  document.querySelectorAll('.mode-card').forEach(card => {
    card.addEventListener('click', () => {
      const m = card.dataset.mode;
      if (m === 'bots') showScreen('screen-bots');
      else if (m === 'friend') openModal('setupModal');
      else if (m === 'online') showScreen('screen-online');
    });
  });

  /* bot flow */
  function updateBotSummary() {
    const bot = BOTS[botChoice.bot];
    $('botSummary').textContent = `${bot.name} · ${bot.elo} ELO`;
  }
  $('botList').addEventListener('click', (e) => {
    const card = e.target.closest('.bot-card');
    if (!card) return;
    $('botList').querySelectorAll('.bot-card').forEach(b => b.setAttribute('aria-checked', 'false'));
    card.setAttribute('aria-checked', 'true');
    botChoice.bot = card.dataset.bot;
    updateBotSummary();
  });
  /* time control picker: Bullet 30s/1min · Flash 3/5min · Rapid 10/15min · Untimed */
  const TIME_GROUPS = [
    { label: 'Bullet', items: [ { v: '30', t: '30 sec' }, { v: '60', t: '1 min' } ] },
    { label: 'Flash',  items: [ { v: '180', t: '3 min' }, { v: '300', t: '5 min' } ] },
    { label: 'Rapid',  items: [ { v: '600', t: '10 min' }, { v: '900', t: '15 min' } ] }
  ];
  function buildTimePicker(el, current) {
    el.innerHTML = '';
    const wrap = document.createElement('div');
    wrap.className = 'time-groups';
    wrap.setAttribute('role', 'radiogroup');
    wrap.setAttribute('aria-label', 'Time control');
    const mkBtn = (value, label) => {
      const b = document.createElement('button');
      b.className = 'seg-btn';
      b.dataset.time = value;
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(value === current));
      b.innerHTML = (value === 'unlimited'
        ? '<svg class="ic"><use href="#i-infinity"/></svg>'
        : '<svg class="ic"><use href="#i-clock"/></svg>') + label;
      wrap.appendChild(b);
      return b;
    };
    mkBtn('unlimited', 'Untimed');
    for (const grp of TIME_GROUPS) {
      const box = document.createElement('div');
      box.className = 'time-group';
      const lab = document.createElement('span');
      lab.className = 'tg-label';
      lab.textContent = grp.label;
      box.appendChild(lab);
      for (const it of grp.items) box.appendChild(mkBtn(it.v, it.t));
      wrap.appendChild(box);
    }
    el.appendChild(wrap);
    wrap.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      wrap.querySelectorAll('.seg-btn').forEach(b => b.setAttribute('aria-checked', 'false'));
      btn.setAttribute('aria-checked', 'true');
      el.dispatchEvent(new CustomEvent('timepicked', { detail: btn.dataset.time }));
    });
  }

  $('segSide').addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    $('segSide').querySelectorAll('.seg-btn').forEach(b => b.setAttribute('aria-checked', 'false'));
    btn.setAttribute('aria-checked', 'true');
    botChoice.side = btn.dataset.side;
  });
  buildTimePicker($('timePickFriend'), friendChoice.time);
  $('timePickFriend').addEventListener('timepicked', (e) => { friendChoice.time = e.detail; });
  buildTimePicker($('timePickBot'), botChoice.time);
  $('timePickBot').addEventListener('timepicked', (e) => { botChoice.time = e.detail; });
  $('btnChangeSide').addEventListener('click', () => {
    const order = ['r', 'w', 'b'];
    botChoice.side = order[(order.indexOf(botChoice.side) + 1) % 3];
    $('segSide').querySelectorAll('.seg-btn').forEach(b =>
      b.setAttribute('aria-checked', String(b.dataset.side === botChoice.side)));
  });
  $('btnBotBack').addEventListener('click', () => showScreen('screen-home'));
  $('btnBotStart').addEventListener('click', () => startGame('computer'));

  /* friend setup */
  $('segFriendSide').addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    $('segFriendSide').querySelectorAll('.seg-btn').forEach(b => b.setAttribute('aria-checked', 'false'));
    btn.setAttribute('aria-checked', 'true');
    friendChoice.side = btn.dataset.side;
  });
  $('btnSetupBack').addEventListener('click', () => closeModal('setupModal'));
  $('btnStartGame').addEventListener('click', () => { closeModal('setupModal'); startGame('local'); });

  /* ------------------------------ settings ------------------------------ */
  function applySettingsToUI() {
    document.body.classList.toggle('no-motion', settings.reduced);
    boardFrame.classList.remove('theme-classic', 'theme-ocean', 'theme-dusk', 'theme-candy', 'theme-animated');
    boardFrame.classList.add('theme-' + settings.boardTheme);
    boardEl.className = 'board';
    $('setReduced').setAttribute('aria-checked', String(settings.reduced));
    $('setVolume').value = settings.volume;
    $('setBoardTheme').value = settings.boardTheme;
  }
  $('setReduced').addEventListener('click', () => { settings.reduced = !settings.reduced; saveSettings(); applySettingsToUI(); });
  $('setVolume').addEventListener('input', (e) => { settings.volume = +e.target.value; saveSettings(); });
  $('setBoardTheme').addEventListener('change', (e) => { settings.boardTheme = e.target.value; saveSettings(); applySettingsToUI(); });
  $('btnSettingsDone').addEventListener('click', () => closeModal('settingsModal'));
  $('btnHowDone').addEventListener('click', () => closeModal('howModal'));

  $('btnCheckUpdates').addEventListener('click', async () => {
    const btn = $('btnCheckUpdates');
    if (!window.larpUpdates) { toast('Updates unavailable in browser mode.', 'pink'); return; }
    btn.disabled = true;
    btn.textContent = 'Checking…';
    const r = await window.larpUpdates.check();
    btn.disabled = false;
    btn.textContent = 'Check for updates';
    if (r.state === 'available' || r.state === 'downloaded') {
      toast(`Update ${r.version} downloaded — restart the app to install.`, 'good');
    } else if (r.state === 'up-to-date') {
      toast(`You're on the latest version (v${r.version}).`, 'good');
    } else if (r.state === 'error') {
      toast('Could not check for updates — are you online?', 'pink');
    }
  });
  if (window.larpUpdates && window.larpUpdates.onStatus) {
    window.larpUpdates.onStatus((data) => {
      if (data.state === 'downloaded') toast('New version downloaded — restart the app to install.', 'good');
    });
  }

  /* modal backdrop + escape */
  document.querySelectorAll('.modal').forEach(m => {
    m.addEventListener('click', (e) => {
      if (e.target === m && m.id !== 'promoModal' && m.id !== 'setupModal') m.hidden = true;
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal:not([hidden])').forEach(m => {
        if (m.id !== 'promoModal' && m.id !== 'setupModal') m.hidden = true;
      });
      closeSidebar();
    }
  });

  /* ------------------------------ game lifecycle ------------------------------ */
  function startGame(kind, opts) {
    opts = opts || {};
    mode = kind;
    game = new Game();
    gameOver = false;
    lastMove = null;
    selected = -1;
    pendingPromo = null;
    botThinking = false;
    if (kind === 'online') {
      playerColor = opts.myColor;
      orientation = playerColor;
      timeCtrl = opts.tc;
    } else if (kind === 'computer') {
      playerColor = botChoice.side === 'r' ? (Math.random() < .5 ? 'w' : 'b') : botChoice.side;
      orientation = playerColor;
      timeCtrl = botChoice.time === 'unlimited' ? null : +botChoice.time;
    } else {
      playerColor = friendChoice.side;
      orientation = playerColor;
      timeCtrl = friendChoice.time === 'unlimited' ? null : +friendChoice.time;
    }
    clocks = { w: timeCtrl ? timeCtrl * 1000 : 0, b: timeCtrl ? timeCtrl * 1000 : 0 };
    stopClock(); cancelAI();

    const botName = kind === 'computer' ? BOTS[botChoice.bot].name : null;

    legalCache = game.legalMoves();
    showScreen('screen-game');
    $('finishBar').hidden = true;
    renderAll();
    startClock();
    updateUndoButtons();
    if (kind === 'computer') {
      toast(`${botName} (${BOTS[botChoice.bot].elo} ELO) waits for no one — except one second, always.`, 'good');
    } else if (kind === 'online') {
      toast(`Match found: ${ONLINE.partner.name} (${ONLINE.partner.elo} ELO). Good luck.`, 'good');
      botThinking = game.turn !== playerColor;
    } else {
      toast('White moves first. No pressure.', 'good');
    }

    // one of the roast sounds plays at every game start
    setTimeout(() => {
      const pick = CONFIG.openingPool[Math.floor(Math.random() * CONFIG.openingPool.length)];
      playFile(pick);
    }, 600);

    if (kind === 'computer' && game.turn !== playerColor) scheduleAI();
    if (kind === 'online') startHeartbeat();
  }

  function endGame(result) {
    gameOver = true;
    stopClock(); cancelAI();
    selected = -1;
    renderAll();
    const txt = resultText(result);
    // online matches move your ELO and your record
    if (mode === 'online') {
      const winner = result.outcome === '1-0' ? 'w' : result.outcome === '0-1' ? 'b' : null;
      let score = 0.5;
      if (winner !== null) score = winner === playerColor ? 1 : 0;
      if (result.reason !== 'connection lost') applyOnlineElo(score, ONLINE.partner.elo);
    }
    if (result.reason === 'checkmate') {
      const winner = result.outcome === '1-0' ? 'w' : result.outcome === '0-1' ? 'b' : null;
      playCheckmateEdit(txt, winner !== null && winner === yourColor());
    } else if (result.reason === 'stalemate') {
      playStalemateEdit(txt);
    } else {
      showFinishBar(txt);
      toast(result.outcome === '1/2-1/2' ? 'Draw! Nobody remembers draws.' : 'GG. Rematch?');
    }
  }

  function resultText(r) {
    const winner = r.outcome === '1-0' ? 'White' : r.outcome === '0-1' ? 'Black' : null;
    const why = {
      'checkmate': 'by checkmate',
      'resignation': 'by resignation',
      'timeout': 'on time',
      'abandonment': '— opponent left',
      'connection lost': '— connection lost',
      'stalemate': '— stalemate',
      'fifty-move rule': '— 50-move rule',
      'threefold repetition': '— threefold repetition',
      'insufficient material': '— not enough firepower'
    }[r.reason] || '';
    return winner ? `${winner} wins ${why}` : `Draw ${why}`;
  }

  function showFinishBar(txt) {
    $('finishText').textContent = txt;
    $('finishBar').hidden = false;
  }

  $('btnFinishNew').addEventListener('click', () => {
    if (mode === 'online') { onlineLeave(); showScreen('screen-online'); }
    else if (mode === 'computer') showScreen('screen-bots');
    else openModal('setupModal');
  });
  $('btnFinishReview').addEventListener('click', () => { $('finishBar').hidden = true; });
  $('btnNewGame').addEventListener('click', () => {
    if (mode === 'online') { onlineLeave(); showScreen('screen-online'); }
    else if (mode === 'computer') showScreen('screen-bots');
    else openModal('setupModal');
  });
  $('btnNewGameM').addEventListener('click', () => {
    if (mode === 'online') { onlineLeave(); showScreen('screen-online'); }
    else if (mode === 'computer') showScreen('screen-bots');
    else openModal('setupModal');
  });

  /* ------------------------------ clocks ------------------------------ */
  function startClock() {
    stopClock();
    if (!timeCtrl) return;
    clockTimer = setInterval(() => {
      const c = game.turn;
      clocks[c] -= 100;
      if (clocks[c] <= 0) {
        clocks[c] = 0;
        renderClocks();
        if (mode === 'online') onlinePublish({ type: 'flag' });   // tell the opponent
        const res = game.flag(c);
        toast(c === 'w' ? 'White ran out of time!' : 'Black ran out of time!', 'pink');
        endGame(res);
      }
      renderClocks();
    }, 100);
  }
  function stopClock() { if (clockTimer) { clearInterval(clockTimer); clockTimer = null; } }

  function fmtClock(ms) {
    if (ms < 0) ms = 0;
    if (ms <= 10000) return (ms / 1000).toFixed(1);
    const s = Math.ceil(ms / 1000);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function renderClocks() {
    ['w', 'b'].forEach(c => {
      const card = c === topColor() ? $('cardTop') : $('cardBottom');
      const clock = card.querySelector('.pc-clock');
      if (!clock) return;
      if (!timeCtrl) { clock.hidden = true; return; }
      clock.textContent = fmtClock(clocks[c]);
      clock.classList.toggle('running', !gameOver && game.turn === c);
      clock.classList.toggle('low', clocks[c] <= 10000 && clocks[c] > 0);
    });
  }

  function topColor() { return orientation === 'w' ? 'b' : 'w'; }

  /* ------------------------------ player strips ------------------------------ */
  function playerName(color) {
    if (mode === 'online') return color === playerColor ? profile.name : (ONLINE.partner ? ONLINE.partner.name : 'Opponent');
    if (mode === 'computer') return color === playerColor ? 'You' : BOTS[botChoice.bot].name;
    return color === orientation ? 'You' : 'Sofa Rival';
  }
  function playerTag(color) {
    if (mode === 'online') return color === playerColor ? 'you' : 'online · ' + (ONLINE.partner ? ONLINE.partner.elo : '?') + ' ELO';
    if (mode === 'computer') {
      return color === playerColor ? 'human' : 'bot · ' + BOTS[botChoice.bot].elo + ' ELO';
    }
    return color === orientation ? 'you' : 'friend';
  }
  function isBot(color) { return mode !== 'local' && color !== (mode === 'online' ? playerColor : playerColor); }

  function capturedBy(color) {
    const enemy = color === 'w' ? 'b' : 'w';
    const start = { p: 8, n: 2, b: 2, r: 2, q: 1 };
    const counts = { p: 0, n: 0, b: 0, r: 0, q: 0 };
    for (const p of game.board) if (p && p[0] === enemy && counts[p[1]] !== undefined) counts[p[1]]++;
    const vals = { q: 9, r: 5, b: 3, n: 3, p: 1 };
    const list = [];
    for (const t of ['q', 'r', 'b', 'n', 'p']) {
      const missing = start[t] - counts[t];
      for (let i = 0; i < missing; i++) list.push(enemy + t);
    }
    let diff = 0;
    for (const p of game.board) {
      if (!p || p[1] === 'k') continue;
      diff += (p[0] === color ? 1 : -1) * (vals[p[1]] || 1);
    }
    return { list, diff };
  }

  function renderPlayerCards() {
    const top = topColor(), bottom = top === 'w' ? 'b' : 'w';
    renderCard($('cardTop'), top);
    renderCard($('cardBottom'), bottom);
    renderClocks();
  }
  function renderCard(wrap, color) {
    const cap = capturedBy(color);
    const active = !gameOver && game.turn === color;
    wrap.innerHTML = `
      <div class="player-strip${active ? ' active-turn' : ''}">
        <span class="avatar ${isBot(color) ? 'bot' : 'you'}">
          <svg class="ic" aria-hidden="true"><use href="#${isBot(color) ? 'i-bot' : 'i-user'}"/></svg>
        </span>
        <div class="pinfo">
          <div class="pc-name">${playerName(color)}</div>
          <div class="pc-tag">${playerTag(color)}</div>
          <div class="pc-captured" aria-label="captured pieces">
            ${cap.list.map(p => pieceHTML(p)).join('')}
            ${cap.diff > 0 ? `<span class="pc-material">+${cap.diff}</span>` : ''}
          </div>
        </div>
        ${timeCtrl ? `<span class="pc-clock" aria-label="clock">${fmtClock(clocks[color])}</span>` : ''}
      </div>`;
  }

  /* ------------------------------ board render ------------------------------ */
  function pieceAt(i) { return game.board[i]; }

  function renderBoard() {
    boardEl.innerHTML = '';
    for (let vr = 0; vr < 8; vr++) {
      for (let vc = 0; vc < 8; vc++) {
        const i = boardCell(vr, vc);
        const sq = document.createElement('div');
        sq.className = 'sq ' + (((vr + vc) % 2 === 0) ? 'light' : 'dark');
        sq.dataset.sq = i;
        sq.setAttribute('role', 'gridcell');
        const p = pieceAt(i);
        sq.setAttribute('aria-label',
          sqName(i) + (p ? `, ${p[0] === 'w' ? 'white' : 'black'} ${PIECE_NAMES[p[1]]}` : ', empty'));
        let html = '<div class="tint" aria-hidden="true"></div>';
        if (p) html += pieceHTML(p, canMoveNow(i) ? 'own' : '');
        sq.innerHTML = html;
        if (vr === 7) {
          const c = document.createElement('span');
          c.className = 'coord file';
          c.textContent = FILES[i % 8];
          sq.appendChild(c);
        }
        if (vc === 0) {
          const c = document.createElement('span');
          c.className = 'coord rank';
          c.textContent = (i >> 3) + 1;
          sq.appendChild(c);
        }
        if (selected === i) sq.classList.add('sel');
        if (lastMove && (lastMove.from === i || lastMove.to === i)) sq.classList.add('last');
        if (legalFromSel.some(m => m.to === i && !m.capture)) sq.classList.add('legal');
        if (legalFromSel.some(m => m.to === i && m.capture)) sq.classList.add('capture');
        boardEl.appendChild(sq);
      }
    }
    boardEl.querySelectorAll('.checkbadge').forEach(e => e.remove());
    if (!gameOver && game.inCheck(game.turn)) {
      const ks = game.kingSq(game.turn);
      const el = boardEl.querySelector(`[data-sq="${ks}"]`);
      if (el) {
        el.classList.add('check');
        el.insertAdjacentHTML('beforeend',
          '<svg class="checkbadge" aria-hidden="true"><use href="#i-alert"/></svg>');
      }
    }
  }

  function canMoveNow(i) {
    const p = game.board[i];
    return !gameOver && !botThinking && !!p && p[0] === game.turn &&
      (mode === 'local' || game.turn === playerColor);
  }

  function updateStatus(overText, over) {
    const el = $('boardStatus');
    el.className = 'board-status' + (over ? ' status-over' : '');
    if (over) {
      el.innerHTML = `<svg class="ic" aria-hidden="true"><use href="#i-check"/></svg>${overText}`;
      return;
    }
    const name = game.turn === 'w' ? 'White' : 'Black';
    if (game.inCheck(game.turn)) {
      el.className = 'board-status status-check';
      el.innerHTML = `<svg class="ic" aria-hidden="true"><use href="#i-alert"/></svg>${name} to move — CHECK!`;
    } else {
      el.innerHTML = `<span class="st-dot ${game.turn}"></span>${name} to move`;
    }
  }

  function renderMoveLists() {
    const build = (ol) => {
      ol.innerHTML = '';
      for (let i = 0; i < game.sanList.length; i += 2) {
        const li = document.createElement('li');
        li.innerHTML = `<span class="ply-num">${i / 2 + 1}.</span><span>${game.sanList[i]}</span>` +
          (game.sanList[i + 1] ? `<span>${game.sanList[i + 1]}</span>` : '');
        if (i === game.sanList.length - 1 || i + 1 === game.sanList.length - 1) li.classList.add('latest');
        ol.appendChild(li);
      }
      ol.scrollTop = ol.scrollHeight;
    };
    build($('moveList'));
    build($('moveListMobile'));
  }

  function renderAll() {
    legalCache = gameOver ? [] : game.legalMoves();
    legalFromSel = [];
    renderBoard();
    renderPlayerCards();
    renderMoveLists();
    if (!gameOver) updateStatus();
    updateUndoButtons();
  }

  /* ------------------------------ selection & input ------------------------------ */
  function select(i) {
    selected = i;
    legalFromSel = legalCache.filter(m => m.from === i);
    renderBoard();
    if (i >= 0) $('hintLine').textContent =
      legalFromSel.length ? 'Tap a lit square to move. Rings = captures.' : 'That piece has nowhere to go. Awkward.';
  }
  function deselect() { select(-1); }

  function tryMove(from, to) {
    const options = legalCache.filter(m => m.from === from && m.to === to);
    if (!options.length) return false;
    if (options.length > 1 && options[0].promo) {
      pendingPromo = { from, to, options };
      document.querySelectorAll('.modal:not(#promoModal)').forEach(m => { m.hidden = true; });
      const color = options[0].piece[0];
      $('promoRow').dataset.color = color;
      $('promoRow').querySelectorAll('.promo-btn').forEach(btn => {
        btn.querySelector('.piece-img').src = `assets/pieces/${color}${btn.dataset.promo.toUpperCase()}.svg`;
      });
      openModal('promoModal');
      $('promoRow').querySelector('.promo-btn').focus();
      return true;
    }
    commitMove(options[0]);
    return true;
  }

  $('promoRow').addEventListener('click', (e) => {
    const btn = e.target.closest('.promo-btn');
    if (!btn || !pendingPromo) return;
    const mv = pendingPromo.options.find(m => m.promo === btn.dataset.promo);
    closeModal('promoModal');
    pendingPromo = null;
    if (mv) commitMove(mv);
  });

  function commitRemoteMove(mv) {
    botThinking = false;
    if (pendingPromo || gameOver) return;
    const same = legalCache.filter(m => m.from === mv.from && m.to === mv.to);
    if (!same.length) return;
    const opt = same.find(m => (m.promo || null) === (mv.promo || null)) || same[0];
    commitMove(opt);
  }

  function commitMove(mv) {
    const mover = game.turn;
    const fenBefore = game.fen();
    game.move(mv);
    lastMove = { from: mv.from, to: mv.to };
    selected = -1;
    legalFromSel = [];

    // the sound of a move in a game
    const moveAudio = playFile(CONFIG.moveSound);

    // online: tell the opponent (local moves only)
    if (mode === 'online' && !gameOver) {
      onlinePublish({ type: 'move', mv: { from: mv.from, to: mv.to, promo: mv.promo || null } });
    }

    const st = game.status();
    legalCache = st.over ? [] : game.legalMoves();
    renderBoard();
    renderPlayerCards();
    renderMoveLists();

    if (st.over) {
      game.result = { outcome: st.outcome, reason: st.reason };
      endGame(game.result);
      return;
    }
    updateStatus();
    renderClocks();
    $('hintLine').textContent = `${mover === 'w' ? 'White' : 'Black'} played ${game.sanList[game.sanList.length - 1]}`;
    updateUndoButtons();

    // brilliant / blunder / strong moments for human moves only
    const moverHuman = mode !== 'online' || mover === playerColor;
    if (moverHuman) {
      setTimeout(() => {
        const kind = classifyPlayerMove(fenBefore, mv);
        if (!kind) return;
        try { if (moveAudio) moveAudio.pause(); } catch { /* fine */ }   // effect sound takes over
        if (kind === 'brilliant') showBrilliant();
        else if (kind === 'blunder') showBlunder();
        else if (kind === 'strong') showStrong();
      }, 40);
    }

    // online: wait for the opponent's reply; bots think on their own
    if (mode === 'online' && game.turn !== playerColor && !gameOver) {
      botThinking = true;
      updateUndoButtons();
    }

    if (mode === 'computer' && game.turn !== playerColor) scheduleAI();
  }

  /* pointer input: tap-tap + drag, never blocking the next move */
  let drag = null;
  boardEl.addEventListener('pointerdown', (e) => {
    if (pendingPromo || gameOver) return;
    const sqEl = e.target.closest('.sq');
    if (!sqEl) return;
    const i = +sqEl.dataset.sq;
    e.preventDefault();

    if (canMoveNow(i) && game.board[i]) {
      drag = { from: i, startX: e.clientX, startY: e.clientY, moved: false, ghost: null };
      select(i);
      if (boardEl.setPointerCapture) { try { boardEl.setPointerCapture(e.pointerId); } catch { /* ok */ } }
    } else if (selected >= 0 && selected !== i) {
      if (!tryMove(selected, i)) {
        if (canMoveNow(i) && game.board[i]) select(i); else deselect();
      }
    } else if (selected === i) {
      deselect();
    }
  });

  boardEl.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) {
      drag.moved = true;
      const p = game.board[drag.from];
      if (p) {
        const ghost = document.createElement('div');
        ghost.className = 'drag-ghost piece ' + p[0];
        ghost.innerHTML = `<img class="piece-img" src="assets/pieces/${p[0]}${p[1].toUpperCase()}.svg" alt="" aria-hidden="true" draggable="false">`;
        const sqPx = boardEl.getBoundingClientRect().width / 8;
        ghost.style.width = Math.round(sqPx * .92) + 'px';
        ghost.style.height = Math.round(sqPx * .92) + 'px';
        document.body.appendChild(ghost);
        drag.ghost = ghost;
        const sqEl = boardEl.querySelector(`[data-sq="${drag.from}"] .piece`);
        if (sqEl) sqEl.style.opacity = '.25';
      }
    }
    if (drag.ghost) {
      drag.ghost.style.left = e.clientX + 'px';
      drag.ghost.style.top = e.clientY + 'px';
    }
  });

  function endDrag(e) {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.ghost) d.ghost.remove();
    const sqEl = boardEl.querySelector(`[data-sq="${d.from}"] .piece`);
    if (sqEl) sqEl.style.opacity = '';
    if (d.moved) {
      const target = document.elementFromPoint(e.clientX, e.clientY);
      const tSq = target && target.closest ? target.closest('.sq') : null;
      if (tSq) {
        const to = +tSq.dataset.sq;
        if (to !== d.from) {
          if (!tryMove(d.from, to)) select(d.from);
          return;
        }
      }
      select(d.from);
    }
  }
  boardEl.addEventListener('pointerup', endDrag);
  boardEl.addEventListener('pointercancel', endDrag);

  /* keyboard play */
  boardEl.setAttribute('tabindex', '0');
  boardEl.addEventListener('keydown', (e) => {
    if (gameOver) return;
    const deltas = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (deltas[e.key]) {
      e.preventDefault();
      let { vr, vc } = kbSq >= 0 ? visualOf(kbSq) : { vr: 7, vc: 0 };
      vr = Math.max(0, Math.min(7, vr + deltas[e.key][0]));
      vc = Math.max(0, Math.min(7, vc + deltas[e.key][1]));
      kbSq = boardCell(vr, vc);
      select(kbSq);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (kbSq < 0) return;
      if (canMoveNow(kbSq) && game.board[kbSq]) { select(kbSq); return; }
      if (selected >= 0 && selected !== kbSq) {
        if (!tryMove(selected, kbSq)) select(kbSq);
      }
    } else if (e.key === 'Escape') {
      deselect();
    }
  });

  /* ------------------------------ controls ------------------------------ */
  function updateUndoButtons() {
    const dis = gameOver || botThinking || mode !== 'local' || game.hist.length === 0;
    $('btnUndo').disabled = dis;
    $('btnUndoM').disabled = dis;
  }

  function doUndo() {
    if (gameOver || botThinking || mode !== 'local' || game.hist.length === 0) return;
    cancelAI();
    closeModal('promoModal');
    pendingPromo = null;
    game.undo();
    lastMove = game.hist.length
      ? { from: game.hist[game.hist.length - 1].m.from, to: game.hist[game.hist.length - 1].m.to }
      : null;
    deselect();
    renderAll();
    toast('Rewinding reality…', 'good');
  }
  $('btnUndo').addEventListener('click', doUndo);
  $('btnUndoM').addEventListener('click', doUndo);

  function doFlip() {
    orientation = orientation === 'w' ? 'b' : 'w';
    renderBoard();
    renderPlayerCards();
    toast('Board flipped. Perspective is a construct.');
  }
  $('btnFlip').addEventListener('click', doFlip);
  $('btnFlipM').addEventListener('click', doFlip);

  function armResign(btn) {
    const label = btn.querySelector('.btn-label');
    if (btn.dataset.armed) {
      clearTimeout(resignArmTimer);
      delete btn.dataset.armed;
      btn.classList.remove('armed');
      if (label) label.textContent = 'Resign';
      btn.setAttribute('aria-label', 'Resign');
      const color = mode === 'local' ? game.turn : playerColor;
      if (mode === 'online') onlinePublish({ type: 'resign' });
      const res = game.resign(color);
      toast((color === 'w' ? 'White' : 'Black') + ' rage-quits', 'pink');
      endGame(res);
      return;
    }
    btn.dataset.armed = '1';
    btn.classList.add('armed');
    if (label) label.textContent = 'Sure?';
    btn.setAttribute('aria-label', 'Confirm resign');
    resignArmTimer = setTimeout(() => {
      delete btn.dataset.armed;
      btn.classList.remove('armed');
      if (label) label.textContent = 'Resign';
      btn.setAttribute('aria-label', 'Resign');
    }, 2500);
  }
  $('btnResign').addEventListener('click', (e) => armResign(e.currentTarget));
  $('btnResignM').addEventListener('click', (e) => armResign(e.currentTarget));

  $('btnMovesM').addEventListener('click', () => {
    const drawer = $('moveDrawer');
    const open = drawer.hidden;
    drawer.hidden = !open;
    $('btnMovesM').setAttribute('aria-expanded', String(open));
  });

  /* ------------------------------ AI ------------------------------ */
  function updateChip(text) { $('chipText').textContent = text; }

  function cancelAI() {
    if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
    botThinking = false;
    $('thinkingChip').hidden = true;
  }

  function scheduleAI() {
    cancelAI();
    botThinking = true;
    updateUndoButtons();
    updateChip(BOTS[botChoice.bot].name + ' is thinking…');
    $('thinkingChip').hidden = false;
    const turnStart = performance.now();

    aiTimer = setTimeout(() => {
      let mv = null;
      try { mv = AI.pickMove(game, BOTS[botChoice.bot].profile); } catch { mv = null; }
      if (!mv) {
        const legal = game.legalMoves();
        mv = legal.length ? legal[Math.floor(Math.random() * legal.length)] : null;
      }
      aiTimer = null;
      if (!mv) { botThinking = false; $('thinkingChip').hidden = true; return; }

      const remaining = Math.max(0, 1000 - (performance.now() - turnStart));
      aiTimer = setTimeout(() => {
        aiTimer = null;
        botThinking = false;
        $('thinkingChip').hidden = true;
        const opts = legalCache.filter(m => m.from === mv.from && m.to === mv.to);
        const use = opts.length ? (opts.find(o => o.promo === 'q') || opts[0]) : mv;
        commitMove(use);
      }, remaining);
    }, 30);
  }

  /* ------------------------------ sound & picture moments ------------------------------ */
  let memeImageOk = true;
  let memeSoundOk = true;

  (() => {
    const probe = new Image();
    probe.onload = () => { memeImageOk = true; };
    probe.onerror = () => { memeImageOk = false; };
    probe.src = CONFIG.brilliantPicture;
    memeOverlay.addEventListener('error', () => { memeImageOk = false; });
  })();

  function setVolume(a) {
    a.volume = Math.max(0, Math.min(1, settings.volume / 100));
  }

  function playFile(file, onEnded) {
    try {
      const a = new Audio(file);
      setVolume(a);
      if (onEnded) a.addEventListener('ended', onEnded, { once: true });
      a.addEventListener('error', () => { if (onEnded) onEnded(); }, { once: true });
      const p = a.play();
      if (p && p.catch) p.catch(() => { if (onEnded) onEnded(); });
      return a;
    } catch {
      if (onEnded) onEnded();
      return null;
    }
  }

  function showPicture(src) {
    if (!memeImageOk) return;
    // ~20% of the visible screen area, fresh random position, safe margins
    const vw = window.innerWidth, vh = window.innerHeight;
    const w = Math.min(Math.sqrt(0.2 * vw * vh), vw * 0.8, vh * 0.8);
    const m = Math.max(16, Math.min(vw, vh) * 0.05);
    const x = m + Math.random() * Math.max(0, vw - w - 2 * m);
    const y = m + Math.random() * Math.max(0, vh - w - 2 * m);
    memeOverlay.style.width = Math.round(w) + 'px';
    memeOverlay.style.left = Math.round(x) + 'px';
    memeOverlay.style.top = Math.round(y) + 'px';
    memeOverlay.src = src;
    memeOverlay.classList.remove('show');
    void memeOverlay.offsetWidth;
    memeOverlay.classList.add('show');
  }

  function hidePicture() {
    memeOverlay.classList.remove('show');
  }

  function playSequence(files) {
    if (!files.length) return;
    const [first, ...rest] = files;
    playFile(first, () => playSequence(rest));
  }

  function showBrilliant() {
    showPicture(CONFIG.brilliantPicture);
    let advanced = false;
    const afterScream = () => {
      if (advanced) return;
      advanced = true;
      hidePicture();
      playFile(CONFIG.afterBrilliantSound);
    };
    playFile(CONFIG.brilliantSound, afterScream);
    setTimeout(afterScream, 6000); // safety: never stall the sequence
  }

  function showBlunder() {
    showPicture(CONFIG.blunderPicture);
    let hidden = false;
    const done = () => { if (!hidden) { hidden = true; hidePicture(); } };
    const sound = Math.random() < CONFIG.fkuhChance ? CONFIG.fkuhSound : CONFIG.blunderSound;
    playFile(sound, done);
    setTimeout(done, 5000);
  }

  /* ------------------------------ profile, friends, online ------------------------------ */
  const AVATARS = [
    { g: '♚', c1: '#81B64C', c2: '#5a8a34' },
    { g: '♛', c1: '#C65B52', c2: '#a34a42' },
    { g: '♞', c1: '#4FA9D8', c2: '#3a86ab' },
    { g: '♜', c1: '#E0B34C', c2: '#b98d33' },
    { g: '♝', c1: '#9B6BD4', c2: '#7a4fa8' },
    { g: '♟', c1: '#E07A4C', c2: '#b85f39' },
    { g: '♚', c1: '#4CBF9C', c2: '#379a7b' },
    { g: '♛', c1: '#D4558B', c2: '#a83f6b' }
  ];

  let profile = loadProfile();
  function loadProfile() {
    let p = null;
    try {
      const raw = localStorage.getItem('larpchess-profile');
      if (raw) p = JSON.parse(raw);
    } catch { /* fresh */ }
    if (!p) {
      // first launch → a device-local account is created automatically
      p = {
        pid: Math.random().toString(36).slice(2, 10),
        name: 'Player-' + Math.random().toString(36).slice(2, 6).toUpperCase(),
        avatar: Math.floor(Math.random() * 8),
        customAvatar: null,
        elo: 100, wins: 0, losses: 0, draws: 0
      };
    } else {
      // migration: starting ELO is now 100 — apply to never-played accounts
      if ((p.wins || 0) + (p.losses || 0) + (p.draws || 0) === 0) p.elo = 100;
      if (p.customAvatar === undefined) p.customAvatar = null;
    }
    try { localStorage.setItem('larpchess-profile', JSON.stringify(p)); } catch { /* fine */ }
    return p;
  }
  function saveProfile() {
    try { localStorage.setItem('larpchess-profile', JSON.stringify(profile)); } catch { /* fine */ }
  }
  function avatarHTML(idx, extra) {
    if (profile && profile.customAvatar && idx === 'custom') {
      return `<span class="av ${extra || ''}"><img class="av-img" src="${profile.customAvatar}" alt="" draggable="false"></span>`;
    }
    const a = AVATARS[idx % AVATARS.length];
    return `<span class="av ${extra || ''}" style="--a1:${a.c1};--a2:${a.c2}">${a.g}</span>`;
  }
  function currentAvatarKey() {
    return profile.customAvatar ? 'custom' : profile.avatar;
  }
  function renderProfileUI() {
    const key = currentAvatarKey();
    $('sideAvatar').outerHTML = avatarHTML(key, '').replace('class="av ', 'id="sideAvatar" class="av ');
    $('sideName').textContent = profile.name;
    $('sideElo').textContent = profile.elo + ' ELO';
    $('onlineName').textContent = profile.name;
    $('onlineElo').textContent = profile.elo + ' ELO';
    $('onlineAvatar').outerHTML = avatarHTML(key, '').replace('class="av ', 'id="onlineAvatar" class="av ');
    $('pElo').textContent = profile.elo;
    $('pWins').textContent = profile.wins;
    $('pLosses').textContent = profile.losses;
    $('pDraws').textContent = profile.draws;
    $('nameInput').value = profile.name;
    const grid = $('avatarGrid');
    grid.innerHTML = AVATARS.map((a, i) =>
      avatarHTML(i, !profile.customAvatar && i === profile.avatar ? 'sel' : '')).join('');
    // the upload tile: pick any image from this PC
    const up = document.createElement('span');
    up.className = 'av av-upload' + (profile.customAvatar ? ' sel' : '');
    up.title = 'Use my own picture';
    up.innerHTML = '<svg class="ic"><use href="#i-upload"/></svg>';
    grid.appendChild(up);
    grid.querySelectorAll('.av').forEach((n, i) => {
      if (n === up) return;
      n.addEventListener('click', () => {
        profile.avatar = i;
        profile.customAvatar = null;
        saveProfile();
        renderProfileUI();
      });
    });
    up.addEventListener('click', () => $('avatarFile').click());
  }

  function readImageFile(file, cb) {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const S = 128;
        const c = document.createElement('canvas');
        c.width = S; c.height = S;
        const ctx = c.getContext('2d');
        const side = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S);
        cb(c.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => toast('Could not read that image.', 'pink');
      img.src = reader.result;
    };
    reader.onerror = () => toast('Could not read that file.', 'pink');
    reader.readAsDataURL(file);
  }

  $('avatarFile').addEventListener('change', () => {
    const f = $('avatarFile').files && $('avatarFile').files[0];
    if (!f) return;
    if (!f.type.startsWith('image/')) { toast('That is not an image file.', 'pink'); return; }
    readImageFile(f, (dataUrl) => {
      profile.customAvatar = dataUrl;
      saveProfile();
      renderProfileUI();
      toast('Avatar updated.', 'good');
    });
    $('avatarFile').value = '';
  });
  $('btnProfile').addEventListener('click', () => { renderProfileUI(); openModal('profileModal'); });
  $('btnProfileSave').addEventListener('click', () => {
    const v = $('nameInput').value.trim();
    if (v) profile.name = v.slice(0, 16);
    saveProfile();
    renderProfileUI();
    closeModal('profileModal');
    toast('Profile saved.', 'good');
  });
  $('nameInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('btnProfileSave').click();
  });

  /* friends (device-local list — real matchmaking later) */
  let friends = [];
  try { friends = JSON.parse(localStorage.getItem('larpchess-friends') || '[]'); } catch { friends = []; }
  function saveFriends() {
    try { localStorage.setItem('larpchess-friends', JSON.stringify(friends)); } catch { /* fine */ }
  }
  function renderFriends() {
    const list = $('friendList');
    list.innerHTML = '';
    $('friendEmpty').hidden = friends.length > 0;
    friends.forEach((f, i) => {
      const li = document.createElement('li');
      li.innerHTML = `${avatarHTML(f.avatar)}<span class="f-name">${f.name}</span>` +
        `<button class="f-x" data-i="${i}" aria-label="Remove ${f.name}">✕</button>`;
      list.appendChild(li);
    });
    list.querySelectorAll('.f-x').forEach(btn => btn.addEventListener('click', () => {
      friends.splice(+btn.dataset.i, 1);
      saveFriends();
      renderFriends();
    }));
  }
  $('btnAddFriend').addEventListener('click', () => {
    const v = $('friendName').value.trim().slice(0, 16);
    if (!v) return;
    if (friends.some(f => f.name.toLowerCase() === v.toLowerCase())) {
      toast('Already on your list.', 'pink');
      return;
    }
    friends.push({ name: v, avatar: Math.floor(Math.random() * 8) });
    $('friendName').value = '';
    saveFriends();
    renderFriends();
    toast(`${v} added.`, 'good');
  });
  $('friendName').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('btnAddFriend').click();
  });

  /* online play over a public MQTT broker — real opponents, no server of ours */
  const ONLINE = {
    client: null, status: 'idle', tc: 600,
    partner: null, myColor: null, gameTopic: null, startMsg: null,
    lastRemote: 0, hbTimer: null, watchdog: null, startTimer: null, seekTimer: null, waitingReady: false
  };
  const BROKERS = ['wss://broker.emqx.io:8084/mqtt'];   // single meeting point — fallbacks would split the players
  const CONNECT_ATTEMPTS = 3;
  const PROTOCOL = 2;   // bump when the wire format changes; mismatched versions never match

  function onlineSetStatus(txt, dots) {
    const el = document.getElementById('onlineStatus');
    if (el) { el.textContent = txt; el.classList.toggle('dots', !!dots); }
  }

  function onlineConnect(tries, cb) {
    if (tries >= CONNECT_ATTEMPTS) { cb(false); return; }
    onlineSetStatus(tries === 0 ? 'Connecting to the arena…' : 'Reconnecting…', true);
    let settled = false;
    const client = mqtt.connect(BROKERS[0], {
      clientId: 'larpchess-' + profile.pid + '-' + Math.random().toString(36).slice(2, 6),
      clean: true, connectTimeout: 8000, reconnectPeriod: 0, keepalive: 30
    });
    client.on('connect', () => {
      if (settled) return;
      settled = true;
      ONLINE.client = client;
      cb(true);
    });
    client.on('error', () => {
      if (settled) return;
      settled = true;
      try { client.end(true); } catch (e) { /* fine */ }
      setTimeout(() => onlineConnect(tries + 1, cb), 1500);
    });
  }

  function onlineLeave() {
    if (ONLINE.hbTimer) { clearInterval(ONLINE.hbTimer); ONLINE.hbTimer = null; }
    if (ONLINE.watchdog) { clearInterval(ONLINE.watchdog); ONLINE.watchdog = null; }
    if (ONLINE.startTimer) { clearTimeout(ONLINE.startTimer); ONLINE.startTimer = null; }
    if (ONLINE.seekTimer) { clearInterval(ONLINE.seekTimer); ONLINE.seekTimer = null; }
    if (ONLINE.client) { try { ONLINE.client.end(true); } catch (e) { /* fine */ } ONLINE.client = null; }
    ONLINE.status = 'idle';
    ONLINE.partner = null;
    ONLINE.gameTopic = null;
    ONLINE.startMsg = null;
    ONLINE.waitingReady = false;
  }

  function onlinePublish(obj) {
    if (ONLINE.client && ONLINE.gameTopic) ONLINE.client.publish(ONLINE.gameTopic, JSON.stringify(obj));
  }

  function startHeartbeat() {
    ONLINE.lastRemote = Date.now();
    if (ONLINE.hbTimer) clearInterval(ONLINE.hbTimer);
    ONLINE.hbTimer = setInterval(() => onlinePublish({ type: 'ping' }), 4000);
    if (ONLINE.watchdog) clearInterval(ONLINE.watchdog);
    ONLINE.watchdog = setInterval(() => {
      if (gameOver || mode !== 'online') return;
      if (Date.now() - ONLINE.lastRemote > 15000) {
        onlinePublish({ type: 'left' });
        endGame({ outcome: playerColor === 'w' ? '1-0' : '0-1', reason: 'abandonment' });
      }
    }, 2000);
  }

  function applyOnlineElo(score, oppElo) {
    const expected = 1 / (1 + Math.pow(10, (oppElo - profile.elo) / 400));
    const delta = Math.round(32 * (score - expected));
    profile.elo = Math.max(0, profile.elo + delta);
    if (score === 1) profile.wins++;
    else if (score === 0) profile.losses++;
    else profile.draws++;
    saveProfile();
    renderProfileUI();
    toast(`ELO ${delta >= 0 ? '+' : ''}${delta} → ${profile.elo}`, delta >= 0 ? 'good' : 'pink');
  }

  function onlineFind() {
    if (ONLINE.status === 'seeking' || ONLINE.status === 'starting' || ONLINE.status === 'in-game') return;
    onlineConnect(0, (ok) => {
      if (!ok) {
        onlineSetStatus('Could not reach the arena. Check your internet and try again.', false);
        return;
      }
      ONLINE.status = 'seeking';
      $('btnFind').disabled = true;
      $('btnCancelSearch').hidden = false;
      onlineSetStatus('Checking the roster…', true);
      const seekTopic = 'larpchess2/seek';
      const seen = new Map();
      const myMsg = { pid: profile.pid, name: profile.name, elo: profile.elo, tc: ONLINE.tc, ts: Date.now(), v: PROTOCOL };
      // ban list first — banned players see the message instead of the lobby
      ONLINE.client.subscribe(BANS_TOPIC, () => ONLINE.client.publish('larpchess2/ping', 'x'));
      ONLINE.client.on('message', function onBans(topic, payload) {
        if (topic === BANS_TOPIC) {
          try {
            const arr = JSON.parse(payload.toString());
            ONLINE.bans = Array.isArray(arr) ? arr : [];
          } catch (e) { ONLINE.bans = []; }
        }
      });
      setTimeout(() => {
        const banned = (ONLINE.bans || []).some(b => b && (b.name === profile.name || b.pid === profile.pid));
        if (banned) {
          onlineLeave();
          $('btnFind').disabled = false;
          $('btnCancelSearch').hidden = true;
          onlineSetStatus('You have been banned from online play.', false);
          return;
        }
        onlineSetStatus('Searching for an opponent', true);
        ONLINE.client.subscribe(seekTopic, () => ONLINE.client.publish(seekTopic, JSON.stringify(myMsg), { retain: true }));
        ONLINE.client.subscribe('larpchess2/start');
      // keep re-announcing while seeking so late subscribers can pair with us
      ONLINE.seekTimer = setInterval(() => {
        if (ONLINE.status === 'seeking') {
          myMsg.ts = Date.now();
          ONLINE.client.publish(seekTopic, JSON.stringify(myMsg), { retain: true });
        }
      }, 3000);
      ONLINE.client.on('message', ONLINE.seekHandler = function onSeek(topic, payload) {
        window.LARP.onlog = (window.LARP.onlog || []).concat('recv ' + topic);
        let msg = null;
        try { msg = JSON.parse(payload.toString()); } catch (e) { return; }
        if (!msg || !msg.pid || msg.pid === profile.pid) return;
        if (topic === seekTopic) {
          if (msg.v !== PROTOCOL) return;              // old/broken client — never match it
          // a live seeker re-announces every 3s — anything older is a ghost
          if (Date.now() - msg.ts > 6000) return;
          seen.set(msg.pid, msg);
          for (const [k, v] of seen) if (Date.now() - v.ts > 30000) seen.delete(k);
          if (ONLINE.status !== 'seeking') return;
          let best = null;
          for (const v of seen.values()) if (!best || v.pid < best.pid) best = v;
          if (best && profile.pid < best.pid) {
            const gameId = [profile.pid, best.pid].sort().join('-');
            const colors = {};
            colors[profile.pid] = Math.random() < .5 ? 'w' : 'b';
            colors[best.pid] = colors[profile.pid] === 'w' ? 'b' : 'w';
            ONLINE.status = 'starting';
            onlineSetStatus(`Opponent found: ${best.name} (${best.elo} ELO)`, false);
            const startMsg = {
              type: 'start', gameId, tc: ONLINE.tc,
              players: [
                { pid: profile.pid, name: profile.name, elo: profile.elo, color: colors[profile.pid] },
                { pid: best.pid, name: best.name, elo: best.elo, color: colors[best.pid] }
              ]
            };
            ONLINE.client.publish('larpchess2/start', JSON.stringify(startMsg));
            ONLINE.startTimer = setTimeout(() => {
              try { ONLINE.client.publish('larpchess2/start', JSON.stringify(startMsg)); } catch (e) { /* fine */ }
            }, 500);
            onlineJoinGame(startMsg);
          }
        } else if (topic === 'larpchess2/start') {
          if (ONLINE.status !== 'seeking') return;
          const me = msg.players && msg.players.find(p => p.pid === profile.pid);
          if (!me) return;
          const other = msg.players.find(p => p.pid !== profile.pid);
          if (!other || profile.pid < other.pid) return;   // the creator runs this start
          ONLINE.status = 'starting';
          onlineSetStatus(`Opponent found: ${other.name} (${other.elo} ELO)`, false);
          onlineJoinGame(msg);
        }
      });
      }, 600);
    });
  }

  function onlineJoinGame(startMsg) {
    ONLINE.gameTopic = 'larpchess2/g/' + startMsg.gameId;
    const me = startMsg.players.find(p => p.pid === profile.pid);
    const other = startMsg.players.find(p => p.pid !== profile.pid);
    ONLINE.partner = other;
    ONLINE.myColor = me.color;
    ONLINE.tc = startMsg.tc;
    ONLINE.startMsg = startMsg;
    ONLINE.waitingReady = true;
    if (ONLINE.seekTimer) { clearInterval(ONLINE.seekTimer); ONLINE.seekTimer = null; }
    try {
      // clear our retained seek so future seekers don't chase a stale match
      ONLINE.client.publish('larpchess2/seek', '', { retain: true });
      ONLINE.client.subscribe(ONLINE.gameTopic, () => {
        ONLINE.client.publish(ONLINE.gameTopic, JSON.stringify({ type: 'ready', pid: profile.pid }));
      });
      ONLINE.client.unsubscribe('larpchess2/seek');
      ONLINE.client.unsubscribe('larpchess2/start');
      if (ONLINE.seekHandler) ONLINE.client.removeListener('message', ONLINE.seekHandler);
    } catch (e) { /* fine */ }
    ONLINE.client.on('message', onGameMessage);
  }

  function onGameMessage(topic, payload) {
    let msg = null;
    try { msg = JSON.parse(payload.toString()); } catch (e) { return; }
    if (!msg || msg.type === undefined) return;
    if (msg.type === 'ping') { ONLINE.lastRemote = Date.now(); return; }
    if (msg.type === 'begin') { ONLINE.lastRemote = Date.now(); return; }
    if (msg.type === 'ready') {
      if (ONLINE.waitingReady) {
        ONLINE.waitingReady = false;
        ONLINE.lastRemote = Date.now();
        startGame('online', { myColor: ONLINE.myColor, tc: ONLINE.tc });
        onlinePublish({ type: 'begin' });
      }
      return;
    }
    if (msg.type === 'move') {
      ONLINE.lastRemote = Date.now();
      const opt = legalCache.find(m => m.from === msg.mv.from && m.to === msg.mv.to && (m.promo || null) === (msg.mv.promo || null));
      if (opt) commitRemoteMove(opt);
      return;
    }
    if (msg.type === 'resign') {
      ONLINE.lastRemote = Date.now();
      endGame({ outcome: playerColor === 'w' ? '1-0' : '0-1', reason: 'resignation' });
      return;
    }
    if (msg.type === 'flag') {
      ONLINE.lastRemote = Date.now();
      endGame({ outcome: playerColor === 'w' ? '1-0' : '0-1', reason: 'timeout' });
      return;
    }
    if (msg.type === 'left') {
      ONLINE.lastRemote = Date.now();
      endGame({ outcome: playerColor === 'w' ? '1-0' : '0-1', reason: 'abandonment' });
      return;
    }
  }

  function onlineCancel() {
    if (ONLINE.client && ONLINE.status === 'seeking') {
      try { ONLINE.client.publish('larpchess2/seek', '', { retain: true }); } catch (e) { /* fine */ }
    }
    onlineLeave();
    $('btnFind').disabled = false;
    $('btnCancelSearch').hidden = true;
    onlineSetStatus('Ready when you are.', false);
  }

  function showStrong() {
    showPicture(CONFIG.strongPicture);
    let hidden = false;
    const done = () => { if (!hidden) { hidden = true; hidePicture(); } };
    playFile(CONFIG.strongSound, done);
    setTimeout(done, 5000);
  }

  /* ------------------------------ brilliant / blunder detection ------------------------------ */
  function classifyPlayerMove(fenBefore, mv) {
    try {
      const E = window.LARP.engine;
      const g = E.load(fenBefore);
      const mover = mv.piece[0];
      const VAL = { p: 100, n: 300, b: 310, r: 500, q: 900 };
      const mat = (gg) => {
        let s = 0;
        for (let i = 0; i < 64; i++) {
          const p = gg.board[i];
          if (!p) continue;
          s += (p[0] === mover ? 1 : -1) * (VAL[p[1]] || 0);
        }
        return s;
      };
      const legal = g.legalMoves();
      const played = legal.find(m => m.from === mv.from && m.to === mv.to && (m.promo || null) === (mv.promo || null));
      if (!played) return null;
      const matBefore = mat(g);

      // quality: engine score of the played move vs the best alternative (depth 2)
      const scoreOf = (m) => {
        const s = g._apply(m);
        const sc = -E.AI.bestScore(g, 2);   // opponent to move; negate to mover's view
        g._revert(m, s);
        return sc;
      };
      let Sbest = -Infinity;
      let Splayed = null;
      for (const m of legal) {
        if (m === played) {
          Splayed = scoreOf(m);
        } else {
          const sc = scoreOf(m);
          if (sc > Sbest) Sbest = sc;
        }
      }
      if (Splayed === null) return null;

      // immediate material given up by the move (opponent's best capture)
      const s = g._apply(played);
      const givesCheck = g.inCheck(g.turn);
      let sacrifice = 0;
      let matWorst;
      const oppMoves = g.legalMoves();
      if (!oppMoves.length) {
        // mate delivered → everything; stalemate → nothing
        matWorst = g.inCheck(g.turn) ? 9999 : 0;
      } else {
        const oppCaps = oppMoves.filter(m => m.capture || m.promo);
        if (oppCaps.length) {
          let matLow = Infinity;
          for (const om of oppCaps) {
            const s2 = g._apply(om);
            const m = mat(g);
            g._revert(om, s2);
            if (m < matLow) matLow = m;
          }
          sacrifice = matBefore - matLow;
        }
        // worst case for the mover after the best defense, counting
        // recaptures, checks and even mates in the reply — this scan runs
        // for every defensive try, also when the opponent has no captures
        // (quiet follow-up wins like forks must count!)
        matWorst = Infinity;
        for (const om of oppMoves) {
            const s2 = g._apply(om);
            let bestReply = -Infinity;
            const replies = g.legalMoves();
            if (!replies.length) {
              bestReply = g.inCheck(g.turn) ? -9999 : 0;   // mover got mated / stalemate
            } else {
              const interesting = replies.filter(m => m.capture || m.promo || givesCheckOf(g, m));
              if (!interesting.length) bestReply = mat(g);
              else {
                for (const rm of interesting) {
                  const s3 = g._apply(rm);
                  let m2 = mat(g);
                  const oppNow = g.legalMoves();
                  if (!oppNow.length) m2 = g.inCheck(g.turn) ? 9999 : 0;   // mover mates / stalemate
                  g._revert(rm, s3);
                  if (m2 > bestReply) bestReply = m2;
                }
              }
            }
            g._revert(om, s2);
            if (bestReply < matWorst) matWorst = bestReply;
          }
        }
      g._revert(played, s);

      if (sacrifice >= 300 && Splayed >= -80 && Sbest - Splayed <= 30) {
        window.LARP.fxDbg = { kind: 'brilliant', sacrifice, Sbest, Splayed };
        return 'brilliant';
      }
      if (Sbest - Splayed >= 260 && sacrifice >= 200) {
        window.LARP.fxDbg = { kind: 'blunder', sacrifice, Sbest, Splayed };
        return 'blunder';
      }
      // strong tactic: your best move wins 3+ pawns of material against
      // any defense, and it wasn't already crushing before the move
      const gain = matWorst - matBefore;
      window.LARP.fxDbg = { sacrifice, Sbest, Splayed, gain, givesCheck };
      if (gain >= 300 && Sbest - Splayed <= 60 && Splayed >= 150) return 'strong';
      return null;
    } catch (e) {
      window.LARP.fxErr = String((e && e.message) || e);
      return null;
    }
  }

  function givesCheckOf(g, m) {
    const s = g._apply(m);
    const chk = g.inCheck(g.turn);
    g._revert(m, s);
    return chk;
  }

  /* expose for testing */
  window.LARP.fx = { classifyPlayerMove };

  /* ------------------------------ fullscreen edits ------------------------------ */
  function yourColor() {
    return mode === 'computer' ? playerColor : orientation;
  }

  let lastResultText = '';
  function playFullscreen(srcList, start, showText, text) {
    let settled = false;
    let tries = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      document.body.classList.remove('edit-playing');
      editOverlay.hidden = true;
      editOverlay.classList.remove('visible');
      try { editVideo.pause(); } catch { /* fine */ }
      showFinishBar(lastResultText);
    };
    editVideo.onended = finish;
    const tryNext = () => {
      if (settled) return;
      if (tries >= srcList.length) { finish(); return; }
      editVideo.src = srcList[(start + tries) % srcList.length];
      tries++;
      editVideo.load();
      // start playback only when the video can play without stuttering
      const startWhenReady = () => {
        if (settled) return;
        const p = editVideo.play();
        if (p && p.catch) p.catch(() => {
          if (settled) return;
          editVideo.muted = true;          // browser said no — retry muted once
          const r2 = editVideo.play();
          if (r2 && r2.catch) r2.catch(() => tryNext());
        });
      };
      let started = false;
      editVideo.addEventListener('canplay', () => {
        if (started) return;
        started = true;
        startWhenReady();
      }, { once: true });
      setTimeout(() => { if (!started && !settled) { started = true; startWhenReady(); } }, 1200);
    };
    editVideo.onerror = () => { if (!settled) tryNext(); };

    $('editText').textContent = text;
    $('editText').hidden = !showText;
    editOverlay.hidden = false;
    document.body.classList.add('edit-playing');   // pause ambient animations
    requestAnimationFrame(() => requestAnimationFrame(() => editOverlay.classList.add('visible')));
    tryNext();
    setTimeout(() => {
      if (!settled && editVideo.paused) finish();
    }, 2500);
  }

  function playCheckmateEdit(resultText, youWin) {
    lastResultText = resultText;
    const pool = youWin ? CONFIG.edits : [CONFIG.loseVideo];
    const start = Math.floor(Math.random() * pool.length);
    playFullscreen(pool, start, youWin, youWin ? 'CHECKMATE!' : 'matematemate');
  }

  function playStalemateEdit(resultText) {
    lastResultText = resultText;
    playFullscreen([CONFIG.stalemateVideo], 0, false, 'matematemate');
  }

  /* ------------------------------ ban enforcement ------------------------------ */
  const BANS_TOPIC = 'larpchess2/bans';
  function isBanned() {
    return (ONLINE.bans || []).some(b => b && (b.name === profile.name || b.pid === profile.pid));
  }
  function checkBan() {
    if (isBanned()) {
      window.LARP.onlog = (window.LARP.onlog || []).concat('BANNED - showing wall');
      const ov = $('banOverlay');
      if (ov) ov.hidden = false;
      return true;
    }
    return false;
  }
  function banCheckConnect() {
    if (typeof mqtt === 'undefined') return;
    try {
      const c = mqtt.connect('wss://broker.emqx.io:8084/mqtt', {
        clientId: 'larpchess-banchk-' + profile.pid + '-' + Math.random().toString(36).slice(2, 5),
        connectTimeout: 6000, reconnectPeriod: 0
      });
      c.on('connect', () => {
        window.LARP.onlog = (window.LARP.onlog || []).concat('banchk connected');
        c.subscribe(BANS_TOPIC);
        c.on('message', (t, p) => {
          if (t !== BANS_TOPIC) return;
          try {
            const arr = JSON.parse(p.toString());
            if (Array.isArray(arr)) { ONLINE.bans = arr; checkBan(); }
          } catch (e) { /* fine */ }
        });
      });
      c.on('error', () => { try { c.end(true); } catch (e) { /* fine */ } });
      setTimeout(() => { try { c.end(true); } catch (e) { /* fine */ } }, 30000);
    } catch (e) { /* offline — local play still works */ }
  }
  setInterval(banCheckConnect, 5 * 60 * 1000);

  /* ------------------------------ boot ------------------------------ */
  applySettingsToUI();
  updateBotSummary();
  renderProfileUI();
  renderFriends();
  buildTimePicker($('timePickOnline'), '600');
  $('timePickOnline').addEventListener('timepicked', (e) => { ONLINE.tc = +e.detail; });
  $('btnFind').addEventListener('click', onlineFind);
  $('btnCancelSearch').addEventListener('click', onlineCancel);
  showScreen('screen-home');
  fitLarp();
  banCheckConnect();

  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches && !localStorage.getItem('larpchess-settings')) {
    settings.reduced = true;
    saveSettings();
    applySettingsToUI();
  }
})();
