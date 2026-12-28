// Independent of the diagnostic panel's 100-item display limit. Keep measurements
// and coordinates only. A warning count is not a count of clipped objects.
export function layoutCollector(){
 const groups=new Map();
 let overflow=0,spacing=0,omitted=0,max=null;
 return {
  record(message,file,context,line){
   const loose=message.startsWith('Underfull'),float=message.includes('Float too large');
   const axis=float?'float':message.includes('\\vbox')?'vertical':'horizontal';
   const value=loose?null:message.match(/(?:\(|\bby\s+)(\d{1,7}(?:\.\d{1,8})?|\.\d{1,8})\s*pt\b/i);
   const amount=value?Number(value[1]):null;
   if(loose)spacing++;else overflow++;
   if(amount!==null)max=Math.max(max??0,amount);
   const output=/while \\output is active|has occurred while \\output/i.test(message);
   const range=message.match(/\bat lines?\s+(\d+)\s*--\s*(\d+)/i);
   const first=Number.isSafeInteger(line)&&line>0?line:null;
   const last=range?Number(range[2]):first;
   const conflict=!!range&&(Number(range[1])!==first||!Number.isSafeInteger(last)||last<first);
   const path=output?'':file||context||'';
   const paragraph=/\bin paragraph\b/i.test(message);
   const key=JSON.stringify([loose,axis,path,!!file,first,last,output,conflict,paragraph]);
   let item=groups.get(key);
   if(!item){
    if(groups.size>=2000){omitted++;return;}
    item={loose,axis,path,explicit:!!file,first,last,output,conflict,paragraph,count:0,amount:null};
    groups.set(key,item);
   }
   item.count++;
   if(amount!==null)item.amount=Math.max(item.amount??0,amount);
  },
  finish(){return {overflow,spacing,omitted,max,groups:[...groups.values()]};}
 };
}

const advice={
 Equation:'Check the widest term and equation number. Look for a layout repair above or break the display manually at a natural operator.',
 Table:'Check the column headings and longest cells. Try wrapping text columns or using a permitted two-column span. Keep all values legible.',
 Figure:'Check the combined panel widths, gaps and caption against the available line width. Preserve the aspect ratio.',
 Paragraph:'Check long URLs, inline math and unbreakable words. Allow a suitable line break without changing the text.',
 Float:'Check the object and caption together against the usable page height. Consider splitting the float at a natural boundary.',
 Page:'Inspect page breaks and tall blocks in the PDF. Check float placement before adjusting spacing.',
 Unresolved:'Check the full log and rendered page before choosing an edit. No single source object was identified.'
};
const titles={horizontal:'Horizontal overflow',vertical:'Vertical overflow',float:'Oversized float'};
export function points(n){
 if(n===null)return 'Size unknown';
 return n>0&&n<0.01?'<0.01 pt':Number(n.toFixed(2))+' pt';
}
function resolve(g,scan,blocked,budget){
 const unresolved={kind:g.axis==='float'?'Float':g.axis==='vertical'?'Page':'Unresolved',file:'',basis:'Source unavailable'};
 if(blocked)return {...unresolved,basis:'Log mismatch'};
 if(g.output)return {...unresolved,basis:'Output routine'};
 if(g.conflict||!g.first||!g.path||g.last>(scan.lengths.get(g.path)??0))
  return {...unresolved,basis:g.conflict?'Inconsistent range':g.path&&g.first?'Outside scanned source':'Source unavailable'};
 const loc={file:g.path,basis:g.explicit?'Explicit file':'Inferred from log'};
 const ranges=scan.ranges.get(g.path)||[];
 if(g.last-g.first>200||(budget.left-=ranges.length)<0)return {...unresolved,...loc};
 const hits=new Set();
 for(const r of ranges)if(r.start<=g.last&&r.end>=g.first)hits.add(r.type);
 // A figure can contain a table or a full display. Keep mixed evidence open.
 let kind=hits.size===1?[...hits][0]:unresolved.kind;
 if(!hits.size&&g.paragraph&&g.axis==='horizontal')kind='Paragraph';
 if(g.axis==='float'&&kind!=='Figure'&&kind!=='Table')kind='Float';
 return {...loc,kind};
}
export function analyzeLayout(log,scan,report){
 const {overflow,spacing,max,omitted,groups}=log.layout;
 const blocked=log.multipleRuns||log.pdfSummaries>1||
  !!(log.root&&log.root!==report.main&&log.root+'.tex'!==report.main);
 const budget={left:2000000};
 const rows=groups.map(g=>{
  const {kind,file,basis}=resolve(g,scan,blocked,budget);
  const title=g.loose?(g.axis==='vertical'?'Loose vertical spacing':'Loose horizontal spacing'):titles[g.axis];
  const hint=g.loose?'Inspect loose spacing in the PDF. A low-density line or page can be intentional.':
   g.axis==='float'?advice.Float:g.axis==='vertical'?advice.Page:advice[kind];
  const line=file?g.first:null,end=file?g.last:null;
  const index=file?report.files.indexOf(file):-1;
  const ref=file===report.main?'Main file':index>=0?'File '+(index+1):'';
  const range=line?(end===line?'line '+line:'lines '+line+'–'+end):'';
  return {kind,title,file,ref,range,line,end,basis,hint,paragraph:g.paragraph,axis:g.axis,loose:g.loose,count:g.count,amount:g.amount};
 });
 rows.sort((a,b)=>Number(a.loose)-Number(b.loose)||(b.amount??-1)-(a.amount??-1)||b.count-a.count);
 const caution=blocked?'The log names a different main file or contains multiple runs. Import one log from this ZIP. Source matching is paused.':
  'Locations are estimates for the original converted ZIP. Confirm the revision and inspect the PDF. No layout changes were made.';
 return {rows,overflow,spacing,max,omitted,blocked,caution};
}
export function layoutSummary(r){
 return r.overflow+' overflow notice'+(r.overflow===1?'':'s')+(r.max===null?'':' · largest '+points(r.max))+
  ' · '+r.spacing+' spacing notice'+(r.spacing===1?'':'s');
}
export function layoutMarkdown(r){
 const lines=['# Layout review','',layoutSummary(r),'',r.caution,
  'File numbers follow the Included project files list. Each group shows its largest measured excess. Repeated notices can refer to the same object.',''];
 if(r.omitted)lines.push(r.omitted+' additional notices omitted. Review the full log.','');
 for(const [i,x] of r.rows.entries()){
  lines.push('## '+(i+1)+'. '+x.kind+' · '+x.title,'',
   [x.ref,x.range,x.basis,x.loose?'':points(x.amount),x.count+' notice'+(x.count===1?'':'s')].filter(Boolean).join(' · '),'',x.hint,'');
 }
 return lines.join('\n');
}
