import {layoutCollector} from './layout.mjs?v=2.12.0';
// Shared by the browser and Node. Treat project contents and logs as data.
export const LOG_LIMIT=4*1024*1024;
const guidance={
 'missing-file':'Check the file name, capitalization and path from the main document. Include the dependency in the project.',
 'input-cycle':'Remove the circular input or include command.',
 'duplicate-label':'Give each label a unique name and update the references to it.',
 'undefined-label':'Check the label and its spelling. Recompile twice after changes.',
 'citation-case':'Match the capitalization in the bibliography. Backends may handle key case differently.',
 'undefined-citation':'Check the citation key and database, run BibTeX, then run LaTeX twice.',
 'duplicate-key':'Keep one bibliography entry per key or rename the duplicate and update citations.',
 'environment':'Match the opening and closing environment names and nesting order.',
 'package-order':'Load hyperref before cleveref. Check packages loaded by the class first.',
 'package-clash':'Consolidate package options before the first load, including loads by the venue class or style.',
 'citation-style':'A numeric reference list cannot supply author–year data. Use the original .bib database and target style, or select numeric citations if the venue allows them.',
 'font-expansion':'Check that scalable versions of the selected fonts are installed. For T1 Computer Modern, check CM-Super. Rebuild in the target TeX environment.',
 'command':'Check the spelling, defining package and custom macros in the preamble.',
 'definition':'Check for a command or environment already defined by the target class.',
 'underfull':'Inspect loose spacing and page breaks. Underfull boxes can be harmless.',
 'missing-glyph':'Check the rendered symbols and the selected font. A missing character can change a result.',
 'overflow':'Inspect the indicated area in the PDF. Check long lines, column widths and oversized floats.',
 'bibliography':'Inspect the BibTeX database and style, then rebuild the bibliography.',
 'syntax':'Check matching braces, math delimiters and special characters near this line.',
 'error':'Start with the earliest compiler error and inspect the surrounding source.',
 'warning':'Review the corresponding compiler warning and inspect the PDF.',
 'no-output':'Inspect earlier errors and verify the selected main file.'
};
function finding(code,message,file,line,severity='error'){
 return {code,message:message.slice(0,420),file:file||'',line:line||null,severity,hint:guidance[code]};
}

