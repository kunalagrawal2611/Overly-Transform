// A log can select a rule, never supply edits or a package name.
import {encode} from './zip.mjs?v=2.14.0';
import {scanMask,fontRepair} from './engine.mjs?v=2.14.0';
import {inputTracker,analyzeLog} from './diagnostics.mjs?v=2.14.0';

const rules=[
 {id:'booktabs',commands:['toprule','midrule','bottomrule','cmidrule','addlinespace'],title:'Table rules',effect:'Check row spacing and rule widths.'},
 {id:'multirow',commands:['multirow'],title:'Cells spanning rows',effect:'Check alignment and row heights.'},
 {id:'amsfonts',commands:['mathbb','mathfrak'],title:'Math alphabets',effect:'Check the shapes and meaning of the math symbols.'}
];
const plain=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
const manual='No supported automatic edit matches this log and project. Review the diagnostics and recompile the same ZIP.';
const stop=reason=>({changes:[],reason});

// Match either an explicit file:line or a nested TeX input and its l.N echo.
// Requiring the actual prefix stops a line-number match from authorizing an edit.
// Accept one level of a literal, zero-argument math-alphabet macro. The
// compiler expansion, definition and call site must agree. Never expand TeX.
function mathAliases(sources){
 const aliases=new Map(),conflicts=new Set();
 for(const lines of sources.values())for(const line of lines){
  if(line.length>1024)continue;
  const name=line.match(/\\(?:newcommand|renewcommand|providecommand|DeclareRobustCommand|[egx]?def|let)\*?\s*\{?\\([A-Za-z]+)\b/);
  if(!name)continue;
  const m=line.match(/^\s*\\newcommand\{\\([A-Za-z]+)\}\{(\\mathop\{)?\\(mathbb|mathfrak)\{([A-Za-z])\}\}(\}?)\s*$/);
  if(!m||!!m[2]!==!!m[5]||aliases.has(name[1]))conflicts.add(name[1]);
  else aliases.set(name[1],{cmd:m[3],op:!!m[2],letter:m[4]});
 }
 for(const key of conflicts)aliases.delete(key);
 return aliases;
}
function evidence(raw,sources,main,bodyLine){
 let aliases;
 const lines=raw.replace(/\r\n?/g,'\n').split('\n'),track=inputTracker(),hits=[];
 for(let i=0;i<lines.length;i++){
  const context=track(lines[i]);
  if(lines[i].length>1024)continue;
  const err=lines[i].trim().match(/^(?:! |(.{1,600}\.tex):(\d+):\s*)Undefined control sequence\.$/);
  if(!err)continue;
  const file=err[1]?.replace(/^\.\//,'')||context;
  const src=sources.get(file);
  if(!src||!file.endsWith('.tex')||file.startsWith('/')||file.split('/').some(x=>x==='..'||x==='.'))continue;
  let j=i+1;
  const recent=lines[j]?.match(/^<recently read>\s+\\([a-zA-Z]+)\s*$/);
  const expanded=lines[j]?.match(/^\\([A-Za-z]+) ->(\\mathop\s*\{)?\\(mathbb|mathfrak)\s*$/);
  if(recent||expanded)j++;
  const argument=expanded&&lines[j]?.match(/^\s+\{([A-Za-z])\}(\}?)\s*$/);
  if(expanded&&!argument)continue;
  if(argument)j++;
  if(j<lines.length&&!lines[j].trim())j++;
  if((lines[j]?.length||0)>1024)continue;
  const echo=lines[j]?.match(/^\s*l\.(\d+)\s+(.{0,500}?\\([a-zA-Z]+))\s*$/);
  if(!echo||recent&&recent[1]!==echo[3])continue;
  const line=Number(echo[1]),cmd=echo[3];
  if(!line||err[2]&&line!==Number(err[2])||file===main&&line<bodyLine)continue;
  const text=src[line-1]?.trimStart();
  if(!text||text.length>4096)continue;
  const prefix=echo[2],at=prefix.startsWith('...')?text.indexOf(prefix.slice(3)):-1;
  const end=prefix.startsWith('...')?(at<0?0:at+prefix.length-3):(text.startsWith(prefix)?prefix.length:0);
  if(prefix.startsWith('...')&&at!==text.lastIndexOf(prefix.slice(3)))continue;
  if(!end||/[A-Za-z@]/.test(text[end]||'')||text[end-cmd.length-2]==='\\')continue;
  if(/\\(?:def|edef|gdef|let|newcommand|renewcommand|providecommand|DeclareRobustCommand)\b/.test(text))continue;
  if(expanded){
   aliases??=mathAliases(sources);
   const def=aliases.get(cmd);
   if(cmd!==expanded[1]||def?.cmd!==expanded[3]||def.op!==!!expanded[2]||def.letter!==argument[1]||def.op!==!!argument[2])continue;
   hits.push({cmd:def.cmd,via:cmd,line,file,inferred:!err[1]});
  }else hits.push({cmd,line,file,inferred:!err[1]});
  if(hits.length>=100)break;
 }
 return hits;
}

// Version-specific support files contain low-level TeX. Only the exact files
// exercised in the venue builds are exempt from the custom-loader check.
const venueFiles={
 IEEE:{'IEEEtran.cls':'0e8ac35c81c014754516c838a4845dce2bbba2a06bf359748713f1cd118ea679'},
 ICLR:{
  'iclr2027_conference.sty':'797deef41724e93761426ac0cbcca46279a91cc650dd1f0ce76a4f08d2098ea6',
  'fancyhdr.sty':'b56ec4434b9f4607529a4b23dc68ad8d4b94f1f631c8cddaf7da78140d53a5ea',
  'natbib.sty':'88bc70c0e48461934cab5b2accef06b74a8b3ac45ad03ccd3f2a6b7e0d6d530d'
 }
};
const mismatch='The template files differ from the tested edition. Check the packages and venue instructions manually.';
const wrongLog='The compiler log does not match the selected template. Import the complete log from this converted ZIP.';
// An experimental source can be converted into a standard target. Restrict
// that exception to the verified LNCS source form with no extra local loaders.
function eligible(files,report){
 if(report.conversionMode==='adapter')return true;
 if(report.conversionMode!=='experimental'||report.source?.family!=='Springer LNCS'||
    report.source.className!=='llncs'||report.templateProfile?.tier!=='adapter'||
    report.templateProfile.family!==report.target?.family||report.templateProfile.className!==report.target.className||
    !['Article','ICLR'].includes(report.target.family)||report.checks?.length!==11)return false;
 const known=Object.keys(venueFiles[report.target.family]||{});
 return ![...files.keys()].some(f=>/\.(cls|sty|def|cfg|clo|ltx)$/i.test(f)&&!known.includes(f));
}
export async function verifyRepairTemplate(files,report){
 if(!eligible(files,report))return stop(mismatch);
 return verifyTemplateFiles(files,report);
}
export async function verifyTemplateFiles(files,report){
 const {family,className,style}=report.target||{};
 if(family!=='IEEE'&&family!=='ICLR'){
  if(family==='Article'&&className==='article')return {verified:new Map()};
  return stop(mismatch);
 }
 if((family==='IEEE'?className!=='IEEEtran':className!=='article'||style!=='iclr2027_conference'))return stop(mismatch);
 if(!globalThis.crypto?.subtle)return stop('This browser cannot verify the template files. Open the offline HTML or use HTTPS.');
 const expected=venueFiles[family],verified=new Map();
 const keys=Object.keys(expected);
 for(const path of files.keys()){
  const basename=path.split('/').pop().toLowerCase();
  if(keys.some(k=>k.toLowerCase()===basename)&&!keys.includes(path))return stop(mismatch);
 }
 for(const name of keys){
  const bytes=files.get(name);
  if(!bytes||bytes.length>1024*1024)return stop(mismatch);
  const exact=new Uint8Array(bytes);
  const digest=new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',exact));
  if(Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')!==expected[name])return stop(mismatch);
  verified.set(name,exact);
 }
 return {verified};
}
export async function planTemplateRepairs(files,report,raw){
 if(!['IEEE','ICLR'].includes(report.target?.family))return planRepairs(files,report,raw);
 const check=await verifyRepairTemplate(files,report);
 return check.verified?makePlan(files,report,raw,check.verified):check;
}

export function planRepairs(files,report,raw){
 return makePlan(files,report,raw,new Map());
}
function makePlan(files,report,raw,verified){
 const family=report.target?.family,ieee=family==='IEEE',iclr=family==='ICLR';
 const sameSupport=()=>[...verified].every(([k,b])=>files.get(k)?.length===b.length&&b.every((v,i)=>files.get(k)[i]===v));
 if(!sameSupport())return stop(mismatch);
 const log=analyzeLog(raw);
 if(!log.errors)return stop('No compiler error requires a supported repair. Review any warnings separately.');
 if(log.pdfSummaries>1||log.errors>log.issues.filter(i=>i.severity==='error').length|| (raw.match(/^This is (?:pdfTeX|XeTeX|Lua(?:HB)?TeX|TeX)\b/gmi)||[]).length>1)
  return stop('Use the complete log from a single compile. Combined or truncated diagnostics cannot be repaired.');
 const main=report.main;
 const roots=[...raw.matchAll(/^\*\*(?! Conference Paper \*\*$|\*+$)([^\r\n]{1,620})$/gm)].map(m=>m[1].trim().replace(/^"|"$/g,'').replace(/^\.\//,''));
 if(roots.length>1||roots.length===1&&roots[0]!==main&&roots[0]+'.tex'!==main)
  return stop('The log names a different main file. Compile the current converted ZIP and import its log.');
 if((!verified.size&&(family!=='Article'||report.target?.className!=='article'))||!eligible(files,report)||!files.has(main))
  return stop('Automatic repairs support standard articles and selected IEEEtran and ICLR templates. Check this template manually.');
 const classes=[...raw.matchAll(/^Document Class:\s*([^\s]+)/gm)].map(m=>m[1]);
 const iclrLog=/\(\.\/iclr2027_conference\.sty(?:\s|\)|$)/m.test(raw);
 if(classes.some(n=>n!==report.target.className)||iclrLog!==iclr)return stop(wrongLog);
 if((verified.size||report.conversionMode==='experimental')&&(classes.length!==1||roots.length!==1||!/^This is (?:pdfTeX|XeTeX|Lua(?:HB)?TeX)\b/m.test(raw)))return stop(wrongLog);
 if(ieee&&!/^Document Class: IEEEtran 2015\/08\/26 V1\.8b\b/m.test(raw))return stop(wrongLog);
 if(!report.checks?.length||report.checks.some(c=>!c.ok))
  return stop('Resolve the original preservation findings before trying a repair.');
 const sources=new Map(),masks=[];
 let size=0,mainText,mainMask;
 for(const [file,bytes] of files){
  if(!/\.(tex|ltx|sty|cls|def|cfg|clo)$/i.test(file))continue;
  if((size+=bytes.byteLength)>4*1024*1024)return stop('This project exceeds the repair scan limit of 4 MiB of TeX source.');
  if(verified.has(file))continue;
  let text;
  try{text=plain.decode(bytes);}catch{return stop('Check the source encoding before changing the preamble.');}
  const mask=scanMask(text);
  if(file===main){mainText=text;mainMask=mask;}
  // These literal declarations do not configure any repair package.
  const inspected=file==='ot-references.tex'
   ?mask.replace(/^\\expandafter\\ifx\\csname urlstyle\\endcsname\\relax[ \t]*$/gm,''):mask;
  masks.push(inspected.replace(/^[ \t]*\\PassOptionsToPackage\{numbers,[ \t]*compress\}\{natbib\}[ \t]*$/gm,''));
  if(/\.tex$/i.test(file))sources.set(file,mask.split(/\r?\n/));
 }
 const boundary=/^\\begin\{document\}[ \t]*$/m.exec(mainMask||'');
 if(ieee&&/^\\documentclass\[conference\]/m.test(mainMask)!==/^\*\* Conference Paper \*\*$/m.test(raw))return stop(wrongLog);
 const classPattern=ieee?/^\\documentclass\[(?:conference|journal)\]\{IEEEtran\}[ \t]*$/m:/^\\documentclass(?:\[[^\]\n]*\])?\{article\}[ \t]*$/m;
 if(!boundary||mainText.includes('\r')||!classPattern.test(mainMask)||
    (mainMask.match(/\\begin\s*\{document\}/g)||[]).length!==1||
    (mainMask.match(/\\documentclass\b/g)||[]).length!==1)return stop(manual);
 if(mainMask.slice(0,boundary.index).match(/\\(?:begin|end)\s*\{(?:filecontents\*?|comment)\}/))return stop(manual);
 const bodyLine=mainText.slice(0,boundary.index).split('\n').length+1;
 const combined=masks.join('\n');
 if(/\\(?:catcode|csname|endcsname|ExplSyntaxOn|AtBeginDocument|PassOptionsToPackage)\b/.test(combined))
  return stop('Custom loading or command definitions need manual review.');
 // Local classes or package indirection can change what a load means.
 if([...files.keys()].some(x=>/(^|\/)article\.cls$/i.test(x))||
    /\\(?:usepackage|RequirePackage)\b\s*(?:\[[^\]]*\]\s*)?\{[^{}]*\\/.test(combined))
  return stop('Check custom classes and package loading manually.');
 const hits=evidence(raw,sources,main,bodyLine),changes=[];
 const loaded=new Set();
 for(const m of combined.matchAll(/\\(?:usepackage|RequirePackage)\b\s*(?:\[[^\]]*\]\s*)?\{([^{}]*)\}/g))
  for(const name of m[1].split(','))loaded.add(name.trim().toLowerCase());
 if(iclr&&!/^\\usepackage\{iclr2027_conference,times\}[ \t]*$/m.test(mainMask.slice(0,boundary.index)))return stop(mismatch);
 if(!iclr&&[...loaded].some(k=>/^iclr\d/.test(k)))return stop(mismatch);
 const names=[...files.keys()].map(k=>k.split('/').pop().toLowerCase());
 const blocked=name=>names.includes(name+'.sty')||log.issues.some(i=>i.severity==='error'&&i.message.toLowerCase().includes(name.toLowerCase())&&['missing-file','package-clash'].includes(i.code));
 for(const rule of rules){
  const hit=hits.find(h=>rule.commands.includes(h.cmd));
  if(!hit||loaded.has(rule.id)||blocked(rule.id))continue;
  if(rule.id==='amsfonts'&&['amssymb','unicode-math','mathbbol','bbold','mathdesign'].some(n=>loaded.has(n)))continue;
  const defs=new RegExp('\\\\(?:[egx]?def|let|(?:re)?newcommand|providecommand|DeclareRobustCommand)\\*?\\s*\\{?\\s*\\\\(?:'+rule.commands.join('|')+')(?![a-zA-Z@])');
  if(defs.test(combined))continue;
  changes.push({id:rule.id,title:rule.title,effect:rule.effect,trigger:'\\'+hit.cmd+(hit.via?' via \\'+hit.via:''),file:hit.file,line:hit.line,inferred:hit.inferred,
   before:'',after:'\\usepackage{'+rule.id+'}',at:bodyLine-1});
 }
 const font=family==='Article'&&report.conversionMode==='adapter'&&!blocked('microtype')&&fontRepair(files,main,log);
 const fontIssue=log.issues.find(x=>x.code==='font-expansion'&&x.severity==='error'&&sources.has(x.file));
 if(font&&fontIssue&&fontIssue.line>0&&fontIssue.line<=sources.get(fontIssue.file).length){
  const at=mainMask.split('\n').findIndex(s=>s.trim()==='\\usepackage{microtype}')+1;
  if(at)changes.push({id:'font',title:'Font expansion',effect:'Check line breaks and page count.',trigger:'pdfTeX font expansion',file:fontIssue.file,line:fontIssue.line,
   at,before:'\\usepackage{microtype}',after:'\\usepackage[expansion=false]{microtype}'});
 }
 if(!changes.length)return stop(manual);
 // Freeze the actual plan. External selections contain only stable rule IDs.
 for(const c of changes)Object.freeze(c);
 Object.freeze(changes);
 const snapshot=new Map(files);
 function apply(ids){
  const selected=changes.filter(x=>ids.includes(x.id));
  if(!selected.length||selected.length!==ids.length)throw Error('Select at least one available repair.');
  if(!sameSupport()||files.size!==snapshot.size||[...snapshot].some(([name,b])=>files.get(name)!==b)||plain.decode(files.get(main))!==mainText)
   throw Error('The project changed. Analyze its current log again.');
  const copy=new Map(snapshot);
  const add=selected.filter(x=>!x.before).map(x=>x.after+'\n').join('');
  const base=selected.some(x=>x.id==='font')?plain.decode(font.get(main)):mainText;
  const body=mainText.slice(boundary.index);
  if(!base.endsWith(body))throw Error('The document body changed. No copy was created.');
  const updated=base.slice(0,base.length-body.length)+add+body;
  copy.set(main,encode(updated));
  return copy;
 }
 return {changes,apply,reason:'',profile:ieee?'IEEEtran 1.8b':iclr?'ICLR 2027':'Standard article'};
}
