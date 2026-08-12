// Local persistence shim: this app was originally built against a
// window.storage host API, backed here by localStorage so it can
// run standalone.
if(!window.storage){
  window.storage = {
    get: async function(key, useSession){
      try{
        const store = useSession ? sessionStorage : localStorage;
        const value = store.getItem(key);
        return value === null ? null : { value };
      }catch(e){ return null; }
    },
    set: async function(key, value, useSession){
      try{
        const store = useSession ? sessionStorage : localStorage;
        store.setItem(key, value);
        return { success: true };
      }catch(e){ return null; }
    }
  };
}

(function(){
  const root = document.getElementById('golf-root');
  const screens = {};
  root.querySelectorAll('.screen').forEach(s => screens[s.id] = s);
  function show(id){
    Object.values(screens).forEach(s => s.classList.remove('active'));
    screens[id].classList.add('active');
  }

  // currentGame: { date, courseName, holes:[{strokes,par}], currentHoleStrokes, currentPar, parsTemplate }
  let currentGame = null;

  const GAMES_KEY = 'golf:games';
  const COURSES_KEY = 'golf:courses';

  async function loadGames(){
    try{
      const res = await window.storage.get(GAMES_KEY, false);
      return res ? JSON.parse(res.value) : [];
    }catch(e){ return []; }
  }
  async function saveGames(games){
    const result = await window.storage.set(GAMES_KEY, JSON.stringify(games), false);
    if(!result){ throw new Error('storage.set returned no result for games'); }
  }
  async function loadCourses(){
    try{
      const res = await window.storage.get(COURSES_KEY, false);
      return res ? JSON.parse(res.value) : [];
    }catch(e){ return []; }
  }
  async function saveCourses(courses){
    const result = await window.storage.set(COURSES_KEY, JSON.stringify(courses), false);
    if(!result){ throw new Error('storage.set returned no result for courses'); }
  }
  async function upsertCourse(name, pars){
    if(!name) return;
    const courses = await loadCourses();
    const idx = courses.findIndex(c => c && typeof c.name === 'string' && c.name.toLowerCase() === name.toLowerCase());
    if(idx >= 0){ courses[idx].pars = pars; }
    else { courses.push({ name, pars }); }
    await saveCourses(courses);
  }

  function totalOf(holes){ return holes.reduce((a,h)=>a+(typeof h === 'object' ? h.strokes : h),0); }
  function totalParOf(holes){ return holes.reduce((a,h)=>a+(typeof h === 'object' && h.par ? h.par : 0),0); }
  function vsParLabel(strokes, par){
    const diff = strokes - par;
    if(diff === 0) return 'E';
    return diff > 0 ? '+' + diff : String(diff);
  }
  function scoreLabel(strokes, par){
    const diff = strokes - par;
    if(diff <= -2) return { key:'eagle', text:'EAGLE' };
    if(diff === -1) return { key:'birdie', text:'BIRDIE' };
    if(diff === 0) return { key:'par', text:'PAR' };
    if(diff === 1) return { key:'bogey', text:'BOGEY' };
    if(diff === 2) return { key:'double', text:'DBL BOGEY' };
    return { key:'double', text:'+' + diff };
  }

  // Simplified handicap estimate: not an official USGA handicap (no course rating/slope data),
  // but follows the same shape — average of the best differentials from recent rounds, x0.96.
  function computeHandicap(games){
    const diffs = games
      .filter(g => g.holes && g.holes.length >= 9 && g.totalPar)
      .slice(0, 20)
      .map(g => (g.total - g.totalPar) * (18 / g.holes.length));
    if(diffs.length === 0) return null;
    const sorted = diffs.slice().sort((a,b)=>a-b);
    const takeCount = Math.max(1, Math.min(8, Math.round(diffs.length * 0.4)));
    const best = sorted.slice(0, takeCount);
    const avg = best.reduce((a,b)=>a+b,0) / best.length;
    return Math.round(avg * 0.96 * 10) / 10;
  }
  function fmtHandicap(h){ return h > 0 ? '+' + h.toFixed(1) : h.toFixed(1); }

  async function renderHomeHandicap(){
    const games = await loadGames();
    const h = computeHandicap(games);
    const chip = document.getElementById('handicap-chip');
    if(h === null){ chip.style.display = 'none'; return; }
    chip.style.display = 'inline-block';
    document.getElementById('handicap-value').textContent = fmtHandicap(h);
  }

  /* ---------- Setup screen ---------- */
  async function openSetup(){
    document.getElementById('course-name-input').value = '';
    const courses = await loadCourses();
    const label = document.getElementById('saved-courses-label');
    const list = document.getElementById('course-chip-list');
    list.innerHTML = '';
    if(courses.length === 0){
      label.style.display = 'none';
    } else {
      label.style.display = 'block';
      courses.forEach(c => {
        const chip = document.createElement('div');
        chip.className = 'course-chip';
        chip.innerHTML = '<div><div class="cname">' + c.name + '</div>' +
          '<div class="cpar">' + c.pars.length + ' holes · Par ' + c.pars.reduce((a,b)=>a+b,0) + '</div></div><div>›</div>';
        chip.addEventListener('click', () => {
          document.getElementById('course-name-input').value = c.name;
          list.dataset.selectedTemplate = JSON.stringify(c.pars);
        });
        list.appendChild(chip);
      });
    }
    delete list.dataset.selectedTemplate;
    show('screen-setup');
  }

  document.getElementById('btn-new-game').addEventListener('click', openSetup);
  document.getElementById('setup-back').addEventListener('click', () => show('screen-home'));

  document.getElementById('btn-start-round').addEventListener('click', () => {
    const nameInput = document.getElementById('course-name-input').value.trim();
    const list = document.getElementById('course-chip-list');
    let parsTemplate = null;
    if(list.dataset.selectedTemplate){
      try{ parsTemplate = JSON.parse(list.dataset.selectedTemplate); }catch(e){ parsTemplate = null; }
    }
    currentGame = {
      date: new Date().toISOString(),
      courseName: nameInput || 'Unnamed Round',
      holes: [],
      currentHoleStrokes: 0,
      currentPar: (parsTemplate && parsTemplate[0]) || 4,
      parsTemplate: parsTemplate
    };
    renderGame();
    show('screen-game');
  });

  /* ---------- Ticker ---------- */
  function renderTicker(){
    const ticker = document.getElementById('ticker');
    ticker.innerHTML = '';
    const doneCount = currentGame.holes.length;
    const neededForCurrent = doneCount + 1;
    const holesToShow = Math.max(18, Math.ceil(neededForCurrent / 9) * 9);
    for(let i=0; i<holesToShow; i++){
      const peg = document.createElement('div');
      peg.className = 'peg';
      const n = document.createElement('div'); n.className='n'; n.textContent = i+1;
      const s = document.createElement('div'); s.className='s';
      if(i < doneCount){
        const h = currentGame.holes[i];
        const label = scoreLabel(h.strokes, h.par);
        peg.classList.add('done', label.key, 'editable');
        s.textContent = h.strokes;
        peg.addEventListener('click', () => openParEditor('live', i));
      } else if(i === doneCount){
        peg.classList.add('current');
        s.textContent = currentGame.currentHoleStrokes;
      } else {
        s.textContent = '–';
      }
      peg.appendChild(n); peg.appendChild(s);
      ticker.appendChild(peg);
    }
  }

  /* ---------- Game screen ---------- */
  function renderGame(){
    document.getElementById('hole-label').textContent = 'Hole ' + (currentGame.holes.length + 1);
    document.getElementById('course-tag').textContent = currentGame.courseName;
    document.getElementById('stroke-number').textContent = currentGame.currentHoleStrokes;
    document.getElementById('total-chip').textContent = 'Total ' + (totalOf(currentGame.holes) + currentGame.currentHoleStrokes);
    document.querySelectorAll('.par-pill').forEach(btn => {
      btn.classList.toggle('selected', Number(btn.dataset.par) === currentGame.currentPar);
    });
    document.getElementById('btn-undo').disabled = (currentGame.currentHoleStrokes === 0 && currentGame.holes.length === 0);
    renderTicker();
  }

  document.getElementById('par-select').addEventListener('click', (e) => {
    const btn = e.target.closest('.par-pill');
    if(!btn) return;
    currentGame.currentPar = Number(btn.dataset.par);
    renderGame();
  });

  document.getElementById('btn-stroke').addEventListener('click', () => {
    currentGame.currentHoleStrokes += 1;
    renderGame();
  });

  document.getElementById('btn-hole').addEventListener('click', () => {
    if(currentGame.currentHoleStrokes === 0){ currentGame.currentHoleStrokes = 1; }
    currentGame.holes.push({ strokes: currentGame.currentHoleStrokes, par: currentGame.currentPar });
    currentGame.currentHoleStrokes = 0;
    if(currentGame.holes.length >= 18){
      endGame();
      return;
    }
    const nextIdx = currentGame.holes.length;
    currentGame.currentPar = (currentGame.parsTemplate && currentGame.parsTemplate[nextIdx]) || 4;
    renderGame();
  });

  document.getElementById('btn-undo').addEventListener('click', () => {
    if(currentGame.currentHoleStrokes > 0){
      currentGame.currentHoleStrokes -= 1;
    } else if(currentGame.holes.length > 0){
      const last = currentGame.holes.pop();
      currentGame.currentHoleStrokes = last.strokes;
      currentGame.currentPar = last.par;
    }
    renderGame();
  });

  async function endGame(){
    const holes = currentGame.holes.slice();
    if(currentGame.currentHoleStrokes > 0){
      holes.push({ strokes: currentGame.currentHoleStrokes, par: currentGame.currentPar });
    }
    if(holes.length === 0) { currentGame = null; show('screen-home'); return; }
    const total = totalOf(holes);
    const totalPar = totalParOf(holes);
    const game = { id: 'g' + Date.now(), date: currentGame.date, courseName: currentGame.courseName, holes, total, totalPar };
    try{
      const games = await loadGames();
      games.unshift(game);
      await saveGames(games);
      await upsertCourse(currentGame.courseName, holes.map(h => h.par));
    }catch(e){
      console.error('endGame save failed', e);
      showToast('Round finished, but saving it failed. It won\'t appear in Previous Games.');
    }
    renderSummary(game);
    show('screen-summary');
  }

  function showToast(message){
    let toast = document.getElementById('golf-toast');
    if(!toast){
      toast = document.createElement('div');
      toast.id = 'golf-toast';
      toast.style.cssText = 'position:fixed; left:20px; right:20px; bottom:24px; max-width:380px; margin:0 auto; background:#2B2825; color:#F3EEDF; padding:12px 16px; border-radius:12px; font-size:13px; font-family:DM Sans,sans-serif; z-index:100; box-shadow:0 8px 20px rgba(0,0,0,0.3);';
      document.getElementById('golf-root').appendChild(toast);
    }
    toast.textContent = message;
    toast.style.display = 'block';
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => { toast.style.display = 'none'; }, 4000);
  }

  document.getElementById('btn-end').addEventListener('click', endGame);

  /* ---------- Summary ---------- */
  function renderHoleGrid(container, holes, editMode){
    container.innerHTML = '';
    holes.forEach((h, i) => {
      const strokes = typeof h === 'object' ? h.strokes : h;
      const par = typeof h === 'object' ? h.par : null;
      const cell = document.createElement('div');
      cell.className = 'hole-cell' + (editMode ? ' editable' : '');
      let inner = '<div class="hn">HOLE ' + (i+1) + '</div><div class="hs">' + strokes + '</div>';
      if(par){
        const label = scoreLabel(strokes, par);
        inner += '<div class="hp">PAR ' + par + '</div><div class="hl ' + label.key + '">' + label.text + '</div>';
      } else if(editMode){
        inner += '<div class="hp">SET PAR</div>';
      }
      cell.innerHTML = inner;
      if(editMode){ cell.addEventListener('click', () => openParEditor(editMode, i)); }
      container.appendChild(cell);
    });
  }

  let summaryGame = null;
  function renderSummary(game){
    summaryGame = game;
    document.getElementById('summary-course').textContent = game.courseName || '';
    document.getElementById('summary-total-num').textContent = game.total;
    document.getElementById('summary-vs-par').textContent = 'Par ' + game.totalPar + ' · ' + vsParLabel(game.total, game.totalPar);
    renderHoleGrid(document.getElementById('summary-grid'), game.holes, 'summary');
  }

  document.getElementById('summary-done').addEventListener('click', async () => {
    currentGame = null;
    await renderHomeHandicap();
    show('screen-home');
  });
  document.getElementById('summary-back').addEventListener('click', async () => {
    currentGame = null;
    await renderHomeHandicap();
    show('screen-home');
  });

  function fmtDate(iso){
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { month:'short', day:'numeric', year:'numeric' }) +
      ' · ' + d.toLocaleTimeString(undefined, { hour:'numeric', minute:'2-digit' });
  }

  /* ---------- History ---------- */
  async function renderHistory(){
    const list = document.getElementById('game-list');
    const games = await loadGames();

    const h = computeHandicap(games);
    const hChip = document.getElementById('history-handicap-chip');
    if(h === null){ hChip.style.display = 'none'; }
    else {
      hChip.style.display = 'inline-block';
      document.getElementById('history-handicap-value').textContent = fmtHandicap(h);
    }

    list.innerHTML = '';
    if(games.length === 0){
      list.innerHTML = '<div class="empty-state"><span>⛳</span><div>No rounds yet.<br>Play a game to see it here.</div></div>';
      return;
    }
    games.forEach(game => {
      const card = document.createElement('div');
      card.className = 'game-card';
      card.innerHTML =
        '<div><div class="course">' + (game.courseName || 'Unnamed Round') + '</div>' +
        '<div class="date">' + fmtDate(game.date) + '</div>' +
        '<div class="holes">' + game.holes.length + ' holes played</div></div>' +
        '<div class="score">' + game.total + '</div>';
      card.addEventListener('click', () => openDetail(game));
      list.appendChild(card);
    });
  }

  let detailGame = null;
  function openDetail(game){
    detailGame = game;
    document.getElementById('detail-date').textContent = fmtDate(game.date);
    document.getElementById('detail-course').textContent = game.courseName || '';
    document.getElementById('detail-total-num').textContent = game.total;
    const totalPar = game.totalPar != null ? game.totalPar : totalParOf(game.holes || []);
    document.getElementById('detail-vs-par').textContent = 'Par ' + totalPar + ' · ' + vsParLabel(game.total, totalPar);
    renderHoleGrid(document.getElementById('detail-grid'), game.holes, 'detail');
    show('screen-history-detail');
  }

  document.getElementById('btn-view-past').addEventListener('click', async () => {
    show('screen-history');
    await renderHistory();
  });
  document.getElementById('history-back').addEventListener('click', () => show('screen-home'));
  document.getElementById('detail-back').addEventListener('click', () => show('screen-history'));

  /* ---------- Par editor modal ---------- */
  let editState = null; // { mode: 'live'|'summary'|'detail', holeIndex, selectedPar }

  function openParEditor(mode, holeIndex){
    let currentPar;
    if(mode === 'live'){ currentPar = currentGame.holes[holeIndex].par; }
    else if(mode === 'summary'){ currentPar = summaryGame.holes[holeIndex].par; }
    else { currentPar = detailGame.holes[holeIndex].par; }
    editState = { mode, holeIndex, selectedPar: currentPar };
    document.getElementById('par-modal-title').textContent = 'Edit Par — Hole ' + (holeIndex + 1);
    document.querySelectorAll('#par-modal-select .par-pill').forEach(btn => {
      btn.classList.toggle('selected', Number(btn.dataset.par) === currentPar);
    });
    document.getElementById('par-modal-overlay').style.display = 'flex';
  }

  function closeParEditor(){
    editState = null;
    document.getElementById('par-modal-overlay').style.display = 'none';
  }

  document.getElementById('par-modal-select').addEventListener('click', (e) => {
    const btn = e.target.closest('.par-pill');
    if(!btn || !editState) return;
    editState.selectedPar = Number(btn.dataset.par);
    document.querySelectorAll('#par-modal-select .par-pill').forEach(b => {
      b.classList.toggle('selected', b === btn);
    });
  });

  document.getElementById('par-modal-cancel').addEventListener('click', closeParEditor);

  document.getElementById('par-modal-save').addEventListener('click', async () => {
    if(!editState) return;
    const { mode, holeIndex, selectedPar } = editState;
    if(mode === 'live'){
      currentGame.holes[holeIndex].par = selectedPar;
      renderGame();
    } else {
      const game = mode === 'summary' ? summaryGame : detailGame;
      game.holes[holeIndex].par = selectedPar;
      game.totalPar = totalParOf(game.holes);
      try{
        const games = await loadGames();
        const idx = games.findIndex(g => g.id === game.id);
        if(idx >= 0){ games[idx] = game; await saveGames(games); }
      }catch(e){
        console.error('par edit save failed', e);
        showToast('Par updated here, but saving it failed.');
      }
      if(mode === 'summary'){ renderSummary(game); }
      else { openDetail(game); }
    }
    closeParEditor();
  });

  renderHomeHandicap();

})();

if('serviceWorker' in navigator){
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(err => {
      console.error('Service worker registration failed', err);
    });
  });
}