// The inventory calls these hooks in input order, so an environment may
// open in a parent and close in an included file (or vice versa).
export function preflight(){
 const issues=[],environments=[],packages=new Map(),labels=new Set(),keys=new Set();
 const uses=[];
 const add=(code,message,at,severity)=>issues.push(finding(code,message,at.file,at.line,severity));
 function command(c,at){
  const name=c.name,arg=c.args[0]?.trim();
  if(!arg)return;
  if((name==='begin'||name==='end')&&/^[\w@*-]+$/.test(arg)){
   if(name==='begin')environments.push({arg,at});
   else{
    const opening=environments.pop();
    if(opening?.arg!==arg)add('environment','Found \\end{'+arg+'} '+(opening?'while \\begin{'+opening.arg+'} was open.':'without a matching opening.'),at);
   }
  }
  if(name==='label'){
   if(labels.has(arg))add('duplicate-label','Repeated label '+arg,at,'warning');
   labels.add(arg);
  }
  if(name==='usepackage'||name==='RequirePackage'){
   const options=c.opts.join(',').split(',').map(x=>x.trim()).filter(Boolean);
   for(const pkg of arg.split(',').map(x=>x.trim())){
    if(pkg==='hyperref'&&!packages.has(pkg)&&packages.has('cleveref'))add('package-order','hyperref appears after cleveref.',at);
    if(!packages.has(pkg))packages.set(pkg,new Set(options));
    else if(options.some(x=>!packages.get(pkg).has(x)))add('package-clash','Additional options on a repeated load of '+pkg+'.',at,'warning');
   }
  }
 }
 return {
  command,
  missing:(message,at)=>add('missing-file',message,at,/[\\#$]/.test(message)?'warning':'error'),
  cycle:(path,at)=>add('input-cycle','Circular input of '+path,at),
  use:(kind,key,at)=>uses.push({kind,key,at}),
  bib(key,at){
   if(keys.has(key))add('duplicate-key','Repeated bibliography key '+key,at);
   keys.add(key);
  },
  finish(inventory){
   for(const {arg,at} of environments)add('environment','Unclosed environment '+arg,at);
   const refs=new Set(inventory.undefinedRefs),cites=new Set(inventory.undefinedCites);
   for(const {kind,key,at} of uses){
    if(kind==='citation'&&cites.has(key)&&inventory.databaseKeys?.has(key.toLowerCase())){
     add('citation-case','Citation '+key+' differs in case from '+inventory.databaseKeys.get(key.toLowerCase()),at,'warning');
    }else if((kind==='label'?refs:cites).has(key))
     add('undefined-'+kind,'Unresolved '+kind+' '+key,at,'warning');
   }
   return issues;
  }
 };
}

function category(s){
 if(/Bibliography not compatible with author-yea/i.test(s))return 'citation-style';
 if(/pdfTeX error \(font expansion\)|auto expansion is only possible with scalable fonts/i.test(s))return 'font-expansion';
 if(/Option clash for package/i.test(s))return 'package-clash';
 if(/cleveref.*(?:loaded|load).*after.*hyperref/i.test(s))return 'package-order';
 if(/(?:file.*not found|can't find file|cannot find.*file|couldn't open (?:database|style) file)/i.test(s))return 'missing-file';
 if(/undefined control sequence|command .* undefined/i.test(s))return 'command';
 if(/already defined/i.test(s))return 'definition';
 if(/\\begin\{|environment .*undefined|\\end\{/.test(s))return 'environment';
 if(/missing .*inserted|misplaced alignment|extra \}|runaway argument/i.test(s))return 'syntax';
 if(/citation.*undefined|undefined citations|citation.*not found|didn't find a database entry/i.test(s))return 'undefined-citation';
 if(/reference.*undefined|undefined references/i.test(s))return 'undefined-label';
 if(/multiply.defined/i.test(s))return 'duplicate-label';
 if(/repeated entry/i.test(s))return 'duplicate-key';
 return null;
}

// Traditional TeX logs report nested inputs as "(./parts/name.tex ... )".
// Parentheses are also prose, so keep this evidence separate from explicit
// file:line locations. Stop inferring on excessive nesting or incomplete lines.
export function inputTracker(){
 const stack=[];
 let current='',disabled=false;
 return (s)=>{
  if(/^This is (?:pdfTeX|XeTeX|Lua(?:HB)?TeX|BibTeX|TeX)\b/i.test(s)){stack.length=0;current='';disabled=false;}
  if(s.length>2048)disabled=true;
  if(disabled)return '';
  for(const m of s.matchAll(/\((?:"([^"\n()]{1,600}\.[a-z]{2,5})"|([^\s()"]{1,600}\.[a-z]{2,5})(?=\s|[()]|$))?|\)/gi)){
   if(m[0]===')'){current=stack.pop()||'';continue;}
   if(stack.length>=256){disabled=true;return '';}
   stack.push(current);
   const file=m[1]||m[2];
   if(file)current=/\.(tex|ltx)$/i.test(file)?file.replace(/^\.\//,''):'';
  }
  return current;
 };
}

// Deliberately independent from the static inventory. A PDF line may
// coexist with real errors in nonstop mode. Never infer compilation success.
// TeX wraps long diagnostics, sometimes midway through a word. A package
// continuation must belong to that package. Never consume the next line
// here, because it may contain an independent warning or a fatal error.
function joinedWarning(msg,next){
 const owner=msg.match(/^(?:Package|Class|Module) ([\w.-]+) Warning:/i)?.[1];
 const tail=next.match(/^\(([\w.-]+)\)\s+(.+)/);
 if(owner&&tail?.[1]===owner)return msg+' '+tail[2].trim();
 if(msg.length<72||/[.!?]$/.test(msg)||!next||/^(?:\(|!|Output written|Overfull|Underfull|Missing character:|Warning--|No pages|Fatal error)|(?:Warning|Error):|:\d+:/i.test(next))return msg;
 if(/(?:on input line|at lines?|at line)\s*$/i.test(msg)&&/^\s*\d/.test(next))return msg.trimEnd()+' '+next.trimStart();
 return msg+next;
}
export function analyzeLog(raw,onWarning,onSpacing){
 if(typeof raw!=='string'||raw.length>LOG_LIMIT||raw.includes('\0')||new TextEncoder().encode(raw).length>LOG_LIMIT)throw Error('Choose a plain-text compiler log up to 4 MiB.');
 let errors=0,warnings=0,pages=null,recognized=false;
 const issues=[],seen=new Map(),counts={};
 let pdfSummaries=0;
 const track=inputTracker(),layout=layoutCollector();
 let root='',runs=0,roots=0;
 const lines=raw.replace(/\r\n?/g,'\n').split('\n',150001);
 if(lines.length>150000)throw Error('Log exceeds 150,000 lines. Paste the relevant section.');
 function add(code,message,file,line,severity='error',contextFile='',hint=''){
  // Optional observer sees every non-layout warning before grouping or display limits.
  if(typeof onWarning==='function'&&severity==='warning'&&code!=='overflow'&&code!=='underfull')
   onWarning(code,message,file||contextFile||'',line,hint);
  const issue=finding(code,message,file,line,severity);
  if(contextFile)issue.contextFile=contextFile;
  const key=JSON.stringify(issue);
  if(seen.has(key)){seen.get(key).occurrences++;return;}
  counts[code]=(counts[code]||0)+1;
  if(severity==='error')errors++;else warnings++;
  issue.occurrences=1;
  if(seen.size<1500)seen.set(key,issue);
  // Keep late errors visible even after a large flood of warnings.
  if(issues.length<100)issues.push(issue);
  else if(severity==='error'){
   const at=issues.findLastIndex(x=>x.severity!=='error');
   if(at>=0)issues[at]=issue;
  }
 }
 for(let i=0;i<lines.length;i++){
  const context=track(lines[i]);
  const s=lines[i].slice(0,2048).trim();
  if(!s)continue;
  if(/^This is (?:pdfTeX|XeTeX|Lua(?:HB)?TeX|TeX)\b/i.test(s))runs++;
  if(/^\*\*(?! Conference Paper \*\*$|\*+$| WARNING: Ignoring useless \\section in Appendix \(line \d+\)\.$).{1,620}$/.test(s)){
   roots++;
   root=s.slice(2).trim().replace(/^"|"$/g,'').replace(/^\.\//,'');
  }
  if(/^This is (?:pdfTeX|XeTeX|Lua(?:HB)?TeX|BibTeX|TeX)\b/i.test(s))recognized=true;
  if(/^Output written on /.test(s)){
   const match=(s+(lines[i+1]||'').slice(0,120)).match(/\.pdf\s*\((\d+) pages?\b/i);
   if(match){pdfSummaries++;pages=Number(match[1]);}
   if(pdfSummaries!==1||!Number.isSafeInteger(pages)||pages<1)pages=null;
   recognized=true;continue;
  }
  const loc=s.match(/^(.{1,600}?\.(?:tex|ltx|sty|cls|bbl|aux|def|cfg|out|bib|toc|fd|bst)):(\d+):\s*(.+)$/i);
  const msg=loc?loc[3]:s.replace(/^!\s*/,'');
  const file=loc?.[1]?.replace(/^\.\//,'');
  let line=Number(loc?.[2]||s.match(/(?:input line|at lines?|detected at line)\s+(\d+)/i)?.[1])||null;
  const following=(lines[i+1]||'').slice(0,240);
  if(/^(?:Overfull|Underfull) \\[hv]box\b|^LaTeX Warning: Float too large/.test(msg)){
   const full=/\bat lines?\s+\d+--$/.test(msg)&&/^\d+\s*$/.test(following)
    ?msg+following:joinedWarning(msg,following);
   line??=Number(full.match(/(?:input line|at lines?|detected at line)\s+(\d+)/i)?.[1])||null;
   layout.record(full,file,context,line);
   // Only canonical output-routine spacing, with an explicit badness value.
   if(onSpacing&&!file&&!line&&full.startsWith('Underfull')){
    const m=/^Underfull \\vbox \(badness (\d{1,5})\) (?:has occurred )?while \\output is active(?: \[\])?$/.exec(full);
    if(m&&Number(m[1])<=10000)onSpacing(Number(m[1]));
   }
   add(/^Underfull/.test(msg)?'underfull':'overflow',full,file,line,'warning',file?'':context);continue;
  }
  if(/^Missing character:\s*There is no\b/i.test(msg)){
   add('missing-glyph',msg,file,line,'warning',file?'':context);continue;
  }
  const biber=msg.match(/^(?:\[\d+\]\s+[\w.-]+:\d+>\s*)?(WARN|ERROR|FATAL)\s+-\s+(.+)/);
  if(biber){
   const warn=biber[1]==='WARN';
   const code=/didn't find a database entry|not found in (?:the )?data source/i.test(biber[2])?'undefined-citation':'bibliography';
   add(code,msg,file,line,warn?'warning':'error');continue;
  }
  if(/^(?:LaTeX(?: Font)?|Package \S+|Class \S+|Module \S+|pdfTeX|Lua(?:HB)?TeX|XeTeX|LaTeX3) Warning:|^Warning--|^(?:pdfTeX|Lua(?:HB)?TeX|XeTeX) warning\b/i.test(msg)){
   const wrapped=joinedWarning(msg,following);
   line??=Number(wrapped.match(/input line\s+(\d+)/i)?.[1])||null;
   add(category(wrapped)||'warning',wrapped,file,line,'warning','',context);continue;
  }
  if(/^No pages of output|^No PDF output|^Fatal error occurred|^==>\s*Fatal error/i.test(msg)){
   if(!errors)add('no-output',msg,file,line);
   continue;
  }
  if(/^(?:I couldn't |I found no |Repeated entry|Illegal, another |I was expecting |You're missing |I suspect |There (?:was|were) \d+ error|\(There (?:was|were) \d+ error)|---line \d+ of file /i.test(msg)){
   if(errors&&/^\(?There (?:was|were) \d+ error/i.test(msg))continue;
   const bib=msg.match(/---line (\d+) of file (.+)/);
   add(category(msg)||'bibliography',msg,bib?.[2]||file,Number(bib?.[1])||line);continue;
  }
  if(loc||s.startsWith('!')||/^(?:(?:LaTeX(?:3| Font)?|Package \S+|Class \S+|Module \S+) Error:|Undefined control sequence|Emergency stop|Runaway argument\?|Missing .+ inserted\.|Error: (?:pdf|lua|xe)tex)/i.test(msg)){
   if(!line){
    for(let j=i+1;j<Math.min(i+11,lines.length);j++){
     const next=lines[j].slice(0,500);
     if(/^!|^[^ ]+:\d+:/.test(next))break;
     const l=next.match(/^\s*l\.(\d+)\b/);
     if(l){line=Number(l[1]);break;}
    }
   }
   add(category(msg)||'error',msg,file,line);
  }
 }
 issues.sort((a,b)=>Number(a.severity!=='error')-Number(b.severity!=='error'));
 return {errors,warnings,pages,pdfSummaries,root,multipleRuns:runs>1||roots>1,layout:layout.finish(),counts,recognized:recognized||!!issues.length,issues,omitted:errors+warnings-issues.length};
}

export function logSummary(log){
 if(!log.recognized)return 'No recognized compiler output. Select a LaTeX or BibTeX log.';
 if(!log.pages&&!log.errors&&!log.warnings)return 'No recognized diagnostics or PDF page count. Check that the log is complete.';
 const pdf=log.pages?' · '+log.pages+' PDF page'+(log.pages===1?'':'s'):' · No PDF page count found';
 return (log.errors?log.errors+' error'+(log.errors===1?'':'s'):'No recognized errors')+' · '+log.warnings+' warning'+(log.warnings===1?'':'s')+pdf;
}

export function describe(d){
 return [d.file,d.line?'line '+d.line:''].filter(Boolean).join(' · ')+(d.file||d.line?' — ':'')+
  d.message+(d.occurrences>1?' (×'+d.occurrences+')':'');
}

export function diagnosticMarkdown(r){
 const safe=x=>x.replace(/[\r\n]+/g,' ').replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c])).replace(/[\\*_[\]\x60]/g,'\\$&');
 const format=d=>'- **'+(d.severity==='error'?'Error':'Warning')+'** '+safe(describe(d))+' '+d.hint;
 const list=r.diagnostics||[];
 const out=['## Static diagnostics',...(list.length?list.map(format):['No issues detected by the preflight checks.'])];
 if(r.log){
  out.push('','## Imported compiler log',logSummary(r.log),'The log was supplied separately. Its project and revision are unverified.',...r.log.issues.map(format));
  if(r.log.omitted)out.push(r.log.omitted+' additional diagnostics omitted.');
 }
 return out;
}
