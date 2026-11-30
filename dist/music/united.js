'use strict';

const el = id => document.getElementById(id);
const audio = el('audio');
const now = el('now');
const seek = el('seek');
const menu = el('menu');
const spotify = 'https://open.spotify.com';
const playlist = '20R8anptqFQTGk4P2X6dRp';
const icons = {
  home:'M3 11l9-8 9 8v10h-6v-7H9v7H3z',library:'M4 5v14m5-14v14m5-14l6 13',
  search:'M20 20l-4-4m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0z',
  play:'M8 4l13 8-13 8z',pause:'M8 5v14m8-14v14',next:'M5 5l11 7-11 7zM19 5v14',
  prev:'M19 5L8 12l11 7zM5 5v14',star:'M12 3l2.8 5.8 6.4.9-4.6 4.5 1.1 6.4-5.7-3-5.7 3 1.1-6.4-4.6-4.5 6.4-.9z',
  more:'M4 12h.1m7.9 0h.1m7.9 0h.1',queue:'M4 6h16M4 12h16M4 18h10',
  lyrics:'M4 5h16v11H9l-5 4zM8 9h8m-8 3h6',shuffle:'M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3c5 0 7-12 12-12h3m-3-3 3 3-3 3',
  repeat:'M4 10V7h15l-3-3m3 3-3 3M20 14v3H5l3 3m-3-3 3-3',
  up:'M6 15l6-6 6 6',down:'M6 9l6 6 6-6',close:'M6 6l12 12M18 6 6 18',drag:'M6 7h12M6 12h12M6 17h12'
};
const tracks = new Map();
let saved;
try { saved = JSON.parse(localStorage.getItem('united-v1')) || {}; } catch { saved = {}; }
const state = {
  current: saved.current || null, queue: saved.queue || [], history: saved.history || [],
  recent: saved.recent || [], favorites: saved.favorites || [], lists: saved.lists || [],
  shuffle: !!saved.shuffle, repeat: saved.repeat || 0, cycle: saved.cycle || []
};
let route = 'home';
let sideMode = '';
let nowMode = '';
let pendingTime = saved.time || 0;
let loadedId = '';
let scrub = false;
let translation = false;
let lyricRevision = 0;
let lyricViews = [];
let db;
let lastSave = 0;
const current = () => tracks.get(state.current?.track);
const entry = track => ({key: crypto.randomUUID(), track});
const status = message => { el('status').textContent = message; };
const basename = name => name.replace(/\.[^.]+$/, '').normalize('NFC').toLowerCase();
const time = seconds => {
  const whole = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2, '0');
};
const element = (tag, className, value) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value != null) node.textContent = value;
  return node;
};

function button(label, action, icon, pressed) {
  const node = element('button', icon ? 'icon' : '', icon ? null : label);
  node.type = 'button';
  node.onclick = action;
  if (icon) {
    node.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
      (icon === 'more' ? 3 : 1.8) + '" stroke-linecap="round" stroke-linejoin="round"><path d="' + icons[icon] + '"/></svg>';
    node.setAttribute('aria-label', label);
    node.title = label;
  }
  if (pressed != null) node.setAttribute('aria-pressed', pressed);
  return node;
}

function art(track, chart = false) {
  const node = element('div', 'art' + (chart ? ' chart' : ''), chart ? 'TOP 100' : 'united');
  if (track?.cover) {
    const img = new Image();
    img.alt = '';
    img.src = track.cover;
    img.onload = () => node.replaceChildren(img);
  }
  return node;
}

function label(title, subtitle) {
  const node = element('div', 'track');
  node.append(element('strong', '', title), element('small', '', subtitle));
  return node;
}

function save() {
  const position = pendingTime ?? audio.currentTime;
  try { localStorage.setItem('united-v1', JSON.stringify({...state, time: position})); } catch {}
}

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('united', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('tracks', {keyPath:'id'});
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function localRequest(mode, action) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('tracks', mode);
    const req = action(tx.objectStore('tracks'));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}

function hydrate(record) {
  return {...record, url: URL.createObjectURL(record.file), cover: record.picture ? URL.createObjectURL(record.picture) : ''};
}

function persistTrack(track) {
  if (!db || !track.file) return Promise.resolve();
  const {url, cover, ...record} = track;
  return localRequest('readwrite', store => store.put(record));
}

function settingButton(kind, action) {
  if (kind === 'repeat') {
    const node = button(['반복 꺼짐','전체 반복','한 곡 반복'][state.repeat], action, 'repeat', !!state.repeat);
    if (state.repeat === 2) node.append('1');
    return node;
  }
  return button('셔플', action, 'shuffle', state.shuffle);
}

function favorite(track) {
  return button('즐겨찾기', () => {
    const index = state.favorites.indexOf(track.id);
    if (index < 0) state.favorites.push(track.id);
    else state.favorites.splice(index, 1);
    refresh();
  }, 'star', state.favorites.includes(track.id));
}

function row(track, play, extras = [], cover = true) {
  const node = element('div', 'row');
  if (cover) node.append(art(track));
  const name = button('', play);
  name.className = 'track';
  name.append(element('strong', '', track.title), element('small', '', track.artist));
  node.append(name, element('small', 'time hide-mobile', track.duration ? time(track.duration) : ''), ...extras);
  return node;
}

