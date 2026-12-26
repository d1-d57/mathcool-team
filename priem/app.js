'use strict';
const byId = id => document.getElementById(id);
const local = ['127.0.0.1', 'localhost'].includes(location.hostname);
const API = local ? './api/' : 'https://math-kluychiki.ru/mathcool-priem/api/';
const PREFIX = 'mc-oral:v2:';
const old = 'mathcool-priem-v1:';
let user, state, grade, selected, running, addition, working = false, storageOK = false;
let legacy = 0, broken = false, offlineReady = false, writeFailure = false;
const nameSort = new Intl.Collator('ru', {numeric:true});
const hex = /^[a-f0-9]{32}$/;
const uuid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
  b => b.toString(16).padStart(2, '0')).join('');

function announce(message, type = '') {
  byId('notice').className = type;
  byId('notice').textContent = message;
}
function make(tag, label, cls = '') {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = label;
  return node;
}
function button(label, fn, cls) {
  const node = make('button', label, cls);
  node.type = 'button';
  node.onclick = fn;
  return node;
}
function key(op) { return PREFIX + op.scope + ':' + op.op; }
function queued(all = false) {
  const items = [];
  if (!storageOK) return items;
  try {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith(PREFIX) || (!all && !k.startsWith(PREFIX + user.scope + ':'))) continue;
      const raw = localStorage.getItem(k);
      if (raw === null) continue;
      try {
        const op = JSON.parse(raw);
        if (!hex.test(op.op) || !hex.test(op.scope) || !hex.test(op.student) ||
            !/^(?:[1-9]|10|[38][аб])$/.test(op.task) || !Number.isInteger(op.rev) ||
            key(op) !== k) throw Error();
        items.push(op);
      } catch { broken = true; }
    }
  } catch { storageOK = false; }
  return items;
}
function storageWarning() {
  if (!storageOK) return 'Нет доступа к памяти устройства. Работайте на бумаге.';
  if (writeFailure) return 'Отметка не сохранилась. Продолжайте на бумаге и сверьте журнал.';
  if (legacy || broken) return 'Есть отметки прежней версии или повреждённая очередь. Сверьте с бумагой у старшего.';
  return '';
}
function welcome(message = '') {
  const n = queued(true).length;
  const parts = [message, storageWarning()];
  if (n) parts.push('На устройстве ждут отправки: ' + n + '. Войдите под прежним именем.');
  announce(parts.filter(Boolean).join(' '), message ? 'error' : 'warn');
}
async function request(path, data, who = user) {
  if (!local && location.origin !== 'https://d1-d57.github.io') {
    throw Error('Откройте страницу по QR или через тренировочный стенд.');
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const headers = {};
    if (who) headers.Authorization = 'Bearer ' + who.token;
    if (data) headers['Content-Type'] = 'application/json';
    const response = await fetch(API + path, {method:data ? 'POST' : 'GET', headers,
      body:data ? JSON.stringify(data) : undefined, cache:'no-store',
      credentials:'omit', signal:controller.signal, redirect:'error'});
    if (response.ok && path.startsWith('csv/')) return await response.text();
    const result = await response.json();
    if (!response.ok) throw Object.assign(Error(result.error), {status:response.status});
    return result;
  } catch (error) {
    if (error.status) throw error;
    throw Error('Нет связи. Проверьте очередь и карточку.');
  } finally { clearTimeout(timeout); }
}
function logout(message = '') {
  const previous = user;
  user = state = selected = running = addition = null;
  document.body.classList.remove('active');
  byId('refresh').disabled = false;
  working = false;
  if (previous) request('logout', {}, previous).catch(() => {});
  for (const id of ['actor','jump','rows','tasks','person','meta','me','pending','events','grades','count','found']) {
    byId(id).replaceChildren();
  }
  for (const id of ['workspace','logout','identity','events','admin']) byId(id).hidden = true;
  byId('admin').open = byId('outbox').open = false;
  byId('welcome').hidden = byId('date').hidden = false;
  byId('search').value = '';
  byId('login').reset();
  byId('add').reset();
  byId('me').disabled = false;
  welcome(message);
}
function fail(error, who) {
  if (user !== who) return;
  if (error.status === 401) logout(error.message);
  else announce(error.message, 'error');
}

