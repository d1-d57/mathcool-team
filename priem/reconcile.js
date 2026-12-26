'use strict';
// All records belong to one open dialog. Only an explicit CSV download leaves it.
window.passports=(()=>{
 let dispose=null;
 function reset(){dispose?.()}
 function mark(c){
  const misses=['','−','=','0'][c?.mistakes||0]||'';
  return (misses+(c?.active?'+':''))||'·';
 }
 function csvCell(value){
  let s=String(value).replace(/[\u0000-\u001f\u007f]/g,' ');
  if(/^[\s\u200b-\u200f]*[=+@\-＝＋＠－]/u.test(s))s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
 }
 function open(){
  if(!me?.admin||!state?.oral||dispose)return;
  const dialog=$('modal'),root=el('div','','pp-root'),owner=me;
  const toolbar=()=>el('div','','pp-bar');
  const action=(title,fn)=>btn(title,fn,'pp-action');
  const note=text=>el('p',text,'pp-note');
  const list=[],downloads=new Set();
  let index=0,defaultGrade=String(grade||4),image=null,url=null,ready=false;
  const current=()=>list[index];
  const roster=()=>state.oral.students;
  const student=r=>roster().find(p=>p.id===r?.id&&String(p.grade)===r.group);
  const title=p=>p.name+(p.note?' · '+p.note:'')+' · №'+p.number;
  const tasks=r=>state.oral.tasks[r.group]||[];
  const valid=()=>dispose===cleanup&&me===owner&&me.admin&&root.isConnected&&dialog.open;
  const pick=el('input');pick.type='file';pick.accept='image/jpeg,image/png,image/webp,image/heic,image/heif';pick.multiple=true;pick.hidden=true;
  const add=action('Выбрать фото',()=>pick.click());
  const prev=action('←',()=>move(index-1)),next=action('→',()=>move(index+1));
  prev.setAttribute('aria-label','Предыдущее фото');next.setAttribute('aria-label','Следующее фото');
  const progress=el('strong'),count=el('span'),top=toolbar();
  progress.setAttribute('aria-live','polite');top.append(pick,add,prev,progress,next,count);
  const grid=el('div','','pp-grid'),left=el('div','','pp-left'),right=el('div','','pp-right');
  const viewer=el('div','','pp-view'),canvas=el('canvas'),message=note('');
  viewer.tabIndex=0;viewer.setAttribute('aria-label','Область просмотра фотографии');
  viewer.append(canvas,message);
  const controls=toolbar();
  const turn=action('Повернуть ↻',()=>{current().angle=(current().angle+1)%4;paint()});
  const zoom=n=>{current().zoom=n;paint()};
  const less=action('−',()=>zoom(current().zoom/1.5)),more=action('+',()=>zoom(current().zoom*1.5));
  less.setAttribute('aria-label','Уменьшить');more.setAttribute('aria-label','Увеличить');
  const fit=action('Вписать',()=>zoom(1));
  controls.append(turn,less,more,fit);left.append(viewer,controls);
  const [gLabel,g]=input('Класс','','select'),[pLabel,pupil]=input('Участник','','select');
  const fields=el('div','','pp-fields');fields.append(gLabel,pLabel);
  for(const k of Object.keys(state.oral.tasks))g.add(new Option(k,k));
  if(!Array.from(g.options).some(o=>o.value===defaultGrade))defaultGrade=g.options[0]?.value;
  const changed=note(''),marks=el('div','','pp-marks'),status=el('strong'),buttons=toolbar();
  const done=action('Сверено',()=>finish('Сверено')),skip=action('Пропустить',()=>finish('Пропущено'));
  done.classList.add('pp-done');buttons.append(done,skip,status);
  const summary=toolbar(),save=action('Скачать CSV',download),heading=el('strong'),differences=el('div','','pp-list');
  summary.append(heading,save);
  right.append(fields,changed,note('Нажмите отличающиеся ячейки. Ещё одно нажатие снимает выделение.'),
    marks,note('· пусто   + зачёт   − одна ошибка   = две   0 три'),buttons,summary,differences);
  grid.append(left,right);
  root.append(note('Выберите фотографии и найдите участника для каждого снимка. Сверка не меняет баллы. Фото остаются на устройстве. До закрытия окна скачайте расхождения.'),top,grid);
  function release(){
   ready=false;
   if(image){image.onload=image.onerror=null;image.removeAttribute('src');image=null}
   if(url){URL.revokeObjectURL(url);url=null}
   canvas.width=canvas.height=0;canvas.hidden=true;
  }
  function paint(){
   if(!ready||!valid())return;
   const r=current(),w=image.naturalWidth,h=image.naturalHeight,odd=r.angle%2;
   const a=odd?h:w,b=odd?w:h;
   const scale=Math.min(viewer.clientWidth/a,viewer.clientHeight/b)*r.zoom;
   const factor=Math.min(scale,6000/Math.max(a,b),Math.sqrt(12000000/(a*b)));
   canvas.width=Math.max(1,Math.floor(a*factor));canvas.height=Math.max(1,Math.floor(b*factor));
   const ctx=canvas.getContext('2d');
   ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(r.angle*Math.PI/2);
   ctx.scale(factor,factor);ctx.drawImage(image,-w/2,-h/2);
   less.disabled=fit.disabled=r.zoom<=1;more.disabled=r.zoom>=5||factor<scale;
  }
  function move(i){
   if(!valid()||i<0||i>=list.length)return;
   release();index=i;
   const r=current();
   viewer.scrollTo(0,0);message.hidden=false;message.textContent='Открываем фото…';
   selectStudent();refresh();
   image=new Image();url=URL.createObjectURL(r.file);
   image.onload=()=>{
    if(!valid()||r!==current())return;
    ready=true;message.hidden=true;canvas.hidden=false;refresh();paint();
   };
   image.onerror=()=>{
    if(!valid()||r!==current())return;
    release();message.textContent='Не удалось открыть фото. Пропустите его или добавьте копию в JPEG или PNG.';refresh();
   };
   image.src=url;
  }
  pick.onchange=()=>{
   if(!valid())return;
   const start=list.length;
   for(const file of pick.files){
    if(!/^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type))continue;
    list.push({file,angle:0,zoom:1,group:null,id:null,diff:new Set(),status:''});
   }
   pick.value='';
   $('modalError').textContent=list.length===start?'Выберите фотографии JPEG, PNG, WebP или HEIC.':'';
   if(list.length>start)move(start);
  };
  function selectStudent(){
   const r=current();
   if(r&&!r.group)r.group=defaultGrade;
   g.value=r?.group||defaultGrade;
   pupil.replaceChildren(new Option('Выберите по имени',''));
   for(const p of roster().filter(p=>String(p.grade)===g.value).sort((a,b)=>a.name.localeCompare(b.name,'ru'))){
    pupil.add(new Option(title(p),String(p.id)));
   }
   pupil.value=r?.id==null?'':String(r.id);
  }
  function assign(p){
   const r=current();
   r.group=defaultGrade=g.value;r.id=p?.id??null;r.diff.clear();r.status='';r.stamp=null;r.changed=false;
   selectStudent();refresh();
  }
  g.onchange=()=>assign(null);
  pupil.onchange=()=>assign(roster().find(p=>String(p.id)===pupil.value&&String(p.grade)===g.value));
  function finish(label){
   current().status=label;current().changed=false;
   const i=list.findIndex((r,n)=>n>index&&!r.status);
   if(i>=0)move(i);else refresh();
  }
  function rows(){
   const result=[];
   list.forEach((r,n)=>{
    const p=student(r);
    if(p)for(const task of r.diff)result.push([n+1,r.group,p.number,p.name,task,mark(p.marks[task]),r.status||'В работе']);
   });
   return result;
  }
  function download(){
   if(!valid())return;
   refresh();const data=rows();if(!data.length)return;
   data.unshift(['Фото','Класс','Номер','Участник','Задача','Ведомость','Статус']);
   const csv=data.map(row=>row.map(csvCell).join(';')).join('\r\n');
   const a=el('a'),link=URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
   downloads.add(link);a.href=link;a.download='mathcool-reconciliation.csv';a.click();
   setTimeout(()=>{if(downloads.delete(link))URL.revokeObjectURL(link)},3000);
  }
  function checkUpdates(){
   for(const r of list){
    if(r.id==null)continue;
    const stamp=JSON.stringify(student(r)?.marks);
    if(r.stamp&&r.stamp!==stamp){
     r.changed=true;r.status='';
    }
    r.stamp=stamp;
   }
  }
  function refresh(){
   checkUpdates();
   const r=current(),p=student(r);
   progress.textContent=list.length?(index+1)+' / '+list.length:'Нет фото';
   count.textContent='Сверено '+list.filter(x=>x.status==='Сверено').length+' · пропущено '+list.filter(x=>x.status==='Пропущено').length;
   add.textContent=list.length?'Добавить фото':'Выбрать фото';
   prev.disabled=index===0;next.disabled=index>=list.length-1;
   g.disabled=pupil.disabled=turn.disabled=less.disabled=more.disabled=fit.disabled=!ready;
   if(ready){less.disabled=fit.disabled=r.zoom<=1;more.disabled=r.zoom>=5}
   done.disabled=!ready||!p;skip.disabled=!r;
   status.textContent=r?.status||'';
   changed.hidden=!r?.changed;
   changed.textContent=r?.changed?'Ведомость обновилась. Сверьте фото ещё раз.':'';
   marks.replaceChildren();
   if(p)for(const t of tasks(r)){
    const c=p.marks[t],cell=action('',()=>{
     if(r.diff.has(t))r.diff.delete(t);else r.diff.add(t);
     r.status='';refresh();
    });
    cell.append(el('span',t),el('strong',mark(c)));
    cell.disabled=!ready;cell.setAttribute('aria-pressed',String(r.diff.has(t)));
    marks.append(cell);
   }
   const data=rows();heading.textContent='Расхождения · '+data.length;save.disabled=!data.length;
   differences.replaceChildren(...data.map(([n,k,num,name,t,value])=>
    action('Фото '+n+' · '+k+' кл. · '+name+' №'+num+' · '+t+' → '+value,()=>move(n-1))));
  }
  function cleanup(){
   if(dispose!==cleanup)return;
   dispose=null;clearInterval(timer);observer.disconnect();size.disconnect();
   window.removeEventListener('pagehide',reset);dialog.removeEventListener('close',closed);
   release();list.length=0;pick.value='';
   for(const link of downloads)URL.revokeObjectURL(link);
   downloads.clear();root.replaceChildren();root.remove();dialog.classList.remove('pp-open');
  }
  function closed(){if(!dialog.open)cleanup()}
  dispose=cleanup;
  dialog.classList.add('pp-open');modal('Сверка карточек',root);
  const observer=new MutationObserver(()=>{if(!root.isConnected)cleanup()});
  observer.observe($('body'),{childList:true});
  const size=new ResizeObserver(paint);size.observe(viewer);
  dialog.addEventListener('close',closed);window.addEventListener('pagehide',reset);
  const timer=setInterval(()=>{
   if(!valid()){cleanup();return}
   if(list.some(r=>r.id!=null&&JSON.stringify(student(r)?.marks)!==r.stamp)){
    selectStudent();refresh();
   }
  },1200);
  message.textContent='Здесь появится фотография карточки.';
  selectStudent();refresh();
 }
 return {open,reset};
})();
