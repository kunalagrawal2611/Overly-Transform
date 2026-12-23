import assert from 'node:assert/strict';
import {convert,reportMarkdown} from '../docs/engine.mjs';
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