byId('login').onsubmit = async event => {
  event.preventDefault();
  const submit = event.target.querySelector('button');
  if (submit.disabled) return;
  submit.disabled = true;
  const code = byId('code').value.trim();
  event.target.reset();
  announce('Проверяем код…');
  try {
    const identity = await request('login', {code}, null);
    if (!identity.token || !hex.test(identity.scope) || !identity.grades?.length) throw Error('Проверьте версию сервера.');
    user = identity;
    byId('preview').hidden = !(local || user.pilot);
    byId('welcome').hidden = byId('date').hidden = true;
    byId('identity').hidden = byId('logout').hidden = false;
    byId('me').textContent = user.name + ' · ' + user.grades[0] + ' класс →';
    announce('');
  } catch (error) { welcome(error.message); }
  finally { submit.disabled = false; }
};
byId('me').onclick = async () => {
  const who = user;
  byId('me').disabled = true;
  announce('Открываем список…');
  try {
    const data = await request('state');
    if (user !== who) return;
    if (data.scope !== who.scope) return logout('Сменился тур. Войдите заново.');
    state = data;
    grade = who.grades[0];
    byId('add').elements.grade.value = grade;
    byId('identity').hidden = true;
    byId('workspace').hidden = false;
    document.body.classList.add('active');
    byId('admin').hidden = !user.admin;
    byId('grades').replaceChildren(...user.grades.map(g => {
      const node = button(g + ' класс', () => {
        grade = g;
        byId('add').elements.grade.value = grade;
        back();
      });
      node.dataset.grade = g;
      return node;
    }));
    render();
    sync();
  } catch (error) { fail(error, who); }
  finally { byId('me').disabled = false; }
};

function render() {
  if (!state) return;
  const queue = queued();
  const review = state.phase === 'review';
  byId('actor').textContent = user.name + (user.viewer ? ' · Просмотр' : review ? ' · Сверка' : ' · Приём');
  byId('refresh').disabled = running === user;
  byId('jump').hidden = byId('outbox').hidden = !queue.length;
  byId('jump').textContent = 'Очередь · ' + queue.length;
  byId('count').textContent = 'На устройстве: ' + queue.length + ' · Проверить';
  byId('pending').replaceChildren(...queue.map(op => {
    const p = state.students.find(s => s.id === op.student);
    const line = make('div', (p ? p.grade + ' кл. · №' + p.number + ' ' + p.name : 'Нет доступа к участнику') +
      ' · Задача ' + op.task);
    if (!running && (review || user.admin)) line.append(button('Передано старшему', () => {
      if (!confirm('Старший сверил эту отметку с карточкой? Удалить её из очереди телефона?')) return;
      try {
        localStorage.removeItem(key(op));
        render();
        announce('Убрано из очереди. Серверная запись не менялась.');
      } catch { announce('Не удалось изменить очередь.', 'error'); }
    }));
    return line;
  }));
  byId('roster').hidden = !!selected;
  byId('card').hidden = !selected;
  byId('admin').hidden = !user.admin || !!selected;
  byId('close').hidden = byId('add').hidden = review;
  byId('csv').textContent = 'Скачать CSV · ' + grade + ' класс';
  for (const child of byId('grades').children) {
    child.setAttribute('aria-pressed', String(Number(child.dataset.grade) === grade));
  }
  if (selected) {
    const pupil = state.students.find(s => s.id === selected);
    if (!pupil) return back();
    byId('person').textContent = pupil.name;
    byId('meta').textContent = details(pupil);
    byId('instruction').textContent = user.viewer ? 'Только просмотр. Галочки обозначают принятые решения.' : review ? (user.admin ?
      'Сверка по карточке. Выберите пункт для исправления.' : 'Ввод завершён. Сверьте плюсы с карточкой.') :
      'Подпишите карточку и нажмите на принятую задачу.';
    byId('tasks').replaceChildren(...state.tasks[grade].map(label => {
      const mark = pupil.marks[label];
      const waiting = queue.some(op => op.student === pupil.id && op.task === label);
      const cls = waiting ? 'waiting' : mark?.active ? 'saved' : '';
      const node = button(label, () => tap(pupil, label, mark), cls);
      node.append(make('i', waiting ? '◷' : mark?.active ? '✓' : user.viewer || (review && !user.admin) ? '·' : '+'));
      node.setAttribute('aria-label', 'Задача ' + label + (waiting ? ', на устройстве' :
        mark?.active ? ', принята' : ', без отметки'));
      node.disabled = user.viewer || waiting || (review ? !user.admin || working : !!mark?.active || !storageOK || writeFailure);
      return node;
    }));
  } else {
    renderRows();
  }
}
function details(p) {
  return [p.grade + ' класс', '№' + p.number, p.note].filter(Boolean).join(' · ');
}
function normal(text) { return text.toLowerCase().replaceAll('ё', 'е').trim(); }
function renderRows() {
  const query = normal(byId('search').value);
  const list = state.students.filter(p => p.grade === grade &&
    (normal(p.name).includes(query) || String(p.number) === query.replace(/^№/, '')))
    .sort((a,b) => nameSort.compare(a.name,b.name) || a.number - b.number);
  byId('found').textContent = list.length ? 'В списке: ' + list.length : 'Совпадений нет. Проверьте класс или фамилию.';
  byId('rows').replaceChildren(...list.map(p => {
    const row = button('', () => {
      selected = p.id;
      render();
      window.scrollTo(0,0);
    }, 'row');
    const name = make('span', p.name);
    name.append(make('small', details(p)));
    const n = Object.values(p.marks).filter(x => x.active).length;
    row.append(name, make('span', (n ? n + ' ✓　' : '') + '›'));
    return row;
  }));
}
function back() {
  selected = null;
  byId('search').value = '';
  render();
  window.scrollTo(0,0);
}

