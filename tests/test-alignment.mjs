import assert from 'node:assert/strict';
import {alignPages,planPages,correctPages,pairLabel} from '../docs/alignment.mjs';
import {scanPDFs} from '../docs/pdfdiff.mjs';
import {textCollector} from '../docs/regions.mjs';
import {pdfReport} from '../docs/pdfobjects.mjs';

async function test(name,fn){await fn();console.log('PASS '+name);}
const text=i=>Array.from({length:14},(_,j)=>'section'+i+'word'+j).join(' ');
const [a,b,c,d,x]=[1,2,3,4,5].map(text);
const pairs=rows=>rows.map(row=>row.pages);
const basis=rows=>rows.map(row=>row.basis);
await test('Align an inserted cover, a middle deletion and an extra final sheet',()=>{
 const rows=alignPages([a,b,c,d],[x,a,c,d,'']);
 assert.deepEqual(pairs(rows),[[null,1],[1,2],[2,null],[3,3],[4,4],[null,5]]);
 assert.deepEqual(basis(rows),['gap','text','gap','text','text','gap']);
});
await test('Find separate gaps even when the PDFs have equal page counts',()=>{
 const rows=alignPages([a,b,c,d],[a,x,b.replace('word6','revision'),d]);
 assert.deepEqual(pairs(rows),[[1,1],[null,2],[2,3],[3,null],[4,4]]);
 assert.equal(rows[2].basis,'text');
});
await test('Normalize case, punctuation, ligatures and line wraps',()=>{
 const phrase='Field measurements of ﬂow in the downstream channel show frequent variations';
 assert.equal(alignPages([phrase],[phrase.replace('ﬂ','fl').toUpperCase().replaceAll(' ','.\n')])[0].basis,'text');
});
await test('Do not use repetitions, numbered headers or short excerpts as anchors',()=>{
 const weak=['','2024 2025 2026','Annual report for group','Daily weather report for cities 1','Daily weather report for cities 2'];
 assert.ok(alignPages(weak,weak).every(r=>r.basis==='order'));
 assert.deepEqual(basis(alignPages([a,b],[a,a,b])),['order','gap','text']);
});
await test('Ambiguous halves and reordered sections preserve sequential pairing',()=>{
 assert.deepEqual(basis(alignPages([a+' '+b],[a,b])),['order','gap']);
 assert.deepEqual(basis(alignPages([a,b,c],[b,a,c])),['order','order','order']);
});
await test('Each physical page occurs once and in order for all 1,024 subset pairs',()=>{
 const sets=Array.from({length:32},(_,m)=>[a,b,c,d,x].filter((_,i)=>m&(1<<i)));
 for(const left of sets)for(const right of sets){
  const rows=alignPages(left,right);
  for(const [side,pages] of [left,right].entries()){
   assert.deepEqual(rows.map(r=>r.pages[side]).filter(Boolean),pages.map((_,i)=>i+1));
  }
  assert.equal(rows.filter(r=>r.basis==='text').length,left.filter(t=>right.includes(t)).length);
  for(const row of rows)if(row.basis==='text')assert.equal(left[row.pages[0]-1],right[row.pages[1]-1]);
 }
});
await test('Support the 500-page viewer limit',()=>{
 const pages=Array.from({length:500},(_,i)=>text(i));
 const rows=alignPages(pages,[text(700),...pages.slice(0,499)]);
 assert.equal(rows.length,501);
 assert.deepEqual(rows.at(-1).pages,[500,null]);
});
function pdf(list,width=600){
 const doc={numPages:list.length,opened:[],cleaned:[],async getPage(n){
  doc.opened.push(n);
  return {
   getViewport:()=>({width,height:800,rotation:0,convertToViewportRectangle:([x,y,r,h])=>[x,800-y,r,800-h]}),
   async getTextContent(){
    const str=list[n-1];
    if(str===null)throw Error('missing text');
    return {items:[{str,transform:[10,0,0,10,50,700],width:180,height:10}]};
   },
   cleanup:()=>doc.cleaned.push(n)
  };
 }};
 return doc;
}
await test('Unreadable and oversized text falls back locally and releases pages',async()=>{
 const doc=pdf([null,'q'.repeat(17000),b]);
 assert.deepEqual(basis(await planPages(doc,pdf([a,x,b]),{})),['order','order','text']);
 assert.deepEqual(doc.cleaned,[1,2,3]);
});
await test('Exhausting the text budget invalidates early anchors',async()=>{
 const doc=pdf([a,...Array(251).fill('z'.repeat(15999))]);
 const rows=await planPages(doc,pdf([a]),{});
 assert.equal(rows[0].basis,'order');
 assert.deepEqual(doc.cleaned,doc.opened);
});
await test('Stopping while matching releases the active page and skips callbacks',async()=>{
 const doc=pdf([a,b]),fail=()=>assert.fail('callback after stop');
 const job=scanPDFs(doc,pdf([b]),fail,fail,fail,fail);
 job.stop();await job.done;
 assert.deepEqual(doc.cleaned,[1]);
});
await test('Scan physical pages once after planning, preserve page numbers in Markdown',async()=>{
 const left=pdf([a,b,c]),right=pdf([a,x,b],700),seen=[[],[]],results=[];
 let plan;
 const job=scanPDFs(left,right,(r,n,total)=>{
  assert.equal(total,4);assert.deepEqual(r.pages,plan[n-1].pages);results.push(r);
 },(_,side,n)=>seen[side].push(n),undefined,rows=>{plan=rows;});
 await job.done;
 assert.deepEqual(results.map(r=>r.kind),['size','right','size','left']);
 assert.deepEqual(seen,[[1,2,3],[1,2,3]]);
 for(const doc of [left,right])assert.deepEqual(doc.cleaned,[1,2,3,1,2,3]);
 const md=pdfReport(results,[],[],{rows:[]},false);
 assert.ok(md.includes('3 | 3 | 0 | 0')&&md.includes('2 | 3 | Text match | Different page sizes'));
 assert.ok(md.includes('3 | — | Unpaired | Original only')&&!md.includes('section'));
});
await test('Suppress moves inside one aligned pair and retain independent moves',async()=>{
 async function matches(dest){
  const t=textCollector(),doc=pdf([a,a,a]);
  await t.collect(await doc.getPage(1),0,1);
  await t.collect(await doc.getPage(dest),1,dest);
  return t.finish([{pages:[null,1],kind:'right'},{pages:[1,2],kind:'size'},{pages:[2,3],kind:'size'}]).matches;
 }
 assert.equal((await matches(2)).length,0);
 assert.equal((await matches(3)).length,1);
});

