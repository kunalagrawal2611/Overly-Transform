import {installReview} from './pdfview.mjs?v=2.16.0';
import {sourceIndex} from './recovery.mjs?v=2.16.0';
import {emptyOptions,addOption,removeOption,rankOptions,criteria,reviewLabel,optionsMarkdown} from './alternatives.mjs?v=2.16.0';
import {sealLayout,openDownloads,createRecoveryPackage,openPackage} from './recovery.mjs?v=2.16.0';
import {checkPageLimit,compareLayoutLogs,comparisonSummary,comparisonRows,comparisonMetrics,comparisonMarkdown,comparisonCaution} from './comparison.mjs?v=2.16.0';
import {planResizes} from './resize.mjs?v=2.16.0';
import {analyzeLayout,layoutSummary,layoutMarkdown,points} from './layout.mjs?v=2.16.0';
import {planTemplateRepairs} from './repairs.mjs?v=2.16.0';
import {scanSubmission,assessReadiness,locationOf,readinessMarkdown} from './readiness.mjs?v=2.16.0';
import {analyzeLog,describe,LOG_LIMIT,logSummary} from './diagnostics.mjs?v=2.16.0';
import {MAX_TOTAL,readZip,makeZip,makeProjectZip,encode,decode} from './zip.mjs?v=2.16.0';
import {projectInfo,convert,reportMarkdown,inspectAIStatement,validateAIStatement} from './engine.mjs?v=2.16.0';
const $=id=>document.getElementById(id);
let logRevision=0;
const state={source:null,target:null,result:null,busy:false,ai:null,plan:null};
const fmt=n=>n>=1024*1024?(n/1024/1024).toFixed(1)+' MB':n>=1024?(n/1024).toFixed(1)+' KB':n+' B';
function show(id,on=true){$(id).classList.toggle('hidden',!on)}
function text(id,value){$(id).textContent=value}
function error(id,message){text(id,message||'');show(id,!!message)}
function selected(kind){const info=state[kind];return info?.inspection.candidates.find(c=>c.path===$(kind+'Main').value);}
function updateDetected(kind){
 const meta=selected(kind),el=$(kind+'Detected');
 if(!meta){el.textContent='';return;}
 const established=meta.profile?.tier==='adapter';
 el.classList.toggle('unsupported',!established);
 el.textContent=(established?'Detected adapter: ':'Detected · experimental: ')+(meta.style||meta.className)+(meta.title?' · '+meta.title:'');
}
function invalidate(){
 state.result=null;
 clearLog();
 $('pageLimit').value='';
 $('pageCount').value='';
 syncOriginal();
 $('readinessRows').replaceChildren();
 show('results',false);error('conversionError','');
}
function aiChoice(){
 const action=document.querySelector('input[name=aiStatement]:checked')?.value;
 return action?{action,text:$('aiStatementText').value}:null;
}
function syncAIReview(ok){
 if(!ok){state.ai=null;show('aiReview',false);return;}
 const sourceMain=$('sourceMain').value,targetMain=$('targetMain').value;
 if(state.ai?.source===state.source&&state.ai?.target===state.target&&state.ai.sourceMain===sourceMain&&state.ai.targetMain===targetMain)return;
 state.ai={source:state.source,target:state.target,sourceMain,targetMain,review:null,error:null};
 for(const input of document.querySelectorAll('input[name=aiStatement]'))input.checked=false;
 $('aiStatementText').value='';
 try{
  const ai=inspectAIStatement(state.source.files,state.target.files,sourceMain,targetMain);
  state.ai.review=ai;
  show('aiReview',ai.needed||ai.existing);
  if(!ai.needed&&!ai.existing)return;
  const labels={required:'Required by template',recommended:'Recommended',optional:'Optional',unclear:'Review template policy'};
  text('aiRequirement',labels[ai.requirement]||'Statement detected');
  $('aiRequirement').classList.toggle('required',ai.requirement==='required');
  text('aiDetected',ai.existing?'An AI-use statement already exists in the source manuscript. It will be preserved; no duplicate will be added.':'A disclosure section was detected in the selected target template. Review the instructions and decide whether to add a new statement.');
  text('aiTemplateText',ai.templateText);
  $('aiStatementText').value=ai.proposed;
  show('aiDecision',ai.needed);
 }catch(e){
  state.ai.error='Unable to inspect the selected template: '+e.message;
  show('aiReview');show('aiDecision',false);
  text('aiRequirement','Review required');text('aiDetected',state.ai.error);text('aiTemplateText','');
 }
}
function aiReady(){
 const review=state.ai?.review,choice=aiChoice();
 if(state.ai?.error)return false;
 if(!review?.needed)return true;
 let hint,warning=false;
 if(!choice)hint='Choose Include or Do not include before converting.';
 else if(choice.action==='omit'){
  warning=review.requirement==='required';
  hint=warning?'This template requires a statement. You may omit it now, but must add a compliant disclosure before submission.':'No new AI-use statement will be inserted.';
 }else{
  const problem=validateAIStatement(choice.text);
  warning=!!problem||choice.text.includes('[Complete the AI-use disclosure');
  hint=problem|| (warning?'The proposed text still has a placeholder. Edit it before submitting the paper.':'The exact LaTeX above will be inserted.');
 }
 text('aiChoiceHint',hint);
 $('aiChoiceHint').classList.toggle('warning-text',warning);
 return !!choice&&(choice.action==='omit'||!validateAIStatement(choice.text));
}
function syncPlan(ok,s,t){
 if(!ok){state.plan=null;show('templatePlan',false);$('experimental').checked=false;return;}
 const old=state.plan;
 const experimental=s.profile.tier!=='adapter'||t.profile.tier!=='adapter';
 if(!old||old.source!==state.source||old.target!==state.target||old.sourcePath!==s.path||old.targetPath!==t.path){
  $('experimental').checked=false;
  state.plan={source:state.source,target:state.target,sourcePath:s.path,targetPath:t.path,experimental};
 }
 show('templatePlan');
 const p=t.profile;
 const layouts={'frontmatter':'Frontmatter environment','maketitle-before-abstract':'Title before abstract','maketitle-after-abstract':'Title after abstract','automatic':'Automatic title layout','standard':'Standard title block'};
 const authors={standard:'combined authors',individual:'individual authors',institute:'institute-linked authors',structured:'structured authors'};
 text('planStatus',experimental?'Experimental mapping':'Established adapter');
 $('planStatus').classList.toggle('required',experimental);
 text('planDescription',experimental?'This template has no established adapter. We can still generate a draft using the structure detected in the selected example.':'A recognized adapter is available. You can optionally try the template-driven engine instead.');
 text('planClass',p.className+(p.style?' · '+p.style:''));
 text('planFrontmatter',(layouts[p.layout]||p.layout)+' · '+authors[p.authorPattern]);
 text('planAbstract',p.abstractForm+' abstract · '+p.keywordForm+' keywords');
 text('planBib',p.bibliography+' · '+(p.twoColumn?'two-column':'single-column inferred'));
 text('experimentalTitle',experimental?'Generate experimental conversion draft':'Use experimental template-driven conversion');
 text('experimentalDescription',experimental?'Confirm that you understand the draft requires manual review.':'Optional: infer the layout from the uploaded sample instead of the established adapter.');
 show('experimentalWarning',experimental||$('experimental').checked);
 $('experimental').disabled=state.busy;
}
function refresh(){
 const both=!!(state.source&&state.target),s=selected('source'),t=selected('target');
 const ok=!!(both&&s&&t);
 syncPlan(ok,s,t);
 syncAIReview(ok);
 const ready=aiReady();
 const approved=!state.plan?.experimental||$('experimental').checked;
 $('convert').disabled=state.busy||!ok||!ready||!approved;
 for(const control of document.querySelectorAll('input[name=aiStatement],#aiStatementText'))control.disabled=state.busy;
 $('step1').className='step '+(both?'done':'current');
 $('step2').className='step '+(both?'current':'');
 $('step3').className='step '+(state.result?'current':'');
 if(state.result)$('step2').className='step done';
 const mode=document.querySelector('input[name=mode]:checked').value;
 $('withholdAcknowledgments').disabled=mode==='final';
 $('withholdAcknowledgments').closest('label').style.opacity=mode==='final'?'0.55':'1';
 $('redactLinks').disabled=mode==='final';
 $('redactLinks').closest('label').style.opacity=mode==='final'?'0.55':'1';
 text('actionHint',state.busy?'Processing files on this device…':!both?'Upload both ZIP files to begin.':!ok?'Choose valid main documents.':!approved?'Confirm experimental conversion before continuing.':!ready?'Review the AI-use statement option before converting.':'Both projects loaded. Conversion runs locally in your browser.');
}
function renderFile(kind){
 const f=state[kind],d=$(kind+'Drop');
 show(kind+'Details',!!f);d.classList.toggle('loaded',!!f);
 text(kind+'DropLabel',f?'Replace '+(kind==='source'?'source':'template')+' ZIP':kind==='source'?'Drop source ZIP here':'Drop target template ZIP here');
 if(!f){$(kind+'Main').replaceChildren();refresh();return;}
 text(kind+'Name',f.name);text(kind+'Meta',f.inspection.totalFiles+' files · '+fmt(f.bytes)+' archive size');
 $(kind+'Main').replaceChildren();
 for(const candidate of f.inspection.candidates){const o=document.createElement('option');o.value=candidate.path;o.textContent=candidate.path;$(kind+'Main').append(o);}
 updateDetected(kind);refresh();
}
async function load(kind,file){
 if(state.busy)return;
 error('fileError','');invalidate();
 if(!file)return;
 state.busy=true;refresh();text(kind+'DropLabel','Reading ZIP…');
 try{
  if(file.size>MAX_TOTAL)throw Error('ZIP exceeds the 180 MiB input limit.');
  const b=new Uint8Array(await file.arrayBuffer()),files=await readZip(b),inspection=projectInfo(files);
  if(!inspection.candidates.length)throw Error('No .tex file contains a document class and document environment. Export the complete project or template ZIP.');
  state[kind]={name:file.name||'Sample.zip',bytes:b.length,files,inspection};
 }catch(e){state[kind]=null;error('fileError',(kind==='source'?'Source: ':'Target: ')+e.message);}
 finally{state.busy=false;renderFile(kind);}
}
for(const kind of ['source','target']){
 $(kind+'Input').addEventListener('change',e=>load(kind,e.target.files[0]));
 const drop=$(kind+'Drop');
 for(const n of ['dragenter','dragover'])drop.addEventListener(n,e=>{e.preventDefault();drop.classList.add('dragging')});
 for(const n of ['dragleave','drop'])drop.addEventListener(n,e=>{e.preventDefault();drop.classList.remove('dragging')});
 drop.addEventListener('drop',e=>load(kind,e.dataTransfer.files[0]));
 $(kind+'Clear').addEventListener('click',()=>{if(state.busy)return;state[kind]=null;$(kind+'Input').value='';invalidate();renderFile(kind);});
 $(kind+'Main').addEventListener('change',()=>{invalidate();updateDetected(kind);refresh()});
}
document.querySelectorAll('input[name=mode],#redactLinks,#fitDisplays,#withholdAcknowledgments,#removeSpacing,#reflowTables,#hideLinkBorders,#experimental').forEach(el=>el.addEventListener('change',()=>{invalidate();refresh()}));
document.querySelectorAll('input[name=aiStatement]').forEach(el=>el.addEventListener('change',()=>{invalidate();refresh()}));
$('aiStatementText').addEventListener('input',()=>{invalidate();refresh()});