function songRows(ids) {
  const list = element('div');
  ids.forEach(id => {
    const track = tracks.get(id);
    if (!track) return;
    list.append(row(track, () => start(ids, id), [favorite(track), button('곡 메뉴', () => trackMenu(track), 'more')]));
  });
  return list;
}

function albumGroups(ids = [...tracks.keys()]) {
  const groups = new Map();
  ids.forEach(id => {
    const track = tracks.get(id);
    if (!track) return;
    const key = JSON.stringify([track.albumArtist || track.artist, track.album]);
    if (!groups.has(key)) groups.set(key, {key, track, ids: []});
    groups.get(key).ids.push(id);
  });
  groups.forEach(group => group.ids.sort((a, b) => (tracks.get(a).number || Infinity) - (tracks.get(b).number || Infinity)));
  return [...groups.values()];
}

function tile(title, subtitle, cover, action) {
  const node = button('', action);
  node.className = 'tile';
  node.append(cover, element('strong', '', title), element('small', '', subtitle));
  return node;
}

function albumGrid(groups) {
  const grid = element('div', 'grid');
  groups.forEach(({track, key}) => {
    grid.append(tile(track.album, track.albumArtist || track.artist, art(track), () => navigate(['album', key])));
  });
  return grid;
}

function heading(title) {
  return element('h1', '', title);
}

function empty(message) {
  return element('p', 'empty muted', message);
}

function navigate(next) {
  if (next === 'chart') audio.pause();
  route = next;
  renderView();
  renderNav();
  document.querySelector('main').scrollTop = 0;
}

function renderNav() {
  const options = [['home','홈','home'],['library','보관함','library'],['search','검색','search']];
  el('nav').replaceChildren(...options.map(([key, name, icon]) => {
    const node = button(name, () => navigate(key), icon);
    node.className = key === route || key === 'library' && Array.isArray(route) ? 'active' : '';
    node.append(' ' + name);
    return node;
  }));
  const desktop = element('div', 'desktop-nav');
  for (const [section, name] of [['lists','플레이리스트'],['artists','아티스트'],['albums','앨범'],['songs','노래'],['favorites','즐겨찾기']]) {
    desktop.append(button(name, () => navigate([section])));
  }
  for (const list of state.lists) desktop.append(button(list.name, () => navigate(['list', list.id])));
  el('nav').append(desktop);
}

