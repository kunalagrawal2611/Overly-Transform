import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {readZip,makeZip,makeProjectZip,overleafUploadWarnings,encode,decode} from '../docs/zip.mjs';
import {projectInfo,convert} from '../docs/engine.mjs';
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
// Unknown and substantive notes remain untouched.
const otherNotes=new Map(source);
otherNotes.set('paper.tex',encode(decode(source.get('paper.tex')).replace(latex`\author{A. Researcher\thanks{Example University}}`,()=>latex`\author{A. Researcher\thanks{Equal contribution}, B. Researcher\thanks{Funding from Example Foundation}}`)));
assert(convert(otherNotes,target,'paper.tex','example.tex',{mode:'final'}).preview.includes(latex`A. Researcher\thanks{Equal contribution}, B. Researcher\thanks{Funding from Example Foundation}`));
console.log('PASS single corresponding-author marker, affiliation relocation, unknown footnote preservation, and review-mode anonymity.');
