'use strict';
const guideTitles={oral:'Устный приём',domino:'Домино',stations:'Станции'};
const staffUrls=new Set();
let hoverDelay,holdDelay,peekButton;
function releaseImages(){
 for(const link of staffUrls)URL.revokeObjectURL(link);
 staffUrls.clear();
}
function hidePeek(){
 clearTimeout(hoverDelay);peekButton=null;
 const node=$('peek');
 if(node){node.remove();releaseImages()}
}
function staffReset(){
 clearTimeout(holdDelay);hidePeek();releaseImages();
 window.passports.reset();
}
function availableFor(g){return state?.packet?.includes('q'+g)}
function labelFile(file){
 if(file==='game')return 'Домино · условия';
 if(file==='key')return 'Домино · ответы';
 return file[1]+' класс · '+(file[0]==='q'?'условия':'решения');
}
function packetButtons(){
 const list=el('div','','fileList');
 for(const id of state.packet||[]){
  const b=btn(labelFile(id)+' · PDF',async()=>{
   const user=me;
   b.disabled=true;
   try{
    const file=await request('packet/'+id,null,user,true);
    if(user!==me||!b.isConnected)return;
    const a=el('a');a.href=URL.createObjectURL(file);a.download='MathCool-27-'+id+'.pdf';
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
   }catch(e){if(user===me)showError(e)}
   finally{b.disabled=false}
  });
  b.dataset.doc=id;list.append(b);
 }
 return list;
}
function hasLibrary(){
 return !!(me&&!me.screen&&state&&(state.packet?.length||(me.room&&state.mode==='event'&&state.edition)));
}
function hasGameBook(){
 return !!(me.room&&(state.packet?.includes('game')||(state.mode==='event'&&state.edition)));
}
$('library').onclick=materialsList;
function materialsList(){
 hidePeek();releaseImages();
 const box=el('div');box.id='packetList';
 if(hasLibrary()){
  const grades=me.grades.filter(availableFor);
  function oralGrid(){
   for(const g of grades){
    box.append(el('h3',g+' класс'));
    const grid=el('div','','lesson-grid');
    for(let n=1;n<=10;n++){
     const item=btn(String(n),()=>oralCard(g,String(n),true),'');
     item.dataset.lesson=n;grid.append(item);
    }
    box.append(grid);
   }
  }
  function gameGrid(){
   if(!hasGameBook())return;
   box.append(el('h3','Домино'));
   const grid=el('div','','tiles');
   for(const tile of state.tiles){
    const item=btn(tile.replace('-','–'),()=>dominoCard(tile),'');
    item.dataset.lesson=tile;grid.append(item);
   }
   box.append(grid);
  }
  if(page==='fast'){gameGrid();oralGrid()}else{oralGrid();gameGrid()}
  if(state.packet.length){
   const files=el('details');files.append(el('summary','Скачать PDF'),packetButtons());
   box.append(files);
  }
  box.append(el('small','Только для жюри. Не пересылайте файлы и не показывайте экран детям.'));
 }else box.append(el('p','Нет доступных файлов для этого профиля.'));
 modal('Материалы жюри',box);
}
function reader(title,items,id,open){
 releaseImages();
 const root=el('div');root.id='reader';
 const i=items.indexOf(id);
 const controls=el('div','','reader-nav');
 const prev=btn('←',()=>open(items[i-1]),'');
 const next=btn('→',()=>open(items[i+1]),'');
 prev.setAttribute('aria-label','Предыдущая задача');
 next.setAttribute('aria-label','Следующая задача');
 prev.disabled=i<=0;next.disabled=i===items.length-1;
 controls.append(prev,btn('Все задачи',materialsList,''),next);
 root.append(controls);modal(title,root);
 return root;
}
async function dominoCard(tile){
 if(!hasGameBook())return;
 const user=me,edition=state.edition;
 const root=reader('Домино · '+tile.replace('-','–'),state.tiles,tile,dominoCard);
 const loading=el('p','Загрузка…');root.append(loading);
 try{
  const result=await request('book',null,user);
  if(user!==me||!root.isConnected||!$('modal').open)return;
  if(edition!==result.version){await sync();return}
  loading.remove();
  for(const name of ['tasks','answers','solutions']){
   const file=result.files[name],card=file?.cards[tile];
   if(!card)continue;
   const section=el('section');
   section.append(el('h3',kinds[name]));
   if(card.text)section.append(el('div',card.text,name==='answers'?'copy key-result':'copy'));
   if(file.pdf){
    const source=original(file,card.page,card.bbox,staffUrls);
    source.open=!!(card.picture||(!card.text&&card.page)||(card.bbox&&name==='tasks'));
    section.append(source);
   }
   root.append(section);
  }
  if(!result.files.answers)root.append(el('p','Ключ снят с публикации.'));
 }catch(e){if(me===user&&root.isConnected){loading.remove();showError(e)}}
}
async function guide(id){
 if(!Object.hasOwn(guideTitles,id)||me.screen)return;
 const user=me;
 try{
  const result=await request('guide/'+id);
  if(user!==me)return;
  const article=el('article','','guide');
  // Only reviewed, server-owned HTML fragments; no markup from uploaded files.
  article.innerHTML=result.html;
  article.querySelector('h1')?.remove();
  if(state.packet?.length&&id!=='stations')article.prepend(btn('Материалы жюри',materialsList,'primary'));
  modal(guideTitles[id],article);
 }catch(e){if(me===user)showError(e)}
}
function helpMenu(){
 const buttons=Object.keys(guideTitles).map(id=>btn(guideTitles[id],()=>guide(id)));
 modal('Инструкции',...buttons);
}
function landing(){
 const url=new URL(location.href);
 const id=url.searchParams.get('guide');
 if(!id||me.screen)return;
 if(id==='files')materialsList();
 else if(id==='all')helpMenu();
 else guide(id);
}
function part(box,g,n,what){
 const image=el('img','','original-fragment');
 image.alt=what==='task'?'Условие':what==='answer'?'Ответ':'Решение';
 box.append(image);
 const user=me;
 request('oral/'+g+'/'+n+'/'+what,null,user,true).then(blob=>{
  if(user!==me||!image.isConnected)return;
  const link=URL.createObjectURL(blob);staffUrls.add(link);image.src=link;
 }).catch(e=>{
  if(user===me&&image.isConnected){
   image.replaceWith(el('p',e.message));
   if(e.status===401)showError(e);
  }
 });
}
function fragments(g,task,hover){
 const n=parseInt(task,10),box=el('div','','fragments');
 part(box,g,n,'task');
 const answer=state.shortAnswers?.includes(g+'-'+n);
 if(answer)part(box,g,n,'answer');
 if(!hover){
  const details=el('details');details.append(el('summary','Полное решение'));
  details.ontoggle=()=>{
   if(details.open&&!details.querySelector('img'))part(details,g,n,'solution');
  };
  if(!answer)details.open=true;
  box.append(details);
 }else if(!answer)part(box,g,n,'solution');
 return box;
}
function oralCard(g,task,back=false){
 if(!availableFor(g))return;
 hidePeek();releaseImages();
 const title=g+' класс · №'+task;
 if(back){
  const root=reader(title,Array.from({length:10},(_,i)=>String(i+1)),String(task),n=>oralCard(g,n,true));
  root.append(fragments(g,task,false));
 }else modal(title,fragments(g,task,false));
}
$('modal').addEventListener('close',()=>{if(!$('modal').open)releaseImages()});
function scheduleHold(button){
 if(!availableFor(grade))return;
 clearTimeout(holdDelay);
 holdDelay=setTimeout(()=>{
  if(!gesture||gesture.button!==button||!button.isConnected||page!=='oral'||!me)return;
  cancelTap();oralCard(grade,button.dataset.task);
 },620);
}
sheet.addEventListener('contextmenu',e=>{if(availableFor(grade)&&e.target.closest('[data-task]'))e.preventDefault()});
sheet.addEventListener('pointerover',e=>{
 const b=e.target.closest('[data-task]');
 if(e.pointerType!=='mouse'||!b||!availableFor(grade)||b===peekButton)return;
 hidePeek();peekButton=b;
 hoverDelay=setTimeout(()=>{
  if(!me||page!=='oral'||!b.isConnected||!b.matches(':hover')||$('modal').open)return;
  const card=el('aside','','peek');card.id='peek';
  if(b.getBoundingClientRect().left>innerWidth/2)card.classList.add('left');
  card.append(el('b',grade+' класс · №'+b.dataset.task),fragments(grade,b.dataset.task,true));
  document.body.append(card);
 },500);
});
sheet.addEventListener('pointerout',e=>{if(peekButton&&!peekButton.contains(e.relatedTarget))hidePeek()});
sheet.addEventListener('pointerdown',hidePeek);
window.addEventListener('scroll',hidePeek,{passive:true});
window.addEventListener('blur',hidePeek);
function attemptsDialog(id){
 const p=state.oral.students.find(s=>s.id===id);
 if(!p||(!me.admin&&(!me.grades.includes(p.grade)||state.oral.phase!=='open')))return;
 const box=el('div'),choices=el('div','','lesson-grid'),detail=el('div');
 box.append(el('p','Выберите задачу и отметьте число неудачных попыток на карточке.'),choices,detail);
 for(const task of state.oral.tasks[p.grade]){
  const c=p.marks[task]||{active:false,rev:0};
  const b=btn(task,()=>{
   for(const node of choices.children)node.classList.toggle('picked',node===b);
   const actions=el('div','','miss-options');
   const pending=queues().some(x=>x.student===p.id&&x.task===task);
   if(pending){detail.replaceChildren(el('p','Сначала отправьте очередь по этой задаче.'));return}
   for(const [n,text] of ['Нет','−','− −','0'].entries()){
    const item=btn(text,()=>{
     if(n===(c.mistakes||0)){closeModal();return}
     if(push('attempt',{student:p.id,task,mistakes:n,rev:c.rev}))closeModal();
    },n===(c.mistakes||0)?'picked':'');
    item.dataset.misses=n;item.disabled=n===3&&!!c.active;
    item.setAttribute('aria-label',n+' неудачных попыток');actions.append(item);
   }
   detail.replaceChildren(el('h3','№'+task+' · неудачные попытки'),actions,el('small','Нет · одна · две · три. Третья неудача закрывает задачу.'));
   if(availableFor(grade))detail.append(btn('Условие и решение',()=>oralCard(grade,task)));
  },'');
  b.dataset.attempt=task;choices.append(b);
 }
 modal(p.name,box);
}
async function snapshotDownload(){
 const who=me;
 try{
  const data=await request('snapshot');
  if(who!==me)return;
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const a=el('a');a.href=URL.createObjectURL(blob);a.download='mathcool-'+me.mode+'-snapshot.json';
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
 }catch(e){if(me===who)showError(e)}
}