function renderView() {
  const view = el('view');
  const chartFrame = view.querySelector('iframe');
  if (route === 'chart' && chartFrame) return;
  const term = view.querySelector('.search')?.value || '';
  view.replaceChildren();
  if (route === 'home') {
    const recent = albumGroups(state.recent);
    view.append(heading('홈'), element('h2', '', '최근 재생한 음악'),
      recent.length ? albumGrid(recent) : empty('재생한 앨범이 여기에 표시됩니다.'));
    const grid = element('div', 'grid');
    grid.append(tile('멜론 TOP 100', 'Spotify 플레이리스트', art(null, true), () => navigate('chart')));
    view.append(element('h2', '', '멜론 TOP 100'), grid, element('h2', '', '최근 추가한 앨범'));
    const albums = albumGroups().reverse();
    view.append(albums.length ? albumGrid(albums) : empty('파일을 열어 음악을 추가하세요.'));
    return;
  }
  if (route === 'chart') {
    const frame = element('iframe');
    frame.title = 'Spotify 멜론 TOP 100';
    frame.src = spotify + '/embed/playlist/' + playlist;
    frame.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
    const link = element('a', '', 'Spotify에서 열기 ↗');
    link.href = spotify + '/playlist/' + playlist;
    link.target = '_blank';
    link.rel = 'noopener';
    link.onclick = () => audio.pause();
    view.append(heading('멜론 TOP 100'), element('p', 'muted', 'Spotify 로그인 및 브라우저 환경에 따라 전체 곡 또는 미리듣기가 재생됩니다.'), frame, element('p'));
    view.lastChild.append(link);
    return;
  }
  if (route === 'search') {
    const input = element('input', 'search');
    input.type = 'search';
    input.placeholder = '곡, 아티스트, 앨범 검색';
    input.setAttribute('aria-label', input.placeholder);
    input.value = term;
    const results = element('div');
    const update = () => {
      const query = input.value.normalize('NFC').trim().toLowerCase();
      const ids = [...tracks.values()].filter(t => [t.title,t.artist,t.album].some(s => s.normalize('NFC').toLowerCase().includes(query))).map(t => t.id);
      results.replaceChildren(query ? ids.length ? songRows(ids) : empty('검색 결과가 없어요.') : empty('곡명, 아티스트명 또는 앨범명을 입력하세요.'));
    };
    input.oninput = update;
    view.append(heading('검색'), input, results);
    update();
    return;
  }
  const categories = [['lists','플레이리스트'],['artists','아티스트'],['albums','앨범'],['songs','노래'],['favorites','즐겨찾기']];
  const [kind, key] = Array.isArray(route) ? route : ['library'];
  if (kind === 'library') {
    view.append(heading('보관함'));
    for (const [section, name] of categories) {
      const choice = button(name + ' ›', () => navigate([section]));
      choice.className = 'row track';
      view.append(choice);
    }
    return;
  }
  view.append(button('‹ 보관함', () => navigate('library')));
  if (kind === 'album') {
    const group = albumGroups().find(item => item.key === key);
    if (!group) return;
    const {track, ids} = group;
    const hero = element('div', 'hero');
    const info = element('div');
    const actions = element('div', 'tools');
    const play = button('▶ 재생', () => start(ids));
    play.className = 'primary';
    const shuffle = button('셔플', () => start(ids, null, true));
    shuffle.className = 'soft';
    actions.append(play, shuffle);
    const total = ids.reduce((sum,id) => sum + (tracks.get(id).duration || 0), 0);
    info.append(heading(track.album), element('p', 'muted', (track.albumArtist || track.artist) + ' · ' + ids.length + '곡' + (total ? ' · ' + time(total) : '')), actions);
    hero.append(art(track), info);
    view.append(hero, songRows(ids));
    return;
  }
  if (kind === 'list') {
    const list = state.lists.find(item => item.id === key);
    if (!list) return;
    view.append(heading(list.name), button('이름 바꾸기', () => editList(list)), button('▶ 재생', () => start(list.ids)));
    list.ids.forEach((id, index) => {
      const track = tracks.get(id);
      if (!track) return;
      const move = step => {
        [list.ids[index], list.ids[index + step]] = [list.ids[index + step], list.ids[index]];
        refresh();
      };
      const up = button('위로 이동', () => move(-1), 'up');
      const down = button('아래로 이동', () => move(1), 'down');
      up.disabled = index === 0;
      down.disabled = index === list.ids.length - 1;
      view.append(row(track, () => start(list.ids, id), [up, down, button('목록에서 제거', () => { list.ids.splice(index, 1); refresh(); }, 'close')]));
    });
    return;
  }
  if (kind === 'artist') {
    const ids = [...tracks.values()].filter(t => t.artist === key).map(t => t.id);
    view.append(heading(key), albumGrid(albumGroups(ids)), songRows(ids));
    return;
  }
  view.append(heading(categories.find(item => item[0] === kind)?.[1] || '보관함'));
  if (kind === 'lists') {
    view.append(button('＋ 새 플레이리스트', () => editList()));
    state.lists.forEach(list => {
      const choice = button(list.name + ' ›', () => navigate(['list', list.id]));
      choice.className = 'row track';
      view.append(choice);
    });
  }
  if (kind === 'artists') {
    for (const artist of new Set([...tracks.values()].map(t => t.artist))) {
      const choice = button(artist + ' ›', () => navigate(['artist', artist]));
      choice.className = 'row track';
      view.append(choice);
    }
  }
  if (kind === 'albums') view.append(albumGrid(albumGroups()));
  if (kind === 'songs') view.append(songRows([...tracks.keys()]));
  if (kind === 'favorites') view.append(state.favorites.length ? songRows(state.favorites) : empty('별을 눌러 곡을 즐겨찾기에 추가하세요.'));
}

function showMenu(title, ...items) {
  menu.replaceChildren(element('h3', '', title), ...items, button('닫기', () => menu.close()));
  if (!menu.open) menu.showModal();
}

function editList(existing, initialTrack) {
  const input = element('input', 'search');
  input.placeholder = '플레이리스트 이름';
  input.setAttribute('aria-label', input.placeholder);
  input.value = existing?.name || '';
  const submit = () => {
    const name = input.value.trim();
    if (!name) return;
    if (existing) existing.name = name;
    else state.lists.push({id: crypto.randomUUID(), name, ids: initialTrack ? [initialTrack] : []});
    menu.close();
    refresh();
  };
  input.onkeydown = event => { if (event.key === 'Enter') submit(); };
  showMenu(existing ? '이름 바꾸기' : '새 플레이리스트', input, button('저장', submit));
  input.focus();
}

function trackMenu(track) {
  const next = first => {
    const item = entry(track.id);
    if (first) state.queue.unshift(item);
    else state.queue.push(item);
    const offset = Math.max(0, state.cycle.length - state.queue.length + 1);
    state.cycle.splice(first ? offset : state.cycle.length, 0, item.track);
    menu.close();
    refresh(false);
  };
  const items = [button('다음에 재생', () => next(true)), button('맨 나중에 재생', () => next(false))];
  items.push(button('가사 파일 연결', () => {
    const input = element('input');
    input.type = 'file';
    input.accept = '.lrc,.txt';
    input.onchange = async () => {
      if (input.files[0]) await chooseLyric(input.files[0], [track], true);
    };
    input.click();
  }));
  items.push(button('새 플레이리스트에 추가', () => editList(null, track.id)));
  state.lists.forEach(list => items.push(button(list.name + '에 추가', () => {
    list.ids.push(track.id);
    menu.close();
    refresh();
  })));
  if (track.download) {
    const download = element('a', '', '다운로드');
    download.href = track.url;
    download.download = typeof track.download === 'string' ? track.download : track.title + '.mp3';
    items.push(download);
  }
  showMenu(track.title, ...items);
}

