import assert from 'node:assert/strict';
import {fontRepair,convert,reportMarkdown} from '../docs/engine.mjs';
import {analyzeLog,logSummary,LOG_LIMIT} from '../docs/diagnostics.mjs';
import {decode,encode,makeProjectZip,readZip} from '../docs/zip.mjs';
import {articleTemplate,stressManuscript} from './stress-fixture.mjs';
const tex=String.raw;
const run=(src,target=articleTemplate(),opts={})=>convert(src,target,'paper.tex','sample.tex',opts);

for(const count of [24,120]){
 const src=stressManuscript(count);
 const original=structuredClone(src);
 for(const two of [false,true])for(const mode of ['anonymous','final']){
  const result=run(src,articleTemplate(two),{mode});
  const {report,files}=result;
  assert.equal(report.diagnostics.length,0);
  assert.equal(report.checks.length,11);
  assert(report.checks.every(x=>x.ok));
  assert.equal(report.checks.find(x=>x.name==='Bibliography keys').after,count+1);
  assert.equal(report.checks.find(x=>x.name==='Display equations').after,count+1);
  assert.equal(report.files.length,src.size-1);
  assert(!files.has('unused.tex'));
  assert.equal(result.preview.includes('Ada Example'),mode==='final');
  const table=decode(files.get('sections/design.tex'));
  assert.equal(table.includes(tex`\begin{table*}[tb]`),two);
  assert.equal(table.includes(tex`\end{table*}`),two);
  assert.equal(table.replaceAll('table*}','table}'),decode(src.get('sections/design.tex')));
  assert.deepEqual(files.get('sections/calibration.tex'),src.get('sections/calibration.tex'));
  for(const [name,value] of files)if(name.startsWith('trials/')||name.startsWith('refs/'))assert.deepEqual(value,src.get(name));
  const {archive}=await makeProjectZip(files,'paper.tex');
  const opened=await readZip(await archive.arrayBuffer(),{preservePaths:true});
  assert.deepEqual(opened,files);
  assert.deepEqual(src,original);
 }
}
console.log('PASS multi-file stress tests in both modes, 24 and 120 stations, all project ZIP contents and original data.');

const broken=stressManuscript(2);
broken.set('trials/station-1.tex',encode(tex`\label{trial:1}
\label{trial:1}
\ref{missing}
\cite{missing}
\input{absent}
\begin{figure}\end{table}
\input{paper}
% \label{fake}\ref{fake}
\verb|\ref{fake}|`));
broken.set('refs/methods.bib',encode('@article{log1,year={2000}}\n@article{method,year={2000}}'));
const result=run(broken),issues=result.report.diagnostics;
for(const [code,line] of [['duplicate-label',2],['undefined-label',3],['undefined-citation',4],['missing-file',5],['environment',6],['input-cycle',7]]){
 assert(issues.some(x=>x.code===code&&x.line===line&&x.file==='trials/station-1.tex'&&x.hint),code);
}
assert(issues.some(x=>x.code==='duplicate-key'&&x.file==='refs/methods.bib'&&x.line===1));
assert(!issues.some(x=>x.message.includes('fake')||x.message.includes('unused')));
assert(reportMarkdown(result.report).includes('trials/station-1.tex · line 5'));
const balanced=stressManuscript(2);
balanced.set('trials/station-1.tex',encode('\\begin{itemize}\n\\item Test'));
balanced.set('trials/station-2.tex',encode('\\end{itemize}'));
assert(!run(balanced).report.diagnostics.some(d=>d.code==='environment'));
console.log('PASS located diagnostics across included files, duplicate BibTeX keys, masked literals and split environments.');

