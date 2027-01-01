import {newExportId,stampLine,hasExportTag} from './exportid.mjs?v=2.15.0';
// Source edits use fixed wrappers and optional IEEE float delimiters, never TeX from a log.
import {equationCandidate} from './equations.mjs?v=2.15.0';
import {encode} from './zip.mjs?v=2.15.0';
import {scanMask} from './engine.mjs?v=2.15.0';
import {verifyRepairTemplate,verifyTemplateFiles} from './repairs.mjs?v=2.15.0';
import {analyzeLog} from './diagnostics.mjs?v=2.15.0';
import {analyzeLayout} from './layout.mjs?v=2.15.0';
import {scanSubmission} from './readiness.mjs?v=2.15.0';

const stop=reason=>({changes:[],reason});
const open=String.raw`\begin{lrbox}{\OTlayoutbox}`;
const close=String.raw`\end{lrbox}%
\ifdim\wd\OTlayoutbox>\linewidth
  \resizebox{0.98\linewidth}{!}{\usebox{\OTlayoutbox}}%
\else
  \usebox{\OTlayoutbox}%
\fi`;
const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
const same=(a,b)=>a&&a.length===b.length&&a.every((v,i)=>v===b[i]);
const guard=/\\(?:OTlayoutbox|catcode|endlinechar|scantokens)\b|\\(?:(?:re)?newcommand|providecommand|DeclareRobustCommand|[egx]?def|let)\*?\s*\{?\s*\\(?:resizebox|includegraphics|usebox|lrbox|linewidth)\b/;
const unsafe=/\\(?:resizebox|scalebox|rotatebox|parbox|adjustbox|savebox|sbox|footnote\w*|marginpar|input|include|verb|newcommand|def|if\w*|else|fi|aftergroup|write|special|stepcounter|refstepcounter)\b|\\begin\s*\{(?:subtable|minipage|adjustbox|lrbox|tabulary|tabularx|longtable|sideways|subfigure|tikzpicture)/;
const image=/^\\includegraphics(?:\[[^\[\]{}\n]+\])?\{[^{}\n]+\}$/;
const rowImage=/^\\subfigure\[[^\[\]{}\n]*\]\{\\includegraphics\[width\s*=\s*0?\.\d+\\(?:columnwidth|linewidth|textwidth)\]\{[^{}\n]+\}\}(?:\\quad)?$/;
const boxFigure=/^\\fbox\{\\rule\{(?:\d+(?:\.\d+)?|\.\d+)\\(?:line|column|text)width\}\{\d+(?:\.\d+)?pt\}\}$/;
function balanced(text){
 let n=0;
 for(const c of text.replace(/\\[\\{}]/g,'')){
  if(c==='{')n++;
  if(c==='}'&&--n<0)return false;
 }
 return n===0;
}
function candidate(x,src,ranges,twoColumns){
 const floats=ranges.filter(r=>['figure','table'].includes(r.tag)&&r.start<x.line&&r.end>=x.end);
 if(floats.length!==1)return null;
 const f=floats[0];
 if(f.end-f.start>250||f.type!==x.kind)return null;
 const mask=src.mask;
 const chunk=mask.slice(f.start-1,f.end).join('\n');
 if(chunk.length>48000||unsafe.test(chunk)||!balanced(chunk)||/\\(?:verb|begin\{(?:verbatim|minted|lstlisting))/.test(src.lines.slice(f.start-1,f.end).join('\n')))return null;
 let start=x.line,end=x.line;
 if(f.tag==='table'){
  const tabs=ranges.filter(t=>t.tag==='tabular'&&t.start>f.start&&t.end<f.end);
  if(tabs.length!==1)return null;
  ({start,end}=tabs[0]);
  // A warning inside a paragraph column is not evidence of a wide table.
  if(x.line!==start||x.end<end||x.end>end+2||
     !/^\\begin\{tabular\}\{[lcr| ]+\}/.test(mask[start-1].trim())||
     !/^\\end\{tabular\}$/.test(mask[end-1].trim()))return null;
 }else{
  // For an explicitly boxed panel row TeX often reports the closing brace.
  const blocks=[];
  for(let i=f.start+1;i<f.end;i++){
   const s=mask[i-1].trim();
   if(image.test(s)||boxFigure.test(s))blocks.push([i,i]);
   if(s==='\\mbox{'){
    let j=i+1;
    while(j<f.end&&rowImage.test(mask[j-1].trim()))j++;
    if(j-i>2&&mask[j-1]?.trim()==='}')blocks.push([i,j]);
   }
  }
  const hits=blocks.filter(([a,b])=>(x.line===a||x.line===b)&&x.end>=b&&x.end<=b+2);
  if(hits.length!==1)return null;
  [start,end]=hits[0];
  if(start===end){
   // A standalone image must not be part of an unboxed row.
   if((chunk.match(/\\(?:includegraphics|fbox|mbox|subfigure)\b/g)||[]).length!==1)return null;
   const next=mask.slice(end,f.end).map(line=>line.trim()).find(Boolean)||'';
   if(!/^\\(?:caption\b|label\{|end\{(?:center|figure\*?)\})/.test(next))return null;
  }
 }
 const before=src.lines.slice(start-1,end).join('\n');
 const active=mask.slice(start-1,end).join('\n');
 const prefix=mask.slice(f.start-1,start-1).join('\n');
 if(!balanced(prefix)||!balanced(active)||/\\(?:caption\w*|label|tag|begin\{(?:figure|table))\b/.test(active))return null;
 if(!/\\(?:centering\b|begin\{center\})/.test(prefix))return null;
 // Do not wrap material that shares its line with another visible object.
 if(!/^(?:\s*|\\(?:centering|small|footnotesize|scriptsize|begin\{center\}|end\{center\})|~?\\\\(?:\[[^\]]*\])?|\\(?:begin\{(?:figure|table)\}|label\{[^{}]*\}|caption\{.*\}).*)$/.test(mask[start-2].trim()))return null;
 const after=open+'\n'+before+'\n'+close;
 const span=twoColumns&&f.tag==='table'&&/^\\begin\{table\}(?:\[!?[tp]+!?\])?$/.test(mask[f.start-1].trim())&&
  mask[f.end-1].trim()==='\\end{table}'?{first:f.start,last:f.end}:null;
 return {start,end,before,after,span};
}
export async function planResizes(files,report,raw){
 if(report.checks?.length!==11||report.checks.some(c=>!c.ok))return stop('Resolve preservation findings first.');
 return inspectLayout(files,report,raw,null);
}
// A recovered pair can produce a line map only, never an editable plan.
export async function reconstructLayout(files,report,raw,saved){
 if(!(saved instanceof Map)||saved.size!==files.size||!saved.has(report.main))throw Error('The project files differ.');
 const result=await inspectLayout(files,report,raw,saved);
 if(!result.exportId)throw Error(result.reason||'Cannot reconstruct these layout edits.');
 return result;
}
async function inspectLayout(files,report,raw,saved){
 const log=analyzeLog(raw),main=report.main;
 if(log.errors||!log.pages||log.pdfSummaries!==1||log.multipleRuns||!log.root||
    (log.root!==main&&log.root+'.tex'!==main)||!/^This is (?:pdfTeX|XeTeX|Lua(?:HB)?TeX)\b/m.test(raw))
  return stop('Use the complete, error-free log from one build of this converted ZIP.');
 const classes=[...raw.matchAll(/^Document Class:\s*(\S+)/gm)];
 if(classes.length!==1||classes[0][1]!==report.target?.className||
    /\(\.\/iclr2027_conference\.sty\b/.test(raw)!==(report.target.family==='ICLR')||
    (report.target.family==='IEEE'&&!/^Document Class: IEEEtran 2015\/08\/26 V1\.8b\b/m.test(raw)))
  return stop('The log does not match the target template.');
 const check=saved?await verifyTemplateFiles(files,report):await verifyRepairTemplate(files,report);
 if(!check.verified)return check;
 const sources=new Map(),originals=new Map(check.verified);
 let remaining=12*1024*1024;
 for(const [path,bytes] of files){
  if(/\.(?:cls|sty|cfg|def|clo|ltx)$/i.test(path)&&!check.verified.has(path))return stop('Check local class and style files manually.');
  if(!/\.tex$/i.test(path))continue;
  if(bytes.length>2*1024*1024||(remaining-=bytes.length)<0)return stop('Review oversized source files manually.');
  let s;
  try{s=decoder.decode(bytes);}catch{return stop('Check the source encoding first.');}
  if(/\r(?!\n)/.test(s)||(/\r\n/.test(s)&&/(^|[^\r])\n/.test(s))||guard.test(s))return stop('Check existing wrappers, custom commands and line endings manually.');
  const eol=s.includes('\r\n')?'\r\n':'\n';
  if(hasExportTag(s))return stop('This project contains an earlier layout ID. Start from the original conversion.');
  const normalized=s.replaceAll('\r\n','\n'),mask=scanMask(normalized);
  if(normalized.split('\n',100002).length>100001)return stop('Review oversized source files manually.');
  sources.set(path,{lines:normalized.split('\n'),mask:mask.split('\n'),eol});
  originals.set(path,bytes.slice());
 }
 const doc=sources.get(main);
 if(!doc)return stop('Main file unavailable.');
 const boundaries=doc.mask.flatMap((s,i)=>s.trim()==='\\begin{document}'?[i]:[]);
 if(boundaries.length!==1)return stop('Check the document preamble manually.');
 const where=boundaries[0],preamble=doc.mask.slice(0,where).join('\n');
 // Compare complete package names. A hyphenated name can contain another
 // package's name without loading it.
 const packages=new Set();
 for(const m of preamble.matchAll(/\\(?:usepackage|RequirePackage)\s*(?:\[[^\]]*\]\s*)?\{([^{}]*)\}/g)){
  for(const name of m[1].split(','))packages.add(name.trim());
 }
 const graphicx=packages.has('graphicx');
 const canSize=graphicx||(report.target.family==='Article'&&!packages.has('graphics'));
 const setup=(graphicx?'':'\\usepackage{graphicx}\n')+'\\newsavebox{\\OTlayoutbox}';
 const ams=packages.has('amsmath');
 const conflict=[...sources.values()].some(s=>/\\(?:newenvironment|renewenvironment|providecommand|renewcommand|def|let)\*?\s*\{?\s*\\?(?:gathered|equation|endgathered)\b/.test(s.mask.join('\n')));
 const scan=scanSubmission(files,report),review=analyzeLayout(log,scan,report);
 if(review.blocked||review.omitted||scan.skipped)return stop('Check the full project and compiler log before editing.');
 const twoColumns=report.target.family==='IEEE'&&/^\\documentclass\[(?:conference|journal)\]\{IEEEtran\}/m.test(preamble)&&
  ![...sources.values()].some(s=>s.mask.some(line=>/\\(?:onecolumn|twocolumn)\b/.test(line)));
 const equationCount=review.rows.filter(x=>x.kind==='Equation'&&!x.loose&&x.axis==='horizontal').length;
 const changes=[];
 let budget=2000000;
 for(const x of review.rows){
  if(x.loose||x.axis!=='horizontal'||!x.file||!x.line||!(x.amount>0)||!['Table','Figure','Equation'].includes(x.kind))continue;
  const ranges=scan.ranges.get(x.file)||[];
  if((budget-=ranges.length)>0&&changes.length<40){
   const c=x.kind==='Equation'
    ? ams&&!conflict&&equationCandidate(x,sources.get(x.file),ranges)
    : canSize&&candidate(x,sources.get(x.file),ranges,twoColumns);
   if(!c||x.file===main&&c.start<=where+1||changes.some(y=>y.file===x.file&&c.start<=y.end&&y.start<=c.end))continue;
   changes.push({...c,id:'fit-'+changes.length,kind:x.kind,file:x.file,basis:x.basis,amount:x.amount});
  }
 }
 const equationEdits=changes.filter(c=>c.kind==='Equation').length;
 const manual=equationCount-equationEdits;
 const note=manual?manual+' equation location'+(manual===1?' needs':'s need')+' manual review. '+(!ams?'Line breaks require an explicit amsmath import.':'Check complex alignments, custom commands and ambiguous line numbers in Layout review.'):'';
 if(!changes.length)return stop(note||(!canSize?'Check graphics package support manually.':'No supported layout edits. Inspect the source and PDF.'));
 const edits=changes.map(c=>({...c,span:c.span&&{...c.span}}));
 function renderCopy(ids,spans,exportId){
  if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.some(id=>!edits.some(c=>c.id===id)))throw Error('Select valid layout options.');
  if(!Array.isArray(spans)||spans.some(id=>!ids.includes(id)||!edits.find(c=>c.id===id)?.span))throw Error('Choose a supported table for two-column placement.');
  if(files.size!==fileCount||[...originals].some(([k,v])=>!same(files.get(k),v)))throw Error('Project changed. Convert it again.');
  const work=edits.filter(c=>ids.includes(c.id)).sort((a,b)=>b.start-a.start);
  const output=new Map(files);
  for(const file of new Set([main,...work.map(c=>c.file)])){
   const {lines,eol}=sources.get(file),copy=lines.slice();
   for(const c of work)if(c.file===file&&spans.includes(c.id)){
    for(const n of [c.span.first,c.span.last])copy[n-1]=copy[n-1].replace('{table}','{table*}');
   }
   for(const c of work)if(c.file===file)copy.splice(c.start-1,c.end-c.start+1,c.after);
   // Edits start below the document boundary. Stamp before inserting setup
   // so the marker adds no line and the original line map still applies.
   if(file===main&&exportId)copy[where]=stampLine(copy[where],exportId);
   if(file===main&&work.some(c=>c.kind!=='Equation'))copy.splice(where,0,setup);
   output.set(file,encode(copy.join('\n').replaceAll('\n',eol)));
  }
  return output;
 }
 function apply(ids,spans=[]){return renderCopy(ids,spans,null);}
 function exportCopy(ids,spans=[]){
  const exportId=newExportId();
  return {files:renderCopy(ids,spans,exportId),exportId};
 }
 const fileCount=files.size;
 const plan={changes,note,setup:equationEdits===changes.length?'':setup,at:where+1};
 if(!saved)return {...plan,apply,exportCopy};
 const ids=[],spans=[];
 let exportId;
 // Infer a selection in source order. Every byte, including assets and
 // unselected blocks, must then match the same renderer used during export.
 for(const file of new Set([main,...changes.map(c=>c.file)])){
  const bytes=saved.get(file);
  if(!bytes||bytes.length>8*1024*1024)throw Error('A layout source is missing or too large.');
  const lines=decoder.decode(bytes).replaceAll('\r\n','\n').split('\n');
  let offset=0;
  if(file===main){
   const parts=setup.split('\n');
   if(parts.every((line,i)=>lines[where+i]===line))offset=parts.length;
   exportId=/\\typeout\{OT-Layout-Copy: ([a-f0-9]{32})\}\\begin\{document\}/.exec(lines[where+offset])?.[1];
   if(!exportId)throw Error('Choose the downloaded layout ZIP with its original export ID.');
  }
  for(const c of changes.filter(c=>c.file===file).sort((a,b)=>a.start-b.start)){
   const block=c.after.split('\n');
   if(!block.every((line,i)=>line===lines[c.start-1+offset+i]))continue;
   ids.push(c.id);
   if(c.span&&lines[c.span.first-1+offset]?.includes('\\begin{table*}'))spans.push(c.id);
   offset+=block.length-(c.end-c.start+1);
  }
 }
 if(!ids.length)throw Error('No matching layout edits found. Check the original ZIP and log.');
 for(const [path,bytes] of renderCopy(ids,spans,exportId)){
  if(!same(saved.get(path),bytes))throw Error('Project contents differ from the reconstructed layout. Use the original downloads.');
 }
 return {plan,ids,spans,exportId,scan};
}