function shuffled(items) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function start(ids, first, shuffle = state.shuffle) {
  const available = ids.filter(id => tracks.has(id));
  if (!available.length) return;
  const order = shuffle ? shuffled(available) : available;
  const index = first ? order.indexOf(first) : 0;
  if (index < 0) return;
  const selected = order[index];
  const rest = shuffle ? order.filter((_, i) => i !== index) : order.slice(index + 1);
  state.shuffle = shuffle;
  state.cycle = [...(shuffle ? [] : order.slice(0, index)), selected, ...rest];
  state.queue = rest.map(entry);
  select(entry(selected), true);
}

function select(item, play, remember = true) {
  const track = tracks.get(item.track);
  if (!track) return;
  if (remember && state.current) state.history.unshift(state.current);
  state.history = state.history.slice(0, 75);
  state.current = item;
  state.recent = [track.id, ...state.recent.filter(id => id !== track.id)].slice(0, 75);
  loadCurrent(0);
  if (play) playAudio();
}

function loadCurrent(position) {
  const track = current();
  if (!track) return;
  loadedId = track.id;
  pendingTime = position;
  audio.src = track.url;
  status('');
  lyricRevision++;
  colorCover(track);
  setupMedia(track);
  refresh();
}

function playAudio() {
  if (route === 'chart') navigate('home');
  if (!current() && state.queue.length) {
    advance(false);
    return;
  }
  if (!current()) return;
  audio.play().catch(error => {
    if (error.name !== 'AbortError') status('재생할 수 없어요. 파일을 확인하거나 재생을 다시 눌러 주세요.');
  });
}

function toggle() {
  if (audio.paused) playAudio();
  else audio.pause();
}

function advance(ended) {
  if (ended && state.repeat === 2 && current()) {
    audio.currentTime = 0;
    playAudio();
    return;
  }
  if (!state.queue.length && state.repeat === 1 && state.cycle.length) {
    const cycle = state.cycle.filter(id => tracks.has(id));
    state.queue = (state.shuffle ? shuffled(cycle) : cycle).map(entry);
  }
  const item = state.queue.shift();
  if (item) select(item, true);
  else {
    audio.pause();
    refresh(false);
  }
}

function previous() {
  if (audio.currentTime > 3 || !state.history.length) {
    audio.currentTime = 0;
    return;
  }
  const item = state.history.shift();
  if (state.current) state.queue.unshift(state.current);
  select(item, true, false);
}

function reorder(from, to) {
  const fromIndex = state.queue.findIndex(i => i.key === from);
  const toIndex = state.queue.findIndex(i => i.key === to);
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return;
  state.queue.splice(toIndex, 0, state.queue.splice(fromIndex, 1)[0]);
  const offset = Math.max(0, state.cycle.length - state.queue.length);
  state.cycle.splice(offset, state.queue.length, ...state.queue.map(item => item.track));
  refresh(false);
}

function dragHandle(item) {
  const handle = button('끌어서 순서 바꾸기', () => {}, 'drag');
  handle.classList.add('drag');
  handle.onpointerdown = event => {
    handle.setPointerCapture(event.pointerId);
  };
  handle.onpointerup = event => {
    const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-entry]');
    if (target) reorder(item.key, target.dataset.entry);
  };
  return handle;
}

function queueView() {
  const root = element('div');
  const tools = element('div', 'tools');
  tools.append(settingButton('shuffle', () => {
    state.shuffle = !state.shuffle;
    if (state.shuffle) {
      state.queue = shuffled(state.queue);
      const offset = Math.max(0, state.cycle.length - state.queue.length);
      state.cycle.splice(offset, state.queue.length, ...state.queue.map(item => item.track));
    }
    refresh(false);
  }), settingButton('repeat', () => { state.repeat = (state.repeat + 1) % 3; refresh(false); }));
  root.append(tools, element('h3', '', '지금 재생 중'));
  if (current()) root.append(row(current(), () => openNow()));
  else root.append(element('p', 'muted', '재생 중인 곡이 없어요.'));
  root.append(element('h3', '', '다음 곡'));
  if (!state.queue.length) root.append(element('p', 'muted', '대기 중인 곡이 없어요.'));
  state.queue.forEach((item, index) => {
    const track = tracks.get(item.track);
    if (!track) return;
    const up = button('위로 이동', () => reorder(item.key, state.queue[index - 1].key), 'up');
    const down = button('아래로 이동', () => reorder(item.key, state.queue[index + 1].key), 'down');
    up.disabled = index === 0;
    down.disabled = index === state.queue.length - 1;
    const node = row(track, () => {
      state.queue.splice(index, 1);
      select(item, true);
    }, [dragHandle(item), up, down, button('대기열에서 제거', () => {
      const offset = Math.max(0, state.cycle.length - state.queue.length);
      state.cycle.splice(offset + index, 1);
      state.queue.splice(index, 1);
      refresh(false);
    }, 'close')], false);
    node.classList.add('queueRow');
    node.dataset.entry = item.key;
    root.append(node);
  });
  root.append(element('h3', '', '최근 재생한 곡'));
  state.history.slice(0, 15).forEach(item => {
    const track = tracks.get(item.track);
    if (track) root.append(row(track, () => select(entry(track.id), true)));
  });
  return root;
}

