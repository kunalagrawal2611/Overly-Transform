import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {readZip,makeZip,makeProjectZip,overleafUploadWarnings,encode,decode} from '../docs/zip.mjs';
import {projectInfo,convert,inspectAIStatement,validateAIStatement,reportMarkdown} from '../docs/engine.mjs';
const latex=String.raw;
const source=new Map([
 ['paper.tex',encode(latex`\documentclass[journal]{IEEEtran}
\usepackage{amsmath}
\usepackage{graphicx}
\usepackage{cite}
\begin{document}
\title{Example Research Paper}
\author{A. Researcher\thanks{Example University}}
\maketitle
\begin{abstract}A short abstract.\end{abstract}
\section{Introduction}\label{sec:intro}
This cites a paper \cite{paper2020} and refers to Section~\ref{sec:intro}.
\url{https://github.com/example/research}
\input{sections/results}
\begin{figure*}[t]\includegraphics{data/figure.png}\caption{An example.}\label{fig:one}\end{figure*}
\begin{table*}[t]\caption{Results}\begin{tabular}{lc}Model & Score\\ A & 0.81\\\end{tabular}\end{table*}
\bibliographystyle{IEEEtran}
\bibliography{main}
\end{document}`)],
 ['sections/results.tex',encode(latex`\section{Results}
\begin{equation}x=3\end{equation}
A result with \cite{paper2020}.`)],
 ['data/figure.png',new Uint8Array([137,80,78,71,13,10,26,10])],
 ['main.bib',encode('@article{paper2020, title={Paper},author={Someone},year={2020}}')],
 ['unused.pdf',encode('not included')]
]);
const target=new Map([
 ['example.tex',encode(latex`\documentclass{article}
\usepackage{iclr2027_conference,times}
\usepackage{hyperref}
\title{Template example}
\begin{document}
\maketitle
\section{Example}
\subsection*{AI use statement}
This section is required.
\bibliographystyle{iclr2027_conference}
\bibliography{example}
\end{document}`)],
 ['iclr2027_conference.sty',encode(latex`\ProvidesPackage{iclr2027_conference}`)],
 ['iclr2027_conference.bst',encode('example style')]
]);
assert.equal(projectInfo(source).candidates[0].path,'paper.tex');
let r=convert(source,target,'paper.tex','example.tex');
assert.equal(r.report.target.family,'ICLR');
assert(r.preview.includes('\\author{Anonymous authors}'));
assert(r.preview.includes('\\citep{paper2020}'));
assert(!r.preview.includes('Example University'));
assert(!r.preview.includes('github.com/example'));
assert(!r.preview.includes('Template example'));
assert(r.preview.includes('\\begin{figure}[t]'));
assert(r.preview.includes('\\bibliographystyle{iclr2027_conference}'));
assert(r.files.has('sections/results.tex')&&r.files.has('data/figure.png')&&r.files.has('main.bib'));
assert(!r.files.has('unused.pdf'));
assert(r.report.checks.every(c=>c.ok),JSON.stringify(r.report.checks));
const archived=await readZip(await makeZip(r.files).arrayBuffer());
assert.equal(decode(archived.get('paper.tex')),r.preview);
console.log('PASS synthetic ZIP roundtrip, adapter, anonymous source, dependency following, citation and figure checks');
const [sp,tp,destination]=process.argv.slice(2);
if(sp&&tp){
 const s=await readZip(await fs.readFile(sp)),t=await readZip(await fs.readFile(tp)),a=projectInfo(s).candidates,b=projectInfo(t).candidates;
 console.log('Real project candidates:',a.map(x=>[x.path,x.family]),b.map(x=>[x.path,x.family]));
 r=convert(s,t,a[0].path,b[0].path);
 console.log('Actual source audit',r.report.checks,r.report.warnings,r.report.files);
 assert(r.report.checks.every(c=>c.ok));
 assert(r.report.files.some(x=>x.endsWith('.bib')));
 assert(r.report.files.some(x=>x.endsWith('iclr2027_conference.sty')));
 const archive=await (await makeProjectZip(r.files,r.report.main)).archive.arrayBuffer();
 if(destination)await fs.writeFile(destination,new Uint8Array(archive));
}
// Adapter-mode and input-boundary checks.
const named=convert(source,target,'paper.tex','example.tex',{mode:'final'});
assert(named.preview.includes('\\iclrfinalcopy')&&named.preview.includes('A. Researcher'));
const neurips=new Map([
 ['sample.tex',encode(String.raw`\documentclass{article}
\usepackage[final]{neurips_2027}
\begin{document}\title{Sample}\maketitle\bibliographystyle{plainnat}\end{document}`)],
 ['neurips_2027.sty',encode('test template support')]
]);
assert(!convert(source,neurips,'paper.tex','sample.tex').preview.includes('[final]'));
assert(convert(source,neurips,'paper.tex','sample.tex',{mode:'final'}).preview.includes('[final]'));
const ieee=new Map([['template.tex',encode(String.raw`\documentclass[conference]{IEEEtran}
\begin{document}\title{Example}\maketitle\bibliographystyle{IEEEtran}\end{document}`)]]);
assert(convert(source,ieee,'paper.tex','template.tex').preview.includes('\\documentclass[conference]{IEEEtran}'));
const unsupported=new Map([['sample.tex',encode(String.raw`\documentclass{acmart}\begin{document}Test\end{document}`)]]);
assert.throws(()=>convert(source,unsupported,'paper.tex','sample.tex'),/No adapter/);
assert.throws(()=>makeZip(new Map([['../escape.tex',encode('bad')]])),/Unsafe ZIP path/);
const blob=makeZip(new Map([['test.tex',encode('valid')]])),corrupt=new Uint8Array(await blob.arrayBuffer());corrupt[38]^=1;
await assert.rejects(()=>readZip(corrupt),/integrity check failed/);
console.log('PASS ICLR final mode, NeurIPS mode, IEEE target, unsupported class, unsafe path and corrupt ZIP rejection.');