const automatic=alignPages([a,b,c,d],[a,b,b,d]);
await test('A single correction resolves a repeated page and exposes both gaps',()=>{
 const copy=structuredClone(automatic);
 const rows=correctPages(automatic,[[2,3]]);
 assert.deepEqual(pairs(rows),[[1,1],[null,2],[2,3],[3,null],[4,4]]);
 assert.deepEqual(rows.map(pairLabel),['Text match','Unpaired','Manual','Unpaired','Text match']);
 assert.deepEqual(automatic,copy);
 assert.deepEqual(correctPages(automatic,[]),copy);
});
await test('Retain non-conflicting text anchors and discard crossing automatic matches',()=>{
 const base=alignPages([a,b,c,d],[a,b,c,d]);
 const rows=correctPages(base,[[1,3]]);
 assert.deepEqual(pairs(rows),[[null,1],[null,2],[1,3],[2,null],[3,null],[4,4]]);
 assert.deepEqual(basis(rows),['gap','gap','manual','gap','gap','text']);
 assert.deepEqual(basis(correctPages(base,[])),Array(4).fill('text'));
});
await test('A reserved solo page cannot silently acquire another partner',()=>{
 const base=alignPages(['','',''],['','','']);
 const solo=correctPages(base,[[1,null],[null,3]]);
 assert.deepEqual(pairs(solo),[[1,null],[2,1],[3,2],[null,3]]);
 assert.deepEqual(basis(solo),['manual','order','order','manual']);
});
await test('Changing the entry order of manual corrections preserves the comparison',()=>{
 const changes=[[2,3],[null,2],[3,null],[4,4]];
 const rows=correctPages(automatic,changes);
 assert.deepEqual(rows,correctPages(automatic,changes.toReversed()));
 assert.deepEqual(basis(rows),['text','manual','manual','manual','manual']);
 changes[0][1]=1;
 assert.deepEqual(rows[2].pages,[2,3]);
});
await test('Reject invalid pages, empty pairs, repeated assignments and crossing edits',()=>{
 for(const invalid of [[null,null],[],[1],[1,1,1],[0,null],['1',2],[1,NaN],[5,null],[1,1.5],[-1,1],[1,5]]){
  assert.throws(()=>correctPages(automatic,[invalid]),/Choose/);
 }
 for(const invalid of [[[1,1],[1,2]],[[2,3],[null,3]],[[2,null],[2,3]],[[1,2],[1,2]]]){
  assert.throws(()=>correctPages(automatic,invalid),/already has/);
 }
 assert.throws(()=>correctPages(automatic,[[3,1],[1,2]]),/reverses/);
});
await test('Any ordered subset of manual pairings preserves both physical page sequences',()=>{
 const base=alignPages([a,b,c,d,x],[a,c,b,d,x]);
 const sets=Array.from({length:32},(_,m)=>[1,2,3,4,5].filter((_,i)=>m&(1<<i)));
 let count=0;
 for(const l of sets)for(const r of sets){
  if(l.length!==r.length)continue;
  const edits=l.map((n,i)=>[n,r[i]]);
  for(const unused of sets){
   const change=[...edits];
   for(const n of unused){
    if(!l.includes(n))change.push([n,null]);
    if(!r.includes(n))change.push([null,n]);
   }
   const rows=correctPages(base,change);
   for(const side of [0,1])assert.deepEqual(rows.map(row=>row.pages[side]).filter(Boolean),[1,2,3,4,5]);
   const manual=rows.filter(row=>row.basis==='manual');
   assert.equal(manual.length,change.length);
   for(const [x,y] of change)assert.ok(manual.some(({pages:[a,b]})=>a===x&&b===y));
   count++;
  }
 }
 assert.equal(count,8064);
});
await test('Both 500-page documents can be fully separated without losing a page',()=>{
 const base=alignPages(Array(500).fill(''),Array(500).fill(''));
 const rows=correctPages(base,base.flatMap(({pages:[l,r]})=>[[l,null],[null,r]]));
 assert.equal(rows.length,1000);
 assert.equal(rows.filter(r=>r.basis==='manual').length,1000);
 for(const s of [0,1])assert.deepEqual(rows.map(r=>r.pages[s]).filter(Boolean),base.map(r=>r.pages[s]));
});
await test('A prepared correction drives the scanner without a second text alignment pass',async()=>{
 const left=pdf([a,b,c,d]),right=pdf([a,b,b,d],700),seen=[[],[]],results=[];
 const rows=correctPages(automatic,[[null,2],[2,3],[3,null]]);
 const job=scanPDFs(left,right,r=>results.push(r),(_,s,n)=>seen[s].push(n),undefined,list=>assert.deepEqual(list,rows),rows);
 await job.done;
 assert.deepEqual(results.map(r=>r.kind),['size','right','size','left','size']);
 for(const [i,doc] of [left,right].entries()){
  assert.deepEqual(seen[i],[1,2,3,4]);
  assert.deepEqual(doc.opened,seen[i]);
  assert.deepEqual(doc.cleaned,doc.opened);
 }
 const md=pdfReport(results,[],[],{rows:[]},false);
 assert.ok(md.includes('4 | 4 | 0 | 0')&&md.includes('2 | 3 | Manual | Different page sizes'));
 assert.ok(md.includes('— | 2 | Manual | Adjusted only')&&md.includes('3 | — | Manual | Original only'));
 assert.ok(md.includes('Rows marked Manual')&&!md.includes('section'));
});
await test('Stopping an edited scan does not publish stale results',async()=>{
 const doc=pdf([a,b,c,d]),fail=()=>assert.fail('callback after stop');
 const job=scanPDFs(doc,doc,fail,fail,fail,fail,correctPages(automatic,[[2,3]]));
 job.stop();await job.done;
 assert.deepEqual(doc.opened,[]);
});
