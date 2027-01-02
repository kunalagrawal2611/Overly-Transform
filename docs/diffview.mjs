import {installPairEditor} from './pairing.mjs?v=2.16.0';
import {pairLabel} from './alignment.mjs?v=2.16.0';
import {objectCollector,labelFor,objectSummary,pdfReport} from './pdfobjects.mjs?v=2.16.0';
import {findRegions,textCollector} from './regions.mjs?v=2.16.0';
import {scanPDFs,diffLabel,diffSummary} from './pdfdiff.mjs?v=2.16.0';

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
 const smart=ui('Smart');
 let audit=null,target=null,plan=null,automatic=null;
 const editor=installPairEditor(ui,(base,rows,focus)=>{
  if(phase!=='done'||base!==automatic)return;
  reset(true);auto=false;
  start(rows,base,focus);
  button.focus();
 },download);
 ui('Edit').onclick=()=>{
  if(phase==='done'&&plan)editor.open(automatic,plan,current(),panes.map(p=>p.fingerprint),panes.map(p=>p.doc));
 };
 // Viewer navigation uses comparison rows. Every PDF-facing action needs the real page.
 function slot(side,page){return plan?plan.findIndex(r=>r.pages[side]===page)+1:page;}
 function pageForSide(i){
  if(match)return match.pair[i].page;
  return plan?plan[current()-1]?.pages[i]:current();
 }
 function describe(item,n){
  if(!item.pages)return 'Page '+n+' · '+diffLabel(item);
  const [l,r]=item.pages;
  return 'Original '+(l??'—')+' → Adjusted '+(r??'—')+' · '+diffLabel(item)+
   (item.basis==='gap'?'':' · '+pairLabel(item));
 }
 function totals(){
  if(!plan)return diffSummary(results);
  const text=plan.filter(r=>r.basis==='text').length,order=plan.filter(r=>r.basis==='order').length;
  const manual=plan.filter(r=>r.basis==='manual').length;
  return diffSummary(results)+(manual?' · '+manual+' manual':'')+
   (text?' · '+text+' paired by text':manual?'':' · No clear text matches')+
   (order?' · '+order+' by order':'');
 }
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
  const n=a?slot(0,a.page):slot(1,b.page);
  if(a&&b&&(a.page!==b.page||n!==slot(1,b.page)))match={pair:[a,b]};
  go(n,false,true);
 };
 function unfocus(){
  target=null;objects.selectedIndex=0;
  at=-1;match=null;moves.selectedIndex=0;
  for(const p of panes)p.sheet.querySelector('.pfFocus')?.remove();
 }
 function focusBox(p){
  if(target)return p.i?target.b:target.a;
  if(match)return match.pair[p.i];
  const region=show.checked&&regions[at];
  return region&&plan?{...region,page:plan[region.page-1].pages[p.i]}:region;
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
  ui('Edit').hidden=phase!=='done'||!plan||paired;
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
   if(!p.ready||p.page!==pageForSide(p.i)||p.sheet.querySelector('.pfTint'))continue;
   const mask=document.createElement('img');
   mask.alt='';mask.draggable=false;mask.src=url;
   const wrap=document.createElement('div');wrap.className='pfTint';wrap.append(mask);
   // Only the last tile may be partially occupied. Clip it at the page edge.
   const w=item.tile*item.cols,h=item.tile*item.rows;
   mask.style.width=100*w/item.width+'%';mask.style.height=100*h/item.height+'%';
   p.sheet.insertBefore(wrap,p.sheet.querySelector('.pfBox'));
  }
 }
 function reset(keepMode=false){
  editor.clear();automatic=null;ui('Edit').hidden=true;
  plan=null;smart.disabled=false;if(!keepMode)smart.checked=false;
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
  smart.disabled=busy;
  if(bar.hidden)return;
  bar.dataset.state=phase;
  button.textContent=busy?'Stop':idle?'Find differences':'Clear scan';
  pick.hidden=show.parentElement.hidden=!!match||idle||!results.length;
  if(!pick.hidden)pick.selectedIndex=current()-1;
  if(phase==='done')summary.textContent=match?'Original p. '+match.pair[0].page+' → Adjusted p. '+match.pair[1].page:totals();
  if(idle){
   summary.textContent=smart.checked?'Pair pages by distinctive text. Review uncertain pairs in page order.':'Compare all pages by number. Reflow can look like an edit.';
   if(demo&&auto){auto=false;start();}
  }
 }
 function start(prepared=null,base=null,focus=null){
  phase='busy';button.textContent='Stop';bar.dataset.state=phase;bar.hidden=false;
  smart.disabled=true;
  summary.textContent=prepared?'Applying page corrections…':smart.checked?'Matching pages by text…':'Comparing pages…';
  const review=objectCollector(),text=textCollector(review.read),multiple=panes.some(p=>p.total>1);
  const active=job=scanPDFs(panes[0].doc,panes[1].doc,(item,n,total)=>{
   if(job!==active)return;
   results.push(item);regions.push(...findRegions(item,n));
   pick.add(new Option(describe(item,n),String(n)));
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
    summary.textContent=totals();smart.disabled=false;
   }else summary.textContent='Compared '+n+' of '+total+' pages';
  },text.collect,review.ink,smart.checked?rows=>{
   if(job!==active)return;
   const before=current();
   plan=rows;automatic=base||rows;
   summary.textContent='Comparing aligned pages…';
   const destination=focus&&(focus[0]?slot(0,focus[0]):slot(1,focus[1]));
   go(destination||(before===1?1:slot(0,before)||slot(1,before)||1));
  }:null,prepared);
  active.done.catch(()=>{
   if(job!==active)return;
   clearScan();bar.hidden=false;button.textContent='Find differences';
   pick.hidden=show.parentElement.hidden=true;summary.textContent='Scan interrupted. Inspect these pages manually.';
  });
 }
 function clearScan(){
  const redraw=!!match||!!plan;
  const n=plan?.[current()-1]?.pages.find(Boolean)||current();
  reset(true);auto=false;reflect(panes.every(p=>p.doc),false);
  if(redraw)go(n);
 }
 smart.onchange=()=>{
  if(phase==='done'){clearScan();start();}
  else if(phase==='idle')reflect(true,false);
 };
 button.onclick=()=>{
  if(phase==='idle'){if(panes.every(p=>p.doc))start();}
  else clearScan();
 };
 show.onchange=paint;
 pick.onchange=()=>{if(pick.value)go(Number(pick.value));};
 return {reset,reflect,unfocus,center,inspecting:()=>!!target,paired:()=>!!match,page:pageForSide,slot,aligned:()=>!!plan,length:()=>plan?.length};
}