function openNow() {
  if (!current() || now.open) return;
  now.showModal();
  updateNowPanel();
}

function playerButtons() {
  const track = current();
  const mini = el('mini');
  mini.hidden = !track;
  if (!track) return;
  const playIcon = audio.paused ? 'play' : 'pause';
  const playLabel = audio.paused ? '재생' : '일시정지';
  const miniTitle = button('', openNow);
  miniTitle.className = 'track';
  miniTitle.append(element('strong', '', track.title), element('small', '', track.artist));
  const miniArt = art(track);
  miniArt.onclick = openNow;
  mini.replaceChildren(miniArt, miniTitle, button(playLabel, toggle, playIcon), button('다음 곡', () => advance(false), 'next'));
  if (el('nowArt').dataset.track !== track.id) {
    el('nowArt').replaceChildren(art(track));
    el('nowArt').dataset.track = track.id;
  }
  el('nowTrack').replaceChildren(label(track.title, track.artist), favorite(track), button('곡 메뉴', () => trackMenu(track), 'more'));
  const play = button(playLabel, toggle, playIcon);
  play.classList.add('big');
  el('transport').replaceChildren(button('이전 곡', previous, 'prev'), play, button('다음 곡', () => advance(false), 'next'));
  const hasLyrics = !!(track.lyrics || track.lyricUrl);
  const lyrics = button(hasLyrics ? '가사' : '가사 · 등록 없음', () => requestPanel('lyrics'), 'lyrics', nowMode === 'lyrics' || sideMode === 'lyrics');
  if (!hasLyrics) lyrics.style.opacity = '.6';
  el('nowTools').replaceChildren(lyrics, button('다음에 재생', () => requestPanel('queue'), 'queue', nowMode === 'queue' || sideMode === 'queue'));
}

const wide = matchMedia('(min-width: 1001px) and (orientation: landscape)');
function requestPanel(mode) {
  if (wide.matches) {
    sideMode = sideMode === mode ? '' : mode;
    if (sideMode) now.close();
  } else nowMode = nowMode === mode ? '' : mode;
  refresh(false);
}

function renderSide() {
  const side = el('side');
  side.hidden = !sideMode;
  side.dataset.mode = sideMode;
  if (!sideMode) {
    side.replaceChildren();
    return;
  }
  side.replaceChildren();
  const toolbar = element('div', 'tools');
  toolbar.append(button('가사', () => { sideMode = 'lyrics'; refresh(false); }, 'lyrics', sideMode === 'lyrics'),
    button('다음에 재생', () => { sideMode = 'queue'; refresh(false); }, 'queue', sideMode === 'queue'),
    button('패널 닫기', () => { sideMode = ''; refresh(false); }, 'close'));
  side.append(toolbar, element('h2', '', sideMode === 'lyrics' ? '가사' : '다음에 재생'), sideMode === 'lyrics' ? lyricView() : queueView());
}

function updateNowPanel() {
  const panel = el('nowPanel');
  panel.hidden = !nowMode;
  now.classList.toggle('lyric-mode', !!nowMode);
  panel.replaceChildren();
  if (nowMode === 'lyrics') panel.append(lyricView());
  if (nowMode === 'queue') panel.append(queueView());
}

function refresh(view = true) {
  if (view) { renderView(); renderNav(); }
  playerButtons();
  renderSide();
  updateNowPanel();
  lyricViews = lyricViews.filter(item => item.container.isConnected);
  updateClock();
  save();
}

function colorCover(track) {
  const wash = el('wash');
  wash.style.setProperty('--cover', '#793a58');
  el('side').style.setProperty('--side-cover', '#793a58');
  if (!track.cover) return;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = track.cover;
  img.onload = () => {
    if (current() !== track) return;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 8;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, 8, 8);
      const pixels = ctx.getImageData(0, 0, 8, 8).data;
      let best = 0;
      let selected = [120, 62, 93];
      for (let i = 0; i < pixels.length; i += 4) {
        const sample = [...pixels.slice(i, i + 3)];
        const score = (Math.max(...sample) - Math.min(...sample)) * pixels[i + 3];
        if (score > best) { best = score; selected = sample; }
      }
      const color = 'rgb(' + selected.map(value => Math.round(value * .62)).join(' ') + ')';
      wash.style.setProperty('--cover', color);
      el('side').style.setProperty('--side-cover', color);
    } catch {}
  };
}

function setupMedia(track) {
  if (!navigator.mediaSession || !window.MediaMetadata) return;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.title, artist: track.artist, album: track.album,
    artwork: [{src: track.cover || new URL('./united.svg', location.href).href}]
  });
}

function updateClock() {
  const duration = Number.isFinite(audio.duration) ? audio.duration : current()?.duration || 0;
  const position = scrub ? Number(seek.value) : pendingTime ?? audio.currentTime;
  if (!scrub) {
    seek.max = Math.max(duration, position);
    seek.value = position;
  }
  el('position').textContent = time(position);
  el('remaining').textContent = '−' + time(duration - position);
  paintLyrics(position);
}