const compile=analyzeLog([
 'This is pdfTeX, Version 3.14',
 './sections/design.tex:18: Missing \\endgroup inserted.',
 './sections/design.tex:18: Missing \\endgroup inserted.',
 '! Undefined control sequence.',
 'l.71 \\UnknownMacro',
 'Overfull \\hbox (17.1225pt too wide) in paragraph at lines 4--4',
 'LaTeX Warning: Reference unknown undefined on input line 81.',
 'Output written on paper.pdf (8 pages, 191703 bytes).'
].join('\n'));
assert.deepEqual([compile.errors,compile.warnings,compile.pages],[2,2,8]);
assert.equal(compile.issues[0].occurrences,2);
assert.equal(compile.issues[0].file,'sections/design.tex');
assert.equal(compile.issues[1].line,71);
assert.equal(compile.issues[2].code,'overflow');
assert.equal(compile.issues[2].line,4);
assert.equal(compile.issues[3].code,'undefined-label');
assert.match(logSummary(compile),/2 errors.*8 PDF pages/);
assert.equal(analyzeLog('Output written on x.pdf (1 page, 1234 bytes).').pages,1);
assert.equal(analyzeLog('This is LuaHBTeX, Version 1.2\nNo pages of output.').errors,1);
assert.equal(analyzeLog('! LaTeX Error: File \u0060absent.sty\' not found.').issues[0].code,'missing-file');
assert.equal(analyzeLog('! LaTeX Error: Option clash for package cleveref.').issues[0].code,'package-clash');
assert.equal(analyzeLog('./paper.tex:13: Package cleveref Error: cleveref must be loaded after hyperref!').issues[0].code,'package-order');
assert.equal(analyzeLog('! LaTeX Error: Command \\proof already defined.').issues[0].code,'definition');
assert.equal(analyzeLog('Overfull \\vbox (12pt too high) has occurred while \\output is active').warnings,1);
console.log('PASS compiler logs with PDFs despite errors, locations, repeated diagnostics, package conflicts and overflow.');

const bib=analyzeLog('This is BibTeX, Version 0.99d\nRepeated entry---line 23 of file refs/items.bib\nWarning--I didn\'t find a database entry for "abc"\n(There was 1 error message)');
assert.deepEqual([bib.errors,bib.warnings,bib.issues[0].code,bib.issues[0].file,bib.issues[0].line,bib.issues[1].code],[1,1,'duplicate-key','refs/items.bib',23,'undefined-citation']);
assert.equal(analyzeLog('unrelated file text').recognized,false);
assert.throws(()=>analyzeLog('123\0'),/plain-text/);
assert.throws(()=>analyzeLog('x'.repeat(LOG_LIMIT+1)),/4 MiB/);
const flood=analyzeLog(Array.from({length:130},(_,i)=>'LaTeX Warning: warning '+i).join('\n')+'\n! Emergency stop.');
assert.equal(flood.issues.length,100);
assert.equal(flood.issues[0].severity,'error');
assert.equal(flood.omitted,31);
result.report.log=analyzeLog('! Missing $ inserted. <img src=x> [external](https://example.invalid)');
const md=reportMarkdown(result.report);
assert(md.includes('## Imported compiler log'));
assert(!md.includes('<img')&&!md.includes('[external]('));
console.log('PASS BibTeX errors and warnings, input limits, late errors and escaped Markdown report output.');

