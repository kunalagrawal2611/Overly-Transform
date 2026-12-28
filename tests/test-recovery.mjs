import assert from 'node:assert/strict';
import {encode,decode,makeProjectZip,readZip} from '../docs/zip.mjs';
import {planResizes,reconstructLayout} from '../docs/resize.mjs';
import {sealLayout,recoverComparison} from '../docs/recovery.mjs';
import {comparisonMarkdown} from '../docs/comparison.mjs';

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

const zip=async m=>(await makeProjectZip(m,'main.tex')).archive;
const input=files(src.replaceAll('\n','\r\n'));
const original=await zip(input);
const plan=await planResizes(input,report,log);
assert.equal(plan.changes.length,2,plan.reason);
const ids=plan.changes.map(c=>c.id);
const copy=plan.exportCopy(ids);
const raw=await zip(copy.files);
const checked=await sealLayout(raw,original,log);
const after=log.replace(/Overfull .*\n\[\]/g,'')+'\n\\OTlayoutbox=\\box88\nOT-Layout-Copy: '+copy.exportId;
const run=(layout=checked,before=log,adjusted=after,legacy=false,base=original)=>recoverComparison(base,before,layout,adjusted,legacy);
const pass=(msg)=>console.log('PASS',msg);
const recovered=await run(checked,log.replaceAll('\n','\r\n')+'\n');
assert.equal(recovered.edits,2);
assert.equal(recovered.counts.resolved,2);
assert.equal(recovered.checksumVerified,true);
const md=comparisonMarkdown(recovered);
assert.match(md,/Recovery checksum/);
assert(!/main\.tex|plot\.pdf|OT-Resume|OT-Layout|Data|[0-9a-f]{32}/.test(md));
pass('Rebuild both edits across CRLF, compare logs and redact identifiers');
const metadata=await reconstructLayout(input,{...report,checks:[]},log,copy.files);
assert(!metadata.plan.apply&&!metadata.plan.exportCopy);
assert.equal((await planResizes(input,{...report,checks:[]},log)).changes.length,0);
pass('Recovery stays read-only and export still requires preservation checks');
await assert.rejects(run(raw),/No recovery checksum/);
assert.equal((await run(raw,log,after,true)).checksumVerified,false);
assert.match(comparisonMarkdown(await run(raw,log,after,true)),/No saved checksum/);
pass('Explicit choice required for unsigned legacy ZIPs');
const bytes=new Uint8Array(await checked.arrayBuffer());
const comment=decode(bytes.slice(raw.size));
assert.match(comment,/^OT-Resume-1:[a-f0-9]{64}$/);
for(const index of [0,12,raw.size-2,raw.size,bytes.length-1]){
 const altered=bytes.slice();
 altered[index]^=1;
 await assert.rejects(run(new Blob([altered]),log,after,true),/mismatch|Invalid/);
}
await assert.rejects(run(checked,log.replace('6.2','7.2')),/Checksum mismatch/);
await assert.rejects(run(checked,log,after,true,raw),/Checksum mismatch/);
pass('Changed archive, comment, original ZIP and baseline log fail even in compatibility mode');
const wrong=plan.exportCopy(ids);
await assert.rejects(run(checked,log,after.replace(copy.exportId,wrong.exportId)),/Export ID mismatch/);
await assert.rejects(run(checked,log,after+'\nOT-Layout-Copy: '+copy.exportId),/repeated/);
await assert.rejects(run(checked,log,log),/ID/);
pass('Wrong, repeated and absent export IDs fail');
for(const [name,bytes] of [['plot.pdf',Uint8Array.of(1,3)],['main.tex',encode(decode(copy.files.get('main.tex'))+'% changed')],['extra.txt',encode('test')]]){
 const modified=await zip(new Map(copy.files).set(name,bytes));
 await assert.rejects(run(modified,log,after,true),/differ/);
 await assert.rejects(run(await sealLayout(modified,original,log)),/differ/);
}
pass('Reconstruction independently rejects changed assets, source edits and extra files');
await assert.rejects(run(checked.slice(0,-1)),/Invalid/);
await assert.rejects(run(checked,log,'\0'),/plain-text/);
await assert.rejects(run(checked,log,'x'.repeat(4*1024*1024+1)),/plain-text/);
await assert.rejects(run({size:181*1024*1024}),/180 MiB/);
pass('Reject truncated archives, binary logs and oversized inputs');
// The browser exposes filenames separately from ZIP bytes. A rename is safe,
// but even a valid repack with different timestamps is a different download.
const renamed=(data,name)=>new File([data],name,{type:'application/zip'});
assert.deepEqual(await run(renamed(checked,'layout (2).zip'),log,after,false,renamed(original,'before.zip')),recovered);
pass('Renaming either downloaded ZIP leaves the recovered report unchanged');
const repacked=new Uint8Array(await original.arrayBuffer());
const header=new DataView(repacked.buffer);
const directoryOffset=header.getUint32(repacked.length-6,true);
assert.equal(header.getUint32(directoryOffset,true),0x02014b50);
// Use a different valid DOS timestamp on the first local and central entries.
const time=header.getUint16(10,true)===0?1:0;
header.setUint16(10,time,true);
header.setUint16(directoryOffset+12,time,true);
assert.deepEqual(await readZip(repacked,{preservePaths:true}),input);
await assert.rejects(run(checked,log,after,true,new Blob([repacked])),/Checksum mismatch/);
pass('A timestamp-only change to the original archive fails strict verification');
const otherComment=bytes.slice();
otherComment[raw.size+10]='2'.charCodeAt(0);
assert.match(decode(otherComment.slice(raw.size)),/^OT-Resume-2:/);
await assert.rejects(run(new Blob([otherComment]),log,after,true),/Checksum mismatch/);
assert.equal((await run(checked,log,after,true)).checksumVerified,true);
pass('Compatibility never suppresses a saved checksum or accepts an unknown version');
