'use strict';
const $=id=>document.getElementById(id);
const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
const apiRoot=location.origin==='https://d1-d57.github.io'
 ?'https://math-kluychiki.ru/mathcool/api/':'./api/';
const prefix='mathcool:unified:1:';
const pages={oral:'Олимпиада',fast:'Домино',board:'Табло',desk:'Управление',materials:'Материалы'};
const phaseNames={open:'Игра',review:'Сверка',final:'Утверждено'};
const verbs={miss0:'Ошибок нет',miss1:'Одна ошибка',miss2:'Две ошибки',miss3:'Три ошибки',right:'Верно',wrong:'Неверно',drop:'Без ответа',undo:'Отмена',noise:'Шум',repeat:'Повтор',form:'Бланк',ruling:'Решение',team:'Состав',review:'Сверка',final:'Утверждено',mark:'Плюс',duplicate:'Повтор',remove:'Снятие',restore:'Исправление',add:'Добавление',close:'Закрытие'};
let me=null,state=null,page='',room,grade,filter=0,syncing=null,doing=false,warning=false,flashTimer,updated=0;
const conflicts=new Map();
function el(tag,text='',cls=''){
 const e=document.createElement(tag);e.className=cls;e.textContent=text;return e;
}
function btn(label,fn,cls='wide'){
 const b=el('button',label,cls);b.type='button';b.onclick=fn;return b;
}
function pills(root,list,value,change){
 root.replaceChildren(...list.map(([k,label])=>{
  const b=btn(label,()=>change(k),k===value?'active':'');
  b.dataset.id=k;b.setAttribute('aria-pressed',String(k===value));return b;
 }));
}
function input(label,value='',kind='input'){
 const wrap=el('label',label),field=el(kind);field.value=value;field.autocomplete='off';wrap.append(field);return [wrap,field];
}
function flash(text,warn=false){
 clearTimeout(flashTimer);$('flash').hidden=false;$('flash').className=warn?'warn':'';$('flash').textContent=text;
 flashTimer=setTimeout(()=>$('flash').hidden=true,warn?4700:1600);
}
function modal(title,...items){
 $('modalTitle').textContent=title;$('body').replaceChildren(...items);$('modalError').textContent='';
 if(!$('modal').open)$('modal').showModal();$('modal').scrollTop=0;
}
function closeModal(){ $('modal').close();$('body').replaceChildren(); }
$('cross').onclick=closeModal;
function showError(e){
 if(e.status===401 && me){logout();return}
 if($('modal').open)$('modalError').textContent=e.message;
 else flash(e.message,true);
}
async function request(path,data,who=me,binary=false){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),binary||data instanceof File?45000:14000);
 try{
  const headers={};
  if(who)headers.Authorization='Bearer '+who.token;
  if(data)headers['Content-Type']=data instanceof File?'application/octet-stream':'application/json';
  const r=await fetch(apiRoot+path,{method:data?'POST':'GET',headers,body:data instanceof File?data:data?JSON.stringify(data):undefined,
    credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});
  if(!r.ok){
   const info=await r.json().catch(()=>({}));
   throw Object.assign(Error(info.error||('Сервер вернул '+r.status)),{status:r.status});
  }
  return binary?await r.blob():await r.json();
 } catch(e){if(e.status)throw e;throw Error('Нет ответа сервера. Сохраните запись на бумаге.')}
 finally {clearTimeout(timer)}
}
function queues(all=false){
 const list=[];
 try{
  const start=all?prefix:prefix+me.scope+':';
  for(const key of Object.keys(localStorage)){
   if(!key.startsWith(start))continue;
   const raw=localStorage.getItem(key);if(!raw)continue;
   try{
    const x=JSON.parse(raw);
    if(key!==prefix+x.scope+':'+x.op||!['turn','mark','attempt'].includes(x.path))throw Error();
    list.push(x);
   }catch{warning=true}
  }
 }catch{warning=true}
 return list.sort((a,b)=>(a.rev||0)-(b.rev||0));
}
function queued(team,tile){return queues().some(x=>x.team===team&&x.tile===tile)}
function push(path,values){
 const item={path,op:uid(),scope:me.scope,...values};
 try{localStorage.setItem(prefix+me.scope+':'+item.op,JSON.stringify(item))}
 catch{warning=true;network();flash('Не записано! Продолжайте на бумаге.',true);return false}
 network();queueMicrotask(()=>{if(me){render();sync()}});return true;
}
function network(){
 if(!me)return;
 const n=queues().length;
 const offline=!updated||Date.now()-updated>22000;
 $('network').hidden=!(warning||n||offline);
 $('network').textContent=warning?'Память!':n?'Очередь '+n:offline?'Нет сети':'';

}
function outbox(){
 const box=el('div');
 for(const op of queues()){
  const p=op.path!=='turn'?state.oral?.students.find(s=>s.id===op.student):null;
  const label=p?p.name+' · задача '+op.task+(op.path==='attempt'?' · неудачи '+op.mistakes:op.value===false?' · снять':' · плюс'):
    'Каб. '+op.room+' · №'+op.team+' · '+op.tile+' · '+verbs[op.kind];
  const row=el('div',label,'box');
  if(conflicts.has(op.op)){
   row.append(el('p',conflicts.get(op.op)),btn('Сверено по бумаге',()=>{
    if(!confirm('Старший проверил эту запись? Убрать с телефона без изменения сервера?'))return;
    localStorage.removeItem(prefix+op.scope+':'+op.op);conflicts.delete(op.op);render();outbox();sync();
   }));
  }
  box.append(row);
 }
 const n=queues().length;
 modal('Очередь · '+n,el('p',warning?'Ошибка памяти. Сверьте бумажные записи.':n?'Не очищайте данные сайта. Отправьте записи или передайте спорные бланки старшему.':'Все локальные операции отправлены.'),box,
   btn('Обновить',async()=>{await sync();if(me&&$('modal').open)outbox()},'primary'));
}
$('network').onclick=outbox;
async function sync(){
 if(!me||syncing||doing)return;
 const who=me;syncing=who;
 try{
  const sent=[],failedCells=new Set();
  for(const op of queues()){
   if(me!==who)return;
   const cell=op.path!=='turn'?op.student+':'+op.task:null;
   if(cell&&failedCells.has(cell)){
    conflicts.set(op.op,'Проверьте предыдущую отметку.');
    continue;
   }
   try{
    const ack=await request(op.path,op,who);
    if(ack.op!==op.op)throw Error('Проверьте квитанцию.');
    sent.push(op);
   }catch(e){if(![400,403,409].includes(e.status))throw e;if(cell)failedCells.add(cell);conflicts.set(op.op,e.message)}
  }
  if(me!==who)return;
  const s=await request('state',null,who);
  if(me!==who)return;
  if(s.scope!==who.scope)return logout('Сменился тур. Войдите заново.');
  const changed=state&&(state.edition!==s.edition||JSON.stringify(state.packet)!==JSON.stringify(s.packet));
  const reassigned=me.room!==s.room||String(me.grades)!==String(s.grades);
  state=s;updated=Date.now();
  if(reassigned){
   me.room=s.room;me.grades=s.grades;
   grade=me.grades[0]||grade;room=me.room||room;
   fastBoard.reset();hidePeek();releaseImages();
   if($('modal').open&&!$('modal').classList.contains('pp-open'))closeModal();
   flash('Назначение изменено. Проверьте класс и кабинет.',true);
  }
  if(changed&&$('modal').open&&($('packetList')||$('reader')))materialsList();
  for(const op of sent){localStorage.removeItem(prefix+op.scope+':'+op.op);conflicts.delete(op.op)}
  if(queues().some(x=>!conflicts.has(x.op)))setTimeout(()=>{if(me===who)sync()},0);
  if(conflicts.size&&sent.length===0&&queues().length&&!$('modal').open)flash('Откройте очередь и сверьте бланки',true);
  render();
 }catch(e){if(me===who){updated=0;if(!state||e.status===401)logout(e.status===401?'':e.message);else if(e.status)showError(e)}}
 finally{if(syncing===who){syncing=null;network()}}
}
async function direct(path,body,after){
 const who=me;
 if(doing)return;
 doing=true;
 try{
  await request(path,{...body,scope:who.scope});
  if(who!==me)return;
  closeModal();doing=false;
  while(syncing===who)await new Promise(r=>setTimeout(r,60));
  if(who!==me)return;
  await sync();if(me===who){if(after)after();flash('Записано на сервере')}
 }catch(e){if(me===who)showError(e)}
 finally{if(who===me)doing=false}
}
function welcome(msg=''){
 const n=queues(true).length;
 $('entryNote').textContent=[msg,n?'В очереди на устройстве: '+n+'. Войдите с прежним кодом.':'',warning?'Недоступна память устройства.':''].filter(Boolean).join(' ');
}
function logout(message=''){
 staffReset();cancelTap();
 if(me)request('logout',{},me).catch(()=>{});
 me=state=syncing=null;page='';doing=false;updated=0;filter=0;conflicts.clear();fastBoard.reset();resetBook();closeModal();
 for(const id of ['students','scores','tools','editor','context','modalTitle','scoreTip','asof']){
  if($(id))$(id).replaceChildren();
 }
 delete $('students').dataset.signature;
 $('inside').hidden=$('network').hidden=$('flash').hidden=true;
 $('sections').replaceChildren();document.querySelector('header').hidden=true;
 $('login').hidden=false;$('pin').value='';document.body.className='';welcome(message);
}
$('enter').onsubmit=e=>e.preventDefault();
$('pin').oninput=async()=>{
 const field=$('pin');
 field.value=field.value.replace(/[^0-9]/g,'').slice(0,4);
 $('entryNote').textContent='';
 if(field.disabled||field.value.length!==4)return;
 const pin=field.value;field.disabled=true;field.value='';
 try{
  me=await request('login',{pin},null);
  room=me.room||20;grade=me.grades[0]||4;
  if(!me.grades.length&&!me.room&&!me.screen){
   try{const saved=Number(localStorage.getItem('mc-view-grade:'+me.scope));if([4,5,6].includes(saved))grade=saved}catch{}
  }
  page=me.screen?'board':me.grades.length?'oral':me.room?'fast':'board';
  await sync();
  if(!me||!state)return;
  $('inside').hidden=false;$('login').hidden=true;
  $('mode').hidden=me.mode!=='practice';
  $('mode').textContent=me.mode==='practice'?'Проба':'';
  go(page);landing();
 }catch(e){logout(e.message)}
 finally{field.disabled=false;if(!me)field.focus()}
};
function sections(){
 const oral=!!state.oral, domino=!!state.teams;
 const inDomino=['fast','board'].includes(page);
 document.querySelector('header').hidden=!(oral&&domino);
 $('sections').hidden=!(oral&&domino);
 if(oral&&domino){
  pills($('sections'),[['oral','Олимпиада'],['domino','Домино']],inDomino?'domino':page,id=>{
   if(id==='oral'&&page!=='oral')go('oral');
   if(id==='domino'&&page!==(me.room?'fast':'board'))go(me.room?'fast':'board');
  });
 }
}
function go(target){
 if(!state||target==='oral'&&!state.oral||target==='board'&&!state.teams||
    target==='fast'&&!me.room||['desk','materials'].includes(target)&&!me.admin)return;
 if(page==='materials'&&target!=='materials'&&!leaveEditor())return;
 fastBoard.reset();freeImages();
 page=target;closeModal();
 document.body.classList.remove('project');document.body.classList.toggle('big',page==='board');
 document.body.classList.toggle('wide',page==='oral'||page==='fast');
 for(const id of Object.keys(pages))$(id).hidden=id!==page;
 sections();
 if(page==='materials')loadDraft();
 if(page==='desk')desk();
 render();window.scrollTo(0,0);
}
function render(){
 if(!me||!state)return;
 network();
 $('bar').hidden=false;
 $('library').hidden=!hasLibrary()||!['oral','fast'].includes(page);
 $('context').hidden=page!=='oral'&&page!=='fast';
 $('context').textContent=page==='oral'?grade+' класс':page==='fast'?'Кабинет '+room:'';
 if(page==='oral')renderOral();
 if(page==='fast'){
  fastBoard.render($('fast'),{room,teams:state.teams.filter(t=>t.room===room),
   tiles:state.tiles,phase:state.stages[room].phase,canEdit:!!me.room,pending:queued,submit:item=>push('turn',item)});
  if(state.edition!==activeEdition){
   if(activeEdition!==-1){freeImages();published={};activeEdition=-1;fastBoard.reset();render();return}
   loadBook();
  }
 }
 if(page==='board')scores();
}
let changingAssignment=false;
async function saveAssignment(nextGrade,nextRoom){
 if(changingAssignment)return;
 if(queues().length)return outbox();
 const who=me;
 changingAssignment=true;
 try{
  if(me.room||me.grades.length){
   const changes=await request('assignment',{grade:state.oral?nextGrade:0,room:me.room?nextRoom:0});
   if(me!==who)return;
   Object.assign(me,changes);
  }else if(!me.screen){
   localStorage.setItem('mc-view-grade:'+me.scope,String(nextGrade));
  }
  grade=nextGrade;room=nextRoom;go(page);sync();
 }catch(e){if(who===me)showError(e)}
 finally{changingAssignment=false}
}
$('context').onclick=()=>{
 if(!me||!['oral','fast'].includes(page))return;
 const oral=page==='oral',current=oral?grade:room;
 const choices=el('div','','pick-context');
 for(const value of (oral?[4,5,6]:[20,21,22])){
  const option=btn(oral?value+' класс':'Кабинет '+value,()=>{
   if(value===current)return closeModal();
   return saveAssignment(oral?value:grade,oral?room:value);
  },value===current?'active':'');
  option.dataset.choice=value;
  option.setAttribute('aria-pressed',String(value===current));
  choices.append(option);
 }
 modal(oral?'Класс':'Кабинет',choices);
};
function renameTeam(t){
 if(state.stages[t.room].phase!=='open')return;
 if(queues().some(x=>x.team===t.number))return outbox();
 const form=el('form'),field=el('input'),save=el('button','Сохранить','primary');
 field.id='newTitle';field.required=true;field.maxLength=48;field.autocomplete='off';
 field.setAttribute('aria-label','Название команды');field.value=t.title;
 form.append(field,save);
 form.onsubmit=async e=>{
  e.preventDefault();
  const title=field.value.trim();
  if(!title){field.focus();return}
  if(title===t.title)return closeModal();
  save.disabled=true;
  await direct('team',{team:t.number,title,members:t.members,room:t.room,
   confirmed:t.confirmed,revision:t.revision});
  save.disabled=false;
 };
 modal('Команда №'+t.number,form);
 field.focus();field.select();
}
function settings(){
 const items=[],fields=[];
 const selector=(label,values,current,id)=>{
  const [l,f]=input(label,'','select');f.id=id;
  values.forEach(n=>f.add(new Option(n,n)));f.value=current;
  items.push(l);fields.push(f);return f;
 };
 const g=state.oral?selector('Класс',[4,5,6],grade,'changeGrade'):null;
 const r=me.room?selector('Кабинет домино',[20,21,22],room,'changeRoom'):null;
 const apply=btn('Сохранить',()=>saveAssignment(g?Number(g.value):grade,r?Number(r.value):room),'primary');
 apply.hidden=true;
 for(const f of fields)f.onchange=()=>apply.hidden=false;
 items.push(apply);
 if(!me.screen)items.push(btn('Инструкции',helpMenu));
 if(hasLibrary())items.push(btn('Материалы жюри',materialsList));
 if(me.room)items.push(btn('Составы команд',teamSettings));
 if(me.room)items.push(btn(page==='board'?'К игре':'Табло',()=>go(page==='board'?'fast':'board')));
 if(me.admin)items.push(btn('Управление',()=>go('desk')));
 items.push(btn('Выйти',()=>{if(page!=='materials'||leaveEditor())logout()},'danger'));
 modal(me.name,...items);
}
$('profile').onclick=settings;
// Native click handles keyboard and assistive activation. Pointer clicks must
// have finished a short stationary gesture over the same, unchanged cell.
const sheet=$('students');
let gesture=null,lastScroll=-Infinity;
function cancelTap(){gesture=null;clearTimeout(holdDelay)}
window.addEventListener('scroll',()=>{lastScroll=performance.now();cancelTap()},{passive:true});
window.addEventListener('blur',cancelTap);
document.addEventListener('visibilitychange',cancelTap);
document.addEventListener('pointerdown',e=>{
 cancelTap();
 const button=e.target.closest('#students [data-task]');
 if(!button||button.disabled||!e.isPrimary||e.button!==0)return;
 const now=performance.now();
 if(e.pointerType!=='mouse'&&now-lastScroll<150)return;
 gesture={button,id:e.pointerId,x:e.clientX,y:e.clientY,scroll:window.scrollY,at:now,stamp:button.dataset.stamp};
 if(e.pointerType!=='mouse')scheduleHold(button);
},{passive:true});
function checkPosition(e){
 if(!gesture||gesture.id!==e.pointerId)return;
 if(Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>8||
    window.scrollY!==gesture.scroll)cancelTap();
}
window.addEventListener('pointermove',checkPosition,{passive:true});
window.addEventListener('pointercancel',cancelTap,{passive:true});
window.addEventListener('pointerup',e=>{
 checkPosition(e);
 if(!gesture||gesture.id!==e.pointerId)return;
 const over=document.elementFromPoint(e.clientX,e.clientY)?.closest('button');
 if(over!==gesture.button||performance.now()-gesture.at>550)return cancelTap();
 clearTimeout(holdDelay);gesture.released=true;
},{passive:true});
sheet.addEventListener('click',e=>{
 const button=e.target.closest('[data-task]');
 const press=gesture;cancelTap();
 if(!button||button.disabled||page!=='oral'||!me)return;
 if((e.detail!==0||e.pointerType)&&(!press?.released||press.button!==button||
    press.stamp!==button.dataset.stamp||window.scrollY!==press.scroll))return;
 button.commit();
});
function renderOral(){
 const o=state.oral,review=o.phase==='review',can=review?me.admin:me.grades.includes(grade);
 const group=o.students.filter(p=>p.grade===grade).sort((a,b)=>a.name.localeCompare(b.name,'ru'));
 const labels=o.tasks[grade];
 $('context').textContent=grade+' класс'+(review&&me.admin?' · Сверка':!can?' · Просмотр':'');
 const key=JSON.stringify([grade,labels,group.map(p=>[p.id,p.name,p.note])]);
 if(sheet.dataset.signature!==key){
  cancelTap();
  sheet.dataset.signature=key;
  sheet.replaceChildren(...group.map(p=>{
   const title=group.some(x=>x.id!==p.id&&x.name===p.name)&&p.note?p.name+' · '+p.note:p.name;
   const row=el('section','','pupil');
   row.dataset.student=p.number;
   const name=btn(title,()=>attemptsDialog(p.id),'pupil-name');
   name.setAttribute('aria-label',title+' · попытки');
   name.title='Неудачные попытки';
   name.id='pupil-'+p.number;
   row.setAttribute('aria-labelledby',name.id);
   const cells=el('div','','tasks');
   cells.dataset.count=labels.length;cells.dataset.grade=grade;
   for(const task of labels){
    const button=el('button',task);
    button.type='button';
    button.dataset.task=task;
    cells.append(button);
   }
   row.append(name,cells);
   return row;
  }));
 }
 // Preserve the pressed button and focus across periodic state refreshes.
 const marks=queues().filter(x=>x.path!=='turn');
 group.forEach((p,index)=>{
  const row=sheet.children[index];
  row.firstChild.disabled=!can;
  const pendingForStudent=marks.filter(x=>x.student===p.id);
  labels.forEach((task,i)=>{
   const b=row.lastChild.children[i];
   const c=p.marks[task]||{rev:0,active:false};
   const pending=pendingForStudent.filter(x=>x.task===task);
   const last=pending[pending.length-1], wait=!!last;
   const lastMark=pending.filter(x=>x.path==='mark').pop();
   const active=lastMark?lastMark.value!==false:c.active;
   const mistakes=pending.filter(x=>x.path==='attempt').pop()?.mistakes??c.mistakes??0;
   const blocked=pending.some(x=>conflicts.has(x.op));
   const rev=wait?last.rev+1:c.rev;
   const stamp=[rev,active,wait,blocked,can,review,mistakes].join(':');
   if(b.dataset.stamp===stamp)return;
   b.dataset.stamp=stamp;
   b.commit=()=>{
    if(mistakes===3)return attemptsDialog(p.id);
    const data={student:p.id,task,rev};
    if(review){
     const reason=prompt((c.active?'Снять':'Поставить')+' плюс · '+task+' · '+p.name+'? Укажите причину.');
     if(reason?.trim())direct('correct',{...data,value:!c.active,reason:reason.trim()});
    }else if(!blocked)push('mark',{...data,value:!active});
   };
   b.className=wait?'wait':active?'saved':'';
   b.setAttribute('aria-pressed',String(active));
   b.setAttribute('aria-label',row.firstChild.textContent+' · Задача '+task+(active?can?', снять плюс':', зачтена':can?', поставить плюс':', без отметки')+(wait?', в очереди':''));
   b.textContent=task;
   if(active)b.append(el('span','+'));
   if(mistakes){
    b.insertBefore(el('small',['','−','=','0'][mistakes],'mistake'),b.querySelector('span'));
    if(mistakes===3)b.classList.add('exhausted');
    b.setAttribute('aria-label',row.firstChild.textContent+' · '+task+' · неудачных попыток '+mistakes+(active?' · зачтено':''));
   }
   if(wait)b.append(el('i','◷'));
   b.disabled=!can||blocked||(review&&wait);
  });
 });
}
function teamSettings(){
 const items=state.teams.map(t=>btn('№'+t.number+' · '+t.title+' · каб. '+t.room,()=>editTeam(t)));
 items.push(btn('Добавить команду',()=>editTeam({number:Math.max(0,...state.teams.map(t=>t.number))+1,room,label:'Новая команда',title:'',members:'',confirmed:true,revision:-1})));
 modal('Составы команд',...items);
}
function teamSearch(){
 if(!me?.room||!state?.teams)return;
 const [label,query]=input('Фамилия участника');
 query.type='search';query.autocomplete='off';query.enterKeyHint='search';
 const results=el('div','','list');
 const normalize=text=>text.toLowerCase().replaceAll('ё','е').replace(/[^а-яa-z0-9]+/g,' ').trim();
 const show=()=>{
  results.replaceChildren();
  const text=normalize(query.value);
  if(text.length<2){results.append(el('p','Введите хотя бы две буквы фамилии.'));return}
  const words=text.split(' ');
  for(const t of state.teams){
   const people=t.members.split('\n').filter(name=>words.every(word=>normalize(name).includes(word)));
   if(!people.length)continue;
   const caption='№'+t.number+' · '+t.title+(t.confirmed?' · в игре, каб. '+t.room:'');
   const option=btn('',()=>editTeam(t,{fromSearch:true}),'row');
   option.append(el('span',caption),el('small',people.join(', ')));
   results.append(option);
  }
  if(!results.children.length)results.append(el('p','Команда не найдена. Проверьте фамилию другого участника.'));
 };
 query.addEventListener('input',show);
 show();modal('Найти команду',label,results);query.focus();
}
function editTeam(t,{fromSearch=false}={}){
 const [a,title]=input('Название команды',t.title),[b,names]=input('Состав · по одному участнику в строке',t.members,'textarea');
 const [c,where]=input('Кабинет','','select');
 [20,21,22].forEach(r=>where.add(new Option('№'+r,r)));where.value=fromSearch&&!t.confirmed?room:t.room;
 const check=el('input');check.type='checkbox';check.checked=fromSearch||t.confirmed||t.revision===-1;
 const l=el('label',' В игре · открыть ввод');l.prepend(check);
 const items=[el('p',t.label),a,b,c,l,el('small','Перевести в другой кабинет можно до первого ответа.')];
 if(fromSearch&&!t.confirmed){title.value=t.title===t.label?'':t.title;title.placeholder='Со слов капитана';}
 if(state.stages[t.room].phase==='open')items.push(btn(fromSearch&&!t.confirmed?'Зарегистрировать':'Сохранить',()=>{
  if(!title.value.trim()){title.focus();return}
  return direct('team',{team:t.number,title:title.value.trim(),members:names.value,
   room:Number(where.value),confirmed:check.checked,revision:t.revision},()=>{fastBoard.reset();render()});
 },'primary'));
 else for(const i of [title,names,where,check])i.disabled=true;
 modal('Команда №'+t.number,...items);
 if(fromSearch&&!t.confirmed)title.focus();
}
function scores(){
 pills($('filters'),[[0,'Все'],[20,'20'],[21,'21'],[22,'22']],filter,r=>{filter=r;scores()});
 const list=state.teams.filter(t=>t.confirmed&&(!filter||t.room===filter)).sort((a,b)=>b.total-a.total||a.number-b.number);
 const full=window.innerWidth>=1100;
 const table=el('table'),head=el('tr');
 const columns=['#','Команда','Каб.','Итог','Штр.',...(full?state.tiles:[])];
 for(const c of columns)head.append(el('th',c,c==='Команда'?'title':''));
 table.append(head);
 let place=0;
 list.forEach((t,i)=>{
  if(!i||list[i-1].total!==t.total)place=i+1;
  const row=el('tr');row.dataset.number=t.number;
  row.append(el('td',place),el('td','№'+t.number+' '+t.title,'title'),el('td',t.room),el('td',t.total,'total'),el('td',t.penalty||'·'));
  if(full)state.tiles.forEach(tile=>{
   const c=t.cells[tile];
   row.append(el('td',!c?.attempt?'':c.closed?c.points:c.label==='Сброс'?'–':'0',c?.yellow?'yellow':''));
  });
  table.append(row);
 });
 $('scores').replaceChildren(list.length?table:el('p','Пока нет подтверждённых команд.'));
 $('asof').textContent=new Date(updated).toLocaleTimeString('ru-RU');
 $('scoreTip').textContent=(me.mode==='practice'?'Пробный тур · ':'')+(filter?[filter]:[20,21,22]).map(r=>'№'+r+' '+phaseNames[state.stages[r].phase].toLowerCase()).join('　')+
   ' · Штрафы уже в итоге. При равенстве баллов места общие.';
}
$('project').onclick=async()=>{
 if(!me.screen&&!document.body.classList.contains('project')&&!confirm('Для показа детям безопаснее отдельный код «Табло». На этом устройстве останутся права вашего профиля. Развернуть таблицу?'))return;
 const full=document.body.classList.toggle('project');
 $('project').textContent=full?'Свернуть':'На весь экран';
 try{if(full)await document.documentElement.requestFullscreen();else if(document.fullscreenElement)await document.exitFullscreen()}catch{}
 scores();
};
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement){document.body.classList.remove('project');$('project').textContent='На весь экран'}});
window.addEventListener('resize',()=>{if(page==='board'&&state)scores()});
async function download(id){
 const user=me;
 try{
  const blob=await request('csv/'+id,null,user,true);if(me!==user)return;
  const a=el('a');a.href=URL.createObjectURL(blob);a.download='mathcool-'+me.mode+'-'+id+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6000);
 }catch(e){if(me===user)showError(e)}
}
function desk(){
 const box=$('tools');
 box.replaceChildren(btn('Условия, ответы и решения',()=>go('materials'),'primary'),el('h3','Устная олимпиада'));
 if(state.oral.phase==='open'){
  box.append(btn('Добавить участника',()=>{
   const [a,name]=input('Имя и фамилия'),[b,g]=input('Класс','','select'),[c,note]=input('Кабинет или пометка');
   [4,5,6].forEach(k=>g.add(new Option(k,k)));g.value=grade;
   modal('Новый участник',a,b,c,btn('Добавить',()=>direct('add',{name:name.value,grade:Number(g.value),note:note.value}),'primary'));
  }),btn('Завершить устный приём',()=>{
    if(queues().length)return outbox();
    if(confirm('Все судьи передали очереди? Завершить ввод без возможности возврата? Дальше только сверка по карточкам.'))direct('close',{},desk);
  },'danger'));
 }else box.append(el('p','Сверка. Откройте устную и выберите ячейку участника для исправления.'));
 box.append(el('h3','Домино'),btn('Исправить по бланку',correctTile));
 for(const r of [20,21,22]){
  const st=state.stages[r];
  if(st.phase==='final'){box.append(el('p','Кабинет '+r+' · утверждено'));continue}
  const review=st.phase==='open',label='Каб. '+r+' · '+(review?'завершить игру':'утвердить итоги');
  box.append(btn(label,()=>{
   if(queues().length)return outbox();
   if(confirm(label+'? '+(review?'Проверьте, что все отправили очереди. Останется только сверка.':'После утверждения исправления невозможны.')))
    direct('turn',{op:uid(),kind:review?'review':'final',room:r,rev:st.rev},desk);
  }));
 }
 box.append(el('h3','Сверка и выгрузка'),btn('Сверить фотографии карточек',()=>window.passports.open()),
  btn('Журнал записей',historyView),btn('Снимок для переноса в таблицы · JSON',snapshotDownload),
  btn('Общий свод и штрафы · CSV',()=>download('common')));
 for(const g of [4,5,6])box.append(btn('Сверка с паспортами · '+g+' класс · CSV',()=>download('check-'+g)));
 for(const [id,title] of [['4','Устная · 4 класс'],['5','Устная · 5 класс'],['6','Устная · 6 класс'],['domino','Домино · результаты'],['teams','Домино · составы']])
  box.append(btn(title+' · CSV',()=>download(id)));
 if(me.mode==='practice'){
  box.append(el('h3','Переход к олимпиаде'),el('p','Сейчас видны только вымышленные данные. Рабочие списки и результаты изолированы.'),
   btn('Открыть рабочий тур…',activate,'danger'));
 }
}
function activate(){
 const [l,field]=input('Для перехода введите СТАРТ');
 modal('Открыть рабочий тур?',el('p','Этот переход для всех, без возврата. Все сеансы завершатся. Личные коды сохранятся. Пробные отметки и пробная публикация ключа не переносятся. Черновик материалов останется у владельца.','hint'),l,
 btn('Начать рабочий тур',async()=>{
  if(field.value!=='СТАРТ')return $('modalError').textContent='Проверьте подтверждение.';
  if(!confirm('Перевести всех участников на рабочие списки?'))return;
  try{await request('activate',{confirm:field.value});logout('Рабочий тур открыт. Введите код заново.')}catch(e){showError(e)}
 },'danger'));
}
function correctTile(){
 const [a,team]=input('Команда','','select'),[b,tile]=input('Костяшка','','select');
 state.teams.filter(t=>t.confirmed&&state.stages[t.room].phase!=='final').forEach(t=>team.add(new Option('№'+t.number+' '+t.title+' · '+t.room,t.number)));
 [...state.tiles,'penalty'].forEach(s=>tile.add(new Option(s==='penalty'?'Штрафы':s,s)));
 const body=el('div');
 function choose(){
  const t=state.teams.find(x=>x.number===Number(team.value));if(!t)return;
  const k=tile.value,c=t.cells[k]||{rev:0,points:0},pen=k==='penalty';
  const [d,points]=input(pen?'Общий штраф со знаком минус':'Итог за костяшку',c.points);points.type='number';
  const [f,mode]=input('Статус','','select'),[h,reason]=input('Причина');
  for(const [v,title] of [['closed','Закрыта'],['yellow','Жёлтая'],['new','Снять запись'],['retry','Осталась попытка']])
   if(v!=='retry'||k!=='0-0')mode.add(new Option(title,v));
  f.hidden=pen;mode.onchange=()=>{if(mode.value!=='closed')points.value=0};
  body.replaceChildren(d,f,h,btn('Подтвердить по бланку',()=>{
   if(!points.value||!reason.value.trim())return $('modalError').textContent='Укажите баллы и причину.';
   direct('turn',{op:uid(),room:t.room,team:t.number,rosterRev:t.revision,tile:k,rev:c.rev,kind:'ruling',
     points:Number(points.value),mode:mode.value,reason:reason.value},desk);
  },'primary'));
 }
 team.onchange=tile.onchange=choose;choose();modal('Решение старшего',a,b,body);
}
async function historyView(){
 const who=me;
 try{
  const h=await request('history');if(who!==me)return;
  const items=[];
  for(const [list,title] of [[h.domino,'Домино'],[h.oral,'Устная']]){
   const d=el('details');d.append(el('summary',title+' · '+list.length));
   for(const r of list){
    d.append(el('p',[r.created+' UTC',r.actor,r.room&&'каб. '+r.room,(r.team||r.number)&&'№'+(r.team||r.number),r.task||r.tile,verbs[r.kind||r.action],r.reason].filter(Boolean).join(' · ')));
   }
   items.push(d);
  }
  modal('Журнал',...items);
 }catch(e){if(me===who)showError(e)}
}
$('deskBack').onclick=()=>go('desk');
document.addEventListener('keydown',e=>{if(me&&page==='fast'&&!$('modal').open)fastBoard.key(e)});
window.addEventListener('online',sync);
window.addEventListener('offline',()=>{updated=0;network()});
window.addEventListener('storage',e=>{if(me&&state&&e.key?.startsWith(prefix+me.scope+':')){render();sync()}});
window.addEventListener('pageshow',e=>{if(e.persisted)logout()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&me)sync()});
setInterval(()=>{if(!document.hidden&&me){network();sync()}},5000);
welcome();
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{warning=true;network()});
