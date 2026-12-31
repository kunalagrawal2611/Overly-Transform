import {objectCollector,labelFor,objectSummary,pdfReport} from './pdfobjects.mjs?v=2.14.1';
import {findRegions,textCollector} from './regions.mjs?v=2.14.1';
import {scanPDFs,diffLabel,diffSummary} from './pdfdiff.mjs?v=2.14.1';

// A transparent image leaves PDF rendering, scroll geometry and warning buttons intact.
function imageFor(area){
 const temp=document.createElement('canvas');
 temp.width=area.cols;temp.height=area.rows;
 const ctx=temp.getContext('2d'),data=ctx.createImageData(area.cols,area.rows);
 for(let j=0;j<area.mask.length;j++){
  if(!area.mask[j])continue;
  const i=j*4;
  data.data[i]=108;data.data[i+1]=72;data.data[i+2]=229;data.data[i+3]=91;
 }
 ctx.putImageData(data,0,0);
 return temp.toDataURL();
}
export function installDifferences(panes,ui,current,go,download){
 const bar=ui('Diff'),button=ui('Scan'),show=ui('Tint'),summary=ui('Summary'),pick=ui('DiffPage');
 let auto=true,results=[],job=null,phase='idle',painted=null,url='';
 let regions=[],at=-1,matches=[],match=null,limited=false,truncated=false;
 const row=ui('Regions'),moves=ui('Match'),count=ui('Count'),notice=ui('Notice');
 const panel=ui('Audit'),objects=ui('Object');
 let audit=null,target=null;
 function inventory(){
  const label=audit.partial?'Limited coverage':!audit.rows.length?'No labels detected':audit.flags?audit.flags+' to review':'Label check';
  panel.dataset.warn=String(!!audit.flags||audit.partial);
  ui('Verdict').textContent=label;
  ui('Totals').textContent=audit.rows.length?objectSummary(audit):'Check unlabeled content manually';
  objects.hidden=!audit.rows.length;
  objects.replaceChildren(new Option('Inspect labels ('+audit.rows.length+')',''));
  audit.rows.forEach((r,i)=>{
   const labels=labelFor(r.a||r.b)+(r.a&&r.b&&(r.a.page!==r.b.page||r.a.id!==r.b.id)?' → '+labelFor(r.b):'');
   objects.add(new Option(labels+' · '+r.state,String(i)));
  });
  panel.hidden=false;
 }
 ui('Report').onclick=()=>{
  if(!audit||phase!=='done')return;
  const md=pdfReport(results,regions,matches,audit,truncated);
  download(new Blob([md],{type:'text/markdown;charset=utf-8'}),'pdf-comparison.md');
 };
 objects.onchange=()=>{
  const index=objects.value;
  if(!index){go(current());return;}
  unfocus();objects.value=index;target=audit.rows[Number(index)];
  const {a,b}=target;
  if(a&&b&&a.page!==b.page)match={pair:[a,b]};
  go((a||b).page,false,true);
 };
 function unfocus(){
  target=null;objects.selectedIndex=0;
  at=-1;match=null;moves.selectedIndex=0;
  for(const p of panes)p.sheet.querySelector('.pfFocus')?.remove();
 }
 function focusBox(p){
  if(target)return p.i?target.b:target.a;
  return match?.pair[p.i]||(show.checked&&regions[at]);
 }
 function outline(){
  for(const p of panes){
   const box=focusBox(p);
   let rect=p.sheet.querySelector('.pfFocus');
   if(!box||!p.ready||p.page!==box.page){rect?.remove();continue;}
   if(!rect){
    rect=document.createElement('div');rect.className='pfFocus';
    p.sheet.append(rect);
   }
   rect.classList.toggle('pfMatchFocus',!!match);
   rect.classList.toggle('pfObjectFocus',!!target);
   Object.assign(rect.style,{left:box.x*100+'%',top:box.y*100+'%',width:box.w*100+'%',height:box.h*100+'%'});
  }
 }
 function center(){
  for(const p of panes){
   const b=focusBox(p),v=p.view,s=p.sheet;
   if(!p.ready||!b||p.page!==b.page)continue;
   const x=s.offsetLeft+b.x*s.clientWidth-Math.max(16,(v.clientWidth-b.w*s.clientWidth)/2);
   const y=s.offsetTop+b.y*s.clientHeight-Math.max(16,(v.clientHeight-b.h*s.clientHeight)/2);
   v.scrollTo(x,y);
  }
 }
 function controls(){
  const paired=!!match;
  row.hidden=phase!=='done'||(!target&&!regions.length&&!matches.length&&!limited);
  ui('Steps').hidden=!regions.length||paired;
  ui('Moves').hidden=!matches.length;
  count.textContent=at<0?regions.length+(regions.length===1?' region':' regions'):'Region '+(at+1)+' of '+regions.length;
  ui('Back').hidden=!paired;ui('Ordinary').hidden=paired;
  ui('Link').parentElement.hidden=ui('Mark').parentElement.hidden=paired;
  notice.textContent=target?target.state:paired?'Possible move · check both pages':limited?'Text matching unavailable':truncated?'First 200 matches':'';
  notice.hidden=!notice.textContent;
 }
 function step(delta){
  if(!regions.length)return;
  if(target)unfocus();
  if(at<0){
   at=delta>0?regions.findIndex(r=>r.page>=current()):regions.findLastIndex(r=>r.page<=current());
   if(at<0)at=delta>0?0:regions.length-1;
  }else at=(at+delta+regions.length)%regions.length;
  show.checked=true;
  if(regions[at].page===current()){controls();paint();center();}
  else go(regions[at].page,false,true);
 }
 ui('Earlier').onclick=()=>step(-1);
 ui('Later').onclick=()=>step(1);
 ui('Back').onclick=()=>go(current());
 moves.onchange=()=>{
  if(!moves.value){go(current());return;}
  target=null;objects.selectedIndex=0;at=-1;match=matches[Number(moves.value)];go(current(),false,true);
 };
 function remove(){
  for(const p of panes)p.sheet.querySelector('.pfTint')?.remove();
 }
 function paint(){
  outline();
  const item=match?null:results[current()-1];
  if(phase==='idle'||!item?.mask||!show.checked){remove();return;}
  if(painted!==item){remove();painted=item;url=imageFor(item);}
  for(const p of panes){
   if(!p.ready||p.page!==current()||p.sheet.querySelector('.pfTint'))continue;
   const mask=document.createElement('img');
   mask.alt='';mask.draggable=false;mask.src=url;
   const wrap=document.createElement('div');wrap.className='pfTint';wrap.append(mask);
   // Only the last tile may be partially occupied. Clip it at the page edge.
   const w=item.tile*item.cols,h=item.tile*item.rows;
   mask.style.width=100*w/item.width+'%';mask.style.height=100*h/item.height+'%';
   p.sheet.insertBefore(wrap,p.sheet.querySelector('.pfBox'));
  }
 }
 function reset(){
  audit=null;panel.hidden=true;objects.replaceChildren();ui('Totals').textContent=ui('Verdict').textContent='';
  auto=true;unfocus();regions=[];matches=[];limited=truncated=false;moves.replaceChildren();
  job?.stop();job=null;results=[];phase='idle';painted=null;url='';
  pick.replaceChildren();show.checked=true;summary.textContent='';bar.hidden=true;bar.dataset.state='idle';remove();controls();
 }
 function reflect(ready,demo){
  controls();
  if(phase!=='idle')paint();
  const idle=phase==='idle',busy=phase==='busy';
  bar.hidden=idle&&!ready;
  if(bar.hidden)return;
  bar.dataset.state=phase;
  button.textContent=busy?'Stop':idle?'Find differences':'Clear scan';
  pick.hidden=show.parentElement.hidden=!!match||idle||!results.length;
  if(!pick.hidden)pick.selectedIndex=current()-1;
  if(phase==='done')summary.textContent=match?'Original p. '+match.pair[0].page+' → Adjusted p. '+match.pair[1].page:diffSummary(results);
  if(idle){
   summary.textContent='Compare all pages by number. Reflow can look like an edit.';
   if(demo&&auto){auto=false;start();}
  }
 }
 function start(){
  phase='busy';button.textContent='Stop';bar.dataset.state=phase;bar.hidden=false;
  summary.textContent='Comparing pages…';
  const review=objectCollector(),text=textCollector(review.read),multiple=panes.some(p=>p.total>1);
  const active=job=scanPDFs(panes[0].doc,panes[1].doc,(item,n,total)=>{
   if(job!==active)return;
   results.push(item);regions.push(...findRegions(item,n));
   pick.add(new Option('Page '+n+' · '+diffLabel(item),String(n)));
   pick.hidden=show.parentElement.hidden=false;
   pick.selectedIndex=current()-1;
   if(n===current())paint();
   if(n===total){
    const failed=results.some(r=>r.kind==='failed'),found=text.finish(results);
    audit=review.finish(failed||found.limited);inventory();
    if(multiple&&!failed){
     matches=found.matches;limited=found.limited;truncated=found.truncated;
     moves.add(new Option('Compare text ('+matches.length+')',''));
     matches.forEach((m,i)=>moves.add(new Option('p. '+m.pair[0].page+' → p. '+m.pair[1].page+' · '+m.sample,String(i))));
    }else limited=multiple;
    phase='done';job=null;controls();button.textContent='Clear scan';bar.dataset.state=phase;
    summary.textContent=diffSummary(results);
   }else summary.textContent='Compared '+n+' of '+total+' pages';
  },text.collect,review.ink);
  active.done.catch(()=>{
   if(job!==active)return;
   reset();auto=false;bar.hidden=false;button.textContent='Find differences';
   pick.hidden=show.parentElement.hidden=true;summary.textContent='Scan interrupted. Inspect these pages manually.';
  });
 }
 button.onclick=()=>{
  if(phase==='idle'){if(panes.every(p=>p.doc))start();}
  else{const paired=!!match;reset();auto=false;reflect(panes.every(p=>p.doc),false);if(paired)go(current());}
 };
 show.onchange=paint;
 pick.onchange=()=>{if(pick.value)go(Number(pick.value));};
 return {reset,reflect,unfocus,center,inspecting:()=>!!target,paired:()=>!!match,page:i=>match?.pair[i].page||current()};
}
