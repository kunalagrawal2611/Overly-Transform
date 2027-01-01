// All matching is local. Discard the phrase indexes before rasterizing pages.
// A repeated phrase, running header or bare page number is weak evidence.
function phrases(text){
 const words=text.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)||[];
 const keys=new Set();
 let prior=[];
 for(const word of words){
  if(!/\p{L}/u.test(word)||word.length>64){prior=[];continue;}
  prior.push(word);
  if(prior.length===3){
   const key=prior.join(' ');
   if(key.length>=10)keys.add(key);
   prior.shift();
   if(keys.size>=384)break;
  }
 }
 return keys;
}
function indexPages(pages){
 const index=new Map(),sizes=[];
 for(const [i,text] of pages.entries()){
  const keys=phrases(text);
  sizes.push(keys.size);
  for(const key of keys)index.set(key,index.has(key)?-1:i);
 }
 return {index,sizes};
}
function rank(list,i,j,score){
 const r=list[i];
 if(score>r.best){r.next=r.best;r.best=score;r.other=j;}
 else r.next=Math.max(r.next,score);
}
function confident(r){return r.best>=.5&&r.best-r.next>=.15;}

// Both pages must prefer each other, with a clear margin over the runner-up.
// Crossing matches suggest reordering. Keep sequential pairing in that case.
export function alignPages(left,right){
 const a=indexPages(left),b=indexPages(right);
 const counts=left.map(()=>new Uint16Array(right.length));
 for(const [key,i] of a.index){
  const j=b.index.get(key);
  if(i>=0&&j>=0)counts[i][j]++;
 }
 const ranks=pages=>pages.map(()=>({best:0,next:0,other:-1}));
 const l=ranks(left),r=ranks(right);
 for(let i=0;i<left.length;i++)for(let j=0;j<right.length;j++){
  const count=counts[i][j];
  if(count<3)continue;
  const score=2*count/(a.sizes[i]+b.sizes[j]);
  rank(l,i,j,score);rank(r,j,i,score);
 }
 const anchors=[];
 for(const [i,c] of l.entries()){
  if(!confident(c)||!confident(r[c.other])||r[c.other].other!==i)continue;
  if(anchors.length&&c.other<=anchors.at(-1)[1]){anchors.length=0;break;}
  anchors.push([i,c.other]);
 }
 const rows=[];
 let i=0,j=0;
 for(const [x,y] of [...anchors,[left.length,right.length]]){
  while(i<x||j<y){
   const pages=[i<x?++i:null,j<y?++j:null];
   rows.push({pages,basis:pages.includes(null)?'gap':'order'});
  }
  if(i<left.length)rows.push({pages:[++i,++j],basis:'text'});
 }
 return rows;
}

export async function planPages(left,right,job){
 const texts=[[],[]];
 let budget=4000000;
 for(const [side,doc] of [left,right].entries()){
  for(let n=1;n<=doc.numPages;n++){
   if(job.cancelled)return;
   let page,text='';
   try{
    if(budget>0){
     page=await doc.getPage(n);
     if(job.cancelled)return;
     const {items}=await page.getTextContent();
     if(items.length<=20000){
      for(const t of items){
       if(!t.str)continue;
       if(text.length+t.str.length>16000)break;
       text+=t.str+' ';
      }
     }
     budget-=text.length;
    }
   }catch{ text=''; }finally{ page?.cleanup(); }
   texts[side].push(text);
   if(n%8===0)await new Promise(resolve=>setTimeout(resolve,0));
  }
 }
 if(job.cancelled)return;
 // If the budget ran out, unseen duplicates could invalidate a match.
 return budget<=0?alignPages(texts[0].fill(''),texts[1].fill('')):alignPages(...texts);
}

export function pairLabel(row){
 return {text:'Text match',order:'By order',gap:'Unpaired',manual:'Manual'}[row.basis];
}

// Rebuild from the untouched automatic scan so removing a correction restores
// any previously displaced text matches. Null on one side reserves a solo page.
export function correctPages(base,changes){
 if(!changes.length)return base;
 const totals=[0,1].map(s=>base.filter(row=>row.pages[s]).length);
 const used=[new Set(),new Set()],alone=[new Set(),new Set()];
 const anchors=[];
 function crosses([l,r],[x,y]){return (l-x)*(r-y)<0;}
 for(const pair of changes){
  if(!Array.isArray(pair)||pair.length!==2||pair.every(n=>n===null))
   throw Error('Choose at least one page.');
  for(const [side,n] of pair.entries()){
   if(n===null)continue;
   if(!Number.isInteger(n)||n<1||n>totals[side])throw Error('Choose a page within this PDF.');
   if(used[side].has(n))throw Error((side?'Adjusted':'Original')+' page '+n+' already has a correction. Remove that correction first.');
   used[side].add(n);
   if(pair[1-side]===null)alone[side].add(n);
  }
  if(pair.includes(null))continue;
  if(anchors.some(row=>crosses(row.pages,pair)))throw Error('This pair reverses the page order. Remove the conflicting correction first.');
  anchors.push({pages:[...pair],basis:'manual'});
 }
 const fixed=anchors.slice();
 for(const row of base){
  if(row.basis!=='text'||row.pages.some((n,s)=>used[s].has(n)))continue;
  if(!fixed.some(m=>crosses(m.pages,row.pages)))anchors.push(row);
 }
 anchors.sort((a,b)=>a.pages[0]-b.pages[0]);
 const rows=[];
 let i=1,j=1;
 for(const anchor of [...anchors,{pages:totals.map(n=>n+1)}]){
  const [x,y]=anchor.pages;
  while(i<x||j<y){
   if(i<x&&alone[0].has(i))rows.push({pages:[i++,null],basis:'manual'});
   else if(j<y&&alone[1].has(j))rows.push({pages:[null,j++],basis:'manual'});
   else{
    const pages=[i<x?i++:null,j<y?j++:null];
    rows.push({pages,basis:pages.includes(null)?'gap':'order'});
   }
  }
  if(anchor.basis){rows.push(anchor);i++;j++;}
 }
 return rows;
}
