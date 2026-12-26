'use strict';
const $ = id => document.getElementById(id);
const local = ['127.0.0.1','localhost'].includes(location.hostname);
const api = local ? './api/' : 'https://math-kluychiki.ru/mathcool-domino/api/';
const prefix = 'mc-domino:v1:';
const phaseNames = {open:'Идёт игра', review:'Сверка', final:'Утверждено'};
const verbs = {review:'Начало сверки',final:'Итоги утверждены',right:'Верно', wrong:'Неверно', drop:'Сброс', form:'Оформление',
  noise:'Шум', repeat:'Повтор закрытой задачи', team:'Регистрация', ruling:'Решение старшего'};
let user, snapshot, room, team, busy, offlineReady = false, fault = false;
const conflicts = new Map();
const id = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
  n => n.toString(16).padStart(2,'0')).join('');
const key = x => prefix + x.scope + ':' + x.op;
const tileName = t => t === 'penalty' ? 'Штрафы' : t;
const teamName = t => '№' + t.number + (t.title ? ' · ' + t.title : '');
const current = () => snapshot.teams.find(t => t.number === team && t.room === room);
function element(tag, label) {
  const item = document.createElement(tag);
  item.textContent = label;
  return item;
}
function button(label, fn, cls = 'wide') {
  const item = element('button',label);
  item.type = 'button';
  item.className = cls;
  item.onclick = fn;
  return item;
}
function status(text, warn = false) {
  $('status').className = warn ? 'warn' : '';
  $('status').textContent = text;
}
function queue(all = false) {
  const list = [];
  try {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith(all ? prefix : prefix + user.scope + ':')) continue;
      const raw = localStorage.getItem(k);
      if (raw === null) continue;
      try {
        const op = JSON.parse(raw);
        if (key(op) !== k || !Number.isInteger(op.team) || !Number.isInteger(op.rev) ||
            !['right','wrong','drop','noise','form','repeat'].includes(op.kind)) throw Error();
        list.push(op);
      } catch { fault = true; }
    }
  } catch { fault = true; }
  return list;
}
async function request(path, data, who = user) {
  if (!local && location.origin !== 'https://d1-d57.github.io') {
    throw Error('Откройте страницу по QR или через тренировочный стенд.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(),12000);
  try {
    const headers = {};
    if (who) headers.Authorization = 'Bearer ' + who.token;
    if (data) headers['Content-Type'] = 'application/json';
    const response = await fetch(api + path,{method:data?'POST':'GET',headers,cache:'no-store',
      credentials:'omit',redirect:'error',signal:controller.signal,body:data?JSON.stringify(data):undefined});
    if (response.ok && path === 'csv') return await response.text();
    const result = await response.json();
    if (!response.ok) throw Object.assign(Error(result.error),{status:response.status});
    return result;
  } catch (e) {
    if (e.status) throw e;
    throw Error('Нет ответа. Сохраните бланк, проверьте очередь.');
  } finally { clearTimeout(timer); }
}
function logout(message = '') {
  if (user) request('logout',{},user).catch(()=>{});
  user = snapshot = team = room = busy = null;
  $('me').disabled = $('sync').disabled = false;
  conflicts.clear();
  $('dialog').close();
  for (const name of ['exit','workspace','me','log']) $(name).hidden = true;
  for (const name of ['me','teams','tiles','heading','pending','log','name','score','count','phase','rooms','actions']) {
    $(name).replaceChildren();
  }
  $('login').hidden = false;
  $('registration').open = $('outbox').open = false;
  $('login').reset();
  $('add').reset();
  const n = queue(true).length;
  status([message, n ? 'В очереди: ' + n + '. Войдите под прежним именем.' : '',
          fault ? 'Ошибка памяти. Продолжайте на бумаге.' : ''].filter(Boolean).join(' '),true);
}
function report(e, who) {
  if (who !== user) return;
  if (e.status === 401) logout(e.message);
  else status(e.message,true);
}
$('login').onsubmit = async e => {
  e.preventDefault();
  const submit = e.target.querySelector('button');
  if (submit.disabled) return;
  submit.disabled = true;
  const code = $('code').value.trim();
  e.target.reset();
  try {
    user = await request('login',{code},null);
    room = user.rooms[0];
    $('demo').hidden = !(local || user.pilot);
    $('login').hidden = true;
    $('me').hidden = $('exit').hidden = false;
    $('me').textContent = user.name + ' · кабинет ' + room + ' →';
    status('Подтвердите своё имя и кабинет.');
  } catch(e) { logout(e.message); }
  finally { submit.disabled = false; }
};
$('me').onclick = () => sync(true);
$('exit').onclick = () => logout();

async function sync(open = false) {
  if (busy || !user || (!snapshot && !open)) return;
  const who = user;
  busy = who;
  $('sync').disabled = $('me').disabled = true;
  try {
    const done = [];
    for (const op of queue()) {
      if (user !== who) return;
      try {
        const receipt = await request('turn',op,who);
        if (receipt.op !== op.op) throw Error('Нет квитанции. Проверьте бланк.');
        done.push(op);
      } catch(e) {
        if (![400,403,409].includes(e.status)) throw e;
        conflicts.set(op.op,e.message);
      }
    }
    if (user !== who) return;
    const updated = await request('state',null,who);
    if (user !== who) return;
    if (updated.scope !== who.scope) return logout('Сменился тур.');
    snapshot = updated;
    for (const op of done) {
      localStorage.removeItem(key(op));
      conflicts.delete(op.op);
    }
    if (open) {
      $('me').hidden = true;
      $('workspace').hidden = false;
      $('name').textContent = user.name + (user.viewer ? ' · Просмотр' : '');
    }
    const q = queue();
    if (fault) status('Ошибка памяти. Работайте по бланкам.', true);
    else if (q.some(op => conflicts.has(op.op))) status('Есть расхождение. Откройте очередь и сверьте бланк.',true);
    else if (q.length) setTimeout(()=> { if (user === who) sync(); },0);
    else status(offlineReady ? '✓ Все ответы на сервере' : 'Связь есть. Перезагрузка без сети пока недоступна.',!offlineReady);
  } catch(e) { report(e,who); }
  finally {
    if (busy === who) {
      busy = null;
      $('sync').disabled = $('me').disabled = false;
      render();
    }
  }
}

function render() {
  if (!snapshot) return;
  const q = queue();
  $('outbox').hidden = !q.length;
  $('count').textContent = 'Очередь · ' + q.length;
  $('pending').replaceChildren(...q.map(op => {
    const conflict = conflicts.get(op.op);
    const line = element('p','Каб. ' + op.room + ' · №' + op.team + ' · ' + tileName(op.tile) +
      ' · ' + verbs[op.kind] + (conflict ? '. ' + conflict : ''));
    if (conflict && !busy) line.append(button('Сверено со старшим',()=>{
      if (!confirm('Старший сверил бланк и журнал, включая отдельные штрафы? Убрать из очереди без изменения сервера?')) return;
      try {
        localStorage.removeItem(key(op));
        conflicts.delete(op.op);
        render();
        sync();
      } catch { status('Ошибка памяти. Сохраните бланк.',true); }
    }));
    return line;
  }));
  $('rooms').replaceChildren(...user.rooms.map(r => {
    const item = button('Каб. ' + r,()=>{
      room = r;
      $('add').reset();
      render();
    },'');
    item.setAttribute('aria-pressed',String(r === room));
    return item;
  }));
  const stage = snapshot.stages[room];
  $('phase').textContent = phaseNames[stage.phase] + ' · версия ' + stage.rev;
  $('finish').hidden = !user.admin || stage.phase === 'final';
  $('finish').textContent = (stage.phase === 'open' ? 'Завершить игру' : 'Утвердить итоги') + ' · каб. ' + room;
  $('registration').hidden = user.viewer || stage.phase !== 'open';
  $('export').hidden = $('history').hidden = !!user.viewer;
  const approved = Object.values(snapshot.stages).every(s => s.phase === 'final');
  $('export').textContent = (approved ? 'Итоги' : 'Предварительный свод') + ' CSV · ' + user.rooms.join(', ');
  const t = current();
  $('list').hidden = !!t;
  $('board').hidden = !t;
  if (!t) {
    const list = snapshot.teams.filter(x => x.room === room);
    $('teams').replaceChildren(...list.map(x => {
      const row = button('',()=>{
        team = x.number;
        render();
        window.scrollTo(0,0);
      },'team');
      row.append(element('span',teamName(x)),element('span',x.total + ' б. ›'));
      return row;
    }));
    if (!list.length) $('teams').append(element('p','Команд пока нет.'));
    return;
  }
  $('heading').textContent = teamName(t);
  $('score').textContent = phaseNames[stage.phase] + ' · Каб. ' + room + ' · Костяшки ' + t.balance + ' · Штрафы ' +
    t.penalty + ' · Итог ' + t.total;
  $('tiles').replaceChildren(...snapshot.tiles.map(tile=>{
    const c = t.cells[tile];
    const pending = q.some(op=>op.team === team && op.tile === tile);
    const cls = pending ? 'waiting' : c?.yellow ? 'yellow' : c?.closed ? 'closed' : c?.attempt ? 'retry' : '';
    const item = button(tile,()=>choose(t,tile),cls);
    item.dataset.tile = tile;
    item.disabled = user.viewer || pending || stage.phase === 'final' || (stage.phase === 'review' && !user.admin);
    const label = pending ? '◷' : c?.closed ? c.points + ' б.' : c?.attempt ? 'ещё 1' : '·';
    item.append(element('small',label));
    item.setAttribute('aria-label',tile + ' ' + label);
    return item;
  }));
  $('penalty').disabled = user.viewer || stage.phase === 'final' || (stage.phase === 'review' && !user.admin) || q.some(op=>op.team === team && op.tile === 'penalty');
}
function choose(t,tile) {
  const c = t.cells[tile] || {rev:0,attempt:0,points:0};
  const base = {scope:user.scope,room,team:t.number,tile,rev:c.rev};
  const panel = $('actions');
  panel.replaceChildren(element('h2','№' + t.number + ' · ' + tileName(tile)));
  if (c.label) panel.append(element('p',c.label + ' · ' + c.points + ' б.'));
  function option(kind, label) {
    panel.append(button(label,()=>{
      const op = {...base,op:id(),kind};
      if (queue().some(x=>x.team === op.team && x.tile === tile)) return $('dialog').close();
      try {
        localStorage.setItem(key(op),JSON.stringify(op));
      } catch {
        fault = true;
        $('dialog').close();
        return status('Ответ не записан! Продолжайте на бумаге.',true);
      }
      $('dialog').close();
      status('На устройстве · №' + t.number + ' · ' + tileName(tile),true);
      render();
      sync();
    },'wide ' + kind));
  }
  if (snapshot.stages[room].phase !== 'open') {
    panel.append(element('p','Игра завершена. Исправление по бланку.'));
  } else if (tile === 'penalty') {
    for (const k of ['repeat','form','noise']) option(k,verbs[k] + ' · −1');
  } else if (c.closed) {
    panel.append(element('p','Задача закрыта. За повторное взятие оформите отдельный штраф.'));
  } else {
    const [a,b] = tile.split('-').map(Number);
    panel.append(element('p', c.attempt ? 'Вторая попытка. Убедитесь, что это новый бланк.' : 'Первая попытка'));
    option('right','Верно · +' + (tile === '0-0' ? 10 : c.attempt ? b : a+b));
    option('wrong','Неверно · ' + (c.attempt && a ? '−' + a : c.attempt || tile === '0-0' ? '0, жёлтая' : '0'));
    if (tile !== '0-0') option('drop',c.attempt ? 'Сброс · 0, жёлтая' : 'Сброс · прочерк');
    else panel.append(element('p','Сброс 0–0 передайте старшему.'));
  }
  if (user.admin && snapshot.stages[room].phase !== 'final') panel.append(button('Решение старшего',()=>ruling(base,c)));
  $('dialog').showModal();
}
function ruling(base,c) {
  const panel = $('actions');
  panel.replaceChildren(element('h2','Решение · №' + base.team + ' · ' + tileName(base.tile)));
  const points = element('input','');
  points.type = 'number';
  points.value = c.points;
  const mode = element('select','');
  for (const [value,name] of Object.entries({closed:'Закрыть с баллами',yellow:'Жёлтая, 0',
                                          retry:'Оставить попытку',new:'Снять запись'})) {
    if (value !== 'retry' || base.tile !== '0-0') mode.add(new Option(name,value));
  }
  const reason = element('input','');
  reason.maxLength = 160;
  reason.placeholder = 'Причина решения';
  panel.append(element('p',base.tile === 'penalty' ? 'Итог штрафов со знаком минус' : 'Итог за костяшку'),points);
  if (base.tile !== 'penalty') panel.append(mode);
  panel.append(reason,button('Подтвердить по бланку',()=>{
    if (!points.value || !reason.value.trim()) return;
    $('dialog').close();
    direct({...base,kind:'ruling',points:Number(points.value),mode:mode.value,reason:reason.value,op:id()});
  },'primary'));
}

async function direct(op) {
  if (busy) return status('Идёт отправка. Повторите после обновления.',true);
  const who = user;
  busy = who;
  try {
    await request('turn',op);
    if (user !== who) return;
    if (op.kind === 'team') { $('add').reset(); $('registration').open = false; }
    $('log').hidden = true;
    busy = null;
    await sync();
  } catch(e) { report(e,who); }
  finally { if (busy === who) busy = null; }
}
$('add').onsubmit = e => {
  e.preventDefault();
  const number = Number($('number').value);
  if (!confirm('Кабинет ' + room + ' · добавить команду №' + number + '?')) return;
  direct({scope:user.scope,room,team:number,kind:'team',title:$('title').value.trim(),op:id()});
};
$('finish').onclick = () => {
  const stage = snapshot.stages[room];
  if (queue().some(q=>q.room===room)) return status('Сначала разберите очередь кабинета.',true);
  const review = stage.phase === 'open';
  const prompt = review ? 'Все судьи передали бланки и отправили очереди? Завершить игру и перейти к сверке?'
    : 'Свод и штрафы сверены? После утверждения исправления невозможны.';
  if (confirm('Кабинет ' + room + ' · ' + prompt)) {
    direct({op:id(),scope:user.scope,room,rev:stage.rev,kind:review?'review':'final'});
  }
};
$('back').onclick = () => { team = null; render(); window.scrollTo(0,0); };
$('cancel').onclick = () => $('dialog').close();
$('penalty').onclick = () => choose(current(),'penalty');
$('history').onclick = async () => {
  const who = user;
  if (!$('log').hidden) { $('log').hidden = true; return; }
  try {
    const data = await request('history');
    if (user !== who) return;
    $('log').replaceChildren(...data.map(x=>element('li',[x.created + ' UTC',x.actor,
      'каб. ' + x.room, x.team && '№' + x.team,tileName(x.tile),verbs[x.kind],x.after && x.after.points + ' б.',
      x.reason].filter(Boolean).join(' · '))));
    if (!data.length) $('log').append(element('li','Записей пока нет.'));
    $('log').hidden = false;
  } catch(e) { report(e,who); }
};
$('export').onclick = async () => {
  if (queue().length || fault) return status('Сначала разберите очередь и сверьте бланки.',true);
  const who = user;
  try {
    const csv = await request('csv');
    if (user !== who) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
    link.download = 'domino-' + who.rooms.join('-') + '.csv';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  } catch(e) { report(e,who); }
};
$('sync').onclick = () => sync();
$('demo').hidden = !local;
logout();
window.addEventListener('online',()=>sync());
window.addEventListener('offline',()=>{ if (snapshot) status('Нет сети. Сохраняйте бланки.',true); });
window.addEventListener('pageshow',e=>{ if (e.persisted) logout(); });
window.addEventListener('storage',e=>{ if (snapshot && e.key?.startsWith(prefix)) {render();sync();} });
setInterval(()=>{if (!document.hidden) sync();},12000);
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'})
    .then(()=>navigator.serviceWorker.ready).then(()=>{offlineReady = true;}).catch(()=>{});
}
