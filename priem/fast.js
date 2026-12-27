// One list, one team card. A verdict applies only to the version shown.
window.fastBoard=(()=>{
 let root,opts,team,tile,baseRev,rosterRev,digit='',signature,last;
 const name=t=>'№'+t.number+' · '+t.title;
 const display=s=>s==='penalty'?'Штраф':s.replace('-','–');
 const points=n=>n>0?'+'+n:String(n).replace('-','−');
 const selected=()=>opts.teams.find(t=>t.number===team);
 const cell=(t,id)=>t?.cells[id]||{rev:0,attempt:0,points:0};
 const writable=()=>opts.canEdit&&opts.phase==='open';
 function clear(){
  team=tile=baseRev=rosterRev=null;digit='';signature=null;
 }
 function reset(){
  clear();last=null;root?.replaceChildren();root=opts=null;
 }
 function back(){
  clear();freeImages();paint();window.scrollTo(0,0);
 }
 function choose(t){
  if(!t.confirmed)return editTeam(t);
  clear();last=null;team=t.number;rosterRev=t.revision;paint();window.scrollTo(0,0);
 }
 function pick(id){
  if(!team||opts.pending(team,id))return;
  digit='';tile=tile===id?null:id;baseRev=cell(selected(),tile).rev;
  signature=null;paint();
 }
 function record(entry){
  if(opts.pending(entry.team,entry.tile)||!writable())return;
  const t=opts.teams.find(x=>x.number===entry.team);
  if(!t||cell(t,entry.tile).rev!==entry.rev||t.revision!==entry.rosterRev){
   flash('Запись изменилась. Сверьте бланк.',true);return;
  }
  if(opts.submit(entry)){
   last=entry.kind==='undo'?null:entry;
   back();
  }
 }
 function submit(kind){
  const t=selected(),c=cell(t,tile);
  if(!t||!tile||!writable()||c.rev!==baseRev||t.revision!==rosterRev||
     (kind==='undo'?!c.undoable:c.closed)|| (tile==='0-0'&&kind==='drop'))return;
  record({room:opts.room,team,tile,rev:baseRev,rosterRev,kind});
 }
 function undoButton(entry){
  const t=opts.teams.find(x=>x.number===entry.team),c=cell(t,entry.tile);
  if(!t||!writable()||entry.rosterRev!==t.revision||opts.pending(entry.team,entry.tile)||
     !c.undoable||c.rev!==entry.rev+1)return;
  const text='↶ Отменить · №'+t.number+' · '+display(entry.tile)+' · '+verbs[entry.kind];
  const undo=btn(text,()=>record({...entry,kind:'undo',rev:c.rev}),'fb-undo');
  undo.dataset.kind='undo';root.append(undo);
 }
 function paint(){
  if(!root||!opts)return;
  const t=selected(),c=cell(t,tile);
  if(team&&(!t||t.revision!==rosterRev||!t.confirmed)){
   clear();flash('Состав изменился.',true);return paint();
  }
  if(tile&&(c.rev!==baseRev||opts.pending(team,tile))){
   tile=null;flash('Запись изменилась. Проверьте бланк.',true);
  }
  $('bar').hidden=!!team;
  const key=JSON.stringify([opts.room,opts.phase,team,tile,digit,activeEdition,opts.teams.map(x=>
    [x.number,x.title,x.confirmed,x.revision,x.total,x.cells]),queues().map(x=>x.op)]);
  if(key===signature)return;
  signature=key;freeImages();root.replaceChildren();
  if(!team){
   const list=el('div','','list');
   if(writable())list.append(btn('Найти команду',teamSearch,'primary'));
   opts.teams.forEach((v,i)=>{
    const b=btn('',()=>choose(v),'row fb-team');
    b.dataset.team=v.number;
    b.append(el('span',name(v)),el('small',v.confirmed?String(v.total):'Отметить'));
    if(i<10)b.title='Клавиша '+((i+1)%10);
    list.append(b);
   });
   if(!opts.teams.length)list.append(btn('Добавить команду',teamSettings));
   root.append(list);
   if(last)undoButton(last);
   return;
  }
  const header=el('div','','identity');
  const arrow=el('button','←');arrow.id='teamBack';arrow.setAttribute('aria-label','К командам');arrow.onclick=back;
  const title=el('div');
  const label=writable()?btn(name(t),()=>renameTeam(t),'team-title'):el('h2',name(t));
  if(writable()){
   label.id='teamTitle';label.setAttribute('aria-haspopup','dialog');
   label.title='Изменить название команды';
  }
  title.append(label,el('strong',String(t.total),'team-total'));
  header.append(arrow,title);root.append(header);
  const tiles=el('div','','tiles fb-tiles');
  for(const id of opts.tiles){
   const v=cell(t,id),waiting=opts.pending(team,id);
   const b=btn('',()=>pick(id),id===tile?'active':'');
   b.append(el('span',display(id),'tile-number'));
   const answer=published.answers?.cards[id]?.text?.trim();
   if(answer){
    const short=answer.length<=22&&!answer.includes('\n')?answer:'…';
    b.append(el('span',short,'tile-answer'));
    b.title='Ответ: '+answer;
   }
   b.dataset.tile=id;
   b.dataset.state=waiting?'wait':v.yellow?'yellow':v.closed?'closed':v.attempt?'retry':'new';
   b.disabled=waiting;
   if(waiting||v.closed||v.attempt)b.append(el('small',waiting?'◷':v.closed?points(v.points):'2-я'));
   b.setAttribute('aria-pressed',String(tile===id));tiles.append(b);
  }
  root.append(tiles);
  if(!tile){
   if(writable()){
    const b=btn('Штраф',()=>pick('penalty'),'fb-extra');b.dataset.tile='penalty';
    b.disabled=opts.pending(team,'penalty');root.append(b);
   }
   if(digit)root.append(el('b',digit+'–…'));
   return;
  }
  const penalty=tile==='penalty';
  if(!penalty){
   const answer=published.answers?.cards[tile]?.text;
   const box=el('div','','fb-answer');
   box.append(el('span','Ответ','answer-label'),el('strong',answer||'Нет ключа','result'));
   root.append(box);
  }
  const line=el('div','','fb-actions');
  if(writable()&&!c.closed){
   const [a,b]=tile.split('-').map(Number),second=!!c.attempt;
   const buttons=penalty?[['form','Бланк',-1],['repeat','Повтор',-1],['noise','Шум',-1]]:
     [['right','Верно',tile==='0-0'?10:second?b:a+b],['wrong','Неверно',second?-a:0]];
   if(!penalty&&tile!=='0-0')buttons.push(['drop','Без ответа',0]);
   for(const [k,text,n] of buttons){
    const button=btn(text,()=>submit(k),'fb-kind');
    button.dataset.kind=k;button.append(el('small',points(n)));line.append(button);
   }
   root.append(line);
  }
  if(c.rev&&c.label){
   const label=c.label==='Сброс'?'Без ответа':c.label;
   if(writable()&&c.undoable){
    const undo=btn('↶ Отменить · '+label+' · '+points(c.points),()=>submit('undo'),'fb-undo');
    undo.dataset.kind='undo';root.append(undo);
   }else root.append(el('small',label+' · '+points(c.points)));
  }
  if(!penalty)appendSources(root,tile);
 }
 function render(node,settings){
  if(root!==node||opts?.room!==settings.room)reset();
  if(team&&opts){
   const before=selected(),after=settings.teams.find(t=>t.number===team);
   // A title change alone does not move the judge off the current card.
   if(before&&after&&before.title!==after.title&&before.members===after.members&&
      before.confirmed===after.confirmed&&after.revision===rosterRev+1)rosterRev=after.revision;
  }
  root=node;opts=settings;paint();
 }
 function key(e){
  if(!root||!writable()||e.ctrlKey||e.altKey||e.metaKey||e.repeat||e.isComposing||
     e.target?.closest?.('input,textarea,select,[contenteditable]'))return;
  const k=e.key;
  if(!/^(Enter|\+|-|Backspace|Escape|[0-9])$/.test(k))return;
  if(k==='Enter'&&e.target?.closest?.('button')&&(!tile||tile==='penalty'||e.target.closest('.fb-kind,.fb-undo')))return;
  e.preventDefault();
  if(k==='Escape'||k==='Backspace')return back();
  if(!team){
   const t=opts.teams[k==='0'?9:Number(k)-1];if(t)choose(t);
  }else if(tile&&tile!=='penalty'){
   if(k==='Enter'||k==='+')submit('right');
   else if(k==='-')submit('wrong');
   else if(k==='0')submit('drop');
  }else if(!tile&&Number(k)<=6){
   if(digit)pick([digit,k].sort().join('-'));
   else{digit=k;paint()}
  }
 }
 return {render,reset,key};
})();
