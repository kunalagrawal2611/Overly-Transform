import {pdfFingerprint} from './pairfile.mjs?v=2.16.0';
import {installDifferences} from './diffview.mjs?v=2.16.0';
import {openPDF} from './pdfengine.mjs?v=2.16.0';
import {pdfSample} from './pdfsample.mjs?v=2.16.0';
import {pageFor,linkedOffset,checkPair,warningList,readMap,locateLines} from './pdfmap.mjs?v=2.16.0';

export function installReview(choose,download){
 const $=id=>document.getElementById(id),ui=k=>$('pf'+k),dialog=$('proof'),entries=new Map();
 const levels=[.5,.75,1,1.25,1.5,2,2.5,3];
 let selected=null,example='',zoom=2,issues=[],timer,started=false;
 function el(tag,cls,text){
  const node=document.createElement(tag);
  if(cls)node.className=cls;
  if(text)node.textContent=text;
  return node;
 }
 function picker(label,accept,caption,handler){
  const host=el('label','pfFile',label),input=el('input');
  input.type='file';input.accept=accept;input.setAttribute('aria-label',caption);
  input.onchange=()=>{const f=input.files[0];input.value='';if(f)handler(f);};
  host.append(input);return host;
 }
 const panes=['Original','Adjusted'].map((name,i)=>{
  const col=el('section','pfPane'),head=el('div','pfPaneTop'),title=el('b','',name);
  const pages=el('span','pfPages'),desc=el('p','pfDesc');
  const view=el('div','pfView'),sheet=el('div','pfSheet'),message=el('div','pfEmpty');
  const file=picker('Open PDF','.pdf,application/pdf',name+' PDF',f=>load(i,f));
  const map=picker('Add map','.synctex,.gz',name+' SyncTeX',f=>attach(i,f));
  view.tabIndex=0;view.setAttribute('role','region');view.setAttribute('aria-label',name+' page');
  view.append(sheet,message);head.append(title,pages,file,map);col.append(head,desc,view);
  ui('Columns').append(col);
  const pane={i,name,col,title,pages,desc,file,map,view,sheet,message,rev:0,draw:0,attach:0};
  view.onscroll=()=>syncFrom(pane);
  return pane;
 });
 const diff=installDifferences(panes,ui,current,go,download);
 function syncFrom(a,force=false){
  if(diff.paired())return;
  if(!force&&a.scrollTarget&&Math.abs(a.view.scrollTop-a.scrollTarget[0])<1.5&&Math.abs(a.view.scrollLeft-a.scrollTarget[1])<1.5)return;
  a.scrollTarget=null;
  if(!ui('Link').checked)return;
  const b=panes[1-a.i],x=a.view,y=b.view;
  if(!a.ready||!b.ready)return;
  const top=linkedOffset(x.scrollTop,x.scrollHeight-x.clientHeight,y.scrollHeight-y.clientHeight);
  const left=linkedOffset(x.scrollLeft,x.scrollWidth-x.clientWidth,y.scrollWidth-y.clientWidth);
  b.scrollTarget=[top,left];y.scrollTo(left,top);
 }
 function blank(p,msg){
  p.ready=false;p.sheet.replaceChildren();p.sheet.hidden=true;p.message.hidden=false;
  p.message.textContent=msg;p.scrollTarget=null;
 }
 function reset(p){
  diff.reset();
  p.rev++;p.draw++;p.attach++;p.task?.cancel();p.task=null;
  p.loading?.destroy();p.loading=null;p.doc=null;p.total=0;p.fingerprint=null;p.error='';
  p.fileName='';p.boxes=[];p.mapNote='';p.pending=false;p.failed=false;p.mapping=false;
  p.pages.textContent='';p.desc.textContent='';p.desc.title='';p.map.hidden=true;p.file.hidden=false;
  blank(p,'Open the '+p.name.toLowerCase()+' PDF above.');
 }
 function clear(){
  clearTimeout(timer);for(const p of panes)reset(p);
  selected=null;example='';issues=[];zoom=2;started=false;
  ui('Number').value='1';ui('Verify').checked=false;ui('Link').checked=true;ui('Mark').checked=true;
  ui('Issue').replaceChildren();ui('Decision').hidden=true;
 }
 function maxPage(){return diff.length()||Math.max(1,...panes.map(p=>p.total));}
 function current(){return Math.min(maxPage(),Math.max(1,Math.floor(+ui('Number').value||1)));}
 function mismatch(p){return selected&&p.total&&p.total!==selected.expected[p.i];}
 function available(){
  return panes.every(p=>p.doc&&!p.failed&&!p.pending&&!p.mapping)&&
   checkPair(panes.map(p=>p.total),selected?.expected);
 }
 function invalidate(){ui('Verify').checked=false;}
 function update(){
  const n=current(),max=maxPage(),ready=available();
  diff.reflect(ready,!!example);
  ui('Unit').textContent=diff.aligned()?'Pair':'Page';
  ui('Number').max=max;ui('Number').disabled=!panes.some(p=>p.total);
  ui('Total').textContent='of '+max;
  ui('Prev').disabled=n<=1;ui('Next').disabled=n>=max;
  ui('Minus').disabled=!zoom;ui('Plus').disabled=zoom===levels.length-1;
  ui('Scale').textContent=zoom===2?'Fit width':Math.round(levels[zoom]*100)+'%';
  ui('Mode').textContent=example?'IEEE example · '+(example==='span'?'Spanning table':'Fitted table'):
    selected?selected.name+' · ZIP '+selected.id.slice(0,8):'Local files';
  reflect();ui('Decision').hidden=!selected;
  ui('Verify').disabled=!ready;
  for(const k of ['Original','Adjusted'])ui(k).disabled=!ready||!ui('Verify').checked;
  ui('Adjusted').textContent='Choose '+(selected?.name||'adjusted');
  for(const p of panes){
   p.file.hidden=!!example;
   p.map.hidden=!selected||!p.doc||!!mismatch(p)||!issues.length;
   p.title.textContent=p.i&&selected?selected.name:p.name;
   p.pages.textContent=diff.paired()||diff.aligned()?(diff.page(p.i)?'Page '+diff.page(p.i)+' of '+p.total:'No match'):p.total?p.total+(p.total===1?' page':' pages'):'';
   p.desc.textContent=p.error||(mismatch(p)?'Log expects '+selected.expected[p.i]+(selected.expected[p.i]===1?' page.':' pages.')+' Check this file.':
     [p.mapNote,p.fileName].filter(Boolean).join(' · '))||(selected?'Expected pages · '+selected.expected[p.i]:'PDF up to 32 MiB');
   p.desc.title=p.desc.textContent;
   p.desc.classList.toggle('pfBad',!!p.error||!!mismatch(p));
  }
  const bad=panes.some(p=>mismatch(p)||p.error||p.failed);
  ui('Status').textContent=bad?'Check the indicated copy before continuing.':
   panes.some(p=>p.pending||p.mapping)?'Reading local files…':
   diff.inspecting()?'Blue outlines locate detected labels. A missing label or newly blank area needs manual inspection.':diff.paired()?'Matching words on different pages. Check surrounding content for changes.':
   diff.aligned()?'Check both page numbers. Use Edit pairs after the scan to correct a match or leave a page on its own.':
   ready?(panes[0].total!==panes[1].total?'Different page counts. Extra pages appear beside an empty pane.':
   'Both copies have the same page count.'): 'Select two PDFs to compare. Files stay on this device.';
  ui('Hint').textContent=diff.inspecting()?'Check the illustration, data or formula itself. Matching labels cannot verify the full content.':diff.paired()?'Teal boxes mark matching text. Scrolling is independent. Back to pages restores the pixel comparison.':example?'Purple shows changes, including reflow. Amber marks possible overflow. Pixel counts can vary by browser.':
   selected?'Check each PDF against its build. For estimated highlights, get output.synctex.gz from Overleaf → View logs → Other logs and files. Inspect unmapped warnings manually.':
   'For warning locations and a saved choice, add a verified layout under Compare compiled layouts and select Review PDFs.';
  ui('IssueBar').hidden=diff.paired()||!issues.length;
  ui('Mark').disabled=!issues.length;
  const k=ui('Issue').selectedIndex,issue=issues[k];
  if(issue){
   const describe=(p,i)=>!issue.places[i]?'None':issue.places[i]+(issue.amounts[i]!=null?' · '+Number(issue.amounts[i].toFixed(2))+' pt':'')+(p.boxes[k]?' · p. '+p.boxes[k].pg:' · no map');
   ui('Location').textContent=panes.map((p,i)=>p.title.textContent+' · '+describe(p,i)).join('   /   ');
   ui('Jump').disabled=!panes.some(p=>p.boxes[k]);
  }
 }
 function setIssues(items){
  issues=items;
  ui('Issue').replaceChildren(...issues.map((r,i)=>new Option((i+1)+' · '+r.label+' · '+({manualBefore:'Review original',manualAfter:'Review adjusted',new:'New',resolved:'Resolved',remaining:'Remaining'}[r.status]||'Review'),i)));
 }
 function mark(p){
  p.sheet.querySelectorAll('.pfBox').forEach(b=>b.remove());
  if(diff.paired()||!ui('Mark').checked||!p.ready||mismatch(p))return;
  p.boxes.forEach((b,k)=>{
   if(!b||b.pg!==p.page)return;
   const {width:w,height:h}=p;
   if(b.x<0||b.y<0||b.x>=w||b.y>=h)return;
   const tag=el('button','pfBox'+(ui('Issue').selectedIndex===k?' pfActive':''));
   tag.type='button';tag.title=ui('Issue').options[k].text;
   tag.setAttribute('aria-label',p.name+' · '+tag.title);
   tag.dataset.kind=issues[k].category;
   tag.style.left=100*b.x/w+'%';tag.style.top=100*b.y/h+'%';
   tag.style.width=100*Math.min(w-b.x,b.w)/w+'%';tag.style.height=100*Math.min(h-b.y,b.h)/h+'%';
   tag.append(el('span','',String(k+1)));
   tag.onclick=()=>{ui('Issue').selectedIndex=k;update();jump(p);};
   p.sheet.append(tag);
  });
 }
 async function render(p,retain=false){
  const token=++p.draw,n=diff.page(p.i),doc=p.doc;
  p.task?.cancel();p.task=null;
  if(!doc)return;
  p.pending=false;
  const v=p.view,oldX=(v.scrollLeft+v.clientWidth/2)/Math.max(v.scrollWidth,1),oldY=(v.scrollTop+v.clientHeight/2)/Math.max(v.scrollHeight,1);
  p.failed=false;
  if(!pageFor(n,p.total)){blank(p,n?'No page '+n+' in this copy.':'No corresponding page in this copy.');update();return;}
  blank(p,'Rendering page '+n+'…');p.pending=true;update();
  try{
   const page=await doc.getPage(n);
   if(p.draw!==token)return;
   const base=page.getViewport({scale:1});
   if(!Number.isFinite(base.width+base.height)||Math.min(base.width,base.height)<1||
     Math.max(base.width/base.height,base.height/base.width)>10)throw Error('size');
   const width=Math.max(100,v.clientWidth-24)*levels[zoom];
   const ratio=base.height/base.width;
   const px=Math.min(width*Math.min(window.devicePixelRatio||1,2),Math.sqrt(6500000/ratio),5000,5000/ratio);
   const vp=page.getViewport({scale:px/base.width});
   const canvas=el('canvas');
   canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);
   canvas.setAttribute('aria-label',p.name+' PDF page '+n);
   p.task=page.render({canvasContext:canvas.getContext('2d',{alpha:false}),viewport:vp,annotationMode:0});
   await p.task.promise;
   if(token!==p.draw)return;
   p.task=null;p.page=n;p.width=base.width;p.height=base.height;
   if(page.rotate||page.view[0]||page.view[1]||page.userUnit!==1){
    p.boxes=p.boxes.map(b=>b?.pg===n?null:b);
    if(selected)p.mapNote='Rotated or cropped page · inspect manually';
   }
   p.sheet.style.width=width+'px';p.sheet.replaceChildren(canvas);
   p.sheet.hidden=false;p.message.hidden=true;p.ready=true;mark(p);
   v.scrollTo(retain?oldX*v.scrollWidth-v.clientWidth/2:0,retain?oldY*v.scrollHeight-v.clientHeight/2:0);
   page.cleanup();
  }catch{
   if(token!==p.draw)return;
   p.failed=true;invalidate();blank(p,'Could not render page '+n+'. Inspect the PDF separately.');
  }finally{if(token===p.draw){p.pending=false;update();}}
 }
 async function load(i,file,embedded=false){
  const p=panes[i],wasPaired=diff.paired()||diff.aligned();reset(p);invalidate();
  if(wasPaired){ui('Number').value='1';render(panes[1-i]);}
  const rev=p.rev;
  p.pending=true;p.fileName=file.name;blank(p,'Opening PDF…');update();
  try{
   if(!file.size||file.size>33554432)throw Error('size');
   const data=new Uint8Array(await file.arrayBuffer());
   if(rev!==p.rev)return;
   if(!new TextDecoder().decode(data.subarray(0,1024)).includes('%PDF-'))throw Error('format');
   // PDF.js may transfer and detach the buffer when it opens the document.
   const fingerprint=await pdfFingerprint(data);
   if(rev!==p.rev)return;
   p.fingerprint=fingerprint;
   const task=openPDF(data);
   p.loading=task;
   const doc=await task.promise;
   if(rev!==p.rev)return;
   if(!doc.numPages||doc.numPages>500)throw Error('pages');
   p.doc=doc;p.total=doc.numPages;
   if(embedded)p.boxes=pdfSample[example].boxes[i].slice();
   p.pending=false;
   if(!embedded&&+ui('Number').value!==1)await go(1);
   else await render(p);
  }catch(e){
   if(rev!==p.rev)return;
   reset(p);p.error=e.message==='renderer'?'PDF renderer unavailable. Try a recent browser.':e.name==='PasswordException'?'Protected PDF. Choose an unlocked copy.':e.message==='size'?'Choose a PDF up to 32 MiB.':e.message==='pages'?'Choose a PDF with 1–500 pages.':'Cannot open PDF. Choose a valid PDF.';
   blank(p,p.error);
  }finally{if(rev===p.rev)p.pending=false;update();}
 }
 async function attach(i,file){
  const p=panes[i],token=++p.attach;
  if(!selected||!p.doc||mismatch(p))return;
  p.mapping=true;p.boxes=[];invalidate();mark(p);update();
  try{
   const text=await readMap(file);
   if(token!==p.attach)return;
   p.boxes=locateLines(text,selected.index,issues,i,p.total);
   const n=p.boxes.filter(Boolean).length;
   p.mapNote=n?n+' estimated areas':'No matching source areas';
  }catch{if(token===p.attach)p.mapNote='Map rejected. Check build and format.';}
  finally{if(token===p.attach){p.mapping=false;await render(p,true);update();}}
 }
 async function go(n,retain=false,focus=false){
  if(!retain&&!focus)diff.unfocus();
  ui('Number').value=Math.min(maxPage(),Math.max(1,Math.floor(Number(n)||1)));
  await Promise.all(panes.map(p=>render(p,retain)));
  if(panes.every(p=>p.ready))syncFrom(panes[0],true);
  if(focus||retain)diff.center();
  update();
 }
 async function jump(preferred=panes[0]){
  const k=ui('Issue').selectedIndex,b=preferred.boxes[k]||panes[1-preferred.i].boxes[k];
  if(!b)return;
  const n=diff.slot(preferred.boxes[k]?preferred.i:1-preferred.i,b.pg);
  const paired=diff.paired();
  diff.unfocus();ui('Mark').checked=true;
  if(paired||current()!==n)await go(n);
  panes.forEach(mark);
  const p=panes.find(p=>p.boxes[k]===b&&p.ready);
  if(!p)return;
  const v=p.view;
  v.scrollTo(p.sheet.offsetLeft+b.x/p.width*p.sheet.clientWidth-30,p.sheet.offsetTop+b.y/p.height*p.sheet.clientHeight-v.clientHeight*.35);
  syncFrom(p,true);
 }
 function launch(entry=null,demo=''){
  clear();selected=entry;example=demo;
  if(!dialog.open)dialog.showModal();
  if(selected)setIssues(selected.issues);
  if(example){
   setIssues(pdfSample[example].issues);
   [pdfSample.original,pdfSample[example].data].forEach((s,i)=>load(i,new File([Uint8Array.from(atob(s),c=>c.charCodeAt(0))],i?example+'.pdf':'original.pdf'),true));
  }
  update();started=true;
 }
 function stop(){
  clear();ui('Status').textContent='';ui('Location').textContent='';ui('Mode').textContent='';
 }
 function resize(){
  clearTimeout(timer);
  if(dialog.open&&started)timer=setTimeout(()=>{if(dialog.open)go(current(),true);},120);
 }
 window.addEventListener('resize',resize);
 dialog.addEventListener('close',()=>{if(!dialog.open)stop();});
 window.addEventListener('pagehide',()=>{dialog.close();stop();entries.clear();});
 ui('Close').onclick=()=>dialog.close();
 ui('Clear').onclick=()=>launch(selected);
 ui('Prev').onclick=()=>go(current()-1);ui('Next').onclick=()=>go(current()+1);
 ui('Number').onchange=()=>go(current());
 ui('Link').onchange=()=>syncFrom(panes[0],true);
 ui('Mark').onchange=()=>panes.forEach(mark);
 ui('Issue').onchange=()=>{panes.forEach(mark);update();};
 ui('Jump').onclick=()=>jump();
 ui('Verify').onchange=update;
 for(const [key,change] of [['Plus',1],['Minus',-1],['Scale',0]]){
  ui(key).onclick=()=>{zoom=change?Math.min(levels.length-1,Math.max(0,zoom+change)):2;go(current(),true);};
 }
 for(const [id,side] of [['Original','left'],['Adjusted','right']]){
  ui(id).onclick=()=>{if(selected&&available()&&ui('Verify').checked&&choose(selected.id,side))dialog.close();};
 }
 $('pdfOpen').onclick=()=>launch();
 $('pdfNav').onclick=e=>{e.preventDefault();launch();};
 $('pdfExample').onclick=()=>launch(null,'span');
 const swap=el('button','','Show fitted table');
 swap.id='pfSwap';ui('Mode').after(swap);
 swap.onclick=()=>launch(null,example==='span'?'fit':'span');
 const reflect=()=>{swap.hidden=!example;swap.textContent=example==='span'?'Show fitted table':'Show spanning table';};
 reflect();
 return {
  register(row,result,index){
   entries.set(row.id,{id:row.id,name:row.name,issues:warningList(result.rows),expected:[result.before.pages,result.after.pages],index});
  },
  sync(rows){
   for(const id of entries.keys())if(!rows.some(r=>r.id===id))entries.delete(id);
   if(selected&&!entries.has(selected.id)){dialog.close();stop();}
  },
  review(id){if(entries.has(id))launch(entries.get(id));}
 };
}