// Export regression: real DEFLATE, conventional folder records, root main first,
// independent archive readers can read the generated project.
const exportFixture=new Map([['paper.tex',encode('\\documentclass{article}\n'.repeat(100))],['data/figure.png',new Uint8Array([137,80,78,71,13,10,26,10])]]);
const pkg=await makeProjectZip(exportFixture,'paper.tex');
const compressed=await readZip(await pkg.archive.arrayBuffer(),{preservePaths:true});
assert.deepEqual(compressed, new Map([['paper.tex',exportFixture.get('paper.tex')],['data/figure.png',exportFixture.get('data/figure.png')]]));
assert(pkg.archive.size < makeZip(exportFixture).size);
assert.equal(pkg.warnings.length,0);
assert(overleafUploadWarnings(new Map(Array.from({length:181},(_,i)=>[i+'.tex',encode('a')])),1,'0.tex').some(x=>x.includes('180')));
assert(overleafUploadWarnings(new Map([['paper.tex',encode('bad 😀')]]),1,'paper.tex').some(x=>x.includes('unsupported text')));
const nested=await makeProjectZip(new Map([['sub/paper.tex',encode('a')]]),'sub/paper.tex');
assert(nested.warnings.some(x=>x.includes('nested')));
console.log('PASS compressed project export, byte-for-byte roundtrip, and upload preflight.');

// Named author layout: preserve metadata in a width-limited paragraph for
// tabular-based target styles. Only remove the exact IEEE example exceptions.
const authorList=latex`A. First Researcher, B. Second Researcher, C. Third Researcher, D. Fourth Researcher, E. Fifth Researcher\thanks{Corresponding author}% source comment
\thanks{Example University (e-mail: example@example.org)}%
`;
const longSource=new Map(source);
longSource.set('paper.tex',encode(decode(source.get('paper.tex'))
 .replace(latex`\usepackage{cite}`,latex`\usepackage{cite}
\hyphenation{op-tical net-works semi-conduc-tor IEEE-Xplore}
\hyphenation{re-search}`)
 .replace(latex`\author{A. Researcher\thanks{Example University}}`,()=>latex`\author{`+authorList+'}')));
