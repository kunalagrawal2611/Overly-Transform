// Only numeric summaries and fixed labels survive a change of comparison.
// The short download ID is shown locally and is never included in reports.
import {pageNumber} from './readiness.mjs?v=2.15.0';

const trim=x=>String(x??'').trim();
const count=(n,label)=>n+' '+label+(n===1?'':'s');
function describe(kinds,spanning){
 const parts=[];
 for(const [kind,label] of [['Table','table'],['Figure','figure'],['Equation','equation']]){
  const n=kinds.filter(k=>k===kind).length;
  if(kind==='Table'&&spanning)parts.push(count(spanning,'spanning table'));
  const fitted=n-(kind==='Table'?spanning:0);
  if(fitted)parts.push(count(fitted,label==='equation'?'equation':'fitted '+label));
 }
 return parts.join(' · ');
}
export function emptyOptions(){
 return {baseline:null,limit:'',rows:[],choice:null};
}
function metrics(totals){
 return {pages:totals.pages,overflow:totals.overflow,other:totals.other,spacing:totals.spacing};
}
export function addOption(board,opened,inputs=opened.result.pageSettings||{}){
 const {identity,result:r}=opened;
 if(!r.checksumVerified||!r.idMatched||!identity?.baseline||!identity.exportId)
  throw Error('Use a checked layout download with a recovery checksum.');
 if(board.rows.length&&board.baseline!==identity.baseline)
  throw Error('Different original ZIP or log. Use another layout from the same conversion, or clear the comparison to start over.');
 if(board.rows.some(x=>x.id===identity.exportId))
  throw Error('This export is already in the comparison. Remove it before adding a new build of the same export.');
 if(board.rows.length>=4)throw Error('Remove a layout before adding another. You can compare three adjusted copies at a time.');
 const limit=trim(inputs.limit),original=trim(inputs.original),adjusted=trim(inputs.adjusted);
 validate(limit,original,r.before.pages,'original');
 validate('',adjusted,r.after.pages,'adjusted');
 if(limit&&board.limit&&limit!==board.limit)
  throw Error('Different venue limits. Set the same limit in both views before adding this copy.');
 const rows=board.rows.map(row=>({...row}));
 if(!rows.length){
  rows.push({name:'Original',description:'Before edits',...metrics(r.before),manual:original,added:0,worse:0,review:0});
 }else{
  if(original&&rows[0].manual&&original!==rows[0].manual)
   throw Error('The original counts differ. Check both counts before adding this copy.');
  if(original)rows[0].manual=original;
 }
 const name=['Layout A','Layout B','Layout C'].find(n=>!rows.some(x=>x.name===n));
 const e=identity.evidence;
 // The pairwise review counts remain intact. Only retain checked numeric
 // evidence, never the warning text or inferred path used to compare it.
 const evidence=e&&[e.spacing,e.packages].every(n=>Number.isSafeInteger(n)&&n>=0)&&
  e.spacing+e.packages===r.counts.manualBefore&&r.counts.manualBefore===r.counts.manualAfter
   ?{spacing:e.spacing,packages:e.packages}:null;
 rows.push({name,id:identity.exportId,evidence,description:describe(identity.kinds,r.spanning),
  ...metrics(r.after),manual:adjusted,added:r.counts.new,worse:r.worsened,
  review:r.counts.manualAfter+r.counts.manualBefore});
 return {baseline:identity.baseline,limit:trim(board.limit)||limit,rows,choice:null};
}
function validate(limit,value,pages,which){
 if(limit&&!pageNumber(limit))throw Error('Enter a whole number from 1 to 999999 for the venue limit.');
 if(value&&(!pageNumber(value)||Number(value)>pages))
  throw Error('Enter a whole number from 1 to '+pages+' for the '+which+' count.');
}
export function removeOption(board,name){
 if(name==='Original')return board;
 const rows=board.rows.filter(row=>row.name!==name);
 return rows.length<2?emptyOptions():{...board,rows,choice:null};
}
function order(a,b){
 for(let i=0;i<a.score.length;i++){
  const delta=a.score[i]-b.score[i];
  if(delta)return delta;
 }
 return 0;
}
export const criteria='Among copies that fit, prefer fewer new notices, fewer worsened groups, fewer overflows, fewer other warnings, less loose spacing, then fewer counted and total pages. Equal results share a rank.';
export function rankOptions(board){
 const limit=trim(board.limit),manual=board.rows.some(row=>trim(row.manual));
 const rows=board.rows.map(row=>({...row,used:manual?pageNumber(row.manual):row.pages}));
 const state={limit:pageNumber(limit),manual,rows,winner:null};
 const stop=(status,message)=>({...state,status,message});
 try{
  validate(limit,'',0,'original');
  for(const row of rows)validate('',trim(row.manual),row.pages,row.name);
 }catch(e){return stop('review',e.message);}
 if(manual&&rows.some(row=>!row.used))
  return stop('pending','Enter counted pages for every copy, including the original, or clear all counts to use PDF totals.');
 for(const row of rows){
  row.over=state.limit?Math.max(0,row.used-state.limit):0;
  row.fit=!state.limit?'No limit':row.over?'Over by '+count(row.over,'page'):row.used===state.limit?'At limit':'Within limit';
 }
 if(rows.length<3)return stop('pending','Add another compiled layout from the same original to get a recommendation.');
 const unresolved=rows.filter(row=>row.review&&!row.evidence);
 const comparable=rows.filter(row=>row.review&&row.evidence);
 const notes=[];
 if(comparable.some(row=>row.evidence.spacing))
  notes.push('Vertical spacing notices have the same counts and severity. Check page breaks in both PDFs.');
 if(comparable.some(row=>row.evidence.packages))
  notes.push('Package messages match at the same inferred source lines after accounting for edits. Check those warnings in the logs.');
 const excluded=unresolved.filter(row=>row.over>0);
 for(const row of excluded)row.excluded=true;
 if(excluded.length)notes.push(excluded.map(row=>row.name).join(' and ')+
  (excluded.length===1?' is':' are')+' over the limit with unmatched warnings and left unranked.');
 state.note=notes.join(' ');
 state.provisional=comparable.some(row=>!row.over);
 const blocked=unresolved.filter(row=>!row.excluded);
 if(blocked.length)return stop('review','Ranking is paused. Check unmatched warnings for '+blocked.map(row=>row.name).join(' and ')+'.');

 // Compare only measured quantities. Input order never resolves a tie.
 for(const row of rows)row.score=[row.over,row.added,row.worse,row.overflow,row.other,row.spacing,row.used,row.pages];
 const sorted=rows.filter(row=>!row.excluded).sort(order);
 sorted.forEach((row,i)=>{row.rank=i&&order(row,sorted[i-1])===0?sorted[i-1].rank:i+1;});
 const best=sorted[0],ties=sorted.filter(row=>row.rank===1);
 if(best.over)return stop('over','Every copy exceeds the limit. The closest is still '+count(Math.min(...rows.map(row=>row.over)),'page')+' over. No layout recommended.');
 if(!state.limit)return stop('pending','Ranked without a page limit. Enter the venue limit to get a recommendation.');
 if(best.added||best.worse)return stop('review','Every copy that fits has new notices or a larger overflow. Review the PDFs before choosing.');
 if(ties.length>1)return stop('tie',ties.map(x=>x.name).join(' and ')+' tie for first. Compare readability in the PDFs before choosing.');
 const winner=best.name;
 const summary='Counted pages · '+best.used+' of '+state.limit+' · '+count(best.overflow,'overflow');
 if(state.provisional)return {...state,status:'recommended',winner,
  message:'Provisional recommendation · '+winner+'. '+summary+'. Review the flagged notices before choosing.'};
 const reason=summary+' · no new or worsened warnings.';
 return {...state,status:'recommended',winner,message:(winner==='Original'?'Keep the original.':winner+' is recommended.')+' '+reason};
}
export function reviewLabel(row){
 if(!row.review)return '0';
 const labels=[];
 if(row.evidence?.spacing)labels.push('spacing');
 if(row.evidence?.packages)labels.push('package');
 return row.review+' · '+(labels.join(' + ')||'unmatched');
}
export function optionsMarkdown(board){
 const r=rankOptions(board);
 const out=['# Compiled layout comparison','',r.message,'',...(r.note?[r.note,'']:[]),
  'Venue limit · '+(r.limit||'Not set or invalid')+'  ','Page basis · '+(r.manual?'Manual counts':'PDF totals'),'',
  '| Copy | Edits | Rank | PDF pages | Counted | Limit | Overflows | New | Worsened | Other warnings | Loose spacing | To review |',
  '| --- | --- | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |'];
 for(const row of r.rows)out.push('| '+[row.name,row.description,row.rank??'—',row.pages,
  row.used&&row.used<=row.pages?row.used:'—',row.fit||'Check inputs',row.overflow,row.added,row.worse,row.other,row.spacing,reviewLabel(row)].join(' | ')+' |');
 const chosen=r.rows.find(row=>row.name===board.choice);
 out.push('','Author choice · '+(chosen?.name||'None'),'',criteria,'',
  'Counts come from the supplied logs. Check readability, numbering, references and venue rules in the PDFs. No manuscript files were changed.','');
 return out.join('\n');
}