{
 const main=encode(tex`\documentclass{article}\title{Test}\author{A}
\begin{document}\maketitle\cite{ref}\bibliography{refs}\end{document}`);
 const bbl=encode(tex`\begin{thebibliography}{1}\bibitem{ref} Fictional work.\end{thebibliography}`);
 const src=new Map([['paper.tex',main],['paper.bbl',bbl]]);
 const result=run(src);
 assert.match(decode(result.files.get('paper.tex')),/\\input\{ot-references\.tex\}/);
 assert.doesNotMatch(decode(result.files.get('paper.tex')),/\\bibliographystyle/);
 assert.deepEqual(result.files.get('ot-references.tex'),bbl);
 assert(!result.files.has('paper.bbl'));
 assert(result.report.checks.every(c=>c.ok));
 const collision=run(new Map([...src,['OT-References.tex',encode('unrelated')]]));
 assert.deepEqual(collision.files.get('ot-references-2.tex'),bbl);
 assert.match(decode(collision.files.get('paper.tex')),/\\input\{ot-references-2\.tex\}/);
 assert.equal(result.report.checks.at(-1).after,1);
 assert.equal(result.report.diagnostics.length,0);
 assert.ok(result.report.warnings.some(x=>x.includes('prebuilt bibliography')));
 const original=run(new Map([...src,['refs.bib',encode('@article{ref, title={Fiction}}')]]));
 assert.ok(!original.files.has('paper.bbl')&&original.files.has('refs.bib'));
 for(const bad of ['invalid',decode(bbl).replace('{ref}','{other}'),decode(bbl).replace('Fictional','\\input{other}')]){
  const draft=run(new Map([...src,['paper.bbl',encode(bad)]]));
  assert.ok(!draft.files.has('paper.bbl'));
  assert.ok(draft.report.diagnostics.some(x=>x.code==='missing-file'));
 }
 console.log('PASS job-name BBL fallback, integrity, database priority, incomplete and unsafe bibliography handling.');
}
{
 const source=new Map([['paper.tex',encode(tex`\documentclass{article}
\usepackage[final]{nips_2017}
\title{Sample}\author{
 \AND
 First\thanks{Contribution}\\ Institute A
 \And Second\\ Institute B}
\begin{document}\maketitle
\input{part}
\paragraph{Acknowledgements} Fictional thanks.
\begin{thebibliography}{1}\bibitem{key} Sample.\end{thebibliography}
\end{document}`)],['part.tex',encode(tex`\citep{key}
\begin{table}
\begin{tabular}{cc}
1 & 2 \\
\end{tabular}
\end{table}`)]]);
 const r=run(source,articleTemplate(),{mode:'final'});
 const m=decode(r.files.get('paper.tex'));
 assert.match(m,/\\author\{\s*First\\thanks/);
 assert.match(m,/\\and\s+Second/);
 assert.match(m,/\\usepackage\[numbers\]\{natbib\}/);
 assert.match(m,/\\newsavebox\{\\OTtablebox\}/);
 assert.match(decode(r.files.get('part.tex')),/\\ifdim\\wd\\OTtablebox/);
 assert.ok(r.report.checks.every(x=>x.ok));
 const anon=run(source,articleTemplate(),{reflowTables:false});
 assert.doesNotMatch(decode(anon.files.get('paper.tex')),/First|Institute A|OTtablebox/);
 assert.ok(anon.report.notes.some(x=>x.includes('acknowledgment or funding block')));
 assert.doesNotMatch(decode(anon.files.get('paper.tex')),/Fictional thanks/);
 assert.match(m,/Fictional thanks/);
 const target=new Map([['sample.tex',encode(tex`\documentclass{article}
\usepackage{iclr2027_conference}
\title{Test}\author{Sample}\begin{document}\maketitle\section{Body}Text\end{document}`)],
 ['iclr2027_conference.sty',encode(tex`\RequirePackage{natbib}`)]]);
 const iclr=run(source,target);
 assert.match(decode(iclr.files.get('paper.tex')),/\\setcitestyle\{numbers/);
 assert.equal(iclr.report.checks[0].after,1);
 assert.ok(iclr.report.diagnostics.every(d=>d.code!=='undefined-citation'));
 console.log('PASS conference author blocks, implicit natbib, numeric references, anonymous review warning and conditional table fitting.');
}
{
 const source=new Map([['paper.tex',encode(tex`\documentclass{article}
\usepackage{cvpr}
\cvprfinalcopy
\title{Example}\author{A}
\begin{document}\maketitle See \eg examples.
\begin{figure}\includegraphics[width=1.0\linewidth]{a}\end{figure}
\end{document}`)],['cvpr.sty',encode(tex`\def\eg{\emph{e.g}\onedot}`)],['a.pdf',encode('synthetic')]]);
 const m=decode(run(source,articleTemplate(),{experimental:true}).files.get('paper.tex'));
 assert.doesNotMatch(m,/\\cvprfinalcopy/);
 assert.match(m,/\\providecommand\{\\eg\}/);
 assert.match(m,/height=0\.68\\textheight,keepaspectratio/);
 const log=analyzeLog('paper.aux:12: Package natbib Error: Bibliography not compatible with author-yea\npaper.tex:28: pdfTeX error (font expansion): auto expansion is only possible wi');
 assert.deepEqual(log.issues.map(i=>i.code),['citation-style','font-expansion']);
 console.log('PASS legacy CVPR abbreviation and figure handling, wrapped numeric bibliography and scalable font diagnostics.');
}
{
 const main='paper.tex';
 const text='\\documentclass{article}\n\\usepackage{microtype}\n\\title{Test}\\begin{document}Body\\end{document}';
 const files=new Map([[main,encode(text)]]);
 const log=analyzeLog('./paper.tex:13: pdfTeX error (font expansion): auto expansion is only possible with scalable fonts');
 const fixed=fontRepair(files,main,log);
 assert.equal(decode(fixed.get(main)),text.replace('{microtype}','[expansion=false]{microtype}'));
 assert.equal(decode(files.get(main)),text);
 assert.equal(fontRepair(fixed,main,log),null);
 assert.equal(fontRepair(files,main,analyzeLog('other.tex:3: pdfTeX error (font expansion): auto expansion')),null);
 assert.equal(fontRepair(files,main,analyzeLog('paper.tex:3: Undefined control sequence.')),null);
 assert.equal(fontRepair(new Map([[main,encode(text.replace('\\usepackage','% \\usepackage'))]]),main,log),null);
 console.log('PASS font workaround limited to matching files and plain article package declarations. Original ZIP preserved.');
}
{
 const target=new Map([['sample.tex',encode(tex`\documentclass{article}
\usepackage{iclr2027_conference}
\title{Test}\author{Sample}\begin{document}\maketitle\section{Body}Text\end{document}`)],
 ['iclr2027_conference.sty',encode(tex`\RequirePackage{natbib}`)]]);
 const raw=tex`\documentclass{article}
\usepackage{cvpr}
\title{Tests}\author{Example}
\begin{document}
\maketitle
\newcolumntype{x}[1]{>{\centering}p{#1pt}}
\begin{table}
\resizebox{\linewidth}{!}{
\begin{tabular}{l|x{30}|x{30}|c}
group & code & notes & count \\
first & ABC+12+34 & Two words & 12 \\
\end{tabular}
}
\end{table}
\end{document}`;
 const runWidth=(text,reflowTables=true)=>run(new Map([['paper.tex',encode(text)]]),target,{experimental:true,reflowTables});
 const r=runWidth(raw);
 assert.ok(r.report.checks.every(c=>c.ok));
 const output=decode(r.files.get('paper.tex'));
 assert.ok(output.includes('{l|c|x{30}|c}')&&output.includes('ABC+12+34 & Two words'));
 assert.ok(decode(runWidth(raw,false).files.get('paper.tex')).includes('{l|x{30}|x{30}|c}'));
 assert.ok(decode(runWidth(raw.replace('\\centering','\\raggedright')).files.get('paper.tex')).includes('{l|x{30}|x{30}|c}'));
 console.log('PASS natural width for single-token CVPR table identifiers, protected prose, alternate definitions and reflow opt-out.');
}

{
 const src=new Map([['paper.tex',encode(tex`\documentclass{article}
\title{Demo}
\author{A}
\begin{document}
\includepdf[pages=-]{scan.pdf}
\end{document}`)]]);
 assert.throws(()=>run(src),/editable LaTeX manuscript/);
 console.log('PASS PDF-only wrappers require editable sources.');
}
{
 const body=tex`\documentclass{article}
\usepackage{natbib}
\title{Signals}\author{A}
\input{macros.tex}
\begin{document}\maketitle
\renewcommand{\cite}[1]{\citep{#1}}
\cut{Unused \cite{unused}}
\cite{key}
\begin{figure}
\caption{Example
  \vspace{-1mm}
}
\end{figure}
\bibliography{refs}
\end{document}`;
 const bbl=tex`\begin{thebibliography}{1}
\expandafter\ifx\csname urlstyle\endcsname\relax
\providecommand{\doi}[1]{#1}\fi
\bibitem{key} Entry.
\end{thebibliography}`;
 const src=new Map([['paper.tex',encode(body)],['macros.tex',encode(tex`\newcommand{\cut}[1]{}`)],['paper.bbl',encode(bbl)]]);
 const target=new Map([['sample.tex',encode(tex`\documentclass{article}
\usepackage{iclr2027_conference}
\title{Demo}\author{Author}
\begin{document}\maketitle\section{Body} Text.\end{document}`)],['iclr2027_conference.sty',encode(tex`\RequirePackage{natbib}`)]]);
 const r=run(src,target,{experimental:true}),text=decode(r.files.get('paper.tex'));
 assert.equal(decode(r.files.get('ot-references.tex')),bbl);
 assert.equal(r.report.checks[0].before,1);
 assert.match(text,/\\citep\{key\}/);
 assert.doesNotMatch(text,/\\renewcommand\{\\cite/);
 assert.doesNotMatch(text,/Example\n\s*\n/);
 assert.match(text,/\\cut\{Unused/);
 for(const replacement of [
  ['macros.tex',tex`\newcommand{\cut}[1]{#1}`],
  ['paper.bbl',bbl.replace('urlstyle','other')],
  ['paper.tex',body.replace('\\cite{key}','\\cite{unknown}')]
 ]){
  const draft=run(new Map([...src,[replacement[0],encode(replacement[1])]]),target,{experimental:true});
  assert(!draft.files.has('ot-references.tex'));
  assert(draft.report.diagnostics.some(x=>x.code==='missing-file'));
 }
 const cased=run(new Map([...src,['refs.bib',encode('@article{KEY,title={Entry}}')]]),target,{experimental:true});
 assert(cased.report.diagnostics.some(d=>d.code==='citation-case'));
 assert.equal(cased.report.diagnostics.filter(d=>d.code==='undefined-citation').length,0);
 console.log('PASS literal empty macros, citation aliases, key case, caption spacing and restricted natbib URL probe.');
}
{
 const source=new Map([['paper.tex',encode(tex`\documentclass{sig-alternate-05-2015}
\begin{document}
\title{Legacy title}
\numberofauthors{1}
\author{\alignauthor Ada Fiction\\\affaddr{XYZ University\titlenote{Corresponding author: a@example.org}}}
\maketitle
\begin{abstract}Abstract.\end{abstract}
\begin{CCSXML}machine data\end{CCSXML}
\ccsdesc[500]{Information systems}
\printccsdesc
\section{Introduction}Text.
\end{document}`)]]);
 for(const mode of ['final','anonymous']){
  const text=decode(run(source,articleTemplate(),{mode,experimental:true}).files.get('paper.tex')).replace(/^%.*$/gm,'');
  assert.doesNotMatch(text,/\\(?:alignauthor|affaddr|titlenote|numberofauthors|printccsdesc|ccsdesc)\b/);
  assert(text.includes('Information systems'));
  for(const s of ['Ada Fiction','XYZ University','a@example.org'])assert.equal(text.includes(s),mode==='final');
 }
 console.log('PASS legacy ACM byline, classification and contact handling.');
}
{
 const main=tex`\documentclass{article}
\usepackage{iclr2017_conference}
\usepackage{natbib}
\title{Grounding}\author{Example}
\begin{document}\maketitle
\section{Details} See \citet{work}.
\bibliography{refs}
\end{document}`;
 const src=new Map([['paper.tex',encode(main)],['refs.bib',encode('@article{work,author={Doe, A.},title={Demo},year={2024}}')]]);
 const result=run(src);
 assert.match(decode(result.files.get('paper.tex')),/\\bibliographystyle\{plainnat\}/);
 assert(result.report.warnings.some(w=>w.includes('plainnat')));
 assert.match(decode(run(new Map([...src,['paper.tex',encode(main.replace('citet','citep'))]])).files.get('paper.tex')),/\\bibliographystyle\{plain\}/);
 console.log('PASS numeric plainnat fallback for ICLR narrative citations, standard style otherwise.');
}

{
 const source=tex`\documentclass{article}
\title{Preview}
\author{Alex Example}
\newcommand{\authorname}{Alex Example}
\pdfinfo{/Author (Alex Example) /Creator (My lab)}
\pdfextension info {/Subject (Contact alex@example.org)}
\begin{document}
\maketitle
\section{Main}
Keep this result.
\begin{verbatim}
\section{Acknowledgements} Not a heading
\end{verbatim}
\input{extra}
\section*{Acknowledgements}
Thanks to Alex Example.
\newpage
\section*{Supplement}Keep this supplement.
\end{document}`;
 const extra=tex`\begin{acks}Grant ABC-123 from My Lab.\end{acks}
\section*{Funding}
Grant DEF-456.
\section{Results} Keep this paragraph.`;
 const files=new Map([['paper.tex',encode(source)],['extra.tex',encode(extra)]]);
 const review=run(files),main=decode(review.files.get('paper.tex')),part=decode(review.files.get('extra.tex'));
 assert.doesNotMatch(main+part,/Alex Example|My [Ll]ab|alex@example|ABC-123|DEF-456|\\pdfinfo|\\pdfextension/);
 assert.match(main,/Not a heading/);
 assert.match(main,/Keep this supplement/);
 assert.match(part,/Keep this paragraph/);
 assert.match(main,/\\newcommand\{\\authorname\}\{Anonymous\}/);
 assert(review.report.checks.every(x=>x.ok));
 assert.equal(decode(files.get('paper.tex')),source);
 assert.doesNotMatch(JSON.stringify(review.report),/Alex Example|ABC-123|DEF-456/);
 const named=run(files,articleTemplate(),{mode:'final'});
 assert.match(decode(named.files.get('paper.tex')),/Thanks to Alex Example/);
 assert.match(decode(named.files.get('extra.tex')),/ABC-123/);
 const keep=run(files,articleTemplate(),{withholdAcknowledgments:false});
 assert.match(decode(keep.files.get('extra.tex')),/DEF-456/);
 assert(keep.report.warnings.some(w=>w.includes('may remain')));
 console.log('PASS anonymous metadata, included acknowledgments, literal code, named output and review opt-out.');
}
{
 const source=tex`\documentclass{article}
\title{Review}\author{Author}
\begin{document}\maketitle
\section*{Acknowledgments} Funding via \cite{ref} and important material.
\begin{thebibliography}{1}\bibitem{ref} Work.\end{thebibliography}
\end{document}`;
 const r=run(new Map([['paper.tex',encode(source)]]));
 assert.match(decode(r.files.get('paper.tex')),/important material/);
 assert(r.report.warnings.some(w=>w.includes('may remain')));
 assert(r.report.checks.every(x=>x.ok));
 console.log('PASS ambiguous and cited acknowledgments preserved and flagged.');
}
{
 const source=tex`\documentclass{article}
\usepackage{amsmath}
\def\bea#1\eea{\begin{align}#1\end{align}}
\title{Title}\author{Author}
\begin{document}\maketitle
\bea
F = \begin{bmatrix} 1 & 2 \\ 3 & 4 \end{bmatrix},
\quad
G &= \begin{bmatrix} 5 & 6 \end{bmatrix}\label{eq:g}\\
H &= F
\eea
See \ref{eq:g}.
\end{document}`;
 const files=new Map([['paper.tex',encode(source)]]);
 const result=run(files);
 assert.match(decode(result.files.get('paper.tex')),/\\notag\\\\\nG/);
 assert(result.report.checks.every(x=>x.ok));
 for(const opts of [{fitDisplays:false}])assert.match(decode(run(files,articleTemplate(),opts).files.get('paper.tex')),/\\quad/);
 const other=run(new Map([['paper.tex',encode(source.replaceAll('{align}','{align*}'))]]));
 assert.doesNotMatch(decode(other.files.get('paper.tex')),/\\notag/);
 console.log('PASS recognized align alias, unnumbered matrix break, labels and opt-out.');
}

{
 // Offset-correct classic PDF. The page content deliberately contains a
 // literal /Author token that must never be edited as metadata.
 function sample(author,extra=''){
  const xml='<x:xmpmeta><dc:creator>'+author+'</dc:creator><dc:title>/home/user/demo</dc:title></x:xmpmeta>';
  const stream='BT (/Author(Keep this text)) Tj ET';
  const objects=['<</Type/Catalog/Pages 2 0 R/Metadata 6 0 R>>','<</Type/Pages/Kids[3 0 R]/Count 1>>',
   '<</Type/Page/Parent 2 0 R/MediaBox[0 0 40 40]/Contents 4 0 R>>',
   '<</Length '+stream.length+'>>stream\n'+stream+'\nendstream',
   '<</Title(/home/user/demo)/Author('+author+')>>',
   '<</Type/Metadata/Subtype/XML/Length '+xml.length+'>>stream\n'+xml+'\nendstream'];
  let raw='%PDF-1.4\n',index='xref\n0 7\n0000000000 65535 f \n';
  objects.forEach((obj,i)=>{index+=(''+raw.length).padStart(10,'0')+' 00000 n \n';raw+=(i+1)+' 0 obj\n'+obj+'\nendobj\n';});
  return encode(raw+index+'trailer\n<</Size 7/Info 5 0 R/Root 1 0 R'+extra+'>>\nstartxref\n'+raw.length+'\n%%EOF\n');
 }
 const texfile=encode(tex`\documentclass{article}\title{PDF}\author{Example}
\begin{document}\maketitle\includegraphics{plot.pdf}\end{document}`);
 const src=pdf=>new Map([['paper.tex',texfile],['plot.pdf',pdf]]);
 const original=sample('Test Person'),copy=new Uint8Array(original),result=run(src(original));
 const cleaned=result.files.get('plot.pdf');
 assert.equal(cleaned.length,original.length);
 assert.doesNotMatch(decode(cleaned),/Test Person|home\/user/);
 assert.match(decode(cleaned),/Author\(Keep this text\)/);
 assert.deepEqual(copy,original);
 assert.deepEqual(run(src(original),articleTemplate(),{mode:'final'}).files.get('plot.pdf'),original);
 assert(result.report.checks.every(c=>c.ok));
 for(const extra of ['/Prev 15','/Encrypt 7 0 R','/ByteRange[0 10 100 1]']){
  const special=sample('Example',extra);
  assert.deepEqual(run(src(special)).files.get('plot.pdf'),special);
 }
 console.log('PASS PDF figure metadata, fixed offsets, preserved content, named output and unsupported PDF fallback.');
}
{
 const source=tex`\documentclass{article}
\usepackage{nips13submit_e,times}
\usetikzlibrary{arrows, localchart}
\title{Synthetic charts}
\author{Example}
\begin{document}
\maketitle
\section{Study}
A result \cite{a}.
\bibliography{missing}
\end{document}`;
 const alpha=tex`\newcommand{\etalchar}[1]{$^{#1}$}
\begin{thebibliography}{A20}
\bibitem[A{\etalchar{+}}20]{a} Example record.
\end{thebibliography}`;
 const chart=encode('% Project-local TikZ definitions');
 const files=new Map([['paper.tex',encode(source)],['paper.bbl',encode(alpha)],['tikzlibrarylocalchart.code.tex',chart]]);
 const iclr=new Map([['sample.tex',encode(tex`\documentclass{article}
\usepackage{iclr2027_conference}
\title{Example}\author{Example}
\begin{document}\maketitle\section{Example} Body.\end{document}`)],['iclr2027_conference.sty',encode(tex`\RequirePackage{natbib}`)]]);
 for(const target of [articleTemplate(),iclr]){
  const r=run(files,target,{experimental:true});
  assert.deepEqual(r.files.get('ot-references.tex'),encode(alpha));
  assert.deepEqual(r.files.get('tikzlibrarylocalchart.code.tex'),chart);
  assert.equal(r.report.checks.at(-1).before,1);
  assert.equal(r.report.checks.at(-1).after,1);
  assert.ok(r.report.checks.every(c=>c.ok));
  assert.doesNotMatch(r.preview,/nips13submit_e/);
  if(target===iclr)assert.match(r.preview,/\\setcitestyle\{numbers/);
 }
 for(const bad of [alpha.replace('etalchar','customhelper'),alpha.replace('{a}','{different}'),alpha.replace('$^{#1}$','other'),alpha.replace('\\begin','\\input{extra}\n\\begin')]){
  const r=run(new Map([...files,['paper.bbl',encode(bad)]]));
  assert(!r.files.has('ot-references.tex'));
  assert.equal(r.report.checks.at(-1).ok,false);
  assert(r.report.diagnostics.some(x=>x.code==='missing-file'));
 }
 console.log('PASS complete alpha references and project TikZ libraries preserved, unavailable bibliographies marked for review.');
}
{
 const body=tex`\title{Example}\author{Author}
\begin{document}\maketitle
\section{Model}\begin{figure}\caption{Time \vs depth}\end{figure}
\end{document}`;
 const iccv=tex`\documentclass{article}
\usepackage{iccv}
\iccvfinalcopy
`+body;
 const r=run(new Map([['paper.tex',encode(iccv)],['iccv.sty',encode(tex`\def\vs{\emph{vs}\onedot}`)]]),articleTemplate(),{experimental:true});
 assert.doesNotMatch(r.preview,/\\iccvfinalcopy/);
 assert.match(r.preview,/\\DeclareRobustCommand\{\\OTabbrdot\}/);
 assert.match(r.preview,/\\caption\{Time \\vs depth\}/);
 const legacy=tex`\documentclass{article}
\usepackage{iclr2015}
\iclrconference
`+body;
 assert.doesNotMatch(run(new Map([['paper.tex',encode(legacy)]])).preview,/\\iclrconference/);
 const lncs=tex`\documentclass{llncs}
`+body.replace('\\section','\n\\mainmatter\n\\section');
 const article=run(new Map([['paper.tex',encode(lncs)]]),articleTemplate(),{experimental:true});
 assert.doesNotMatch(article.preview,/\\mainmatter/);
 assert.match(article.preview,/\\section\{Model\}/);
 console.log('PASS obsolete ICLR, ICCV and LNCS switches and protected caption abbreviations.');
}
{
 const ms=String.raw
 const src=new Map([['paper.tex',encode(ms`\documentclass{article}
\usepackage{nips_2017}
\title{Example}
\author{
\AND
First Author\thanks{Note.}\\
Institution A\\
\And
Second Author\\
Institution B
}
\begin{document}
\maketitle
\begin{abstract}An example.\end{abstract}
\section{Summary}
Text \citep{study}.
\end{document}`)]]);
 const target=new Map([['target.tex',encode(ms`\documentclass[journal]{IEEEtran}
\title{Sample}
\author{Sample}
\begin{document}
\maketitle
Example.
\end{document}`)]]);
 const result=convert(src,target,'paper.tex','target.tex',{mode:'final'});
 const output=decode(result.files.get('paper.tex'));
 assert.match(output,/\\usepackage\[numbers,square\]\{natbib\}/);
 assert.doesNotMatch(output,/\\(?:And|AND)\b/);
 assert.match(output,/First Author\\thanks\{Note\.\}[\s\S]+Institution A[\s\S]+Second Author[\s\S]+Institution B/);
 assert.match(output,/Text \\citep\{study\}/);
 const anon=convert(src,target,'paper.tex','target.tex',{mode:'anonymous'});
 assert.doesNotMatch(decode(anon.files.get('paper.tex')),/First Author|Institution B/);
 console.log('PASS IEEEtran receives missing source-style citations and named rows retain their original order');
}
