// Join nearby changed tiles in page coordinates. Coarsen pathological pages
// instead of dropping small differences or creating thousands of controls.
export function findRegions(area,page){
 if(!area.mask)return [];
 const {mask,width,height,cols,rows,tile}=area;
 for(let step=1;;step*=2){
  const w=Math.ceil(cols/step),h=Math.ceil(rows/step);
  const bins=new Uint8Array(w*h),stack=new Int32Array(w*h),boxes=[];
  for(let i=0;i<mask.length;i++)if(mask[i])bins[Math.floor(i/cols/step)*w+Math.floor((i%cols)/step)]=1;
  for(let i=0;i<bins.length&&boxes.length<=96;i++){
   if(!bins[i])continue;
   let left=w,top=h,right=0,bottom=0,size=1;
   bins[i]=0;stack[0]=i;
   while(size){
    const j=stack[--size],x=j%w,y=Math.floor(j/w);
    left=Math.min(left,x);right=Math.max(right,x+1);top=Math.min(top,y);bottom=Math.max(bottom,y+1);
    for(let yy=Math.max(0,y-1);yy<=Math.min(h-1,y+1);yy++){
     for(let xx=Math.max(0,x-2);xx<=Math.min(w-1,x+2);xx++){
      const k=yy*w+xx;
      if(bins[k]){bins[k]=0;stack[size++]=k;}
     }
    }
   }
   const unit=tile*step;
   boxes.push({page,x:left*unit/width,y:top*unit/height,
    w:(Math.min(width,right*unit)-left*unit)/width,h:(Math.min(height,bottom*unit)-top*unit)/height});
  }
  if(boxes.length<=96)return boxes.sort((a,b)=>a.y-b.y||a.x-b.x);
 }
}

// Six consecutive normalized words must occur exactly once in each file.
// Only positions and short excerpts of matches survive the scan.
const length=6;
function indexText(pages){
 const index=new Map();
 for(const words of pages){
  for(let i=0;i+length<=words.length;i++){
   if(words[i].block!==words[i+length-1].block)continue;
   const key=words.slice(i,i+length).map(t=>t.key).join(' ');
   if(key.length<24)continue;
   index.set(key,index.has(key)?null:{words,i});
  }
 }
 return index;
}
function bounds(words,start,end){
 let x=1,y=1,r=0,b=0;
 for(let k=start;k<end;k++){
  const p=words[k].box;
  x=Math.min(x,p.x);y=Math.min(y,p.y);r=Math.max(r,p.r);b=Math.max(b,p.b);
 }
 return {page:words[start].page,x,y,w:r-x,h:b-y};
}
export function movedText(left,right){
 const a=indexText(left),b=indexText(right),out=[];
 for(const [key,p] of a){
  const q=b.get(key);
  if(!p||!q||p.words[p.i].page===q.words[q.i].page)continue;
  const last=out.at(-1);
  if(last&&last.p.words===p.words&&last.q.words===q.words&&last.p.i+last.n>=p.i&&
    p.i-last.p.i===q.i-last.q.i&&p.words[p.i].block===last.p.words[last.p.i].block&&
    q.words[q.i].block===last.q.words[last.q.i].block&&p.i-last.p.i<48){
   last.n=p.i-last.p.i+length;
  }else if(!last||p.words!==last.p.words||p.i>=last.p.i+last.n){
   out.push({p,q,n:length});
  }
 }
 return out.map(({p,q,n})=>({
  pair:[bounds(p.words,p.i,p.i+n),bounds(q.words,q.i,q.i+n)],
  sample:p.words.slice(p.i,p.i+Math.min(n,10)).map(t=>t.word).join(' ').slice(0,80)
 }));
}
export function textWords(items,view,page,remaining){
 const words=[];
 let block=0,prev=null;
 if(view.rotation)return words;
 for(const t of items){
  if(!t.str?.trim())continue;
  if(t.str.length>8192)throw Error('Long text');
  const [a,b,c,d,x,y]=t.transform;
  const size=t.height;
  if(b||c||a<=0||d<=0||t.dir==='ttb'||!(size>0&&t.width>0)){block++;continue;}
  const [l,top,r,bot]=view.convertToViewportRectangle([x,y+size,x+t.width,y-size*.28]);
  const box={x:Math.max(0,l/view.width),y:Math.max(0,top/view.height),r:Math.min(1,r/view.width),b:Math.min(1,bot/view.height)};
  if(!(box.r>box.x&&box.b>box.y)){block++;continue;}
  if(prev&&(Math.abs(box.y-prev.y)>.045||box.y<prev.y-.015))block++;
  prev=box;
  for(const word of t.str.normalize('NFKC').match(/[\p{L}\p{N}\p{M}]+/gu)||[]){
   if(word.length>64){block++;continue;}
   if(words.length>=remaining)throw Error('Word budget');
   words.push({page,block,word,key:word.toLowerCase(),box});
  }
 }
 return words;
}
// Ignore hidden or unchanged locations. Unpaired and resized pages have no
// common pixel grid, so they can only provide text evidence.
export function touchesChange(result,box){
 if(!result||result.kind==='same'||result.kind==='failed')return false;
 if(!result.mask)return true;
 const {width,height,cols,rows,tile,mask}=result;
 const x0=Math.floor(box.x*width/tile),y0=Math.floor(box.y*height/tile);
 const x1=Math.min(cols,Math.ceil((box.x+box.w)*width/tile));
 const y1=Math.min(rows,Math.ceil((box.y+box.h)*height/tile));
 for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++)if(mask[y*cols+x])return true;
 return false;
}
export function textCollector(observer){
 let pages=[[],[]],total=0,limited=false;
 return {
  async collect(page,side,n){
   if(limited)return;
   try{
    const view=page.getViewport({scale:1});
    if(view.rotation){limited=true;pages=[[],[]];return;}
    const text=await page.getTextContent();
    const words=textWords(text.items,view,n,100000-total);
    total+=words.length;pages[side].push(words);observer?.(text.items,view,n,side);
   }catch{limited=true;pages=[[],[]];}
  },
  finish(results=[]){
   const slots=[[],[]];
   results.forEach((result,i)=>{for(const side of [0,1]){
    const n=result.pages?result.pages[side]:i+1;
    if(n)slots[side][n]=i;
   }});
   const matches=limited||results.length<2?[]:movedText(...pages).filter(m=>{
    const [a,b]=m.pair.map((box,side)=>slots[side][box.page]);
    return a!==b&&touchesChange(results[a],m.pair[0])&&touchesChange(results[b],m.pair[1]);
   });
   pages=[[],[]];
   return {matches:matches.slice(0,200),limited,truncated:matches.length>200};
  }
 };
}