function seekTo(position) {
  if (!current() || !Number.isFinite(position)) return;
  if (audio.readyState === 0) pendingTime = position;
  else {
    pendingTime = null;
    audio.currentTime = Math.max(0, Math.min(position, audio.duration || position));
  }
  updateClock();
  save();
}

const stampPattern = '(\\d{1,3}:\\d{2}(?:[.:]\\d{1,3})?)';
function timestamp(value) {
  const [minutes, seconds, fraction] = value.split(/[:.]/);
  return Number(minutes) * 60 + Number(seconds) + Number('0.' + (fraction || '0'));
}

function parseLyric(text, name) {
  if (!/\.lrc$/i.test(name)) return {plain: text};
  const offset = Number(text.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1] || 0) / 1000;
  const lines = [];
  for (const source of text.split(/\r?\n/)) {
    const stamps = [...source.matchAll(new RegExp('\\[' + stampPattern + '\\]', 'g'))];
    if (!stamps.length) continue;
    const last = stamps.at(-1);
    const content = source.slice(last.index + last[0].length);
    const words = [...content.matchAll(new RegExp('<' + stampPattern + '>([^<]*)', 'g'))];
    const clean = content.replace(new RegExp('<' + stampPattern + '>', 'g'), '').trim();
    const prefix = words.length ? content.slice(0, words[0].index) : '';
    for (const stamp of stamps) {
      const start = timestamp(stamp[1]);
      const delta = start - timestamp(stamps[0][1]);
      lines.push({
        at: Math.max(0, start + offset), text: clean,
        words: words.length ? [{at: Math.max(0, start + offset), text: prefix}, ...words.filter(word => word[2]).map(word => ({
          at: Math.max(0, timestamp(word[1]) + offset + delta), text: word[2]
        }))] : []
      });
    }
  }
  lines.sort((a, b) => a.at - b.at);
  return lines.length ? {lines} : {plain:text};
}

function lyricView() {
  const revision = lyricRevision;
  const track = current();
  const root = element('div');
  const toolbar = element('div', 'tools');
  const container = element('div', 'lyrics');
  const model = {container, lines: [], index: -2, manual: false};
  const follow = button('현재 가사로', () => {
    model.manual = false;
    model.index = -2;
    paintLyrics(pendingTime ?? audio.currentTime);
  });
  root.append(toolbar, container);
  const show = (original, translated) => {
    if (revision !== lyricRevision || !root.isConnected) return;
    if (!original) {
      container.textContent = '등록된 가사가 없어요';
      return;
    }
    const translate = button('번역 보기', () => {
      translation = !translation;
      refresh(false);
    }, null, translation);
    if (translated) toolbar.append(translate);
    if (!original.lines) {
      container.append(element('p', 'plain', original.plain));
      if (translation && translated) container.append(element('p', 'plain', translated.plain || translated.lines.map(line => line.text).join('\n')));
      return;
    }
    toolbar.prepend(follow);
    const manual = () => { model.manual = true; };
    container.addEventListener('wheel', manual, {passive:true});
    container.addEventListener('touchmove', manual, {passive:true});
    container.addEventListener('pointermove', event => { if (event.buttons && event.pointerType === 'mouse') manual(); });
    container.addEventListener('keydown', event => {
      if (['ArrowUp','ArrowDown','PageUp','PageDown','Home','End'].includes(event.key)) manual();
    });
    const plain = translated?.plain?.split(/\r?\n/);
    original.lines.forEach((line, index) => {
      const node = button('', () => seekTo(line.at));
      node.className = 'line';
      const words = line.words.map(word => {
        const part = element('span', 'word', word.text);
        node.append(part);
        return {...word, node:part};
      });
      if (!words.length) node.textContent = line.text || '♪';
      const alt = translated?.lines?.find(item => Math.abs(item.at - line.at) < .25)?.text ?? plain?.[index];
      if (translation && alt) node.append(element('small', '', alt));
      container.append(node);
      model.lines.push({...line, node, words});
    });
    lyricViews.push(model);
    paintLyrics(pendingTime ?? audio.currentTime);
  };
  async function read(source) {
    if (!source) return null;
    const response = await fetch(source);
    if (!response.ok || response.headers.get('content-type')?.includes('text/html')) return null;
    return parseLyric(await response.text(), new URL(source, location.href).pathname);
  }
  queueMicrotask(async () => {
    try {
      const original = track?.lyrics || await read(track?.lyricUrl);
      const translated = track?.translation || await read(track?.translationUrl).catch(() => null);
      show(original, translated);
    } catch { show(null, null); }
  });
  return root;
}