async function demo(custom=false){
 if(state.busy)return;
 const s=new Map([['paper.tex',encode(String.raw`\documentclass[journal]{IEEEtran}
\usepackage{amsmath}
\usepackage{cite}
\usepackage{graphicx}
\begin{document}
\title{An Illustrative Research Manuscript}
\author{Sample Author\thanks{Example Institute}}
\maketitle
\begin{abstract}
This synthetic paper demonstrates how template conversion preserves scientific content.
\end{abstract}
\begin{IEEEkeywords}example, formatting, validation\end{IEEEkeywords}
\section{Introduction}\label{sec:intro}
An illustrative reference \cite{example2026}.
\section{Results}
\input{sections/results}
\begin{figure*}[t]
\centering
\fbox{\rule{0pt}{35mm}\rule{0.7\linewidth}{0pt}}
\caption{A demonstration figure.}\label{fig:demo}
\end{figure*}
See Figure~\ref{fig:demo}.
\bibliographystyle{IEEEtran}
\bibliography{references}
\end{document}`)],
 ['sections/results.tex',encode(String.raw`\begin{equation}
x = 2 + 3
\end{equation}
\begin{table}[t]
\caption{Synthetic example values.}\label{tab:demo}
\centering
\begin{tabular}{lc}
Item & Value \\ \hline
A & 0.71 \\
B & 0.82 \\
\end{tabular}
\end{table}
Table~\ref{tab:demo} demonstrates preserved data.`)],
 ['references.bib',encode('@article{example2026, title={Illustrative reference for a synthetic demo}, author={Example, A.}, year={2026}, journal={Demo only}}')]
 ]);
 const t=new Map([['template.tex',encode(String.raw`\documentclass[11pt]{article}
\usepackage{times}
\usepackage{hyperref}
\title{Sample venue template}
\author{Template authors}
\begin{document}
\maketitle
\begin{abstract}Replace this sample abstract.\end{abstract}
\section{Example}Replace this sample text.
\subsection*{AI use statement}
This section is required for this synthetic demonstration. Authors should describe their actual AI use.
\bibliographystyle{plain}
\bibliography{example}
\end{document}`)]]);
 if(custom){
  const sample=String.raw`\documentclass[11pt]{independentvenue}
\usepackage{times}
\title{Sample venue title}
\author{Template author}
\begin{document}
\maketitle
\begin{abstract}Template abstract.\end{abstract}
\keywords{template, example}
\section{Example}Template-only text.
\bibliographystyle{plain}
\end{document}`;
  t.set('template.tex',encode(sample));
  t.set('independentvenue.cls',encode(String.raw`\NeedsTeXFormat{LaTeX2e}
\ProvidesClass{independentvenue}[Synthetic example]
\LoadClass{article}
\newcommand{\keywords}[1]{\par\noindent\textbf{Keywords: }#1\par}
\endinput`));
 }
 await load('source',new File([makeZip(s)],'synthetic-manuscript.zip',{type:'application/zip'}));
 await load('target',new File([makeZip(t)],custom?'synthetic-custom-template.zip':'synthetic-article-template.zip',{type:'application/zip'}));
 $('converter').scrollIntoView({behavior:'smooth'});
}
$('demoTop').addEventListener('click',()=>demo());$('demoButton').addEventListener('click',()=>demo());$('demoUniversal').addEventListener('click',()=>demo(true));
function list(id,items){const el=$(id);el.replaceChildren();for(const item of items){const li=document.createElement('li');li.textContent=item;el.append(li)}}
function updateBadge(r){
 const needsReview=!!(r.log?.errors||r.log?.warnings)||r.diagnostics.length>0||r.conversionMode==='experimental'||r.checks.some(x=>!x.ok)||r.warnings.some(w=>/^Unresolved|^Possible undefined|^Duplicate labels|^The original manuscript|^Overleaf upload|^The target template requires an AI-use statement|^AI-use statement still contains|^Kept \d+ complex or nonstandard/.test(w));
 text('resultBadge',r.log?.errors?'Compiler log · errors detected':r.conversionMode==='experimental'?'Experimental draft · review required':needsReview?'Draft generated · issues to review':'Draft generated · checks preserved');$('resultBadge').classList.toggle('review',needsReview);
}
function renderResult(){
 const {report:r,preview}=state.result;
 text('resultTitle',r.title);text('resultSource',r.source.family);text('resultTarget',r.target.family);text('resultSourceClass',r.source.style||r.source.className);text('resultTargetClass',r.target.style||r.target.className);
 text('resultPassed',r.checks.filter(x=>x.ok).length+' / '+r.checks.length);text('resultFiles',r.files.length);text('resultFileSize',fmt(state.result.archive.size)+' ZIP · verified');
 state.result.scan=scanSubmission(state.result.files,r,state.result.original);
 clearLog();
 $('logPanel').open=false;
 text('preflightStatus',r.diagnostics.length?r.diagnostics.length+' static finding'+(r.diagnostics.length===1?'':'s'):'No preflight findings');
 $('preflightStatus').classList.toggle('needs-review',!!r.diagnostics.length);
 renderFindings('staticIssues',r.diagnostics);
 const body=$('checks');body.replaceChildren();
 for(const check of r.checks){
  const tr=document.createElement('tr');for(const value of [check.name,check.before,check.after]){const td=document.createElement('td');td.textContent=value;tr.append(td)}
  const td=document.createElement('td'),badge=document.createElement('span');badge.className=check.ok?'pass':'warn';badge.textContent=check.ok?'Preserved':'Review';td.append(badge);tr.append(td);body.append(tr);
 }
 list('warnings',r.warnings);list('changes',r.notes);list('fileList',r.files);text('mainPath',r.main);
 selectTab('converted');show('results');refresh();
 $('results').scrollIntoView({behavior:'smooth',block:'start'});
}
function selectTab(tab){
 for(const id of ['tabConverted','tabOriginal']){const chosen=(id==='tabConverted')===(tab==='converted');$(id).classList.toggle('selected',chosen);$(id).setAttribute('aria-selected',String(chosen))}
 text('preview',state.result?(tab==='converted'?state.result.preview:state.result.original):'');
}
$('tabConverted').addEventListener('click',()=>selectTab('converted'));
$('tabOriginal').addEventListener('click',()=>selectTab('original'));
$('convert').addEventListener('click',async()=>{
 if(!state.source||!state.target||state.busy||!aiReady()||state.plan?.experimental&&!$('experimental').checked)return;
 const statementChoice=aiChoice();
 invalidate();state.busy=true;refresh();$('convert').classList.add('busy');text('convert','Converting…');
 // Yield before scanning so the progress state paints.
 await new Promise(r=>setTimeout(r,30));
 try{
  state.result=convert(state.source.files,state.target.files,$('sourceMain').value,$('targetMain').value,{mode:document.querySelector('input[name=mode]:checked').value,redactLinks:$('redactLinks').checked,withholdAcknowledgments:$('withholdAcknowledgments').checked,fitDisplays:$('fitDisplays').checked,removeSpacing:$('removeSpacing').checked,reflowTables:$('reflowTables').checked,hideLinkBorders:$('hideLinkBorders').checked,experimental:$('experimental').checked,aiStatement:statementChoice});
  const packaged=await makeProjectZip(state.result.files,state.result.report.main);
  state.result.archive=packaged.archive;
  state.result.report.warnings.push(...packaged.warnings);
  state.result.report.notes.push('ZIP export verified by decompressing and comparing every file byte-for-byte.');
  renderResult();
 }catch(e){state.result=null;show('results',false);error('conversionError',e.message||'Conversion could not be completed.');}
 finally{state.busy=false;$('convert').classList.remove('busy');text('convert','Convert manuscript');refresh();}
});
function download(blob,name){
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.rel='noopener';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
$('downloadZip').addEventListener('click',()=>{if(!state.result)return;try{download(state.result.archive,'converted-'+state.result.report.target.family.toLowerCase()+'-'+state.result.report.mode+'.zip')}catch(e){error('conversionError',e.message);$('conversionError').scrollIntoView();}});
$('downloadReport').addEventListener('click',()=>{if(state.result)download(new Blob([reportMarkdown(state.result.report)],{type:'text/markdown'}),'conversion-report.md')});
refresh();

function renderFindings(id,issues,omitted=0){
 const container=$(id);
 container.replaceChildren();
 for(const issue of issues.slice(0,100)){
  const item=document.createElement('li'),name=document.createElement('strong'),hint=document.createElement('p');
  item.className='issue-'+issue.severity;
  name.textContent=(issue.severity==='error'?'Error · ':'Warning · ')+describe(issue);
  hint.textContent=issue.hint;
  item.append(name,hint);
  container.append(item);
 }
 const remaining=omitted+Math.max(0,issues.length-100);
 if(remaining){
  const item=document.createElement('li');
  item.textContent=remaining+' additional findings omitted from this view.';
  container.append(item);
 }
}

let layoutReview=null,layoutPage=0;
const layoutPageSize=6;
const filters={
 all:['All groups',()=>true],overflow:['Overflow',x=>!x.loose],spacing:['Loose spacing',x=>x.loose],
 tables:['Tables',x=>x.kind==='Table'],figures:['Figures',x=>x.kind==='Figure'],
 math:['Equations',x=>x.kind==='Equation'],prose:['Paragraphs',x=>x.kind==='Paragraph'],
 unplaced:['No source match',x=>!x.file]
};
function renderLayout(review){
 layoutReview=review;
 if(!review.rows.length)return;
 text('layoutSummary',layoutSummary(review));
 text('layoutHelp',review.caution+(review.omitted?' '+review.omitted+' additional notices omitted. Check the full log.':''));
 const menu=$('layoutFilter');
 menu.replaceChildren();
 for(const [key,[name,accept]] of Object.entries(filters)){
  const n=review.rows.filter(accept).length;
  if(n)menu.add(new Option(name+' ('+n+')',key));
 }
 show('layoutPanel');
 displayLayout(0);
}
function displayLayout(page){
 if(!layoutReview)return;
 const rows=layoutReview.rows.filter(filters[$('layoutFilter').value][1]);
 const list=$('layoutList');
 const start=page*layoutPageSize,end=Math.min(start+layoutPageSize,rows.length);
 if(page<0||start>=rows.length)return;
 layoutPage=page;
 list.replaceChildren();
 for(const x of rows.slice(start,end)){
  const item=document.createElement('li'),head=document.createElement('div');
  const title=document.createElement('strong'),amount=document.createElement('span');
  title.textContent=(x.kind==='Unresolved'?'':x.kind+' · ')+x.title;
  amount.textContent=x.loose?'Spacing':points(x.amount);
  head.append(title,amount);
  if(!x.loose)item.className='excess';
  const loc=document.createElement('p'),hint=document.createElement('p');
  loc.className='layout-location';
  loc.textContent=[x.file,x.range,x.basis,x.count+' notice'+(x.count===1?'':'s')].filter(Boolean).join(' · ');
  hint.textContent=x.hint;
  item.append(head,loc,hint);
  if(x.file){
   const details=document.createElement('details'),label=document.createElement('summary'),pre=document.createElement('pre');
   label.textContent='Inspect converted source';
   details.append(label,pre);
   details.addEventListener('toggle',()=>{
    if(!details.open||pre.textContent||!details.isConnected)return;
    const lines=decode(state.result.files.get(x.file)).replace(/\r\n?/g,'\n').split('\n');
    const from=Math.max(1,x.line-2),to=Math.min(lines.length,x.end+2);
    pre.tabIndex=0;
    pre.setAttribute('aria-label','Converted source around '+x.range);
    for(let i=from;i<=to;i++){
     if(to-from>16&&i===from+7){pre.append('…\n');i=to-7;}
     const row=document.createElement(i>=x.line&&i<=x.end?'mark':'span');
     const s=lines[i-1];
     row.textContent=String(i).padStart(4)+'  '+s.slice(0,400)+(s.length>400?'…':'')+'\n';
     pre.append(row);
    }
    const mark=pre.querySelector('mark');
    if(mark)pre.scrollTop=Math.max(0,mark.getBoundingClientRect().top-pre.getBoundingClientRect().top-48);
   });
   item.append(details);
  }
  list.append(item);
 }
 text('layoutShowing','Groups '+(start+1)+'–'+end+' of '+rows.length);
 $('layoutPrev').disabled=!page;
 $('layoutNext').disabled=end===rows.length;
 show('layoutPages',rows.length>layoutPageSize);
}
$('layoutFilter').addEventListener('change',()=>displayLayout(0));
for(const [id,step] of [['layoutPrev',-1],['layoutNext',1]]){
 $(id).addEventListener('click',()=>{
  displayLayout(layoutPage+step);
  $('layoutShowing').focus();
 });
}
$('layoutSave').addEventListener('click',()=>{
 if(layoutReview)download(new Blob([layoutMarkdown(layoutReview)],{type:'text/markdown'}),'layout-review.md');
});

// Bind comparisons to the most recent successful layout export. A pending file
// read must not revive a report after an edit, new download or project change.
let comparisonCopy=null,comparisonResult=null,afterRevision=0;
const pageRevision={compare:0,resume:0};
function pageInputs(prefix){
 return {limit:$(prefix+'Limit').value,original:$(prefix+'OriginalCount').value,adjusted:$(prefix+'AdjustedCount').value};
}
function refreshBudget(prefix,data){
 const box=$(prefix+'Budget');
 box.replaceChildren();
 delete box.dataset.check;
 show(prefix+'AdjustedField',!!data);
 $(prefix+'OriginalCount').placeholder=(data?.before.pages||(prefix==='compare'&&state.result?.report.log?.pages)||'')+' total in log';
 $(prefix+'AdjustedCount').placeholder=data?data.after.pages+' total in log':'From log';
 if(!data)return;
 const check=checkPageLimit(data,pageInputs(prefix));
 if(!check)return;
 box.dataset.check=check.status;
 if(check.message){box.textContent=check.message;return;}
 for(const line of [check.basis,check.first,check.second,check.advice]){
  if(!line)continue;
  const el=document.createElement(line===check.second?'strong':'span');
  el.textContent=line;
  box.append(el);
 }
}
function syncOriginal(){
 $('compareLimit').value=$('pageLimit').value;
 $('compareOriginalCount').value=$('pageCount').value;
}
function clearComparison(keepCopy=false,keepText=false){
 afterRevision++;
 comparisonResult=null;
 $('compareAdjustedCount').value='';
 refreshBudget('compare',null);
 if(!keepCopy){
  comparisonCopy=null;
  show('packageArea',false);
  text('packageStatus','');
  $('savePackage').disabled=false;
 }
 if(!keepText){
  $('afterText').value='';
  $('afterPaste').open=false;
 }
 $('afterInput').value='';
 text('afterName','Up to 4 MiB');
 $('compareRows').replaceChildren();
 $('compareMetrics').replaceChildren();
 text('compareStatus','');
 if(!keepCopy)text('copyName','');
 $('compareStatus').classList.remove('attention');
 $('runCompare').disabled=!$('afterText').value.trim();
 show('clearAfter',!!$('afterText').value);
 show('comparePanel',!!comparisonCopy);
 show('compareResults',false);
 show('compareMore',false);
}
function compareProblem(message){
 text('compareStatus',message);
 $('compareStatus').classList.add('attention');
 show('clearAfter');
}
function appendComparisonRows(prefix,view){
 if(!view)return;
 const end=Math.min(view.visible+8,view.list.length);
 for(;view.visible<end;view.visible++){
  const [status,label,before,after]=view.list[view.visible];
  const entry=document.createElement('li'),badge=document.createElement('strong'),name=document.createElement('span'),loc=document.createElement('p');
  badge.textContent=status;
  badge.className=status==='Remaining · larger'?'increase':view.result.rows[view.visible].status;
  name.textContent=label;
  loc.textContent=[before==='—'?'':'Original · '+before,after==='—'?'':'Adjusted · '+after].filter(Boolean).join('  →  ');
  entry.append(badge,name,loc);
  $(prefix+'Rows').append(entry);
 }
 show(prefix+'More',end<view.list.length);
}
function showComparison(prefix,data,message,caution=comparisonCaution){
  const view={result:data,list:comparisonRows(data),visible:0};
  const {counts:c}=data;
  text(prefix+'Status',message+' · '+comparisonSummary(data));
  $(prefix+'Status').classList.toggle('attention',!!(data.pageDelta>0||data.worsened||c.new||c.manualBefore||c.manualAfter));
  for(const [label,before,after] of comparisonMetrics(data)){
   const cell=document.createElement('div'),heading=document.createElement('span'),values=document.createElement('strong');
   heading.textContent=label;
   values.textContent=before+' → '+after;
   if(after>before)cell.className='increase';
   cell.append(heading,values);
   $(prefix+'Metrics').append(cell);
  }
  appendComparisonRows(prefix,view);
  text(prefix+'Caution',caution);
  if(prefix==='resume'){
   const help=$('compareBudgetHelp').textContent;
   text('resumeBudgetHelp',data.pageSettings?'Review the saved page settings for this venue. '+help:help);
   $('resumeLimit').value=data.pageSettings?.limit??'';
   $('resumeOriginalCount').value=data.pageSettings?.original??'';
  }
  refreshBudget(prefix,data);
  show(prefix+'Add',prefix==='resume'?data.checksumVerified:!!comparisonCopy?.inputs);
  $(prefix+'Add').disabled=false;
  text(prefix+'AddStatus','');
  show(prefix+'Results');
  return view;
}
function compareAdjusted(raw){
 const result=state.result,copy=comparisonCopy;
 if(!result||!copy||!resizePlan)return;
 try{
  const data=compareLayoutLogs($('logText').value,raw,result.report,result.scan,resizePlan,copy.ids,copy.spans,copy.exportId);
  comparisonResult=showComparison('compare',data,'Export ID matched');
  comparisonResult.adjusted=raw;
  show('clearAfter');
 }catch(e){compareProblem(e.message);}
}
$('compareMore').addEventListener('click',()=>appendComparisonRows('compare',comparisonResult));
$('compareSave').addEventListener('click',()=>{
 if(comparisonResult)download(new Blob([comparisonMarkdown(comparisonResult.result,pageInputs('compare'))],{type:'text/markdown'}),'layout-comparison.md');
});
// Save only on request. A delayed operation cannot download a stale comparison.
async function saveRecovery(inputs,button,status,current){
 if(!inputs||!current())return;
 const prefix=button==='savePackage'?'compare':'resume';
 const revision=pageRevision[prefix];
 $(button).disabled=true;
 $(status).classList.remove('attention');
 text(status,'Verifying the original log and both downloads…');
 try{
  const file=await createRecoveryPackage(inputs.original,inputs.before,inputs.layout,pageInputs(prefix));
  if(!current()||revision!==pageRevision[prefix])return;
  const name='layout-recovery-'+inputs.id+'.zip';
  download(file,name);
  text(status,'Prepared '+name+'. Reopen “Resume a layout comparison” with this ZIP and the adjusted log.');
 }catch(e){
  if(!current()||revision!==pageRevision[prefix])return;
  $(status).classList.add('attention');
  text(status,e.message||'Could not prepare the package. Keep the four separate files.');
 }finally{if(current())$(button).disabled=false;}
}
$('savePackage').addEventListener('click',()=>{
 const copy=comparisonCopy;
 saveRecovery(copy?.inputs,'savePackage','packageStatus',()=>copy===comparisonCopy);
});

// Recovery stays independent of the current conversion and last export.
const recoveryFields=['resumeOriginal','resumeBefore','resumeLayout','resumeAfter','resumeBundle'].map($);
let recoveryRevision=0,recoveredView=null;
function resetRecovery(){
 recoveryRevision++;
 recoveredView=null;
 for(const key of ['Limit','OriginalCount','AdjustedCount'])$('resume'+key).value='';
 refreshBudget('resume',null);
 text('resumeStatus','');
 text('resumePackStatus','');
 $('resumePack').disabled=false;
 show('resumePackArea',false);
 $('resumeStatus').classList.remove('attention');
 $('resumeRows').replaceChildren();
 $('resumeMetrics').replaceChildren();
 show('resumeResults',false);
 const required=$('resumeByPackage').checked?['resumeBundle','resumeAfter']:['resumeOriginal','resumeBefore','resumeLayout','resumeAfter'];
 $('resumeRun').disabled=required.some(key=>!$(key).files.length);
}
for(const el of [...recoveryFields,$('resumeLegacy')])el.addEventListener('change',resetRecovery);
function clearRecovery(){
 for(const el of recoveryFields)el.value='';
 $('resumeLegacy').checked=false;
 resetRecovery();
}
function recoveryMode(){
 const bundled=$('resumeByPackage').checked;
 show('resumeBundleFields',bundled);
 show('resumeLogNote',bundled);
 for(const key of ['resumeOriginalFields','resumeLayoutField','resumeLegacyField'])show(key,!bundled);
 text('resumeIntro',bundled?'Choose the recovery ZIP and the full log from compiling its adjusted project. Files stay on this device.':'Choose the exact project ZIPs you downloaded and their full compiler logs. Files stay on this device.');
 text('resumeLimits',bundled?'Adjusted log up to 4 MiB':'Up to 180 MiB per ZIP and 4 MiB per log');
 clearRecovery();
}
for(const key of ['resumeByPackage','resumeSeparate'])$(key).addEventListener('change',recoveryMode);
recoveryMode();
$('resumePack').addEventListener('click',()=>{
 const view=recoveredView;
 saveRecovery(view?.inputs,'resumePack','resumePackStatus',()=>view===recoveredView);
});
$('resumeClear').addEventListener('click',clearRecovery);
window.addEventListener('pagehide',clearRecovery);
$('resumeMore').addEventListener('click',()=>appendComparisonRows('resume',recoveredView));
$('resumeSave').addEventListener('click',()=>{
 if(recoveredView)download(new Blob([comparisonMarkdown(recoveredView.result,pageInputs('resume'))],{type:'text/markdown'}),'layout-comparison.md');
});
$('resumeRun').addEventListener('click',async()=>{
 resetRecovery();
 if($('resumeRun').disabled)return;
 const revision=recoveryRevision,legacy=$('resumeLegacy').checked;
 const bundled=$('resumeByPackage').checked;
 const [original,before,layout,after,bundle]=recoveryFields.map(el=>el.files[0]);
 $('resumeRun').disabled=true;
 text('resumeStatus','Checking the downloads and rebuilding the layout edits…');
 try{
  if((!bundled&&before.size>LOG_LIMIT)||after.size>LOG_LIMIT)throw Error('Each compiler log must be 4 MiB or smaller.');
  const [left,right]=await Promise.all([bundled?null:before.text(),after.text()]);
  if(revision!==recoveryRevision)return;
  const opened=bundled?await openPackage(bundle,right):await openDownloads(original,left,layout,right,legacy);
  const data=opened.result;
  if(revision!==recoveryRevision)return;
  const message=data.checksumVerified?'Checksum, files and export ID matched':'No saved checksum. Reconstructed files and export ID matched';
  recoveredView=showComparison('resume',data,message,'Edits made outside the supplied ZIPs cannot be ruled out. '+comparisonCaution);
  recoveredView.opened=opened;
  if(!bundled&&data.checksumVerified){
   recoveredView.inputs={original,before:left,layout,id:/^OT-Layout-Copy: ([0-9a-f]{8})/m.exec(right)?.[1]||'saved'};
   show('resumePackArea');
  }
  if(!data.checksumVerified)$('resumeStatus').classList.add('attention');
 }catch(e){
  if(revision!==recoveryRevision)return;
  text('resumeStatus',e.message||'Unable to read the selected files.');
  $('resumeStatus').classList.add('attention');
 }finally{if(revision===recoveryRevision)$('resumeRun').disabled=false;}
});
$('afterText').addEventListener('input',()=>clearComparison(true,true));
$('clearAfter').addEventListener('click',()=>clearComparison(true));
$('runCompare').addEventListener('click',()=>{
 clearComparison(true,true);
 compareAdjusted($('afterText').value);
});
$('afterInput').addEventListener('change',async e=>{
 const file=e.target.files[0];
 if(!file||!comparisonCopy)return;
 clearComparison(true);
 const revision=afterRevision;
 text('afterName',file.name);
 show('clearAfter');
 if(file.size>LOG_LIMIT)return compareProblem('Choose an adjusted log up to 4 MiB.');
 text('compareStatus','Reading adjusted log…');
 try{
  const raw=await file.text();
  if(revision!==afterRevision)return;
  compareAdjusted(raw);
 }catch{if(revision===afterRevision)compareProblem('Unable to read the adjusted log. Paste its text instead.');}
});

let resizePlan=null,resizeRevision=0;
function selectedSizes(){
 return [...$('sizeList').querySelectorAll('input:checked')].map(c=>c.value);
}
function updateSizes(){
 resizeRevision++;
 clearComparison();
 const ids=selectedSizes(),n=ids.length;
 const sizing=resizePlan.changes.some(c=>c.kind!=='Equation'&&ids.includes(c.id));
 const math=resizePlan.changes.some(c=>c.kind==='Equation'&&ids.includes(c.id));
 text('sizeDownload',math||!resizePlan.setup?'Download layout ZIP':'Download resized ZIP');
 if(resizePlan.setup)text('sizeSetupLabel',(sizing?'Included':'Only for tables and figures')+' · main file before line '+resizePlan.at);
 text('sizeCount',n+' of '+resizePlan.changes.length+' selected');
 text('sizeStatus','');
 $('sizeDownload').disabled=!n;
}
function renderSizes(plan){
 show('sizePanel');
 const math=plan.changes.some(c=>c.kind==='Equation');
 const sizing=!!plan.setup;
 text('sizeIntro',plan.reason||[
  math?'Break long equations across lines at the original font size.':'',
  sizing?'Tables and figures wider than the available line scale proportionally to 98% of its width.':''
 ].filter(Boolean).join(' '));
 if(!plan.changes.length)return;
 resizePlan=plan;
 text('sizeWarning',['Check the PDF and page count after compiling.',math?'Verify the math, numbering and references.':'',sizing?'Check table and figure text size.':''].filter(Boolean).join(' '));
 text('sizeManual',plan.note||'');
 show('sizeManual',!!plan.note);
 show('sizeSetupDetails',sizing);
 $('sizeSetupDetails').open=false;
 text('sizeSetup',plan.setup);
 for(const c of plan.changes){
  const item=document.createElement('li'),label=document.createElement('label');
  const choice=document.createElement('input'),title=document.createElement('strong'),meta=document.createElement('span');
  choice.type='checkbox';choice.value=c.id;
  choice.addEventListener('change',updateSizes);
  title.textContent=c.kind+' · '+points(c.amount)+' over';
  const loc=c.start===c.end?'line '+c.start:'lines '+c.start+'–'+c.end;
  meta.textContent=c.file+' · '+loc+' · '+c.basis;
  label.append(choice,title,meta);
  item.append(label);
  item.dataset.kind=c.kind;
  if(c.kind==='Equation'){
   const method=document.createElement('p');
   method.textContent=c.method+' · '+c.rows+' lines';
   item.append(method);
  }
  if(c.span){
   const mode=document.createElement('select'),option=document.createElement('label'),note=document.createElement('p');
   option.className='size-mode';option.append('Table width',mode);
   mode.add(new Option('Fit current column','fit'));
   mode.add(new Option('Use both columns','span'));
   mode.dataset.id=c.id;
   const explain=()=>{note.textContent=mode.value==='span'
    ?'Change table to table* on lines '+c.span.first+' and '+c.span.last+'. The table may move and increase the page count. Scale only if wider than both columns.'
    :'Keep the current placement. Wide tables can shrink considerably.';};
   mode.addEventListener('change',()=>{explain();updateSizes();});
   explain();
   item.append(option,note);
  }
  const details=document.createElement('details'),summary=document.createElement('summary');
  summary.textContent='Preview source changes';
  details.append(summary);
  for(const [heading,value] of [['Before',c.before],['After',c.after]]){
   const block=document.createElement('pre'),caption=document.createElement('strong');
   caption.textContent=heading;block.tabIndex=0;block.setAttribute('aria-label',heading);
   if(heading==='After'&&c.kind==='Equation'){
    for(const part of value.split(/(\\(?:begin|end)\{gathered\}|\\\\|\{\}(?=[+\-\\]))/g)){
     if(part==='\\\\'||part==='{}'||/^\\(?:begin|end)\{gathered\}$/.test(part)){
      const mark=document.createElement('mark');mark.textContent=part;block.append(mark);
     }else block.append(part);
    }
   }else if(heading==='After'){
    const pos=value.indexOf(c.before);
    const prefix=document.createElement('mark'),suffix=document.createElement('mark');
    prefix.textContent=value.slice(0,pos);suffix.textContent=value.slice(pos+c.before.length);
    block.append(prefix,c.before,suffix);
   }else block.textContent=value;
   details.append(caption,block);
  }
  item.append(details);
  $('sizeList').append(item);
 }
 show('sizeControls');
 updateSizes();
}
$('sizeDownload').addEventListener('click',async()=>{
 const plan=resizePlan,result=state.result,revision=resizeRevision,ids=selectedSizes();
 if(!plan||!result||!ids.length)return;
 const current=()=>revision===resizeRevision&&result===state.result&&plan===resizePlan;
 $('sizeDownload').disabled=true;
 try{
  const spans=[...$('sizeList').querySelectorAll('select')].filter(s=>s.value==='span'&&ids.includes(s.dataset.id)).map(s=>s.dataset.id);
  const {files,exportId}=plan.exportCopy(ids,spans);
  const {archive}=await makeProjectZip(files,result.report.main);
  if(!current())return;
  const math=plan.changes.some(c=>c.kind==='Equation'&&ids.includes(c.id));
  const name=(math?'converted-layout-':'converted-resized-')+exportId.slice(0,8)+'.zip';
  const recoverable=!!globalThis.crypto?.subtle;
  const before=$('logText').value;
  const saved=recoverable?await sealLayout(archive,result.archive,before):archive;
  if(!current())return;
  download(saved,name);
  clearComparison();
  const inputs=recoverable?{original:result.archive,before,layout:saved,id:exportId.slice(0,8)}:null;
  comparisonCopy={ids,spans,exportId,inputs};
  show('packageArea',recoverable);
  text('copyName',name);
  syncOriginal();
  show('comparePanel');
  text('sizeStatus',recoverable?'Copy prepared with a recovery checksum. Compare its next build below.':'Copy prepared without recovery. Compare it in this tab or open the offline app to enable recovery.');
 }catch(e){if(current())text('sizeStatus',e.message);}
 finally{if(current())$('sizeDownload').disabled=false;}
});

function resetAnalysis(){
 resizeRevision++;
 clearComparison();
 resizePlan=null;
 show('sizePanel',false);
 show('sizeControls',false);
 $('sizeList').replaceChildren();
 for(const id of ['sizeIntro','sizeManual','sizeWarning','sizeStatus','sizeCount','sizeSetupLabel','sizeSetup'])text(id,'');
 $('sizeDownload').disabled=true;
 layoutReview=null;
 show('layoutPanel',false);
 $('layoutList').replaceChildren();
 $('layoutFilter').replaceChildren();
 text('layoutSummary','');
 text('layoutShowing','');
 text('layoutHelp','');
 logRevision++;
 if(state.result){delete state.result.report.log;updateReadiness();}
 $('logIssues').replaceChildren();
 text('logStatus','');
 $('logStatus').classList.remove('needs-review');
 show('logCaution',false);
 activePlan=null;
 $('repairList').replaceChildren();
 show('repairPanel',false);
 text('repairStatus','');
 $('analyzeLog').disabled=!$('logText').value.trim();
 show('clearLog',!!$('logText').value);
}
function clearLog(){
 if($('logText').value||state.result?.report.log)$('pageCount').value='';
 $('logText').value='';
 $('logInput').value='';
 text('logFileName','Up to 4 MiB');
 resetAnalysis();
}
function logError(message){
 text('logStatus',message);
 $('logStatus').classList.add('needs-review');
 show('clearLog');
}
async function analyzeCurrentLog(){
 if(!state.result)return;
 resetAnalysis();
 const revision=logRevision;
 try{
  const log=analyzeLog($('logText').value);
  if(!log.recognized){logError(logSummary(log));return;}
  state.result.report.log=log;
  updateReadiness();
  text('logStatus',logSummary(log));
  $('logStatus').classList.toggle('needs-review',!!(log.errors||log.warnings));
  renderLayout(analyzeLayout(log,state.result.scan,state.result.report));
  renderFindings('logIssues',log.issues,log.omitted);
  show('logCaution');
  if(log.errors){
   const result=state.result;
   const plan=await planTemplateRepairs(result.files,result.report,$('logText').value);
   if(revision===logRevision&&result===state.result)renderRepairs(result,plan);
  }else if(layoutReview.rows.some(x=>!x.loose&&x.axis==='horizontal'&&['Equation','Table','Figure'].includes(x.kind))){
   const result=state.result;
   const plan=await planResizes(result.files,result.report,$('logText').value);
   if(revision===logRevision&&result===state.result)renderSizes(plan);
  }
 }catch(e){if(revision===logRevision)logError(e.message);}
}
$('logText').addEventListener('input',()=>{
 if(state.result?.report.log)$('pageCount').value='';
 resetAnalysis();
 $('logInput').value='';
 text('logFileName','Up to 4 MiB');
});
$('clearLog').addEventListener('click',clearLog);
$('analyzeLog').addEventListener('click',analyzeCurrentLog);
$('logInput').addEventListener('change',async e=>{
 const file=e.target.files[0];
 if(!file||!state.result)return;
 clearLog();
 const revision=logRevision;
 text('logFileName',file.name);
 show('clearLog');
 if(file.size>LOG_LIMIT)return logError('Choose a log up to 4 MiB.');
 try{
  const raw=await file.text();
  if(revision!==logRevision)return;
  if(!raw.trim()||raw.includes('\0'))return logError('Choose a nonempty plain-text log.');
  $('logText').value=raw;
  analyzeCurrentLog();
 }catch{if(revision===logRevision)logError('Unable to read this log. Try pasting its text.');}
});

let activePlan=null;
function selectedRepairs(){
 return [...$('repairList').querySelectorAll('input:checked')].map(x=>x.value);
}
function repairSelection(){
 const ids=selectedRepairs();
 text('repairCount',activePlan?.changes.length?ids.length+' of '+activePlan.changes.length+' selected':'');
 $('repairZip').disabled=$('repairNotes').disabled=!ids.length;
 text('repairStatus','');
}
function renderRepairs(result,plan){
 activePlan=plan;
 show('repairPanel');
 show('repairActions',plan.changes.length>0);
 text('repairTitle',plan.changes.length?'Suggested repairs':'Manual review needed');
 text('repairIntro',plan.reason||plan.profile+' · Choose edits for '+result.report.main+'. Confirm the template permits these packages.');
 for(const item of plan.changes){
  const row=document.createElement('label'),box=document.createElement('input'),desc=document.createElement('span');
  box.type='checkbox';box.value=item.id;box.checked=true;
  box.addEventListener('change',repairSelection);
  function part(tag,value,cls=''){
   const el=document.createElement(tag);el.textContent=value;
   if(cls)el.className=cls;
   desc.append(el);
  }
  part('strong',item.title);
  part('small',item.trigger+' · '+item.file+' · line '+item.line+(item.inferred?' (file inferred)':''));
  part('small',(item.before?'Replace line ':'Insert before line ')+item.at+' in '+result.report.main);
  if(item.before)part('code','− '+item.before,'repair-before');
  part('code','+ '+item.after,'repair-after');
  part('small',item.effect);
  row.append(box,desc);
  $('repairList').append(row);
 }
 repairSelection();
}
$('repairNotes').addEventListener('click',()=>{
 const ids=selectedRepairs();
 if(!activePlan||!ids.length)return;
 const lines=['# Proposed preamble changes','','Overleaf Transform v2.16.0 · '+activePlan.profile,'',
  'These edits apply to a separate copy. Line numbers refer to the original main file.',''];
 for(const c of activePlan.changes)if(ids.includes(c.id)){
  lines.push('## '+c.title,'',c.before?'Replace line '+c.at+' containing <code>'+c.before+'</code>.':'Insert before line '+c.at+'.',
   '','    '+c.after,'',c.effect,'');
 }
 lines.push('Recompile the adjusted ZIP. Check the new log and PDF. The original readiness report covers the unadjusted ZIP only.');
 download(new Blob([lines.join('\n')+'\n'],{type:'text/markdown'}),'repair-notes.md');
});
$('repairZip').addEventListener('click',async()=>{
 const result=state.result,revision=logRevision,plan=activePlan,ids=selectedRepairs();
 if(!result?.report.log||!plan?.changes.length||!ids.length)return;
 $('repairZip').disabled=true;
 try{
  const files=plan.apply(ids);
  const {archive}=await makeProjectZip(files,result.report.main);
  if(revision!==logRevision||state.result!==result||plan!==activePlan||selectedRepairs().join()!==ids.join())return;
  download(archive,ids.length===1&&ids[0]==='font'?'converted-font-fallback.zip':'converted-adjusted.zip');
  text('repairStatus','Copy prepared. Recompile it and inspect the PDF. The checklist and conversion report still describe the original ZIP.');
 }catch(e){
  if(revision===logRevision&&state.result===result)text('repairStatus',e.message);
 }finally{if(activePlan===plan)$('repairZip').disabled=!selectedRepairs().length;}
});

function updateReadiness(){
 const result=state.result;
 if(!result?.scan)return;
 const {report:r,scan}=result;
 const review=assessReadiness(r,scan,{limit:$('pageLimit').value,count:$('pageCount').value});
 result.review=review;
 $('pageCount').placeholder=r.log?.pages?String(r.log.pages)+' total in log':'From log';
 text('readySummary',review.summary);
 text('readyScope',review.coverage);
 const needs=review.sections.some(s=>['block','review'].includes(s.state));
 $('readySummary').classList.toggle('needs-review',needs);
 if(needs&&!r.log?.errors&&r.conversionMode!=='experimental'){
  text('resultBadge','Draft generated · issues to review');
  $('resultBadge').classList.add('review');
 }else updateBadge(r);
 const rows=$('readinessRows');
 rows.replaceChildren();
 for(const s of review.sections){
  const row=document.createElement(s.items.length?'details':'div');
  row.className='ready-row ready-'+s.state;
  const top=document.createElement(s.items.length?'summary':'div');
  top.className='ready-heading';
  const title=document.createElement('strong'),status=document.createElement('span'),summary=document.createElement('span');
  summary.className='ready-note';
  title.textContent=s.title;
  status.textContent=s.status+(s.items.length?' · '+(s.items.length+s.omitted):'');
  summary.textContent=s.summary;
  top.append(title,status);
  row.append(top);
  if(s.items.length){
   // Keep guidance visible when details are collapsed.
   top.append(summary);
   const issues=document.createElement('ul');
   issues.className='diagnostic-list';
   for(const d of s.items){
    const item=document.createElement('li');
    item.textContent=[locationOf(d,r,true),d.message].filter(Boolean).join(' — ');
    issues.append(item);
   }
   if(s.omitted){
    const item=document.createElement('li');
    item.textContent=s.omitted+' further findings omitted. Inspect the project and log.';
    issues.append(item);
   }
   row.append(issues);
  }else row.append(summary);
  rows.append(row);
 }
}
function budgetChanged(prefix,savedField){
 if(savedField){
  pageRevision[prefix]++;
  text(prefix==='resume'?'resumePackStatus':'packageStatus','');
 }
 refreshBudget(prefix,(prefix==='resume'?recoveredView:comparisonResult)?.result);
}
for(const id of ['pageLimit','pageCount'])$(id).addEventListener('input',()=>{
 syncOriginal();
 updateReadiness();
 budgetChanged('compare',true);
});
for(const prefix of ['compare','resume']){
 for(const key of ['Limit','OriginalCount','AdjustedCount']){
  $(prefix+key).addEventListener('input',()=>{
   const savedField=key!=='AdjustedCount';
   if(prefix==='compare'&&savedField){
    $('pageLimit').value=$('compareLimit').value;
    $('pageCount').value=$('compareOriginalCount').value;
    updateReadiness();
   }
   budgetChanged(prefix,savedField);
  });
 }
}
$('downloadReadiness').addEventListener('click',()=>{
 if(!state.result?.review)return;
 const {review,report}=state.result;
 download(new Blob([readinessMarkdown(review,report)],{type:'text/markdown'}),'submission-readiness.md');
});

// Keep summaries separate from the editable comparison and recovery inputs.
// Replacing the board also invalidates any unfinished verification.
let board=emptyOptions();
const pdfReview=installReview((id,choice)=>{
 const row=board.rows.find(r=>r.id===id);
 if(!row)return false;
 board={...board,choice:choice==='left'?'Original':row.name,inspected:row.name};
 updateRanks();
 return true;
},download);
const optionFields=[
 ['Rank','rank'],['PDF pages','pages'],['Counted pages','manual'],['Venue limit','fit'],
 ['Overflows','overflow'],['New notices','added'],['Larger overflows','worse'],
 ['Other warnings','other'],['Loose spacing','spacing'],['To review','review'],['Decision','choice']
];
function optionButton(label,name,handler){
 const button=document.createElement('button');
 button.type='button';
 button.textContent=label;
 button.className='button small '+(label==='Remove'?'textbtn':'secondary');
 button.setAttribute('aria-label',label+' '+name);
 button.addEventListener('click',handler);
 return button;
}
function updateRanks(){
 const result=rankOptions(board);
 text('optionsAdvice',result.message);
 $('optionsAdvice').dataset.status=result.provisional&&result.winner?'provisional':result.status;
 text('optionsReview',result.note||'');
 show('optionsReview',!!result.note);
 $('optionsTable').classList.toggle('provisional',!!result.provisional);
 text('optionsChoice',board.choice?'Your choice · '+board.choice+(board.inspected?' · PDFs reviewed with '+board.inspected:''):'No copy chosen');
 const table=$('optionsTable');
 result.rows.forEach((row,i)=>{
  for(const line of table.rows)line.cells[i+1].classList.toggle('preferred',row.name===result.winner);
  optionFields.forEach(([,field],j)=>{
   const cell=table.rows[j+1].cells[i+1];
   if(field==='choice'){
    const selected=board.choice===row.name;
    cell.firstChild.setAttribute('aria-pressed',String(selected));
    cell.firstChild.textContent=selected?'Chosen':'Choose';
   }else if(field!=='manual'){
    cell.textContent=field==='review'?reviewLabel(row):field==='rank'?(row.rank?'#'+row.rank:'—'):row[field]??'—';
   }
  });
 });
}
function renderOptions(next){
 board={...next,inspected:null};
 pdfReview.sync(board.rows);
 const n=board.rows.length;
 text('optionCount',n?' · '+(n-1)+' of 3 added':'');
 show('optionsClear',!!n);
 show('optionsBody',!!n);
 $('optionsLimit').value=board.limit;
 const table=$('optionsTable');
 table.replaceChildren();
 if(!n){
  text('optionsAdvice','');
  text('optionsReview','');
  text('optionsChoice','');
  return;
 }
 const head=table.createTHead().insertRow(),body=table.createTBody();
 function heading(line,label,scope){
  const cell=document.createElement('th');
  cell.scope=scope;
  cell.textContent=label;
  line.append(cell);
  return cell;
 }
 heading(head,'Layout','col');
 for(const row of board.rows){
  const cell=heading(head,row.name,'col');
  const details=document.createElement('small');
  details.textContent=row.description;
  cell.append(details);
  if(row.id){
   const code=document.createElement('small');
   code.textContent='ZIP · '+row.id.slice(0,8);
   cell.append(optionButton('Review PDFs',row.name,()=>pdfReview.review(row.id)));
   cell.append(code,optionButton('Remove',row.name,()=>renderOptions(removeOption(board,row.name))));
  }
 }
 for(const [label,field] of optionFields){
  const line=body.insertRow();
  heading(line,label,'row');
  board.rows.forEach((row,i)=>{
   const cell=line.insertCell();
   if(field==='manual'){
    const input=document.createElement('input');
    input.type='text';
    input.inputMode='numeric';
    input.autocomplete='off';
    input.setAttribute('aria-label',row.name+' counted pages');
    input.value=row.manual;
    input.placeholder=row.pages+' total';
    input.addEventListener('input',()=>{
     board={...board,inspected:null,choice:null,rows:board.rows.map((r,k)=>k===i?{...r,manual:input.value}:r)};
     updateRanks();
    });
    cell.append(input);
   }else if(field==='choice'){
    cell.append(optionButton('Choose',row.name,()=>{
     board={...board,inspected:null,choice:board.choice===row.name?null:row.name};
     updateRanks();
    }));
   }
  });
 }
 updateRanks();
}
text('optionsCriteria',criteria);
$('optionsLimit').addEventListener('input',()=>{
 board={...board,inspected:null,choice:null,limit:$('optionsLimit').value.trim()};
 updateRanks();
});
$('optionsLoad').addEventListener('click',()=>{
 $('resumePanel').open=true;
 clearRecovery();
 $('resumePanel').scrollIntoView({block:'start'});
 $($('resumeByPackage').checked?'resumeBundle':'resumeOriginal').focus({preventScroll:true});
});
$('optionsReset').addEventListener('click',()=>{
 renderOptions({...board,choice:null,rows:board.rows.map(r=>({...r,manual:''}))});
});
$('optionsSave').addEventListener('click',()=>{
 if(board.rows.length)download(new Blob([optionsMarkdown(board)+(board.choice&&board.inspected?'\nAuthor confirmed visual review of Original and '+board.inspected+'. PDF identity was not verified.\n':'')],{type:'text/markdown'}),'layout-options.md');
});
function clearOptions(){renderOptions(emptyOptions());}
$('optionsClear').addEventListener('click',clearOptions);
window.addEventListener('pagehide',clearOptions);
for(const prefix of ['resume','compare']){
 const button=$(prefix+'Add');
 const current=()=>prefix==='resume'?recoveredView:comparisonResult;
 button.addEventListener('click',async()=>{
  const view=current(),snapshot=board,input=comparisonCopy?.inputs;
  if(!view)return;
  button.disabled=true;
  text(prefix+'AddStatus','Checking this copy…');
  try{
   const opened=view.opened||await openDownloads(input.original,input.before,input.layout,view.adjusted);
   if(view!==current())return;
   if(board!==snapshot)throw Error('The comparison changed. Add this layout again.');
   const next=addOption(board,opened,pageInputs(prefix));
   pdfReview.register(next.rows.at(-1),opened.result,sourceIndex(opened));
   renderOptions(next);
   text(prefix+'AddStatus','');
   $('optionsPanel').open=true;
   $('optionsPanel').scrollIntoView({block:'start'});
   $('optionsPanel').querySelector('summary').focus({preventScroll:true});
  }catch(e){
   if(view===current())text(prefix+'AddStatus',e.message||'Unable to compare this copy.');
  }finally{if(view===current())button.disabled=false;}
 });
}
