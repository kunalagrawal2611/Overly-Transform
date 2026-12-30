// SyncTeX v1 subset. The estimated area is the typeset source line, never
// a claim that a particular glyph caused a warning. Only default PDF units.
export function pageFor(n,total){return Number.isInteger(n)&&n>0&&n<=total?n:null;}
export function linkedOffset(value,range,target){
 return range>0?Math.min(1,Math.max(0,value/range))*Math.max(0,target):0;
}
export function checkPair(pages,expected){
 if(!pages.every(n=>n>0))return false;
 return !expected||pages.every((n,i)=>expected[i]===n);
}
export function warningList(rows){
 return rows.filter(r=>['overflow','spacing'].includes(r.category)).map(r=>({
  label:r.label,category:r.category,status:r.status,places:[r.before,r.after],amounts:[r.oldAmount,r.newAmount]
 }));
}
export async function readMap(file){
 if(!file||!file.size||file.size>8388608)throw Error('Choose a SyncTeX file up to 8 MiB.');
 const head=new Uint8Array(await file.slice(0,2).arrayBuffer());
 let stream=file.stream();
 if(head[0]===31&&head[1]===139)stream=stream.pipeThrough(new DecompressionStream('gzip'));
 const reader=stream.getReader(),decoder=new TextDecoder();
 let n=0,text='';
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   if((n+=value.length)>16777216)throw Error('Expanded map exceeds 16 MiB.');
   text+=decoder.decode(value,{stream:true});
  }
  return text+decoder.decode();
 }finally{reader.cancel().catch(()=>{});}
}
export function locateLines(text,index,issues,side,numPages){
 if(!index||!text.startsWith('SyncTeX Version:1')||text.length>16777216)throw Error('Unsupported map.');
 let breaks=0;
 for(let j=0;j<text.length;j++)if((text[j]==='\n'||text[j]==='\r')&&++breaks>800000)throw Error('Map too long.');
 const lines=text.match(/[^\r\n]+/g)||[];
 if(lines.length>400000||!['Output:pdf','Magnification:1000','Unit:1','X Offset:0','Y Offset:0','Postamble:'].every(s=>lines.includes(s)))throw Error('Unsupported SyncTeX format.');
 const names=new Map(),inputs=new Map();
 for(const l of lines){
  const m=/^Input:(\d+):(.+)$/.exec(l);
  if(!m)continue;
  if(inputs.has(m[1])||inputs.size>=4096||m[2].length>1024)throw Error('Unsupported source index.');
  inputs.set(m[1],m[2].replaceAll('\\','/').replace(/(^|\/)\.\//g,'$1'));
 }
 const main=inputs.get('1');
 if(!(main===index.main||main?.endsWith('/'+index.main)))throw Error('Main file mismatch.');
 const root=main.slice(0,-index.main.length);
 for(const [key,name] of inputs){
  if(!name.startsWith(root)||name.includes('../'))continue;
  const rel=name.slice(root.length);
  names.set(rel,names.has(rel)?null:key);
 }
 const targets=new Map(),boxes=issues.map(()=>[]);
 let budget=20000;
 issues.forEach((issue,k)=>{
  const m=/^(Main file|File (\d+)) · lines? (\d+)(?:–(\d+))?$/.exec(issue.places[side]);
  if(!m)return;
  const file=names.get(m[2]?index.files[+m[2]-1]:index.main);
  if(!file)return;
  const last=+(m[4]||m[3]);
  if(last-m[3]>100)return;
  for(let i=+m[3];i<=last;i++){
   if(--budget<0)throw Error('Too many source lines.');
   const key=file+','+i;
   if(!targets.has(key))targets.set(key,[]);
   targets.get(key).push(k);
  }
 });
 let pg=0,pages=0,visits=0;
 const unit=72/72.27/65536;
 for(const l of lines){
  if(l.startsWith('{')){
   pg=+l.slice(1);
   if(pg!==++pages)throw Error('Unsupported page sequence.');
  }else if(l.startsWith('}'))pg=0;
  else if(pg&&l.startsWith('(')){
   const m=/^\((\d+,\d+)(?:,\d+)?:(-?\d+),(-?\d+):(-?\d+),(\d+),(\d+)$/.exec(l);
   if(!m||!targets.has(m[1]))continue;
   const [x,y,w,h,d]=m.slice(2).map(s=>+s*unit);
   if(![x,y,w,h,d].every(v=>Number.isFinite(v)&&Math.abs(v)<=20000)||w<4||h+d<1||h+d>90)continue;
   for(const k of targets.get(m[1])){
    if(++visits>50000)throw Error('Map too complex.');
    if(boxes[k].length<101)boxes[k].push({pg,x,y:y-h,w,h:h+d});
   }
  }
 }
 if(pg||numPages!==pages)throw Error('Page count mismatch.');
 return boxes.map(group=>{
  if(!group.length||group.length>100||group.some(b=>b.pg!==group[0].pg))return null;
  const x=Math.min(...group.map(b=>b.x)),y=Math.min(...group.map(b=>b.y));
  const w=Math.max(...group.map(b=>b.x+b.w))-x,h=Math.max(...group.map(b=>b.y+b.h))-y;
  return h<=110?{pg:group[0].pg,x,y,w,h}:null;
 });
}
