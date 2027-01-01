import {pageNumber} from './readiness.mjs?v=2.15.0';
import {requireExportId,hasExportTag} from './exportid.mjs?v=2.15.0';
// Only numeric coordinates, counts and fixed labels may leave this module.
// The revision is supplied by the user. No TeX is executed or inferred from a log.
import {analyzeLog} from './diagnostics.mjs?v=2.15.0';
import {points} from './layout.mjs?v=2.15.0';

function readBuild(value,report,side){
 const other=new Map(),spacing=new Map();
 const log=analyzeLog(value,(code,message,path,line,hint)=>{
  const key=JSON.stringify([code,message,path,line]);
  if(!other.has(key)){
   if(other.size>=2000)throw Error('Too many distinct warnings to compare safely.');
   other.set(key,{code,message,path,line,hint,count:0});
  }
  const item=other.get(key);
  if(item.hint!==hint)item.hint='';
  item.count++;
 },badness=>spacing.set(badness,(spacing.get(badness)||0)+1));
 const raw=value.replace(/\r\n?/g,'\n');
 if(log.errors)throw Error(side+' build has '+log.errors+' compiler error'+(log.errors===1?'':'s')+'. Resolve errors before comparing layout.');
 const header=raw.match(/^This is (pdfTeX|XeTeX|Lua(?:HB)?TeX)\b/m);
 const classes=[...raw.matchAll(/^Document Class:[ \t]*(\S+)[^\n]*/gm)];
 if(!header||!log.root||log.multipleRuns||log.pdfSummaries!==1||!log.pages||classes.length!==1||
    header.index>classes[0].index||classes[0].index>raw.search(/^Output written on /m)||/^This is (?:BibTeX|Biber)\b/im.test(raw))
  throw Error('Use one complete '+side.toLowerCase()+' compiler log with a class, main file and PDF page count.');
 if(log.root!==report.main&&log.root+'.tex'!==report.main)throw Error(side+' log names a different main file.');
 if(classes[0][1]!==report.target.className)throw Error(side+' log names a different document class.');
 if(log.layout.omitted)throw Error('Too many layout groups. Review the full logs manually.');
 const sources=new Set();
 for(const m of raw.matchAll(/\((?:"([^"\n()]{1,600}\.tex)"|([^\s()"]{1,600}\.tex)(?=\s|[()]|$))/gi))
  sources.add((m[1]||m[2]).replace(/^\.\//,''));
 const features=[header[1],classes[0][0].trim(),[...sources].sort(),/^\*\* Conference Paper \*\*/m.test(raw),
  /\(\.\/iclr2027_conference\.sty\b/.test(raw),[...new Set([...raw.matchAll(/<use ([^>\n]{1,500})>/g)].map(m=>m[1]))].sort()];
 const totals={pages:log.pages,overflow:log.layout.overflow,spacing:log.layout.spacing,
  other:[...other.values()].reduce((n,x)=>n+x.count,0),max:log.layout.max};
 return {totals,groups:log.layout.groups,other,spacing,signature:JSON.stringify(features),sizing:/^\\OTlayoutbox=\\box\d+/m.test(raw)};
}

// Every replacement is measured in original line coordinates. Treat a rewritten
// block as a single anchor, since TeX often reports the last line of a display.
function lineMap(report,scan,plan,ids,spans){
 const edits=plan.changes.filter(c=>ids.includes(c.id)).sort((a,b)=>a.start-b.start);
 if(!edits.length||edits.length!==ids.length||spans.some(id=>!edits.some(c=>c.id===id&&c.span)))
  throw Error('Export a layout copy before comparing logs.');
 const sizing=edits.some(c=>c.kind!=='Equation');
 const setup=sizing?plan.setup.split('\n').length:0;
 const lengths=new Map(scan.lengths),byFile=new Map();
 let rangeBudget=2000000;
 if(setup)lengths.set(report.main,lengths.get(report.main)+setup);
 for(const c of edits){
  const blocks=byFile.get(c.file)||[];
  const offset=(blocks.at(-1)?.offset??(c.file===report.main?setup:0));
  const start=c.start+offset,end=start+c.after.split('\n').length-1;
  blocks.push({c,start,end,offset:end-c.end});
  lengths.set(c.file,lengths.get(c.file)+end-c.end-offset);
  byFile.set(c.file,blocks);
 }
 function locate(path,first,last,after){
  const size=(after?lengths:scan.lengths).get(path);
  if(!size||!first||first>last||last>size||!Number.isSafeInteger(last))return null;
  let shift=0;
  if(path===report.main&&setup&&first>=plan.at){
   if(after&&first<plan.at+setup)return null;
   shift=setup;
  }
  for(const {c,start,end,offset} of byFile.get(path)||[]){
   const lo=after?start:c.start,hi=after?end:c.end;
   if(last<lo)break;
   if(first<=hi){
    if(first<lo||last>hi+2)return null;
    return {key:c.id,kind:c.kind};
   }
   shift=offset;
  }
  const key=[first-(after?shift:0),last-(after?shift:0)];
  const ranges=scan.ranges?.get(path)||[];
  // Labels are descriptive only. An unchanged line match must never depend on
  // a guessed environment or on whether the optional scan budget ran out.
  const kinds=new Set();
  if((rangeBudget-=ranges.length)>=0){
   for(const r of ranges)if(r.start<=key[1]&&r.end>=key[0])kinds.add(r.type);
  }
  return {key,kind:kinds.size===1?[...kinds][0]:null};
 }
 return {locate,sizing};
}

const warningNames={'undefined-label':'Undefined reference','undefined-citation':'Undefined citation',
 'missing-glyph':'Missing character','duplicate-label':'Duplicate label','bibliography':'Bibliography warning'};
function classify(build,mapping,report,after){
 const items=new Map();
 function record(path,first,last,count,category,type,identity,amount,unplaced=false){
  const location=unplaced?null:mapping.locate(path,first,last,after);
  const index=report.files.indexOf(path);
  const ref=path===report.main?'Main file':index>=0?'File '+(index+1):'';
  const place=location&&ref?ref+' · '+(first===last?'line '+first:'lines '+first+'–'+last):'Unlocated';
  const global=category==='other'&&!path&&!first;
  const key=JSON.stringify([category,identity,path,location?.key]);
  const label=location?.kind&&category!=='other'?location.kind+' · '+type:type;
  const item=items.get(key)||{category,label,place,amount:null,count:0,uncertain:!global&&(!location||!ref)};
  item.count+=count;
  if(amount!==null)item.amount=Math.max(item.amount??0,amount);
  if(item.place!==place)item.place='Multiple lines';
  items.set(key,item);
 }
 for(const g of build.groups){
  const type=g.axis==='float'?'Oversized float':(g.axis==='vertical'?'Vertical':'Horizontal')+(g.loose?' spacing':' overflow');
  record(g.path,g.first,g.last,g.count,g.loose?'spacing':'overflow',type,g.axis,g.amount,g.conflict||g.output);
 }
 for(const w of build.other.values()){
  const message=w.message.replace(/\b(on input line|at line)\s+\d+/gi,'$1 #');
  record(w.path,w.line,w.line,w.count,'other',warningNames[w.code]||'Compiler warning',[w.code,message],null);
 }
 return items;
}
// Compare only two narrowly defined kinds of unlocated notices. Never use
// equal totals alone. The map keys are transient and never leave this module.
function reviewEvidence(a,b,mapping,report,counts){
 if(!counts.manualBefore||counts.manualBefore!==counts.manualAfter)return null;
 function profile(build,after){
  const entries=new Map();
  let spacing=0,packages=0;
  for(const [badness,n] of build.spacing){
   entries.set(badness,n);
   spacing+=n;
  }
  for(const w of build.other.values()){
   if(w.code!=='warning'||w.path||!w.line||!w.hint||!report.files.includes(w.hint))continue;
   // A file inferred from TeX nesting is weaker evidence than file:line.
   // Require the same package, message, file and unchanged source line.
   const suffix=' on input line '+w.line+'.';
   if(!/^Package [\w.-]+ Warning: /.test(w.message)||!w.message.endsWith(suffix))continue;
   const loc=mapping.locate(w.hint,w.line,w.line,after);
   if(!Array.isArray(loc?.key))continue;
   const key=JSON.stringify([w.message.slice(0,-suffix.length),w.hint,loc.key]);
   entries.set(key,(entries.get(key)||0)+w.count);
   packages+=w.count;
  }
  return {entries,spacing,packages};
 }
 const left=profile(a,false),right=profile(b,true);
 if(left.spacing+left.packages!==counts.manualBefore||
    right.spacing+right.packages!==counts.manualAfter||
    left.entries.size!==right.entries.size)return null;
 for(const [key,n] of left.entries)if(right.entries.get(key)!==n)return null;
 return {spacing:left.spacing,packages:left.packages};
}
export function compareLayoutLogs(...args){
 return compareLayoutEvidence(...args).result;
}
export function compareLayoutEvidence(before,after,report,scan,plan,ids,spans,expectedId){
 requireExportId(after,expectedId);
 if(hasExportTag(before))throw Error('The original log already has a layout ID. Compile the original ZIP first.');
 const mapping=lineMap(report,scan,plan,ids,spans);
 const a=readBuild(before,report,'Original'),b=readBuild(after,report,'Adjusted');
 if(a.signature!==b.signature)throw Error('The compiler, template or input files differ. Use the same project and compiler.');
 if(a.sizing||b.sizing!==mapping.sizing)throw Error('The log does not match the selected resizing setup. Recompile the last download.');
 const left=classify(a,mapping,report,false),right=classify(b,mapping,report,true);
 const rows=[],counts={resolved:0,remaining:0,new:0,manualBefore:0,manualAfter:0};
 // Unlocated notices could belong to an unmatched group on the other side.
 // Withhold confident labels for that category rather than guess by width.
 const uncertain=map=>new Set([...map.values()].filter(x=>x.uncertain).map(x=>x.category));
 const ua=uncertain(left),ub=uncertain(right);
 for(const key of new Set([...left.keys(),...right.keys()])){
  const x=left.get(key),y=right.get(key),item=x||y;
  const keep=item.uncertain?0:Math.min(x?.count||0,y?.count||0);
  function add(status,n,old,now){
   if(!n)return;
   counts[status]+=n;
   rows.push({status,count:n,category:item.category,label:item.label,
    before:old?.place||'',after:now?.place||'',oldAmount:old?.amount??null,newAmount:now?.amount??null});
  }
  add('remaining',keep,x,y);
  add(item.uncertain||ub.has(item.category)?'manualBefore':'resolved',(x?.count||0)-keep,x,null);
  add(item.uncertain||ua.has(item.category)?'manualAfter':'new',(y?.count||0)-keep,null,y);
 }
 const worsened=rows.filter(x=>x.status==='remaining'&&x.oldAmount!==null&&x.newAmount>x.oldAmount).length;
 const order=['new','manualAfter','manualBefore','remaining','resolved'];
 rows.sort((a,b)=>order.indexOf(a.status)-order.indexOf(b.status));
 const result={idMatched:true,before:a.totals,after:b.totals,worsened,pageDelta:b.totals.pages-a.totals.pages,counts,rows,edits:ids.length,spanning:spans.length};
 return {result,evidence:reviewEvidence(a,b,mapping,report,counts)};
}
export function comparisonSummary(result){
 const {pageDelta:n,counts:c}=result;
 const pages=n===0?'Page count unchanged':Math.abs(n)+' page'+(Math.abs(n)===1?'':'s')+(n>0?' added':' removed');
 return pages+' · '+c.resolved+' resolved · '+c.remaining+' remaining · '+c.new+(c.manualAfter?' confirmed new':' new')+
  (result.worsened?' · '+result.worsened+' larger overflow group'+(result.worsened===1?'':'s'):'')+
  (c.manualBefore+c.manualAfter?' · '+(c.manualBefore+c.manualAfter)+' to review across both logs':'');
}
export function comparisonRows(result){
 const status={new:'New',remaining:'Remaining',resolved:'Resolved',manualBefore:'Review original',manualAfter:'Review adjusted'};
 const at=(place,n)=>place?place+(n===null?'':' · '+points(n)):'—';
 return result.rows.map(x=>[x.status==='remaining'&&x.oldAmount!==null&&x.newAmount>x.oldAmount?'Remaining · larger':status[x.status],x.label+(x.count>1?' × '+x.count:''),at(x.before,x.oldAmount),at(x.after,x.newAmount)]);
}
export function comparisonMetrics(result){
 return [['Pages','pages'],['Overflows','overflow'],['Loose spacing','spacing'],['Other warnings','other']].map(([name,key])=>
  [name,result.before[key],result.after[key]]);
}
export const comparisonCaution='Counts refer to notices. Repeated groups show the largest excess. Locations are estimates. Confirm the log belongs to this exact copy and inspect the PDF.';
// A manually counted original never determines the adjusted count. References
// and appendices can move when a table spans columns or an equation wraps.
export function pageSettings(input={},total){
 const limit=String(input.limit??'').trim(),original=String(input.original??'').trim();
 if(!limit)return null;
 if(!pageNumber(limit)||original&&!pageNumber(original))
  throw Error('Enter whole numbers from 1 to 999999 for the limit and counted pages.');
 if(original&&Number(original)>total)
  throw Error('The original counted pages exceed the original PDF total.');
 return {limit:Number(limit),original:original?Number(original):null};
}
export function checkPageLimit(result,input=result.pageSettings||{}){
 let settings;
 try{settings=pageSettings(input,result.before.pages);}
 catch(error){return {status:'review',message:error.message};}
 if(!settings)return null;
 const {limit,original}=settings;
 const entered=String(input.adjusted??'').trim();
 const manual=!!original||!!entered;
 if(entered&&!pageNumber(entered))return {status:'review',message:'Enter a whole number from 1 to 999999 for the adjusted count.'};
 if(entered&&Number(entered)>result.after.pages)
  return {status:'review',message:'The adjusted counted pages exceed the adjusted PDF total.'};
 if(manual&&(!original||!entered))
  return {status:'pending',message:'Enter the '+(original?'adjusted':'original')+' counted pages for the '+limit+'-page limit. Clear both counts to use PDF totals.'};
 const before=original??result.before.pages,after=entered?Number(entered):result.after.pages;
 const describe=n=>n>limit?'Over by '+(n-limit)+' page'+(n-limit===1?'':'s'):n===limit?'At limit':'Within limit';
 const status=after>limit?'over':after===limit?'at':'within';
 const basis=manual?'Counted pages':'PDF totals';
 const first='Original · '+before+' of '+limit+' · '+describe(before);
 const second='Adjusted · '+after+' of '+limit+' · '+describe(after);
 let advice='';
 if(status==='over'){
  if(result.spanning&&after>before)
   advice='Try fitting the table to one column if it stays readable. Recompile and check the page count again.';
  else if(before<=limit)
   advice='The original fit. Try fewer layout edits and recompile before choosing a copy.';
  else advice='Both copies exceed the limit. Review the venue’s counting rules and the compiled PDF.';
 }
 return {status,limit,before,after,basis,first,second,advice};
}
function pageReport(result,input){
 const check=checkPageLimit(result,input);
 if(!check)return [];
 return ['## Venue page limit','',...(check.message?['Check incomplete. '+check.message]:
  [check.basis,'','- '+check.first,'- '+check.second,...(check.advice?['',check.advice]:[])]),''];
}
export function comparisonMarkdown(result,input){
 const verification=result.recovered
  ? (result.checksumVerified?'Recovery checksum, reconstructed files and export ID matched.':'Compatibility mode. Reconstructed files and export ID matched. No saved checksum.')+' Edits made outside these ZIPs cannot be ruled out.'
  : 'Export ID matched the latest layout download. Later edits to that ZIP cannot be detected.';
 return ['# Layout comparison','',verification,'',comparisonSummary(result),'',result.edits+' selected edit'+(result.edits===1?'':'s')+' · '+result.spanning+' spanning table'+(result.spanning===1?'':'s'),'',
  ...pageReport(result,input),'| Measure | Original | Adjusted |','| --- | ---: | ---: |',...comparisonMetrics(result).map(row=>'| '+row.join(' | ')+' |'),'',
  '| Status | Warning | Original | Adjusted |','| --- | --- | --- | --- |',...comparisonRows(result).map(row=>'| '+row.join(' | ')+' |'),'',
  comparisonCaution,'File numbers follow the original project file list. This report omits paths, source text and diagnostic messages.',''].join('\n');
}
