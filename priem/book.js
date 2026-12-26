'use strict';
const kinds={tasks:'Условия',answers:'Ответы',solutions:'Решения'};
let activeEdition=-1,published={},chosen='0-0',draft=null,editing='0-0',dirty=false,bookBusy=false,editorBusy=false;
const urls=new Set();
function freeImages(){urls.forEach(s=>URL.revokeObjectURL(s));urls.clear()}
function resetBook(){
 freeImages();published={};draft=null;editing=chosen='0-0';activeEdition=-1;
 dirty=bookBusy=editorBusy=false;
}
function leaveEditor(){
 if(dirty&&!confirm('Несохранённые изменения пропадут. Продолжить?'))return false;
 dirty=false;freeImages();return true;
}
window.addEventListener('beforeunload',event=>{
 if(dirty){event.preventDefault();event.returnValue=''}
});
function grid(root,selected,change,files){
 root.replaceChildren(...state.tiles.map(t=>{
  const b=btn(t.replace('-','–'),()=>change(t),t===selected?'active':files.answers&&!files.answers.cards[t].text?'missing':'');
  b.dataset.key=t;return b;
 }));
}
async function loadBook(){
 if(bookBusy||page!=='fast'||!me)return;
 const who=me;bookBusy=true;
 try{
  const result=await request('book');
  if(who!==me)return;
  published=result.files;activeEdition=result.version;
  if(page==='fast')render();
 }catch(e){if(who===me)showError(e)}
 finally{if(who===me)bookBusy=false}
}
function original(file,initial,bbox,registry=urls){
 const wrap=el('details'),scroll=el('div','','scroll'),panel=el('div','','line');
 wrap.append(el('summary','Оригинал · стр. '+(initial||1)+' из '+file.pages));
 const counter=el('b');
 let n=Number(initial)||1,last=0;
 async function draw(){
  const mine=++last,who=me;
  counter.textContent=n+' / '+file.pages;
  scroll.textContent='Загрузка…';
  try{
   const blob=await request('image/'+file.id+'/'+n,null,who,true);
   if(mine!==last||me!==who||!scroll.isConnected)return;
   const img=el('img','','preview');img.src=URL.createObjectURL(blob);registry.add(img.src);
   img.alt='Страница '+n;img.onclick=()=>img.classList.toggle('large');
   if(bbox&&n===initial){
    await img.decode();
    if(mine!==last||me!==who||!scroll.isConnected)return;
    const [x,y,right,bottom]=bbox;
    const canvas=el('canvas','','preview');
    canvas.width=Math.round((right-x)*img.naturalWidth);
    canvas.height=Math.round((bottom-y)*img.naturalHeight);
    canvas.getContext('2d').drawImage(img,x*img.naturalWidth,y*img.naturalHeight,canvas.width,canvas.height,0,0,canvas.width,canvas.height);
    canvas.onclick=()=>canvas.classList.toggle('large');
    scroll.replaceChildren(canvas,btn('Открыть страницу целиком',()=>scroll.replaceChildren(img)));
   }else scroll.replaceChildren(img);
   scroll.scrollTop=0;
  }catch(e){if(me===who){scroll.textContent=e.message;if(e.status===401)showError(e)}}
 }
 panel.append(btn('←',()=>{if(n>1){n--;draw()}},''),counter,btn('→',()=>{if(n<file.pages){n++;draw()}},''));
 wrap.append(panel,scroll);wrap.ontoggle=()=>{if(wrap.open)draw()};
 if(bbox)wrap.open=true;
 return wrap;
}
function appendSources(box,tile){
 for(const name of ['answers','tasks','solutions']){
  const file=published[name];if(!file)continue;
  const card=file.cards[tile];
  if(name==='answers'){
   if(file.pdf){
    const source=original(file,card.page,card.bbox);
    source.open=!!card.picture;
    box.append(source);
   }
   continue;
  }
  const section=el('details');
  section.append(el('summary',name==='tasks'?'Условие':'Решение'),el('div',card.text,'copy'));
  if(file.pdf)section.append(original(file,card.page,card.bbox));
  box.append(section);
 }
}
async function loadDraft(){
 const user=me;
 $('editor').textContent='Загрузка…';
 try{
  const res=await request('draft');
  if(me!==user||page!=='materials')return;
  draft=res;dirty=false;drawEditor();
 }catch(e){if(me===user)showError(e)}
}
async function editCall(path,payload,success){
 if(editorBusy)return;
 const user=me;
 editorBusy=true;
 const field=$('editor').querySelector('fieldset');
 if(field)field.disabled=true;
 flash('Обрабатываем…');
 try{
  const res=await request(path,payload);
  if(me!==user)return;
  if(res.files){draft=res;dirty=false;if(page==='materials')drawEditor()}
  else{activeEdition=-1;await sync();if(page==='materials')drawEditor()}
  flash(success);
 }catch(e){if(me===user)showError(e)}
 finally{if(me===user){editorBusy=false;if(field)field.disabled=false}}
}
function drawEditor(){
 freeImages();
 const root=el('fieldset');
 const files=draft.files;
 $('editor').replaceChildren(root);
 root.append(el('p','Черновик доступен только владельцу. Загрузите PDF с текстом, TXT или CSV до 16 МиБ. Проверьте 28 ответов по оригиналу. Судьи увидят их после публикации.'),
   el('small','Пример строки: 2-5; 42. Если в PDF только сканы, заполните ответы вручную. Условия и решения необязательны.'));
 const uploads=el('details');
 uploads.open=!files.answers;
 uploads.append(el('summary','Загрузка файлов · '+Object.keys(files).length+' из 3'));
 for(const [name,title] of Object.entries(kinds)){
  const group=el('div','','part'),file=files[name],picker=el('input');
  picker.type='file';picker.accept='.pdf,.csv,.txt';picker.dataset.upload=name;
  picker.onchange=()=>{
   const f=picker.files[0];if(!f)return;
   if(dirty){picker.value='';return flash('Сначала сохраните карточку.',true)}
   if(f.size>16*1024*1024){picker.value='';return flash('Максимальный размер — 16 МиБ.',true)}
   if(file&&!confirm('Заменить раздел «'+title+'» в черновике?')){picker.value='';return}
   picker.value='';uploads.open=true;
   editCall('upload/'+name+'/'+draft.version,f,'Файл разобран. Сверьте карточки.');
  };
  group.append(el('b',title),picker);
  if(file){
   group.append(el('small',file.pages+' стр. · распознано '+Object.values(file.cards).filter(c=>c.text).length+' из 28'));
   for(const w of file.warnings)group.append(el('p',w,'hint'));
   group.append(btn('Убрать из черновика',()=>{
    if(!dirty&&confirm('Убрать раздел «'+title+'»?'))editCall('remove',{kind:name,version:draft.version},'Удалено из черновика');
   }));
  }
  uploads.append(group);
 }
 root.append(uploads);
 if(Object.keys(files).length){
  for(const [kind,f] of Object.entries(files)){if(f.warnings.length)root.append(el('small',kinds[kind]+' · '+f.warnings.filter(w=>!w.startsWith('Нужно заполнить')).join(' ')))}
  const n=files.answers?Object.values(files.answers.cards).filter(c=>c.text.trim()).length:0;
  root.append(el('h3','Карточки · '+n+' из 28 ответов'));
  const tiles=el('div','','tiles');
  grid(tiles,editing,t=>{if(leaveEditor()){editing=t;drawEditor()}},files);
  root.append(tiles);
  const fields={};
  for(const name of ['answers','tasks','solutions']){
   const file=files[name];if(!file)continue;
   const group=el('div','','part'),card=file.cards[editing];
   const [label,txt]=input(kinds[name]+' · '+editing,card.text,'textarea');
   txt.dataset.edit=name;txt.oninput=()=>dirty=true;group.append(label);
   const [pageLabel,number]=input('Страница оригинала · 0 если неизвестна',card.page);
   number.type='number';number.min=0;number.max=file.pages;number.oninput=()=>dirty=true;
   if(file.pdf)group.append(pageLabel,original(file,card.page,card.bbox));
   fields[name]={txt,number};root.append(group);
  }
  const save=btn('Сохранить карточку '+editing,()=>{
   const body={version:draft.version,tile:editing};
   for(const [k,v] of Object.entries(fields))body[k]={text:v.txt.value,page:Number(v.number.value)};
   editCall('save',body,'Изменения сохранены в черновике');
  },'primary');
  save.id='saveCard';root.append(save);
  const publish=btn(me.mode==='practice'?'Опубликовать для тренировки':'Опубликовать для судей',()=>{
   if(dirty)return flash('Сначала сохраните изменения.',true);
   if(confirm('Все 28 ответов сверены с оригиналом? Открыть эту редакцию судьям текущего тура?'))
    editCall('publish',{version:draft.version,mode:me.mode,checked:true},'Материалы опубликованы');
  },'primary');
  publish.id='publish';publish.disabled=n!==28||state.canPublish===false;root.append(publish);
 }
 if(state.canPublish===false)root.append(el('p','Публикация вручную доступна владельцу после открытия материалов в рабочем туре.'));
 if(state.canRestore)root.append(btn('Вернуть исходный комплект 27 декабря',()=>{
  if(!dirty&&confirm('Снова открыть первоначальные условия и ответы 27 декабря?'))editCall('original',{version:draft.version,checked:true},'Исходный комплект восстановлен');
 }));
 if(state.edition&&state.canPublish!==false)root.append(btn('Снять публикацию в этом туре',()=>{
  if(!dirty&&confirm('Скрыть материалы от судей, сохранив черновик?'))editCall('withdraw',{version:draft.version},'Материалы скрыты');
 },'danger'));
}