function tap(pupil, task, mark) {
  if (user.viewer) return;
  const op = {op:uuid(), scope:user.scope, student:pupil.id, task, rev:mark?.rev || 0};
  if (state.phase === 'review') {
    if (!user.admin || working) return;
    const value = !mark?.active;
    const reason = prompt((value ? 'Поставить' : 'Снять') + ' плюс по карточке? ' +
      pupil.name + ' · №' + pupil.number + ' · задача ' + task + '. Укажите причину.');
    if (reason?.trim()) action('correction', {...op,value,reason:reason.trim()});
    return;
  }
  if (mark?.active || !storageOK || queued().some(p => p.student === pupil.id && p.task === task)) return;
  try {
    localStorage.setItem(key(op), JSON.stringify(op));
  } catch {
    writeFailure = true;
    render();
    announce('Не удалось записать плюс на устройстве. Сохраните на бумаге!', 'error');
    return;
  }
  announce('Задача ' + task + ' · на устройстве', 'warn');
  render();
  sync();
}

async function sync() {
  if (!state || running || working) return;
  const who = user;
  running = who;
  byId('refresh').disabled = true;
  let conflict = '';
  try {
    // Keep receipts until an authoritative snapshot is available, even after a lost response.
    const sent = [];
    for (const op of queued()) {
      if (user !== who) return;
      try {
        const receipt = await request('marks', op, who);
        if (receipt.op !== op.op) throw Error('Нет подтверждения записи.');
        sent.push(op);
      } catch (error) {
        if (![400,403,409].includes(error.status)) throw error;
        conflict = error.message;
      }
    }
    if (user !== who) return;
    const latest = await request('state', null, who);
    if (user !== who) return;
    if (latest.scope !== who.scope) return logout('Сменился тур. Войдите заново.');
    state = latest;
    for (const op of sent) localStorage.removeItem(key(op));
    const remaining = queued().length;
    if (conflict || storageWarning()) announce(conflict || storageWarning(), 'warn');
    else if (remaining) {
      announce('Идёт отправка отметок…', 'warn');
      setTimeout(() => { if (user === who) sync(); }, 0);
    } else if (state.phase === 'review') announce('Приём закрыт. Идёт сверка карточек.');
    else if (!offlineReady) announce('Связь есть. Перезагрузка без сети пока недоступна.', 'warn');
    else announce('✓ Все отметки на сервере');
  } catch (error) {
    fail(error, who);
  } finally {
    if (running === who) {
      running = null;
      render();
    }
  }
}