const wrapped=convert(longSource,target,'paper.tex','example.tex',{mode:'final'});
assert(wrapped.preview.includes(latex`\author{\parbox[t]{0.94\textwidth}{\raggedright`));
assert(wrapped.preview.includes(authorList));
assert(wrapped.preview.includes(latex`\hyphenation{re-search}`));
assert(!wrapped.preview.includes('IEEE-Xplore'));
assert(!convert(longSource,target,'paper.tex','example.tex').preview.includes('A. First Researcher'));
assert(convert(longSource,ieee,'paper.tex','template.tex',{mode:'final'}).preview.includes('IEEE-Xplore'));
assert(convert(longSource,neurips,'paper.tex','sample.tex',{mode:'final'}).preview.includes(latex`\parbox[t]{0.94\textwidth}{\centering`));
const separate=new Map(source);
separate.set('paper.tex',encode(decode(source.get('paper.tex')).replace(latex`\author{A. Researcher\thanks{Example University}}`,()=>latex`\author{A. Researcher\and B. Researcher}`)));
assert(convert(separate,target,'paper.tex','example.tex',{mode:'final'}).preview.includes(latex`\author{A. Researcher\And B. Researcher}`));
console.log('PASS named author wrapping, original metadata, safe boilerplate removal, anonymous mode, and venue separators.');

