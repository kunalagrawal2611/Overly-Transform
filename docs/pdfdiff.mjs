import {planPages} from './alignment.mjs?v=2.15.0';
// Compare rendered content, independent of the viewer's zoom or scroll position.
// Page buffers are short-lived. Only one byte per 8 x 8 pixel tile is retained.
const tile=8,threshold=32,limit=2000000;
export function rasterPlan(a,b){
 for(const p of [a,b]){
  if(!p||![p.width,p.height].every(v=>Number.isFinite(v)&&v>=1&&v<=1000000)||
    Math.max(p.width/p.height,p.height/p.width)>10)throw Error('Invalid page geometry');
 }
 if(Math.abs(a.width-b.width)>.01||Math.abs(a.height-b.height)>.01)return null;
 const w=Math.max(a.width,b.width),h=Math.max(a.height,b.height);
 // Round outward to keep the bottom and right edges. Reserve one pixel per
 // dimension when downsampling so rounding cannot overrun the allocation cap.
 const scale=Math.min(1.5,Math.sqrt((limit-8193)/(w*h)),4095/w,4095/h);
 return {width:Math.ceil(w*scale),height:Math.ceil(h*scale),scale};
}
export function comparePixels(a,b,width,height){
 if(![width,height].every(v=>Number.isInteger(v)&&v>0&&v<=4096)||width*height>limit||
     a.length!==width*height*4||b.length!==a.length)throw Error('Invalid raster');
 const cols=Math.ceil(width/tile),rows=Math.ceil(height/tile),mask=new Uint8Array(cols*rows);
 let changed=0;
 for(let y=0,i=0;y<height;y++){
  const start=(y>>3)*cols;
  for(let x=0;x<width;x++,i+=4){
   if(Math.abs(a[i]-b[i])<threshold&&Math.abs(a[i+1]-b[i+1])<threshold&&Math.abs(a[i+2]-b[i+2])<threshold)continue;
   changed++;mask[start+(x>>3)]=1;
  }
 }
 return {kind:changed?'changed':'same',changed,pixels:width*height,width,height,cols,rows,tile,mask:changed?mask:null};
}
export function diffLabel(result){
 if(!result)return 'Waiting for scan';
 const {kind,changed,pixels}=result;
 if(kind==='changed'){
  const pct=100*changed/pixels;
  return (pct<.01?'<0.01':pct.toFixed(2))+'% of pixels changed';
 }
 return {same:'No changes detected',size:'Different page sizes',left:'Original only',right:'Adjusted only',failed:'Could not compare'}[kind];
}
export function diffSummary(items){
 const counts={changed:0,same:0,size:0,left:0,right:0,failed:0};
 for(const item of items)counts[item.kind]++;
 return [['changed','changed'],['same','unchanged'],['left','original only'],['right','adjusted only'],['size','size mismatch'],['failed','unreadable']]
  .filter(([k])=>counts[k]).map(([k,label])=>counts[k]+' '+label).join(' · ');
}
async function pixels(page,plan,job){
 const {width,height,scale}=plan;
 const canvas=document.createElement('canvas');
 canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
 try{
  job.task=page.render({canvasContext:ctx,viewport:page.getViewport({scale}),background:'white',annotationMode:0});
  await job.task.promise;
  if(job.cancelled)throw Error('Stopped');
  return ctx.getImageData(0,0,width,height).data;
 }finally{job.task=null;canvas.width=canvas.height=0;}
}
async function pair(left,right,n,job,collect,ink,pages){
 const [l,r]=pages;
 if(!l||!r){
  const side=l?0:1;
  if(collect){
   const page=await (side?right:left).getPage(pages[side]);
   try{if(!job.cancelled)await collect(page,side,pages[side]);}finally{page.cleanup();}
  }
  return {kind:side?'right':'left'};
 }
 let a,b;
 try{
  a=await left.getPage(l);
  if(job.cancelled)return;
  b=await right.getPage(r);
  if(job.cancelled)return;
  if(collect){
   await collect(a,0,l);
   if(job.cancelled)return;
   await collect(b,1,r);
   if(job.cancelled)return;
  }
  const plan=rasterPlan(a.getViewport({scale:1}),b.getViewport({scale:1}));
  if(!plan)return {kind:'size'};
  const before=await pixels(a,plan,job);
  if(job.cancelled)return;
  const after=await pixels(b,plan,job);
  if(!job.cancelled)ink?.(n,before,after,plan,pages);
  return comparePixels(before,after,plan.width,plan.height);
 }finally{
  // PDF.js defers cleanup if the same page is being drawn in the visible pane.
  a?.cleanup();b?.cleanup();
 }
}
export function scanPDFs(left,right,progress,collect,ink,onPlan,prepared){
 const job={cancelled:false,task:null,stop(){this.cancelled=true;this.task?.cancel();}};

 job.done=(async()=>{
  const rows=onPlan?await (prepared||planPages(left,right,job)):null;
  if(job.cancelled)return;
  if(rows)onPlan(rows);
  const total=rows?.length??Math.max(left.numPages,right.numPages);
  for(let n=1;n<=total;n++){
   await new Promise(resolve=>setTimeout(resolve,0));
   if(job.cancelled)return;
   let result;
   const row=rows?.[n-1];
   const pages=row?.pages||[n<=left.numPages?n:null,n<=right.numPages?n:null];
   try{result=await pair(left,right,n,job,collect,ink,pages);}catch{result={kind:'failed'};}
   if(job.cancelled)return;
   progress(row?{...result,...row}:result,n,total);
  }
 })();
 return job;
}
