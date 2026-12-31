import {createHash} from "node:crypto";
import {pdfSample} from "../docs/pdfsample.mjs";
import assert from 'node:assert/strict';
import {comparePixels,rasterPlan,scanPDFs,diffLabel,diffSummary} from '../docs/pdfdiff.mjs';
const test=async(name,fn)=>{await fn();console.log('PASS '+name);};
const rect=(width,height)=>({width,height});
const buffer=(w,h)=>new Uint8ClampedArray(w*h*4);
await test('Physical page comparison ignores viewer size, preserves fractional edges and bounds work',()=>{
 const a=rect(612,792);
 assert.deepEqual(rasterPlan(a,a),{width:918,height:1188,scale:1.5});
 const odd=rect(101,203);
 assert.deepEqual(rasterPlan(odd,odd),{width:152,height:305,scale:1.5});
 for(const w of [500,4096,999999])for(const ratio of [1,2,8,10]){
  const p=rect(w,w/ratio),r=rasterPlan(p,p);
  assert(r.width*r.height<=2000000&&r.width<=4096&&r.height>0);
 }
});
await test('Rotated dimensions and paper size changes are distinct from pixel changes',()=>{
 const a=rect(612,792);
 assert.equal(rasterPlan(a,rect(792,612)),null);
 assert.equal(rasterPlan(a,rect(611,792)),null);
 for(const bad of [null,rect(NaN,10),rect(0,19),rect(9,1024)])assert.throws(()=>rasterPlan(a,bad));
});
await test('Same pixels and differences below 32 levels produce no overlay',()=>{
 const a=buffer(13,12),b=a.slice();b[0]=31;b[1]=31;b[2]=31;b[3]=255;
 const r=comparePixels(a,b,13,12);
 assert.equal(r.kind,'same');assert.equal(r.changed,0);assert.equal(r.mask,null);
});
await test('Threshold includes all RGB channels, counts a pixel once and maps partial tiles',()=>{
 const a=buffer(17,9),b=a.slice();
 for(const [x,y,c] of [[0,0,0],[7,7,1],[8,0,2],[16,8,2]])b[(y*17+x)*4+c]=32;
 b[1]=200;
 const r=comparePixels(a,b,17,9);
 assert.equal(r.changed,4);assert.equal(r.pixels,153);
 assert.deepEqual([...r.mask],[1,1,0,0,0,1]);
 assert.deepEqual(comparePixels(b,a,17,9),r);
 assert.equal(diffLabel(r),'2.61% of pixels changed');
});
await test('Sparse edits remain visible even when percentage rounds down to zero',()=>{
 const a=buffer(200,200),b=a.slice();b[b.length-2]=255;
 const r=comparePixels(a,b,200,200);
 assert.equal(r.mask.at(-1),1);assert.equal(diffLabel(r),'<0.01% of pixels changed');
});
await test('Invalid pixel buffers and oversized images are rejected',()=>{
 for(const pair of [[-1,1],[2,1],[.5,2],[100,100],[4000,4000]])assert.throws(()=>comparePixels(buffer(1,1),buffer(1,1),...pair));
});
await test('An unavailable pair stays unreadable and either side may have extra pages',async()=>{
 const pdf=numPages=>({numPages,getPage(){throw Error('fixture');}});
 for(const [a,b,extra] of [[1,2,'right'],[2,1,'left']]){
  const all=[];
  await scanPDFs(pdf(a),pdf(b),item=>all.push(item)).done;
  assert.deepEqual(all.map(x=>x.kind),['failed',extra]);
  assert.match(diffSummary(all),/1 unreadable/);
 }
});
await test('Cancelled scans cannot append stale results or request the other document',async()=>{
 let done,opened,reads=0;
 const started=new Promise(r=>{opened=r;});
 const left={numPages:1,getPage(){opened();return new Promise(r=>{done=r;});}};
 const job=scanPDFs(left,{numPages:1,getPage(){reads++;}},()=>{reads++;});
 await started;job.stop();done({cleanup(){}});await job.done;assert.equal(reads,0);
});
await test('IEEE caption and rule overlap changes classification exactly at 32 levels',()=>{
 for(const [line,caption,expected] of [[127,130,0],[127,161,1],[129,161,1],[130,161,0]]){
  const gray=n=>new Uint8ClampedArray([n,n,n,255]);
  for(const [a,b] of [[line,caption],[caption,line]]){
   assert.equal(comparePixels(gray(a),gray(b),1,1).changed,expected);
  }
 }
});
await test('Pin both public IEEE example PDFs before comparing rendering baselines',()=>{
 const digest=data=>createHash('sha256').update(Buffer.from(data,'base64')).digest('hex');
 assert.equal(digest(pdfSample.original),'11e252d7f9d3344e029c1de9e7df7d15a0fe4ad186b705dcbaaccda6747750d5');
 assert.equal(digest(pdfSample.span.data),'310a94a6c9a7634a25cdfd3d34fb0292216df741e458f21c5161f4cb3c385277');
});
