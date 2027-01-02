// The main viewer owns the PDF document. Each side owns only its render task
// and its canvas. A pending getPage() cannot be cancelled, so check identity
// again before starting a render and before displaying its result.
export function pagePreview(host,label){
 let current=null;
 function clear(){
  const old=current;
  current=null;
  old?.task?.cancel();
  const shown=host.querySelector('canvas');
  if(shown)shown.width=shown.height=0;
  host.replaceChildren();
  delete host.dataset.state;
  host.removeAttribute('aria-busy');
 }
 async function show(doc,number){
  if(current&&current.doc===doc&&current.number===number)return;
  clear();
  const request=current={doc,number};
  if(number===null){
   host.dataset.state='absent';
   host.textContent='No page';
   return;
  }
  host.dataset.state='loading';
  host.setAttribute('aria-busy','true');
  host.textContent='Loading page '+number+'…';
  let page,canvas;
  try{
   page=await doc.getPage(number);
   if(current!==request)return;
   const {width,height}=page.getViewport({scale:1});
   const edge=Math.max(width,height),short=Math.min(width,height);
   if(!Number.isFinite(edge)||short<1||edge/short>10)throw Error('size');
   const viewport=page.getViewport({scale:512/edge});
   canvas=host.ownerDocument.createElement('canvas');
   canvas.width=Math.min(512,Math.ceil(viewport.width));
   canvas.height=Math.min(512,Math.ceil(viewport.height));
   canvas.setAttribute('role','img');
   canvas.setAttribute('aria-label',label+' preview, page '+number);
   request.task=page.render({canvasContext:canvas.getContext('2d',{alpha:false}),viewport,annotationMode:0});
   await request.task.promise;
   if(current!==request)return;
   host.replaceChildren(canvas);
   host.dataset.state='ready';
   canvas=null;
  }catch{
   if(current!==request)return;
   host.dataset.state='error';
   host.textContent='Preview unavailable for page '+number+'. You can still set the pair.';
  }finally{
   request.task=null;
   if(canvas)canvas.width=canvas.height=0;
   if(current===request)host.removeAttribute('aria-busy');
   page?.cleanup();
  }
 }
 return {show,clear};
}
