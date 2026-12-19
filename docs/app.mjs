import {readZip,makeZip,makeProjectZip,encode} from './zip.mjs';
import {projectInfo,convert,reportMarkdown} from './engine.mjs';
const $=id=>document.getElementById(id);
const state={source:null,target:null,result:null,busy:false};
const fmt=n=>n>=1024*1024?(n/1024/1024).toFixed(1)+' MB':n>=1024?(n/1024).toFixed(1)+' KB':n+' B';
function show(id,on=true){$(id).classList.toggle('hidden',!on)}
function text(id,value){$(id).textContent=value}
function error(id,message){text(id,message||'');show(id,!!message)}
function selected(kind){const info=state[kind];return info?.inspection.candidates.find(c=>c.path===$(kind+'Main').value);}
function updateDetected(kind){
 const meta=selected(kind),el=$(kind+'Detected');
 if(!meta){el.textContent='';return;}
 const ok=kind==='source'?['IEEEtran','article'].includes(meta.className):['ICLR','NeurIPS','IEEE','Article'].includes(meta.family)&&!(meta.family==='Article'&&meta.style);
 el.classList.toggle('unsupported',!ok);
 el.textContent=(ok?'Detected: ':'Adapter unavailable: ')+(meta.style||meta.className)+(meta.title?' · '+meta.title:'');
}
function invalidate(){
 state.result=null;show('results',false);error('conversionError','');
}
function refresh(){
 const both=!!(state.source&&state.target),s=selected('source'),t=selected('target');
 const ok=both&&s&&t&&['IEEEtran','article'].includes(s.className)&&['ICLR','NeurIPS','IEEE','Article'].includes(t.family)&&!(t.family==='Article'&&t.style);
 $('convert').disabled=state.busy||!ok;
 $('step1').className='step '+(both?'done':'current');
 $('step2').className='step '+(both?'current':'');
 $('step3').className='step '+(state.result?'current':'');
 if(state.result)$('step2').className='step done';
 const mode=document.querySelector('input[name=mode]:checked').value;
 $('redactLinks').disabled=mode==='final';
 $('redactLinks').closest('label').style.opacity=mode==='final'?'0.55':'1';
 text('actionHint',state.busy?'Processing files on this device…':!both?'Upload both ZIP files to begin.':!ok?'The selected class or template needs a different adapter.':'Both projects loaded. Conversion runs locally in your browser.');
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
document.querySelectorAll('input[name=mode],#redactLinks,#removeSpacing,#reflowTables').forEach(el=>el.addEventListener('change',()=>{invalidate();refresh()}));

async function demo(){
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
\bibliographystyle{plain}
\bibliography{example}
\end{document}`)]]);
 await load('source',new File([makeZip(s)],'synthetic-manuscript.zip',{type:'application/zip'}));
 await load('target',new File([makeZip(t)],'synthetic-article-template.zip',{type:'application/zip'}));
 $('converter').scrollIntoView({behavior:'smooth'});
}
$('demoTop').addEventListener('click',demo);$('demoButton').addEventListener('click',demo);
function list(id,items){const el=$(id);el.replaceChildren();for(const item of items){const li=document.createElement('li');li.textContent=item;el.append(li)}}
function renderResult(){
 const {report:r,preview}=state.result;
 text('resultTitle',r.title);text('resultSource',r.source.family);text('resultTarget',r.target.family);text('resultSourceClass',r.source.style||r.source.className);text('resultTargetClass',r.target.style||r.target.className);
 text('resultPassed',r.checks.filter(x=>x.ok).length+' / '+r.checks.length);text('resultFiles',r.files.length);text('resultFileSize',fmt(state.result.archive.size)+' ZIP · verified');
 const needsReview=r.checks.some(x=>!x.ok)||r.warnings.some(w=>/^Unresolved|^Possible undefined|^Duplicate labels|^The original manuscript|^Overleaf upload/.test(w));
 text('resultBadge',needsReview?'Draft generated · issues to review':'Draft generated · checks preserved');$('resultBadge').classList.toggle('review',needsReview);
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
 if(!state.source||!state.target||state.busy)return;
 error('conversionError','');state.busy=true;refresh();$('convert').classList.add('busy');text('convert','Converting…');
 // Yield before scanning so the progress state paints.
 await new Promise(r=>setTimeout(r,30));
 try{
  state.result=convert(state.source.files,state.target.files,$('sourceMain').value,$('targetMain').value,{mode:document.querySelector('input[name=mode]:checked').value,redactLinks:$('redactLinks').checked,removeSpacing:$('removeSpacing').checked,reflowTables:$('reflowTables').checked});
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