// Regard explicit IEEE affiliation descriptions as unmarked affiliation text,
// not as additional footnotes of the last author.
const correspondenceSource=new Map(source);
const correspondenceBlock=latex`\author{A. Researcher, B. Researcher$^*$\thanks{$^*$Corresponding author}%
\thanks{A. Researcher is with Example University (e-mail: a@example.org).}%
\thanks{B. Researcher is with Example Institute (e-mail: b@example.org).}%
}`;
correspondenceSource.set('paper.tex',encode(decode(source.get('paper.tex')).replace(latex`\author{A. Researcher\thanks{Example University}}`,()=>correspondenceBlock)));
for(const [t,m] of [[target,'example.tex'],[neurips,'sample.tex']]){
 const fixed=convert(correspondenceSource,t,'paper.tex',m,{mode:'final'});
 assert(fixed.preview.includes(latex`B. Researcher\thanks{Corresponding author}`));
 assert(!fixed.preview.includes('$^*$'));
 assert(fixed.preview.includes(latex`\\[3pt]{\normalfont\small A. Researcher is with Example University (e-mail: a@example.org).}`));
 assert(fixed.preview.includes(latex`\\[3pt]{\normalfont\small B. Researcher is with Example Institute (e-mail: b@example.org).}`));
 assert.equal((fixed.preview.match(/\\thanks\{/g)||[]).length,1);
 const anon=convert(correspondenceSource,t,'paper.tex',m);
 assert(!anon.preview.includes('a@example.org')&&!anon.preview.includes('b@example.org'));
}
assert(convert(correspondenceSource,ieee,'paper.tex','template.tex',{mode:'final'}).preview.includes(correspondenceBlock));
// Standard article supplies its own corresponding-author footnote symbol;
// do not duplicate the IEEE manual star or discard affiliation footnotes.
const articleTarget=new Map([['sample.tex',encode(latex`\documentclass{article}\begin{document}\title{Sample}\author{Sample}\maketitle\bibliographystyle{plain}\end{document}`)]]);
const articleCorrespondence=convert(correspondenceSource,articleTarget,'paper.tex','sample.tex',{mode:'final'});
assert(articleCorrespondence.preview.includes(latex`B. Researcher\thanks{Corresponding author}`));
assert(!articleCorrespondence.preview.includes('$^*$'));
assert(articleCorrespondence.preview.includes(latex`\thanks{A. Researcher is with Example University (e-mail: a@example.org).}`));
assert(articleCorrespondence.preview.includes(latex`\thanks{B. Researcher is with Example Institute (e-mail: b@example.org).}`));
assert.equal((articleCorrespondence.preview.match(/\\thanks\{/g)||[]).length,3);
assert(articleCorrespondence.preview.includes('}%\n}')); // preserve line break after trailing TeX comment
assert(convert(source,target,'paper.tex','example.tex').preview.includes(latex`\maketitle`+'\n'+latex`\suppressfloats[t]`));
assert(!articleCorrespondence.preview.includes(latex`\suppressfloats[t]`));
// Unknown and substantive notes remain untouched.
const otherNotes=new Map(source);
otherNotes.set('paper.tex',encode(decode(source.get('paper.tex')).replace(latex`\author{A. Researcher\thanks{Example University}}`,()=>latex`\author{A. Researcher\thanks{Equal contribution}, B. Researcher\thanks{Funding from Example Foundation}}`)));
assert(convert(otherNotes,target,'paper.tex','example.tex',{mode:'final'}).preview.includes(latex`A. Researcher\thanks{Equal contribution}, B. Researcher\thanks{Funding from Example Foundation}`));
console.log('PASS single corresponding-author marker, affiliation relocation, unknown footnote preservation, and review-mode anonymity.');

// AI disclosure is an explicit opt-in, with a verbatim user-editable draft.
const aiReview=inspectAIStatement(source,target,'paper.tex','example.tex');
assert.equal(aiReview.needed,true);
assert.equal(aiReview.requirement,'required');
assert(aiReview.templateText.includes('This section is required.'));
assert(aiReview.proposed.includes('[Complete the AI-use disclosure'));
const notReviewed=convert(source,target,'paper.tex','example.tex');
assert(!notReviewed.preview.includes('AI use statement'));
assert.equal(notReviewed.report.aiStatement.status,'not-reviewed');
assert(notReviewed.report.warnings.some(w=>w.includes('requires an AI-use statement')));
const aiText=latex`\subsection*{AI use statement}
The authors used editing tools only to improve grammar. The authors reviewed all edits.`;
const approved=convert(source,target,'paper.tex','example.tex',{aiStatement:{action:'include',text:aiText}});
assert(approved.preview.includes(aiText));
assert.equal(approved.report.aiStatement.status,'included');
assert(approved.preview.indexOf(aiText)<approved.preview.indexOf(latex`\bibliography{main}`));
assert(reportMarkdown(approved.report).includes('**AI-use statement:** included (required)'));
const omitted=convert(source,target,'paper.tex','example.tex',{aiStatement:{action:'omit',text:aiText}});
assert(!omitted.preview.includes(aiText)&&!omitted.preview.includes('AI use statement'));
assert.equal(omitted.report.aiStatement.status,'omitted');
assert(omitted.report.warnings.some(w=>w.includes('You chose to omit it')));
assert.throws(()=>convert(source,target,'paper.tex','example.tex',{aiStatement:{action:'include',text:'  '}}),/Enter the LaTeX statement/);
assert(validateAIStatement(latex`\end{document}`));
const placeholder=convert(source,target,'paper.tex','example.tex',{aiStatement:{action:'include',text:aiReview.proposed}});
assert(placeholder.report.warnings.some(w=>w.includes('editable placeholder')));
const existingSource=new Map(source);
existingSource.set('sections/results.tex',encode(decode(source.get('sections/results.tex'))+'\n'+aiText));
assert.equal(inspectAIStatement(existingSource,target,'paper.tex','example.tex').existing,true);
const kept=convert(existingSource,target,'paper.tex','example.tex',{aiStatement:{action:'include',text:'Should not duplicate'}});
assert.equal(kept.report.aiStatement.status,'preserved');
assert(decode(kept.files.get('sections/results.tex')).includes(aiText));
assert(!kept.preview.includes('Should not duplicate'));
const optionalTarget=new Map(target);
optionalTarget.set('example.tex',encode(decode(target.get('example.tex')).replace('This section is required.','This section is optional.')));
assert.equal(inspectAIStatement(source,optionalTarget,'paper.tex','example.tex').requirement,'optional');
assert(!convert(source,optionalTarget,'paper.tex','example.tex',{aiStatement:{action:'omit'}}).report.warnings.some(w=>w.includes('requires an AI-use statement')));
const unrelatedTarget=new Map(target);
unrelatedTarget.set('example.tex',encode(decode(target.get('example.tex')).replace('This section is required.',latex`Suggested text.\section{Other instructions}This section is required.`)));
assert.equal(inspectAIStatement(source,unrelatedTarget,'paper.tex','example.tex').requirement,'unclear');
const commentTarget=new Map(target);
commentTarget.set('example.tex',encode(decode(target.get('example.tex')).replace(latex`\subsection*{AI use statement}`,'% '+latex`\subsection*{AI use statement}`)));
assert.equal(inspectAIStatement(source,commentTarget,'paper.tex','example.tex').needed,false);
assert.equal(inspectAIStatement(source,ieee,'paper.tex','template.tex').needed,false);
console.log('PASS required/optional detection, no silent insertion, exact approved text, omission warning, empty/invalid edit rejection, and existing disclosure preservation.');

// The table planner analyzes top-level separators only and preserves all cells.
const textRows=latex`\toprule
 & Description & Other source \cite{paper2020} & Reference \cite{paper2020}\\
\midrule
Long descriptive label & several words describing a complex research procedure & a short description & yes\\
Second label & {one \& two} with \textbf{important findings} & no & yes\\
Third label & more detailed context and a long descriptive value & no & yes\\
Fourth label & another detailed phrase describing the result & maybe & yes\\
\bottomrule`;
const numericRows=latex`\toprule
Model & Score & Value\\
\midrule
A long model label & 0.91 & \textbf{0.82}\\
Another model & 0.81 & 0.62\\
\multicolumn{3}{l}{\textit{Reference methods}}\\
C & 0.75 & 0.70\\
\bottomrule`;
const complexRows=latex`\multicolumn{2}{c}{Spanning header} & C\\
A & B & C\\`;
const wrapTable=(spec,rows)=>latex`\begin{table*}\caption{Test layout}\resizebox{\textwidth}{!}{\begin{tabular}{`+spec+'}\n'+rows+'\n'+latex`\end{tabular}}\end{table*}`;
const tabSource=new Map(source);
tabSource.set('paper.tex',encode(decode(source.get('paper.tex')).replace(latex`\bibliographystyle{IEEEtran}`,()=>wrapTable('lccc',textRows)+'\n'+wrapTable('lcc',numericRows)+'\n'+wrapTable('lcc',complexRows)+'\n'+latex`\bibliographystyle{IEEEtran}`)));
const tables=convert(tabSource,target,'paper.tex','example.tex',{mode:'final'});
assert(tables.preview.includes(latex`\renewcommand{\arraystretch}{1.20}\setlength{\extrarowheight}{1pt}`));
assert(tables.preview.includes(latex`\renewcommand{\arraystretch}{1.12}`));
assert(tables.preview.includes(latex`\begin{tabularx}{\linewidth}{>{\raggedright\arraybackslash}Xcc}`));
assert(tables.preview.includes(textRows.replaceAll(latex`\cite{`,latex`\citep{`)));
assert(tables.preview.includes(numericRows));
assert(tables.preview.includes(latex`\resizebox{\textwidth}{!}{\begin{tabular}{lcc}`+'\n'+complexRows));
assert(tables.report.warnings.some(w=>w.includes('complex or nonstandard')));
assert(tables.report.checks.every(c=>c.ok),JSON.stringify(tables.report.checks));
let weights=[...tables.preview.matchAll(/\\hsize=(\d+\.\d+)\\hsize/g)].map(m=>Number(m[1]));
assert.equal(weights.length,4);
assert(Math.abs(weights.reduce((x,y)=>x+y,0)-4)<.0001);
assert(new Set(weights).size>1);
assert(weights[2]>=.96&&weights[3]>=.96);
assert(tables.preview.includes(latex`\hypersetup{hidelinks}`));
const noReflow=convert(tabSource,target,'paper.tex','example.tex',{mode:'final',reflowTables:false,hideLinkBorders:false});
assert(!noReflow.preview.includes(latex`\begin{tabularx}`));
assert(!noReflow.preview.includes(latex`\hypersetup{hidelinks}`));
console.log('PASS adaptive table widths, numeric alignment, spacing, exact cells, full-span headings, unsafe partial spans, and optional clean links.');

// Template-driven conversion is explicitly enabled for unfamiliar layouts.
// These are synthetic structural examples, not redistributed venue templates.
const lncs=new Map([['sample.tex',encode(latex`\documentclass[runningheads]{llncs}
\usepackage{graphicx}
\begin{document}
\title{Template-only title}
\author{Template Author\inst{1} \and Template Person\inst{2}}
\institute{Template Institution A \and Template Institution B}
\maketitle
\begin{abstract}Template-only abstract.
\keywords{Template keyword \and Another keyword}
\end{abstract}
\section{Example}Template-only body.
\bibliographystyle{splncs04}
\bibliography{sample}
\end{document}`)],['llncs.cls',encode('synthetic class file')],['splncs04.bst',encode('synthetic bibliography')]])
const els=new Map([['sample.tex',encode(latex`\documentclass[preprint,12pt]{elsarticle}
\begin{document}
\begin{frontmatter}
\title{Example title}
\author[lab]{Template Author}
\affiliation[lab]{organization={Template laboratory},city={Example}}
\begin{abstract}Template abstract.\end{abstract}
\begin{keyword}Template keyword \sep Test\end{keyword}
\end{frontmatter}
\section{Example}Template body.
\bibliographystyle{elsarticle-num}
\bibliography{example}
\end{document}`)],['elsarticle.cls',encode('synthetic class file')],['elsarticle-num.bst',encode('synthetic bibliography')]])
const sn=new Map([['sample.tex',encode(latex`\documentclass[pdflatex,sn-mathphys-num]{sn-jnl}
\begin{document}
\title{Example}
\author*[1]{\fnm{Template} \sur{Person}}
\affil[1]{\orgname{Template Institute}}
\abstract{Template abstract}
\keywords{Template keyword}
\maketitle
\section{Example}Template body.
\bibliography{example}
\end{document}`)],['sn-jnl.cls',encode('synthetic class file')]])
const keywordSource=new Map(source);
keywordSource.set('paper.tex',encode(decode(source.get('paper.tex')).replace(latex`\end{abstract}`,()=>latex`\end{abstract}\begin{IEEEkeywords}vision, learning\end{IEEEkeywords}`)));
for(const [template,family] of [[lncs,'Springer LNCS'],[els,'Elsevier'],[sn,'Springer Nature']]){
 const meta=projectInfo(template).candidates[0];
 assert.equal(meta.family,family);
 assert.equal(meta.profile.tier,'experimental');
 const draft=convert(keywordSource,template,'paper.tex','sample.tex',{experimental:true,mode:'anonymous'});
 assert(draft.preview.includes('Example Research Paper')&&draft.preview.includes('A short abstract.'));
 assert(draft.preview.includes('vision')&&draft.preview.includes('learning'));
 assert(!draft.preview.includes('Template Author')&&!draft.preview.includes('Example University')&&!draft.preview.includes('Template-only'));
 assert(draft.report.checks.every(c=>c.ok),JSON.stringify(draft.report.checks));
 assert.equal(draft.report.conversionMode,'experimental');
 assert(draft.files.has(meta.className+'.cls'));
 if(family==='Elsevier'){assert(draft.preview.includes(latex`\begin{frontmatter}`));assert(!draft.preview.includes(latex`\maketitle`));assert(draft.preview.includes(latex`\begin{keyword}`));}
 if(family==='Springer LNCS'){assert(draft.preview.includes(latex`\institute{Affiliations withheld for review}`));assert(draft.preview.includes(latex`\keywords{vision \and learning}`));}
 if(family==='Springer Nature'){assert(draft.preview.includes(latex`\abstract{A short abstract.}`));assert(!draft.preview.includes(latex`\bibliographystyle`));assert(draft.preview.indexOf(latex`\abstract{`)<draft.preview.indexOf(latex`\maketitle`));}
}
assert.throws(()=>convert(source,lncs,'paper.tex','sample.tex'),/experimental/);
const lnNamed=convert(keywordSource,lncs,'paper.tex','sample.tex',{experimental:true,mode:'final'});
assert(lnNamed.preview.includes('A. Researcher')&&lnNamed.preview.includes('Example University'));
const fromLNCS=new Map(lncs);
fromLNCS.set('sample.tex',encode(decode(lncs.get('sample.tex')).replace('Template-only title','Real Test Manuscript').replace('Template Author','First Researcher').replace('Template Person','Second Researcher').replace('Template Institution A','University One').replace('Template Institution B','University Two')));
fromLNCS.set('sample.bib',encode('@article{demo,title={Demo},author={Test},year={2020}}'));
const intoElsevier=convert(fromLNCS,els,'sample.tex','sample.tex',{experimental:true,mode:'final'});
assert(intoElsevier.preview.includes(latex`\author[1]{First Researcher}`));
assert(intoElsevier.preview.includes(latex`\author[2]{Second Researcher}`));
assert(intoElsevier.preview.includes(latex`\affiliation[1]{organization={University One}}`));
assert(intoElsevier.preview.includes(latex`\affiliation[2]{organization={University Two}}`));
const custom=new Map([['example.tex',encode(latex`\documentclass[twocolumn]{customvenue}
\title{Sample-only heading}
\author{Sample-only person}
\begin{document}
\maketitle
\begin{abstract}Sample-only abstract\end{abstract}
\section{Example}Sample-only body.
\bibliographystyle{plain}
\end{document}`)],['customvenue.cls',encode('synthetic class file')]]);
const dynamic=convert(keywordSource,custom,'paper.tex','example.tex',{experimental:true});
assert(dynamic.preview.includes(latex`\documentclass[twocolumn]{customvenue}`));
assert(dynamic.preview.includes(latex`\begin{figure*}`));
assert(dynamic.preview.includes('A short abstract.')&&!dynamic.preview.includes('Sample-only'));
assert(dynamic.report.checks.every(c=>c.ok),JSON.stringify(dynamic.report.checks));
assert(dynamic.report.warnings.some(w=>w.startsWith('Experimental conversion:')));
assert(dynamic.files.has('customvenue.cls'));
console.log('PASS experimental template detection, Springer and Elsevier front matter, linked authors, class-managed bibliography, anonymous identity removal, custom classes and exact manuscript preservation.');

// Official-style package layout: Windows-1252 quotation marks in comments,
// nested .bst files, class-managed bibliography, and IEEE grouped affiliations.
const legacyComment=Uint8Array.from([...encode('% Official-style note: '),0x93,...encode('example'),0x94,13,10]);
const appendBytes=(a,b)=>Uint8Array.from([...a,...b]);
const springerPackage=new Map(sn);
springerPackage.set('sample.tex',appendBytes(legacyComment,encode(decode(sn.get('sample.tex')).replace('\\begin{document}','\\usepackage{algorithm}\n\\usepackage{algorithmicx}\n\\usepackage{algpseudocode}\n\\begin{document}'))));
springerPackage.set('bst/sn-mathphys-num.bst',appendBytes(legacyComment,encode('ENTRY {} {} {}\n')));
const grouped=new Map(source);
grouped.set('paper.tex',encode(decode(source.get('paper.tex')).replace(latex`\author{A. Researcher\thanks{Example University}}`,()=>latex`\author{Alice Researcher, Bob Example, and Carol Scientist$^*$\thanks{$^*$Corresponding author}\thanks{A. Researcher and C. Scientist are with University One (e-mail: alice_r@example.edu; carol@example.edu).}\thanks{B. Example is with University Two (e-mail: bob@example.edu).}}`)));
assert.equal(projectInfo(springerPackage).candidates[0].family,'Springer Nature');
const sv=convert(grouped,springerPackage,'paper.tex','sample.tex',{experimental:true,mode:'final'});
assert(sv.preview.includes(latex`\author[1]{\fnm{Alice} \sur{Researcher}}\email{alice\_r@example.edu}`));
assert(sv.preview.includes(latex`\author[2]{\fnm{Bob} \sur{Example}}\email{bob@example.edu}`));
assert(sv.preview.includes(latex`\author*[1]{\fnm{Carol} \sur{Scientist}}\email{carol@example.edu}`));
assert(sv.preview.includes(latex`\affil*[1]{\orgname{University One}}`));
assert(sv.preview.includes(latex`\affil[2]{\orgname{University Two}}`));
assert(sv.preview.includes(latex`\providecommand{\burl}[1]{\url{#1}}`));
assert(!sv.preview.includes(latex`\usepackage{algorithm}`));
assert(sv.files.has('sn-mathphys-num.bst')&&!sv.files.has('bst/sn-mathphys-num.bst'));
assert(decode(sv.files.get('sn-mathphys-num.bst')).includes('ENTRY {} {} {}'));
assert(!overleafUploadWarnings(sv.files,15000,'paper.tex').some(w=>w.includes('encoding')));
assert(sv.report.checks.every(c=>c.ok));
assert(sv.report.warnings.some(w=>w.includes('Email addresses were mapped')));
const sa=convert(grouped,springerPackage,'paper.tex','sample.tex',{experimental:true,mode:'anonymous'});
assert(!/Alice|Bob|Carol|example\.edu|University One|University Two/.test(sa.preview));
assert(sa.report.checks.every(c=>c.ok));
assert.throws(()=>decode(Uint8Array.from([...encode('% comment\r'),...encode('active '),0x93])),/Non-UTF-8/);
assert.throws(()=>decode(Uint8Array.from([...encode('\\begin{verbatim}\n% '),0x93,...encode('\n\\end{verbatim}')])),/Non-UTF-8/);
console.log('PASS official-style encoding, nested bibliography styles, URL-safe bibliography, structured authors, corresponding affiliation and anonymous mode.');
