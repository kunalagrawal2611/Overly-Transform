import assert from 'node:assert/strict';
import {pagePreview} from '../docs/pagepreview.mjs';

async function test(name,run){await run();console.log('PASS '+name);}
function deferred(){
 let resolve,reject;
 const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});
 return {resolve,reject,promise};
}
function fixture(){
 const canvases=[];
 const host={
  dataset:{},ownerDocument:{createElement(tag){
   assert.equal(tag,'canvas');
   const canvas={setAttribute(k,v){this[k]=v;},getContext(){return {canvas:this};}};
   canvases.push(canvas);
   return canvas;
  }},
  setAttribute(k,v){this[k]=v;},removeAttribute(k){delete this[k];},
  replaceChildren(child){this.child=child;this.textContent='';},
  querySelector(){return this.child;}
 };
 const image=pagePreview(host,'Original');
 return {host,image,canvases};
}
function page(w=612,h=792,wait=Promise.resolve()){
 return {
  renders:0,cancels:0,cleans:0,
  getViewport({scale}){return {width:w*scale,height:h*scale};},
  render(options){
   assert.equal(options.annotationMode,0);
   this.renders++;
   return {promise:wait,cancel:()=>this.cancels++};
  },
  cleanup(){this.cleans++;}
 };
}
await test('portrait and landscape previews cap the long edge and release the previous bitmap',async()=>{
 const {image,host}=fixture();
 const a=page(),b=page(880,440);
 const doc={getPage:n=>n===1?a:b};
 await image.show(doc,1);
 const first=host.child;
 assert.equal(first.height,512);
 assert.equal(first['aria-label'],'Original preview, page 1');
 await image.show(doc,1);
 assert.equal(a.renders,1);
 await image.show(doc,2);
 assert.equal(first.width,0);
 assert.deepEqual([host.child.width,host.child.height],[512,256]);
 assert.equal(host['aria-busy'],undefined);
 assert.equal(b.cleans,1);
});
await test('absent side neither fetches a PDF page nor retains the last preview',async()=>{
 const {image,host}=fixture();
 let calls=0;
 const doc={getPage:()=>{calls++;return page();}};
 await image.show(doc,1);
 await image.show(doc,null);
 assert.equal(calls,1);
 assert.equal(host.textContent,'No page');
 assert.equal(host.child,undefined);
});
await test('a late lookup cannot render over a replacement PDF with the same page number',async()=>{
 const {image,host}=fixture(),lookup=deferred(),stale=page();
 const first=image.show({getPage:()=>lookup.promise},1);
 await image.show({getPage:()=>page(900,600)},1);
 const active=host.child;
 lookup.resolve(stale);await first;
 assert.equal(stale.renders,0);
 assert.equal(host.child,active);
 assert.equal(stale.cleans,1);
});
await test('a superseded render is cancelled even when the task resolves late',async()=>{
 const {image,host,canvases}=fixture(),wait=deferred(),stale=page(500,800,wait.promise);
 const doc={getPage:n=>n===1?stale:page()};
 const first=image.show(doc,1);await Promise.resolve();
 await image.show(doc,2);
 assert.equal(stale.cancels,1);
 wait.resolve();await first;
 assert.equal(canvases[0].width,0);
 assert.equal(host.child['aria-label'],'Original preview, page 2');
});
await test('closing mid-render discards a late failure and all canvas references',async()=>{
 const {image,host,canvases}=fixture(),wait=deferred(),active=page(500,800,wait.promise);
 const drawing=image.show({getPage:()=>active},1);await Promise.resolve();
 image.clear();wait.reject(Error('cancelled'));await drawing;
 assert.equal(active.cancels,1);assert.equal(active.cleans,1);
 assert.equal(host.child,undefined);assert.equal(host.textContent,'');
 assert.equal(host.dataset.state,undefined);assert.equal(canvases[0].height,0);
});
await test('bad page geometry and failed PDF reads stay local to one preview',async()=>{
 const {image,host,canvases}=fixture();
 for(const bad of [page(NaN),page(100,0),page(100,1500),null]){
  await image.show({getPage(){if(!bad)throw Error('private filename');return bad;}},3);
  assert.equal(host.dataset.state,'error');
  assert.match(host.textContent,/Preview unavailable for page 3/);
  assert.doesNotMatch(host.textContent,/private filename/);
 }
 assert.equal(canvases.length,0);
 await image.show({getPage:()=>page()},4);
 assert.equal(host.dataset.state,'ready');
});
