import assert from 'node:assert/strict';
import {findRegions,movedText,textWords,textCollector,touchesChange} from '../docs/regions.mjs';
const test=async (label,fn)=>{await fn();console.log('PASS '+label);};
function raster(width,height,indexes){
 const cols=Math.ceil(width/8),rows=Math.ceil(height/8),mask=new Uint8Array(cols*rows);
 for(const i of indexes)mask[i]=1;
 return {width,height,tile:8,cols,rows,mask};
}
await test('Changed regions follow visual row order and preserve the source mask',()=>{
 const a=raster(80,48,[3,4,23,52,58]);
 const saved=a.mask.slice(),r=findRegions(a,4);
 assert.deepEqual(r.map(b=>[b.page,b.x]),[[4,.3],[4,.3],[4,.2],[4,.8]]);
 assert.equal(r[0].w,.2);assert.deepEqual(a.mask,saved);
 assert.deepEqual(findRegions({mask:null},2),[]);
});
await test('Bridge nearby type and clip partial tiles at the bottom right',()=>{
 const r=findRegions(raster(33,17,[0,2,6,14]),1);
 assert.equal(r.length,2);
 assert.equal(r[1].w,1/33);assert.equal(r[1].h,1/17);
 assert.equal(r[1].x+r[1].w,1);assert.equal(r[1].y+r[1].h,1);
});
await test('Noisy pages have bounded navigation without losing changed tiles',()=>{
 const pix=[];
 for(let y=0;y<96;y+=3)for(let x=0;x<96;x+=4)pix.push(y*96+x);
 const a=raster(768,768,pix),r=findRegions(a,7);
 assert(r.length<=96);
 for(const i of pix){
  const x=(i%96+.5)/96,y=(Math.floor(i/96)+.5)/96;
  assert(r.some(b=>x>=b.x&&y>=b.y&&x<=b.x+b.w&&y<=b.y+b.h));
 }
});
const view={rotation:0,width:600,height:800,convertToViewportRectangle:([x,t,r,b])=>[x,800-t,r,800-b]};
const item=(str,x=40,y=630)=>({str,transform:[10,0,0,10,x,y],width:120,height:10});
const phrase='Station measurement summary for northern and southern districts';
const words=(s,n=1)=>textWords([item(s)],view,n,100);
await test('Merge overlapping six-word matches after case, punctuation and line wrap changes',()=>{
 const a=words(phrase),b=textWords([item('STATION Measurement, Summary for'),item('northern and southern districts.',40,618)],view,3,100);
 const hits=movedText([a],[b]);
 assert.equal(hits.length,1);assert.deepEqual(hits[0].pair.map(b=>b.page),[1,3]);
 assert(hits[0].pair[1].h>hits[0].pair[0].h);
 assert.equal(hits[0].sample,phrase);
 assert.equal(movedText([b],[a])[0].pair[0].page,3);
});
await test('Repeated, unchanged, short and unrelated text cannot create a move',()=>{
 const a=words(phrase),b=words(phrase,2);
 for(const [x,y] of [[[a],[a]],[[a,b],[b]],[[a],[a,b]],[[a],[words('Separate statement with completely different wording',2)]],
 [[words('a b c d e f')],[words('a b c d e f',2)]]])assert.deepEqual(movedText(x,y),[]);
});
await test('Do not stitch across distant blocks or opposing page margins',()=>{
 const grouped=textWords([item('Station measurement summary'),item('for northern and southern districts',100,120)],view,2,100);
 assert.deepEqual(movedText([words(phrase)],[grouped]),[]);
 const cropped=textWords([item(phrase,-5,797)],view,3,100);
 assert.equal(cropped[0].box.x,0);assert.equal(cropped[0].box.y,0);
 assert.deepEqual(textWords([item(phrase)],{...view,rotation:90},3,100),[]);
});
await test('Bounded text collection fails closed for unreadable, rotated and oversized input',async()=>{
 for(const page of [{getViewport:()=>view,getTextContent:async()=>{throw Error('no text');}},
  {getViewport:()=>({...view,rotation:90})},
  {getViewport:()=>view,getTextContent:async()=>({items:[item('x'.repeat(8193))]})}]){
  const c=textCollector();await c.collect(page,0,1);
  assert.deepEqual(c.finish(),{matches:[],limited:true,truncated:false});
 }
 assert.throws(()=>textWords([item(phrase)],view,1,2));
});

await test('Text hints require a visible change at both paired locations when masks exist',()=>{
 const box={x:.25,y:.25,w:.2,h:.2};
 assert(touchesChange(raster(80,80,[33]),box));
 assert(!touchesChange(raster(80,80,[90]),box));
 assert(!touchesChange({kind:'same'},box));
 assert(!touchesChange({kind:'failed'},box));
 assert(touchesChange({kind:'right'},box));
});