async function action(path, payload) {
  if (working || running) return announce('Идёт обновление. Повторите через секунду.', 'warn');
  const who = user;
  working = true;
  render();
  try {
    await request(path, payload, who);
    if (user !== who) return;
    if (path === 'student') {
      addition = null;
      byId('add').reset();
      byId('add').elements.grade.value = grade;
    }
    byId('events').hidden = true;
    working = false;
    await sync();
  } catch (error) {
    fail(error, who);
  } finally {
    if (user === who) { working = false; render(); }
  }
}
byId('close').onclick = () => {
  if (queued().length) {
    byId('jump').click();
    return announce('Сначала отправьте очередь или сверьте по карточкам.', 'warn');
  }
  if ((queued(true).length || storageWarning()) &&
      !confirm('Есть чужая или старая очередь, либо память недоступна. Закрыть ввод можно только после ручной сверки. Все карточки проверены? Записи останутся на устройстве.')) return;
  if (confirm('Все принимающие отправили очередь со своих телефонов? Закрытие необратимо. Дальше только сверка старшим.')) {
    action('close', {scope:user.scope});
  }
};
byId('add').onsubmit = event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.target));
  data.grade = Number(data.grade);
  if (confirm('Проверьте, что участника ещё нет. Добавить ' + data.name + ' в ' + data.grade + ' класс?')) {
    const signature = JSON.stringify(data);
    if (addition?.signature !== signature) addition = {signature, op:uuid()};
    action('student', {...data, scope:user.scope, op:addition.op});
  }
};
byId('csv').onclick = async () => {
  const who = user, g = grade;
  try {
    const content = await request('csv/' + g);
    if (user !== who) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff',content], {type:'text/csv;charset=utf-8'}));
    link.download = 'mathcool-' + g + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
  } catch (error) { fail(error, who); }
};
byId('history').onclick = async () => {
  const who = user;
  const events = byId('events');
  if (!events.hidden) { events.hidden = true; return; }
  try {
    const list = await request('journal');
    if (user !== who) return;
    const verbs = {add:'Добавление',close:'Закрытие',mark:'Плюс',duplicate:'Повтор',
      restore:'Плюс по карточке',remove:'Снятие'};
    events.replaceChildren(...list.map(r => make('li', [r.created + ' UTC', r.actor,
      r.number && '№' + r.number, r.task && 'задача ' + r.task, verbs[r.action], r.reason].filter(Boolean).join(' · '))));
    if (!list.length) events.append(make('li', 'Пока нет записей.'));
    events.hidden = false;
  } catch (error) { fail(error, who); }
};
byId('back').onclick = byId('next').onclick = back;
byId('search').oninput = renderRows;
byId('jump').onclick = () => {
  byId('outbox').open = true;
  byId('outbox').scrollIntoView({block:'center'});
};
byId('refresh').onclick = sync;
byId('logout').onclick = byId('wrong').onclick = () => logout();
byId('preview').hidden = !local;
try {
  localStorage.removeItem(old + 'state');
  sessionStorage.removeItem(old + 'code');
  legacy = Object.keys(localStorage).filter(k => k.startsWith(old + 'q:')).length;
  const test = PREFIX + 'test-' + uuid();
  localStorage.setItem(test, '1');
  localStorage.removeItem(test);
  storageOK = true;
} catch {}
welcome();
window.addEventListener('online', sync);
window.addEventListener('offline', () => {
  if (state) announce('Нет сети. Плюсы на устройстве.', 'warn');
});
window.addEventListener('storage', event => {
  if (event.key && !event.key.startsWith(PREFIX)) return;
  if (!user) welcome();
  else if (state) { render(); sync(); }
});
window.addEventListener('pageshow', event => {
  if (event.persisted) logout();
});
setInterval(() => { if (!document.hidden) sync(); }, 12000);
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'})
    .then(() => navigator.serviceWorker.ready)
    .then(() => { offlineReady = true; })
    .catch(() => { offlineReady = false; });
}
