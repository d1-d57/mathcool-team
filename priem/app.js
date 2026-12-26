const API = 'https://math-kluychiki.ru/mathcool-priem/api/';
const PREFIX = 'mathcool-priem-v1:';
const STATE_KEY = PREFIX + 'state';
const SESSION_KEY = PREFIX + 'code';
const QUEUE_PREFIX = PREFIX + 'q:';
const el = id => document.getElementById(id);
const keyFor = (student, task) => student + ':' + task;
let code = sessionStorage.getItem(SESSION_KEY) || '';
let state = null;
let grade = 4;
let syncing = false;
let message = '';

class RequestError extends Error {
  constructor(status, text) {
    super(text);
    this.status = status;
  }
}

async function request(path, data, csv = false) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const headers = {Authorization: 'Bearer ' + code};
    if (data !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(API + path, {
      method: data === undefined ? 'GET' : 'POST',
      headers, cache:'no-store', signal:controller.signal,
      body:data === undefined ? undefined : JSON.stringify(data)
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new RequestError(response.status, error.error || 'Сервер пока недоступен.');
    }
    return csv ? await response.text() : await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function queued() {
  const values = [];
  for (let i=0; i<localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || !key.startsWith(QUEUE_PREFIX)) continue;
    const [student, task] = key.slice(QUEUE_PREFIX.length).split(':').map(Number);
    values.push({student,task});
  }
  return values;
}

function cacheState(next) {
  state = next;
  localStorage.setItem(STATE_KEY, JSON.stringify(next));
}

function show(opt = '') {
  message = opt;
  const n = queued().length;
  el('status').textContent = [message, n ? 'Ждут отправки: ' + n : ''].filter(Boolean).join(' · ');
}

function render() {
  if (!state) return;
  const labels = state.taskLabels[grade];
  const head = document.createElement('tr');
  for (const [index,value] of ['Участник',...labels].entries()) {
    const th=document.createElement('th');
    th.scope='col';
    th.textContent=value;
    if (index===0) th.className='first';
    head.append(th);
  }
  el('head').replaceChildren(head);
  const marks = new Set(state.marks.map(([sid,task]) => keyFor(sid,task)));
  const pending = new Set(queued().map(p => keyFor(p.student,p.task)));
  const find = el('search').value.toLocaleLowerCase('ru').trim();
  const rows = state.students
    .filter(x => x.grade===grade && x.name.toLocaleLowerCase('ru').includes(find))
    .sort((a,b) => a.name.localeCompare(b.name,'ru'));
  const fragment = document.createDocumentFragment();
  for (const student of rows) {
    const tr = document.createElement('tr');
    const who = document.createElement('th');
    who.scope = 'row';
    who.className = 'first';
    who.textContent = student.name;
    if (student.note) {
      const note = document.createElement('small');
      note.textContent = student.note;
      who.append(note);
    }
    tr.append(who);
    for (const [index,label] of labels.entries()) {
      const task = index + 1;
      const pair = keyFor(student.id,task);
      const marked = marks.has(pair), waiting = pending.has(pair);
      const td = document.createElement('td');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'mark' + (waiting ? ' pending' : marked ? ' marked' : '');
      button.textContent = marked || waiting ? '+' : '·';
      button.setAttribute('aria-label', [student.name,'задача '+label,waiting?'ожидает отправки':marked?'принято':'нет плюса'].join(', '));
      button.disabled = state.phase === 'open' ? marked || waiting : state.role !== 'admin';
      button.addEventListener('click', () => mark(student,task,marked));
      td.append(button);
      tr.append(td);
    }
    fragment.append(tr);
  }
  el('rows').replaceChildren(fragment);
  for (const tab of el('grades').querySelectorAll('button')) {
    tab.setAttribute('aria-pressed', Number(tab.dataset.grade) === grade);
  }
  el('admin').hidden = state.role !== 'admin';
  el('close').hidden = state.phase !== 'open';
}

async function mark(student, task, marked) {
  if (state.phase === 'review') {
    if (!confirm((marked ? 'Снять плюс' : 'Поставить плюс') + ' по карточке?')) return;
    try {
      await request('correction', {student:student.id,task,value:!marked});
      await sync();
    } catch (error) { show(error.message); }
    return;
  }
  try {
    localStorage.setItem(QUEUE_PREFIX + keyFor(student.id,task), '1');
  } catch {
    show('Отметка не записалась на устройстве. Сохраните её на бумаге.');
    return;
  }
  render();
  show('Плюс записан на устройстве.');
  await sync();
}

async function sync() {
  if (!code || syncing) return;
  syncing = true;
  try {
    let todo = queued();
    while (todo.length) {
      const batch = todo.slice(0,40);
      const result = await request('marks',batch);
      const seen = new Set(state.marks.map(([sid,task]) => keyFor(sid,task)));
      const additions = result.saved.filter(([sid,task]) => !seen.has(keyFor(sid,task)));
      // Record the server receipt locally before clearing queued operations.
      cacheState({...state, marks:[...state.marks,...additions]});
      for (const [sid,task] of result.saved) localStorage.removeItem(QUEUE_PREFIX + keyFor(sid,task));
      todo = queued();
    }
    cacheState(await request('state'));
    show(state.phase==='review' ? 'Идёт сверка карточек.' : 'Отметки синхронизированы.');
  } catch (error) {
    if (error.status === 409) {
      try { cacheState(await request('state')); } catch {}
      show(error.message);
    } else {
      show(error instanceof RequestError ? error.message : 'Связи нет. Новые плюсы остаются на устройстве.');
    }
  } finally {
    syncing=false;
    render();
  }
}

function openWorkspace() {
  el('login').hidden = true;
  el('workspace').hidden = false;
  render();
}

el('login').addEventListener('submit',async event => {
  event.preventDefault();
  code = event.currentTarget.elements.code.value.trim();
  try {
    cacheState(await request('state'));
    sessionStorage.setItem(SESSION_KEY,code);
    event.target.reset();
    openWorkspace();
    await sync();
  } catch (error) {
    code='';
    show(error instanceof RequestError ? error.message : 'Не удалось открыть список. Проверьте связь.');
  }
});

el('grades').addEventListener('click',event => {
  const button = event.target.closest('button');
  if (!button) return;
  grade=Number(button.dataset.grade);
  el('search').value='';
  render();
});
el('search').addEventListener('input',render);
el('refresh').addEventListener('click',sync);
el('logout').addEventListener('click', () => {
  if (queued().length) {
    show('Сначала отправьте очередь или передайте отметки в штаб.');
    return;
  }
  sessionStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(STATE_KEY);
  location.reload();
});

el('close').addEventListener('click', async () => {
  if (!confirm('Все принимающие отправили очередь? После этого плюсы правит штаб по бумажным карточкам.')) return;
  try { await request('close',{}); await sync(); } catch (error) { show(error.message); }
});
el('add').addEventListener('submit', async event => {
  event.preventDefault();
  const fields = event.currentTarget.elements;
  try {
    await request('student',{name:fields.name.value,grade:Number(fields.grade.value)});
    event.target.reset();
    await sync();
  } catch (error) { show(error.message); }
});
el('csv').addEventListener('click', async () => {
  try {
    const csv=await request('csv',undefined,true);
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');
    a.href=url;
    a.download='mathcool-ustnaya-27-12.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url),500);
  } catch (error) { show(error.message); }
});

if (code) {
  try { state=JSON.parse(localStorage.getItem(STATE_KEY)||'null'); } catch {}
  if (state) { openWorkspace(); sync(); }
  else { sessionStorage.removeItem(SESSION_KEY); code=''; }
}
window.addEventListener('online',sync);
window.addEventListener('storage',event => {
  if (event.key?.startsWith(QUEUE_PREFIX)) { render(); show(message); }
});
setInterval(sync,8000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
