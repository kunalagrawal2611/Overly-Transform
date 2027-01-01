// Keep labels, coordinates and short-lived comparison keys separate from export data.
import {pairLabel} from './alignment.mjs?v=2.15.0';
import {diffLabel,diffSummary} from './pdfdiff.mjs?v=2.15.0';
const cap=/^(fig(?:ure)?\.?|table|tab\.?|eq(?:uation)?\.?)\s*\(?([a-z]?\d{1,5}(?:[.-]\d{1,4}){0,3}[a-z]?|[ivxlcdm]{1,8})\)?(?=$|[\s.:–—-])([\s.:–—-]*)(.*)$/i;
const tag=/\(([a-z]?\d{1,5}(?:[.-]\d{1,4}){0,3}[a-z]?)\)\s*$/i;
const operator=/[=≡≈≤≥∑∫±∏≠∝→∞+×÷−^]/u;
const reference=/^(?:shows?|displays?|indicates?|details?|records?|defines?|yields?|explains?|depicts?|illustrates?|reports?|presents?|lists?|summari[sz]es?|is|was|gives?|provides?|demonstrates?|compares?|describes?|contains?|can|and|or|in|of|for|see|above|below)\b/i;
function signature(kind,s){
 const text=s.normalize('NFKC').replace(/\s+/g,'');
 if(kind==='Equation')return operator.test(text)&&text.length>=3?text.slice(0,160):'';
 const key=text.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 return key.length>=8?key.slice(0,160):'';
}
// Require several lines on both sides of a gutter. A single centered formula
// or two short labels on a wide page are insufficient evidence of columns.
function gutter(runs,width){
 const mid=width/2,lines=[new Set(),new Set()];
 for(const r of runs){
  if(r.r-r.l<width*.19)continue;
  const side=r.r<mid-2?0:r.l>mid+2?1:-1;
  if(side>=0)lines[side].add(Math.round(r.b/6));
 }
 return lines.every(set=>set.size>=3)?mid:0;
}
function captionBody(runs,start,first,body,mid,baseline){
 const anchor=runs[start],height=(anchor.b-anchor.top)*.8;
 let last=runs[first-1],left=anchor.l,right=last.r,lines=1;
 for(let k=first;k<Math.min(first+24,runs.length)&&body.length<240;k++){
  const s=runs[k];
  if(cap.test(s.text)||tag.test(s.text))break;
  if(mid&&((anchor.l>=mid&&s.r<=mid)||(anchor.r<=mid&&s.l>=mid)))break;
  if(baseline(last,s)){
   if(s.l<last.r-3||s.l-last.r>Math.max(12,height*1.6))break;
   right=s.r;
  }else{
   // Allow a centered second line, small caps, and hyphenation at a wrap.
   const dy=s.b-last.b;
   if(lines>=5||dy<height*.52||dy>height*1.45||/[.!?]$/.test(body.trim()))break;
   if(body.trim()&&(s.l>right+3||s.r<left-3||Math.abs((s.b-s.top)*.8-height)>height*.3))break;
   if(!body.trim()&&Math.abs(s.l-anchor.l)>185)break;
   left=s.l;right=s.r;lines++;
  }
  body+=' '+s.text;last=s;
 }
 return body.trim();
}
// A number may be centered beside an aligned group, or below a wide brace.
// Only use nearby clusters of short math runs as fallback evidence. The
// cluster may be incomplete, so never use its contents to infer renumbering.
function stackedFormula(runs,index,mid){
 const t=runs[index],reach=(t.b-t.top)*2.5;
 let symbols=0,math=false;
 for(let j=index-1;j>=Math.max(0,index-90);j--){
  const s=runs[j];
  if(tag.test(s.text)||cap.test(s.text)||Math.abs(s.b-t.b)>2*reach)break;
  if(mid&&((t.l>=mid&&s.r<=mid)||(t.r<=mid&&s.l>=mid)))break;
  if(Math.abs(s.b-t.b)>reach||s.text.length>6)continue;
  if(operator.test(s.text))math=true;
  if(s.text.length<=3)symbols++;
 }
 return math&&symbols>=4;
}
export function pageObjects(items,view,page){
 const runs=[],out=[];
 if(items.length>30000)throw Error('Text item limit');
 for(const t of items){
  if(!t.str?.trim()||t.transform[1]||t.transform[2]||t.dir==='ttb')continue;
  const [x,y]=t.transform.slice(4);
  const [l,top,r,b]=view.convertToViewportRectangle([x,y+t.height,x+t.width,y-t.height*.25]);
  if(!(l<r&&top<b&&l>=0&&top>=0&&r<=view.width+1&&b<=view.height+1))continue;
  runs.push({text:t.str.normalize('NFKC').trim(),l,top,r,b});
 }
 const mid=gutter(runs,view.width);
 const baseline=(a,b)=>!!b&&Math.abs(a.b-b.b)<Math.max(3,(a.b-a.top)*.4);
 for(let i=0;i<runs.length;i++){
  const t=runs[i],prev=runs[i-1],next=runs[i+1];
  let id,kind,body='',line=t.text;
  if(/^(?:fig(?:ure)?|table|tab|eq(?:uation)?)\.?$/i.test(line)&&baseline(t,next)&&next.l>=t.r-3&&next.l-t.r<16)line+=' '+next.text;
  const c=line.match(cap),eq=line.match(tag);
  if(c){
   if(baseline(t,prev)&&prev.r<=t.l&&t.l-prev.r<16&&!(mid&&prev.r<=mid&&t.l>=mid))continue;
   kind=/^f/i.test(c[1])?'Figure':/^t/i.test(c[1])?'Table':'Equation';
   id=c[2].toUpperCase();body=c[4];
   const first=i+(line===t.text?1:2);
   if(kind==='Equation'&&!c[3].trim()&&/^[a-z]+\s+[a-z]+/i.test(body)&&!operator.test(body))continue;
   body=captionBody(runs,i,first,body,mid,baseline);
   if(!c[3].trim()&&reference.test(body))continue;
  }else if(eq){
   // A parenthesized numeral alone may also be a citation or a list item.
   // Require a nearby formula to support the equation interpretation.
   kind='Equation';id=eq[1].toUpperCase();body=line.slice(0,eq.index).trim();
   if(!body){
    const parts=[];
    for(let j=i-1;j>=Math.max(0,i-18);j--){
     const s=runs[j];
     const gap=runs[j+1].l-s.r;
     if(Math.abs(t.b-s.b)>(t.b-t.top)*.7||s.l>=t.l||tag.test(s.text)||cap.test(s.text))break;
     if(mid&&t.l>=mid&&s.r<=mid)break;
     if(parts.length&&gap>Math.max(22,(t.b-t.top)*2))break;
     parts.unshift(s.text);
    }
    body=parts.join(' ');
   }
   if(!operator.test(body)||operator.test(body.slice(-1))||body.length>200){
    if(eq.index!==0||!stackedFormula(runs,i,mid))continue;
    body='';
   }
  }else continue;
  const column=mid?(t.l>=mid?1:t.r<=mid?-1:0):0;
  out.push({kind,id,column,key:signature(kind,body),page,x:t.l/view.width,y:t.top/view.height,
   w:(t.r-t.l)/view.width,h:(t.b-t.top)/view.height});
  if(out.length>150)throw Error('Label limit');
 }
 return out;
}
// Conservative evidence of a blank area near a retained label on a fixed page.
export function inspectInk(markers,rgba,width,height){
 const ink=(l,t,r,b)=>{
  let n=0;
  for(let y=Math.max(0,Math.floor(t));y<Math.min(height,b);y++)
   for(let x=Math.max(0,Math.floor(l)),end=Math.min(width,r);x<end;x++){
    const k=(y*width+x)*4;
    if(Math.min(rgba[k],rgba[k+1],rgba[k+2])<195)n++;
   }
  return n;
 };
 for(const m of markers){
  const x=m.x*width,y=m.y*height,h=m.h*height;
  const minX=m.column===1?width/2:0,maxX=m.column===-1?width/2:width;
  const l=Math.max(minX,x-width*.16),r=Math.min(maxX,x+Math.max(m.w*width,width*.31));
  m.ink=m.kind==='Equation'?[ink(Math.max(minX,x-width*.4),y-h*.7,x-3,y+h*1.3)]:
   [ink(l,y-height*.085,r,y-3),ink(l,y+h+3,r,y+h+height*.085)];
 }
}
function weakened(a,b){
 if(!a.ink||!b.ink||(a.slot??a.page)!==(b.slot??b.page)||Math.abs(a.x-b.x)>.012||Math.abs(a.y-b.y)>.012)return false;
 return a.ink.some((count,i)=>count>=100&&b.ink[i]<count*.04);
}
function unique(list,prop){
 const index=new Map();
 for(const m of list){
  if(!m[prop])continue;
  const k=m.kind+'|'+m[prop];
  index.set(k,index.has(k)?null:m);
 }
 return index;
}
export function compareObjects(left,right,partial=false){
 const paired=new Map(),used=new Set();
 for(const prop of ['key','id']){
  const a=unique(left,prop),b=unique(right,prop);
  for(const [key,m] of a){
   const other=b.get(key);
   if(!m||!other||paired.has(m)||used.has(other))continue;
   paired.set(m,other);used.add(other);
  }
 }
 const counts=unique(right,'id'),keys=unique(right,'key');
 const rows=left.map(a=>{
  const b=paired.get(a);
  const ambiguous=counts.has(a.kind+'|'+a.id)||!!a.key&&keys.has(a.kind+'|'+a.key);
  const state=!b?(partial?'Unverified':ambiguous?'Ambiguous':'Possibly missing'):
   weakened(a,b)?'Nearby area nearly blank':a.key&&b.key&&a.key!==b.key?'Text changed':
   a.id!==b.id?'Renumbered':a.page!==b.page?'Page changed':'Label matched';
  return {a,b,state};
 });
 for(const b of right)if(!used.has(b))rows.push({b,state:partial?'Unverified':'Adjusted only'});
 const priority=['Possibly missing','Nearby area nearly blank','Text changed','Ambiguous','Unverified','Renumbered','Page changed','Adjusted only','Label matched'];
 rows.sort((x,y)=>priority.indexOf(x.state)-priority.indexOf(y.state));
 return {rows,partial,flags:rows.filter(r=>priority.indexOf(r.state)<4).length};
}
export function objectCollector(){
 let marks=[[],[]],last=[[],[]],partial=false,empty=[0,0];
 return {
  read(items,view,n,side){
   if(partial)return;
   try{
    if(!items.some(t=>t.str?.trim()))empty[side]++;
    const page=pageObjects(items,view,n);
    if(marks[side].length+page.length>2500)throw Error('Too many labels');
    marks[side].push(...page);last[side]=page;
   }catch{partial=true;}
  },
  ink(n,before,after,plan,pages=[n,n]){
   if(partial)return;
   for(const [side,data] of [before,after].entries()){
    const markers=last[side].filter(m=>m.page===pages[side]);
    for(const m of markers)m.slot=n;
    inspectInk(markers,data,plan.width,plan.height);
   }
  },
  finish(limited){
   const audit=compareObjects(marks[0],marks[1],partial||limited||empty.some(Boolean));
   audit.empty=empty;
   for(const m of marks.flat()){delete m.key;delete m.ink;delete m.slot;}
   marks=last=[[],[]];
   return audit;
  }
 };
}
export function labelFor(m){return m?m.kind+' '+m.id+' · p. '+m.page:'—';}
export function objectSummary(audit){
 const types=['Figure','Table','Equation'];
 const counts=types.map(type=>audit.rows.filter(r=>r.a?.kind===type).length+' → '+audit.rows.filter(r=>r.b?.kind===type).length);
 return types.map((type,i)=>type+'s '+counts[i]).join(' · ');
}
export function pdfReport(results,regions,matches,audit,truncated){
 const smart=!!results[0]?.pages;
 const out=['# PDF comparison','', 'Overleaf Transform 2.15.0 · Visual review','',
  'Original pages | Adjusted pages | Changed regions | Cross-page text matches shown',
  '---: | ---: | ---: | ---:',
  [results.filter(r=>smart?r.pages[0]:r.kind!=='right').length,results.filter(r=>smart?r.pages[1]:r.kind!=='left').length,regions.length,matches.length].join(' | '),
  '',diffSummary(results),'','## Object review','',objectSummary(audit),'',
  audit.partial?'**Incomplete coverage.** Unreadable, rotated, text-free or oversized pages may hide labels. Check the PDFs manually.':
   !audit.rows.length?'No supported labels detected. Inspect these PDFs manually.':
   audit.flags?(audit.flags===1?'One label needs inspection.':audit.flags+' labels need inspection.'):'No labels flagged. Check the objects visually.','',
  'A missing label may mean removal, relabeling or extraction failure. A nearby blank area can result from reflow. Matching labels cannot verify the objects themselves.',''];
 if(audit.rows.length){
  out.push('Original | Adjusted | Evidence','--- | --- | ---');
  for(const r of audit.rows)out.push([labelFor(r.a),labelFor(r.b),r.state].join(' | '));
 }
 out.push('','## Page comparison','');
 if(smart&&results.some(r=>r.basis==='manual'))
  out.push('Rows marked Manual were set by the reviewer. A dash means that page has no partner. Other rows reflect the remaining automatic matches and page order.','');
 if(smart)out.push('Smart alignment uses distinctive selectable text in reading order. Check pairs marked By order and pages shown alone. Repeated text, scans and reordered pages can make alignment unreliable.','',
  'Original page | Adjusted page | Pairing | Visual result | Changed pixels | Regions','---: | ---: | --- | --- | ---: | ---:');
 else out.push('Page | Visual result | Changed pixels | Regions','---: | --- | ---: | ---:');
 const counts=new Map();
 for(const r of regions)counts.set(r.page,(counts.get(r.page)||0)+1);
 results.forEach((r,i)=>{
  const key=smart?[r.pages[0]??'—',r.pages[1]??'—',pairLabel(r)]:[i+1];
  out.push([...key,diffLabel(r),r.changed??'—',counts.get(i+1)||0].join(' | '));
 });
 if(matches.length){
  out.push('','## Possible moves','','Original page | Adjusted page | Matching passages','---: | ---: | ---:');
  const grouped=new Map();
  for(const m of matches){const k=m.pair.map(b=>b.page).join(' | ');grouped.set(k,(grouped.get(k)||0)+1);}
  for(const [k,v] of grouped)out.push(k+' | '+v);
  if(truncated)out.push('','Only the first 200 matches are shown.');
 }
 out.push('','## How to read these checks','',
  (smart?'The pixel scan compares aligned pages':'The pixel scan pairs pages by number')+' at up to 108 dpi. A difference of 32 or more in any RGB channel counts once. The percentage includes margins. Text movement and font changes can alter the result. Browsers can draw text and line edges slightly differently. For repeatable pixel counts, use the same browser version and rendering settings. Compare page changes, regions, text matches and labels separately.','',
  'The object check uses selectable English figure and table labels and numbered equations. Check column breaks, unusual captions, image-only material and unlabeled objects manually. No OCR is performed.','',
  'This report excludes filenames, manuscript excerpts, formulas, images and raw logs.','');
 return out.join('\n');
}
