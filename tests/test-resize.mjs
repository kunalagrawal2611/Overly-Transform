import assert from 'node:assert/strict';
import {encode,decode} from '../docs/zip.mjs';
import {planResizes} from '../docs/resize.mjs';
const tex=String.raw;
const src=tex`\documentclass{article}
\usepackage{graphicx}
\begin{document}
\begin{table}
\centering
\begin{tabular}{lr}
A & 15 \\
\end{tabular}
\caption{Data}
\end{table}
\begin{figure}
\centering
\includegraphics[width=1.1\linewidth]{plot.pdf}
\caption{Plot}
\end{figure}
\end{document}`;
const log=tex`This is pdfTeX, Version 3.14
**main.tex
(./main.tex
Document Class: article 2024
Overfull \hbox (6.2pt too wide) in paragraph at lines 6--9
[]
Overfull \hbox (7.5pt too wide) in paragraph at lines 13--14
[]
)
Output written on main.pdf (1 page, 4000 bytes).`;
const report={main:'main.tex',files:['main.tex','plot.pdf'],target:{family:'Article',className:'article'},
 conversionMode:'adapter',mode:'final',checks:Array.from({length:11},()=>({ok:true}))};
const files=s=>new Map([['main.tex',encode(s)],['plot.pdf',Uint8Array.of(1,2,3)]]);
const plan=(s=src,raw=log)=>planResizes(files(s),report,raw);
const original=files(src);
const p=await planResizes(original,report,log);
assert.equal(p.changes.length,2,p.reason);
const t=p.changes.find(c=>c.kind==='Table'),f=p.changes.find(c=>c.kind==='Figure');
assert.equal(t.start,6);
assert.equal(f.start,13);
assert.equal(p.setup,'\\newsavebox{\\OTlayoutbox}');
for(const ids of [[f.id],[t.id],[t.id,f.id],[f.id,t.id]]){
 const output=p.apply(ids);
 let s=decode(output.get('main.tex'));
 assert.deepEqual(output.get('plot.pdf'),original.get('plot.pdf'));
 assert.equal(s.split(p.setup).length,2);
 for(const c of [t,f]){
  assert.equal(s.includes(c.after),ids.includes(c.id));
  assert(c.after.includes('\\ifdim\\wd\\OTlayoutbox>\\linewidth'));
  assert(c.after.includes('\\resizebox{0.98\\linewidth}{!}'));
  assert(!c.after.includes('\\caption'));
  s=s.replace(c.after,()=>c.before);
 }
 assert.equal(s.replace(p.setup+'\n',''),src);
 assert.deepEqual(original,files(src));
 assert.equal((await planResizes(output,report,log)).changes.length,0);
}
console.log('PASS Independent selections preserve captions, original project and assets, and avoid repeat wrappers');

for(const invalid of [[],['unknown'],[t.id,t.id]])assert.throws(()=>p.apply(invalid));
assert.throws(()=>p.apply([t.id],[t.id]));
assert.throws(()=>p.apply([f.id],[t.id]));
original.get('main.tex')[1]=99;
assert.throws(()=>p.apply([f.id]),/changed/);
console.log('PASS Reject missing, invalid, duplicate, stale and unsupported span selections');

for(const bad of [log+log,log.replace('**main.tex','**other.tex'),log.replace('article','book'),log.split('Output written')[0],
 log.replace('This is pdfTeX','Compiler'),log.replace('[]','! Undefined control sequence.'),log.replaceAll('Overfull','Underfull'),
 log.replaceAll('\\hbox','\\vbox'),log.replace('(./main.tex','(./unknown.tex')]){
 assert.equal((await plan(src,bad)).changes.length,0,bad);
}
for(const checks of [[],report.checks.slice(1),[...report.checks.slice(1),{ok:false}]]){
 assert.equal((await planResizes(files(src),{...report,checks},log)).changes.length,0);
}
console.log('PASS Ignore failed, mixed, incomplete and unrelated builds, vertical boxes and failed preservation checks');

for(const s of [src.replace('{lr}','{p{3cm}r}'),src.replace('A &','\\resizebox{1cm}{!}{A} &'),
 src.replace('A &','\\footnote{note} &'),src.replace('\\begin{tabular}','%\\begin{tabular}')]){
 assert.deepEqual((await plan(s)).changes.map(c=>c.kind),['Figure']);
}
assert.deepEqual((await plan(src,log.replace('6--9','7--8'))).changes.map(c=>c.kind),['Figure']);
for(const prefix of ['\\includegraphics{two.pdf}\n','More text\n','\\fbox{extra}\n']){
 const s=src.replace('\\caption{Plot}',prefix+'\\caption{Plot}');
 assert.deepEqual((await plan(s)).changes.map(c=>c.kind),['Table']);
}
console.log('PASS Leave partial tables, manual scaling, comments, footnotes and adjacent panels for review');

const crlf=src.replace('\\usepackage{graphicx}','% no packages').replaceAll('\n','\r\n');
const windows=await plan(crlf);
assert.equal(windows.setup,'\\usepackage{graphicx}\n'+p.setup);
const changed=decode(windows.apply(windows.changes.map(c=>c.id)).get('main.tex'));
assert(!/(^|[^\r])\n/.test(changed));
assert.equal(changed.split('\\usepackage{graphicx}').length,2);
for(const s of [src.replace('\n','\r\n'),src.replace('\\centering','\\def\\resizebox{X}'),src+'\\OTlayoutbox']){
 assert.equal((await plan(s)).changes.length,0);
}
for(const name of ['extra.tex','graphicx.sty','nested/article.cls']){
 const input=files(src);
 input.set(name,Uint8Array.of(255));
 assert.equal((await planResizes(input,report,log)).changes.length,0);
}
console.log('PASS Preserve CRLF, load graphicx once and decline ambiguous encodings or local overrides');

const similarlyNamed=await plan(src.replace('{graphicx}','{graphicx-compat}'));
assert.equal(similarlyNamed.setup,'\\usepackage{graphicx}\n'+p.setup);
const grouped=await plan(src.replace('{graphicx}',' [pdftex] { color, graphicx }'));
assert.equal(grouped.setup,p.setup);
console.log('PASS Prevent partial graphics package matches and duplicate grouped imports');

{
 const original=files(src),p=await planResizes(original,report,log);
 const ids=p.changes.map(c=>c.id),one=p.exportCopy(ids),two=p.exportCopy(ids);
 assert.match(one.exportId,/^[a-f0-9]{32}$/);
 assert.notEqual(one.exportId,two.exportId);
 const tag='\\typeout{OT-Layout-Copy: '+one.exportId+'}';
 const main=decode(one.files.get(report.main)),unmarked=decode(p.apply(ids).get(report.main));
 assert(main.includes(tag+'\\begin{document}'));
 assert.equal(main.replace(tag,''),unmarked);
 assert.equal(main.split('\n').length,unmarked.split('\n').length);
 assert.deepEqual(original,files(src));
 assert.deepEqual(one.files.get('plot.pdf'),original.get('plot.pdf'));
 assert.throws(()=>p.exportCopy([]));
 assert.throws(()=>p.exportCopy(ids,[ids[0]]));
 console.log('PASS Each layout export gets a new ID without changing pagination inputs, other assets or the source ZIP');
 const crlf=await plan(src.replaceAll('\n','\r\n'));
 const copy=crlf.exportCopy([crlf.changes[0].id]);
 assert(!/(^|[^\r])\n/.test(decode(copy.files.get(report.main))));
 assert.equal((await plan(src+'% OT-Layout-Copy: stale')).changes.length,0);
 console.log('PASS Existing ID guard and CRLF preservation');
}