function paintLyrics(position) {
  for (const model of lyricViews) {
    let low = 0;
    let high = model.lines.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (model.lines[middle].at <= position) low = middle + 1;
      else high = middle;
    }
    const index = low - 1;
    const line = model.lines[index];
    if (model.index !== index) {
      model.lines[model.index]?.node.classList.remove('current');
      model.lines[model.index]?.node.removeAttribute('aria-current');
      model.index = index;
      if (line) {
        line.node.classList.add('current');
        line.node.setAttribute('aria-current', 'true');
        if (!model.manual) {
          const desired = line.node.getBoundingClientRect().top - model.container.getBoundingClientRect().top + model.container.scrollTop - model.container.clientHeight * .28;
          model.container.scrollTo({top: Math.max(0, desired), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
        }
      }
    }
    line?.words.forEach(word => word.node.classList.toggle('sung', word.at <= position));
  }
}

function syncSize(bytes, i) {
  return bytes[i] * 2097152 + bytes[i + 1] * 16384 + bytes[i + 2] * 128 + bytes[i + 3];
}

async function metadata(file) {
  const result = {};
  const header = new Uint8Array(await file.slice(0, 10).arrayBuffer());
  if (String.fromCharCode(...header.slice(0, 3)) !== 'ID3' || ![3, 4].includes(header[3]) || header[5] & 128) return result;
  const data = new Uint8Array(await file.slice(10, 10 + Math.min(syncSize(header, 6), 16000000)).arrayBuffer());
  const view = new DataView(data.buffer);
  let startFrame = 0;
  if (header[5] & 64 && data.length >= 4) startFrame = header[3] === 4 ? syncSize(data, 0) : 4 + view.getUint32(0);
  for (let i = startFrame; i + 10 <= data.length;) {
    const id = String.fromCharCode(...data.slice(i, i + 4));
    const size = header[3] === 4 ? syncSize(data, i + 4) : view.getUint32(i + 4);
    const start = i + 10;
    i = start + size;
    if (!size || i > data.length) break;
    if (data[start - 1]) continue;
    const bytes = data.subarray(start, i);
    if (['TIT2','TALB','TPE1','TPE2','TRCK'].includes(id)) {
      const encoding = ['windows-1252',bytes[1] === 254 ? 'utf-16be' : 'utf-16le','utf-16be','utf-8'][bytes[0]];
      if (encoding) result[id] = new TextDecoder(encoding).decode(bytes.subarray(1)).split('\0')[0].trim();
    }
    if (id !== 'APIC' || result.picture) continue;
    const end = bytes.indexOf(0, 1);
    if (end < 0) continue;
    const mime = new TextDecoder().decode(bytes.subarray(1, end));
    if (!/^image\/(jpeg|png|webp|gif)$/i.test(mime)) continue;
    const step = [1,2].includes(bytes[0]) ? 2 : 1;
    let p = end + 2;
    while (p + step <= bytes.length && (bytes[p] || step === 2 && bytes[p + 1])) p += step;
    if (p + step < bytes.length) result.picture = new Blob([bytes.subarray(p + step)], {type:mime});
  }
  return result;
}

function probe(url) {
  return new Promise(resolve => {
    const probeAudio = new Audio();
    const finish = duration => {
      clearTimeout(timer);
      probeAudio.onloadedmetadata = probeAudio.onerror = null;
      probeAudio.removeAttribute('src');
      probeAudio.load();
      resolve(duration);
    };
    const timer = setTimeout(() => finish(0), 7000);
    probeAudio.onloadedmetadata = () => finish(Number.isFinite(probeAudio.duration) ? probeAudio.duration : 0);
    probeAudio.onerror = () => finish(0);
    probeAudio.preload = 'metadata';
    probeAudio.src = url;
  });
}

async function chooseLyric(file, possible, ask = false) {
  const text = await file.text();
  const parsed = parseLyric(text, file.name);
  const stem = basename(file.name);
  const isTranslation = /[._-](translation|translated|ko|en)$/i.test(stem);
  const target = stem.replace(/[._-](translation|translated|ko|en)$/i, '');
  const matches = possible.filter(t => [basename(t.file?.name || ''), t.title.normalize('NFC').toLowerCase()].includes(target));
  const candidates = matches.length ? matches : possible;
  if (!candidates.length) { status('가사에 연결할 곡이 없어요.'); return; }
  const apply = async (track, translated) => {
    track[translated ? 'translation' : 'lyrics'] = parsed;
    track[translated ? 'translationUrl' : 'lyricUrl'] = '';
    try { await persistTrack(track); } catch { status('가사를 이 브라우저에 저장하지 못했어요.'); }
    lyricRevision++;
    refresh(false);
  };
  if (!ask && matches.length === 1) {
    await apply(matches[0], isTranslation);
    return;
  }
  await new Promise(resolve => {
    const select = element('select');
    select.setAttribute('aria-label', '연결할 곡');
    candidates.forEach(t => {
      const option = element('option', '', [t.title,t.artist,t.album].join(' · '));
      option.value = t.id;
      select.append(option);
    });
    const assign = translated => {
      const track = tracks.get(select.value);
      menu.close();
      if (track) apply(track, translated).finally(resolve);
      else resolve();
    };
    showMenu(file.name, select, button('원문으로 연결', () => assign(false)), button('번역으로 연결', () => assign(true)));
    menu.addEventListener('close', resolve, {once:true});
  });
}

async function importFiles(files) {
  status('파일을 확인하는 중…');
  const mp3s = files.filter(file => /\.mp3$/i.test(file.name) || file.type === 'audio/mpeg');
  let failed = 0;
  for (const file of mp3s) {
    const id = JSON.stringify(['local',file.name,file.size,file.lastModified]);
    if (tracks.has(id)) continue;
    const tags = await metadata(file).catch(() => ({}));
    const track = hydrate({
      id, file, title: tags.TIT2 || file.name.replace(/\.mp3$/i, ''),
      artist: tags.TPE1 || '알 수 없는 아티스트', album: tags.TALB || '개인 파일',
      albumArtist: tags.TPE2, number: parseInt(tags.TRCK, 10) || 0, picture: tags.picture,
      duration: 0, download:file.name
    });
    track.duration = await probe(track.url);
    if (!track.duration) {
      failed++;
      URL.revokeObjectURL(track.url);
      if (track.cover) URL.revokeObjectURL(track.cover);
      continue;
    }
    tracks.set(id, track);
    try { await persistTrack(track); } catch { status('일부 파일을 이 브라우저에 저장하지 못했어요.'); }
  }
  for (const file of files.filter(file => /\.(lrc|txt)$/i.test(file.name))) await chooseLyric(file, [...tracks.values()].filter(track => track.file));
  if (mp3s.length) navigate(['songs']);
  refresh();
  if (failed) status(failed + '개 파일의 재생 정보를 읽을 수 없어요.');
  else if (el('status').textContent === '파일을 확인하는 중…') status('');
}

async function boot() {
  const [catalog, local] = await Promise.all([
    fetch('./catalog.json').then(response => response.ok ? response.json() : {}).catch(() => ({})),
    openDB().then(connection => {
      db = connection;
      return localRequest('readonly', store => store.getAll());
    }).catch(() => [])
  ]);
  for (const track of catalog.tracks || []) {
    if (track.id && track.title && track.url) tracks.set(track.id, {
      artist:'알 수 없는 아티스트',album:'알 수 없는 앨범', ...track
    });
  }
  local.forEach(record => tracks.set(record.id, hydrate(record)));
  state.queue = state.queue.filter(item => tracks.has(item.track));
  state.history = state.history.filter(item => tracks.has(item.track));
  if (current()) loadCurrent(pendingTime);
  else if (state.current) status('저장된 곡을 다시 열어 주세요.');
  renderNav();
  refresh();
  el('openFiles').disabled = false;
}

el('sideButton').replaceWith(Object.assign(button('다음에 재생', () => {
  sideMode = sideMode ? '' : 'queue';
  refresh(false);
}, 'queue'), {id:'sideButton'}));
el('openFiles').disabled = true;
el('openFiles').onclick = () => el('files').click();
el('files').onchange = async event => {
  const files = [...event.target.files];
  event.target.value = '';
  el('openFiles').disabled = true;
  try { await importFiles(files); }
  catch { status('파일을 읽는 중 문제가 발생했어요.'); }
  finally { el('openFiles').disabled = false; }
};
el('collapse').onclick = () => now.close();
let swipeOrigin = null;
now.addEventListener('touchstart', event => {
  swipeOrigin = event.target.closest('.lyrics,button,input') ? null : event.touches[0].clientY;
}, {passive:true});
now.addEventListener('touchend', event => {
  if (swipeOrigin !== null && event.changedTouches[0].clientY - swipeOrigin > 65) now.close();
  swipeOrigin = null;
}, {passive:true});
wide.addEventListener('change', event => {
  if (!event.matches) sideMode = '';
  refresh(false);
});
seek.oninput = () => { scrub = true; updateClock(); };
seek.onchange = () => { scrub = false; seekTo(Number(seek.value)); };
seek.onpointercancel = () => { scrub = false; updateClock(); };
audio.onloadedmetadata = () => {
  if (loadedId !== current()?.id) return;
  if (pendingTime != null && pendingTime > 0) seekTo(pendingTime);
  pendingTime = null;
  updateClock();
};
audio.ontimeupdate = () => {
  updateClock();
  if (Date.now() - lastSave > 1500) { lastSave = Date.now(); save(); }
};
audio.onseeked = updateClock;
audio.onplay = () => {
  if (route === 'chart') navigate('home');
  if (navigator.mediaSession) navigator.mediaSession.playbackState = 'playing';
  playerButtons();
};
audio.onpause = () => {
  if (navigator.mediaSession) navigator.mediaSession.playbackState = 'paused';
  playerButtons();
  save();
};
audio.onended = () => advance(true);
audio.onerror = () => status('이 음원을 재생할 수 없어요.');
window.addEventListener('pagehide', save);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
if (navigator.mediaSession) {
  const actions = {
    play:playAudio, pause:() => audio.pause(), previoustrack:previous, nexttrack:() => advance(false),
    seekto:event => seekTo(event.seekTime), seekbackward:event => seekTo(audio.currentTime - (event.seekOffset || 10)),
    seekforward:event => seekTo(audio.currentTime + (event.seekOffset || 10))
  };
  for (const [name, action] of Object.entries(actions)) {
    try { navigator.mediaSession.setActionHandler(name, action); } catch {}
  }
}
boot();
