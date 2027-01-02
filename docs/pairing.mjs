import {pairIdentity,encodePairs,readPairs} from './pairfile.mjs?v=2.16.0';
import {correctPages,pairLabel} from './alignment.mjs?v=2.16.0';
import {pagePreview} from './pagepreview.mjs?v=2.16.0';

// A correction may split an old row. Follow its original page when possible,
// or the adjusted page for a one-sided selection. A null is never a match.
export function pairReview(rows,pages){
 const side=pages[0]===null?1:0;
 const index=rows.findIndex(row=>row.pages[side]===pages[side]);
 let before=-1,after=-1,position=0,total=0;
 for(const [i,row] of rows.entries()){
  if(row.basis!=='order'&&row.basis!=='gap')continue;
  total++;
  if(i<index)before=i;
  else if(i===index)position=total;
  else if(after===-1)after=i;
 }
 return {index,before,after,position,total};
}

export function installPairEditor(ui,apply,download){
 const dialog=ui('Pairs'),body=ui('Preview'),note=ui('PairNote'),save=ui('ApplyPairs');
 const inputs=[ui('From'),ui('To')],reset=ui('ResetPairs'),set=ui('SetPair');
 const store=ui('SavePairs'),load=ui('LoadPairs'),file=ui('PairFile'),undo=ui('UndoLoad');
 const hint=ui('FileHint'),help=hint.textContent;
 const browse=ui('PairBrowse'),position=ui('PairPosition'),back=ui('PrevPair'),forward=ui('NextPair');
 const discard=ui('DiscardPair');
 const images=[pagePreview(ui('OriginalPreview'),'Original'),pagePreview(ui('AdjustedPreview'),'Adjusted')];
 let documents=[];
 function updateImages(){
  if(!dialog.open)return;
  inputs.forEach((input,i)=>images[i].show(documents[i],Number(input.value)||null));
 }
 function selectPages(pages){
  inputs.forEach((input,i)=>{input.value=pages[i]??'';});
  updateImages();
 }
 let hashes=[],previous=null,revision=0;
 let base=[],draft=[],preview=[],initial='',focus=null,review=null;
 function signature(rows){
  return JSON.stringify(rows.filter(r=>r.basis==='manual').map(r=>r.pages));
 }
 function message(text,error=false){
  note.textContent=text;note.dataset.error=String(error);
 }
 function controls(pending=false){
  save.disabled=pending||initial===signature(preview);
  store.disabled=pending||load.disabled||!draft.length;
  discard.hidden=!pending;
  back.disabled=pending||review.before<0;
  forward.disabled=pending||review.after<0;
  browse.hidden=!review.total;
  position.textContent=!review.total?'':pending?'Selection pending':
   review.position?review.position+' of '+review.total+' · '+pairLabel(preview[review.index]):
   review.total+' to review';
 }
 function visit(pages){
  review=pairReview(preview,pages);
  focus=preview[review.index].pages;
  selectPages(focus);
  controls();
  const last=body.querySelector('[data-active]');
  if(last){delete last.dataset.active;last.removeAttribute('aria-current');}
  const active=body.rows[review.index];
  active.dataset.active='true';
  active.setAttribute('aria-current','true');
  const scroller=body.parentElement.parentElement;
  scroller.scrollTop+=active.getBoundingClientRect().top-scroller.getBoundingClientRect().top+
   (active.offsetHeight-scroller.clientHeight)/2;
 }
 function navigate(button,index){
  if(button.disabled||index<0)return;
  revision++;
  const hadFocus=document.activeElement===button;
  visit(preview[index].pages);
  message('Reviewing '+pairLabel(preview[index])+' · Original '+(focus[0]??'—')+' · Adjusted '+(focus[1]??'—'));
  if(hadFocus&&button.disabled)inputs[0].focus();
 }
 back.onclick=()=>navigate(back,review.before);
 forward.onclick=()=>navigate(forward,review.after);
 discard.onclick=()=>{
  revision++;
  visit(focus);
  message('Selection discarded. The draft is unchanged.');
  inputs[0].focus();
 };
 function show(next,selected){
  const rows=correctPages(base,next);
  revision++;previous=null;undo.hidden=true;
  draft=next;preview=rows;
  const content=document.createDocumentFragment();
  for(const {pages,basis} of rows){
   const tr=document.createElement('tr');
   tr.dataset.basis=basis;
   for(const value of [pages[0]??'—',pages[1]??'—',pairLabel({basis}),'']){
    const cell=document.createElement('td');cell.textContent=value;tr.append(cell);
   }
   if(basis==='manual'){
    const button=document.createElement('button');
    button.type='button';button.textContent='Remove';
    button.setAttribute('aria-label','Remove correction for original '+(pages[0]??'none')+' and adjusted '+(pages[1]??'none'));
    button.onclick=()=>{
     show(draft.filter(p=>p[0]!==pages[0]||p[1]!==pages[1]),pages);
     inputs[0].focus();
    };
    tr.lastChild.append(button);
   }
   content.append(tr);
  }
  body.replaceChildren(content);
  reset.disabled=!draft.length;
  visit(selected);
  message(draft.length?draft.length+' manual '+(draft.length===1?'correction':'corrections')+' · '+rows.length+' rows to compare.':'Showing automatic pairs.');
 }
 for(const input of inputs)input.onchange=()=>{
  revision++;
  updateImages();
  const pending=inputs.some((input,i)=>(Number(input.value)||null)!==focus[i]);
  controls(pending);
  message(pending?'Set the pair or discard this selection to continue.':'Selection restored. The draft is unchanged.');
 };
 set.onclick=()=>{
  const pages=inputs.map(el=>Number(el.value)||null);
  try{show([...draft,pages],pages);}
  catch(e){
   message(e.message,true);
   visit(focus);
  }
 };
 store.onclick=()=>{
  if(store.disabled)return;
  try{
   const data=encodePairs(base,hashes,draft);
   download(new Blob([data],{type:'application/json'}),'page-corrections.json');
   message('Downloading '+draft.length+' manual '+(draft.length===1?'correction.':'corrections.'));
  }catch{message('Could not save the corrections file.',true);}
 };
 load.onclick=()=>file.click();
 file.onchange=async()=>{
  const source=file.files[0];file.value='';
  if(!source||!dialog.open||load.disabled)return;
  const token=++revision;
  message('Checking the corrections file…');
  try{
   const edits=await readPairs(source,base,hashes);
   if(!dialog.open||token!==revision)return;
   const old={draft,focus};
   show(edits,edits[0]);
   previous=old;undo.hidden=false;
   message(save.disabled?'These corrections already match the scan.':
    'Loaded '+edits.length+' manual '+(edits.length===1?'correction.':'corrections.')+' Review, then apply to rescan.');
  }catch(e){
   if(dialog.open&&token===revision)message(e.message,true);
  }
 };
 undo.onclick=()=>{
  if(!previous)return;
  show(previous.draft,previous.focus);
  load.focus();
 };
 reset.onclick=()=>{show([],focus);inputs[0].focus();};
 ui('CancelPairs').onclick=()=>dialog.close();
 save.onclick=()=>{
  if(save.disabled)return;
  dialog.close();apply(base,preview,focus);
 };
 function clear(){
  images.forEach(image=>image.clear());documents=[];
  revision++;hashes=[];previous=null;file.value='';undo.hidden=true;
  if(dialog.open)dialog.close();
  base=[];draft=[];preview=[];focus=null;review=null;initial='';
  browse.hidden=discard.hidden=true;position.textContent='';
  body.replaceChildren();inputs.forEach(input=>input.replaceChildren());
 }
 dialog.onclose=()=>{if(!dialog.open)clear();};
 return {clear,open(original,rows,current,fingerprints,docs){
  documents=docs;
  hashes=fingerprints;
  try{pairIdentity(original,hashes);load.disabled=false;hint.textContent=help;}
  catch(e){load.disabled=true;hint.textContent=e.message;}
  base=original;initial=signature(rows);
  const selected=rows[current-1].pages;
  inputs.forEach((input,side)=>{
   const total=rows.filter(row=>row.pages[side]).length;
   input.replaceChildren(new Option('No page',''));
   for(let n=1;n<=total;n++)input.add(new Option('Page '+n,String(n)));
   input.value=selected[side]??'';
  });
  dialog.showModal();dialog.scrollTop=0;
  show(rows.filter(r=>r.basis==='manual').map(r=>r.pages),selected);
  inputs[0].focus();
 }};
}
