import assert from 'node:assert/strict';
import {encode,decode,makeProjectZip,readZip,makeZip,makePackageZip,PACKAGE_LIMIT} from '../docs/zip.mjs';
import {planResizes,reconstructLayout} from '../docs/resize.mjs';
import {sealLayout,recoverComparison,createRecoveryPackage,resumePackage} from '../docs/recovery.mjs';
import {checkPageLimit,comparisonMarkdown} from '../docs/comparison.mjs';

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

const bundle=await createRecoveryPackage(original,log,checked);
const packed=new Uint8Array(await bundle.arrayBuffer());
const unpacked=await readZip(packed,{preservePaths:true});
const sourceBytes=new Uint8Array(await original.arrayBuffer());
assert.deepEqual(unpacked,new Map([
 ['recovery-v1/converted.zip',sourceBytes],
 ['recovery-v1/layout.zip',bytes],
 ['recovery-v1/original.log',encode(log)]
]));
assert.equal(bundle.type,'application/zip');
assert.deepEqual(await resumePackage(renamed(bundle,'copy.zip'),after),recovered);
pass('Recovery package preserves both downloads and only the initial log, even after renaming');
const unicodeLog='Résumé Δ\r\n'+log.replaceAll('\n','\r\n')+'\r\n';
const marked=await sealLayout(raw,original,unicodeLog);
const international=await createRecoveryPackage(original,unicodeLog,marked);
assert.equal(decode((await readZip(await international.arrayBuffer())).get('original.log')),unicodeLog);
assert.deepEqual(await resumePackage(international,after),await run(marked,unicodeLog));
pass('UTF-8 original log with CRLF survives a package round trip');
await assert.rejects(resumePackage(bundle,after.replace(copy.exportId,wrong.exportId)),/Export ID mismatch/);
await assert.rejects(resumePackage(bundle,after+'\nOT-Layout-Copy: '+copy.exportId),/repeated/);
await assert.rejects(resumePackage(bundle,log),/ID/);
pass('Package recovery requires a single matching adjusted export ID');
await assert.rejects(createRecoveryPackage(original,log,raw),/No recovery checksum/);
const noSeal=makePackageZip(sourceBytes,new Uint8Array(await raw.arrayBuffer()),encode(log));
await assert.rejects(resumePackage(noSeal,after,true),/No recovery checksum/);
pass('Package creation and reading always require a checksum');
await assert.rejects(createRecoveryPackage(original,log+' edited',checked),/Checksum mismatch/);
for(const changed of [makePackageZip(repacked,bytes,encode(log)),makePackageZip(sourceBytes,otherComment,encode(log)),makePackageZip(sourceBytes,bytes,encode(log+' edited'))]){
 await assert.rejects(resumePackage(changed,after),/Checksum mismatch/);
}
pass('A valid outer CRC does not excuse a changed project or log');
const damaged=packed.slice();
damaged[80]^=1;
await assert.rejects(resumePackage(new Blob([damaged]),after),/integrity/);
await assert.rejects(resumePackage(bundle.slice(0,-1),after));
await assert.rejects(resumePackage(checked,after),/recovery package/);
await assert.rejects(resumePackage(makeZip(new Map(unpacked).set('__MACOSX/ignored.txt','extra')),after),/recovery package/);
await assert.rejects(resumePackage(makeZip(new Map([...unpacked].map(([k,v])=>[k.replace('v1','v2'),v]))),after),/recovery package/);
pass('Reject damage, truncation, project ZIPs, hidden extras and unknown package versions');
await assert.rejects(resumePackage({size:PACKAGE_LIMIT+1},after),/limits/);
await assert.rejects(createRecoveryPackage(original,'é'.repeat(2*1024*1024+1),checked),/UTF-8/);
await assert.rejects(createRecoveryPackage(original,log+'\0',checked),/plain-text/);
await assert.rejects(resumePackage(bundle,'\0'),/plain-text/);
await assert.rejects(resumePackage(makePackageZip(sourceBytes,bytes,Uint8Array.of(255)),after),/UTF-8/);
assert.throws(()=>makePackageZip(sourceBytes,bytes,new Uint8Array(4*1024*1024+1)),/recovery package/);
pass('Enforce package, binary log, UTF-8 and encoded size limits before comparison');

// Package roles are determined by their paths, independently of entry order.
const reordered=makeZip(new Map([...unpacked].reverse()));
assert.deepEqual(await resumePackage(reordered,after),recovered);
await assert.rejects(resumePackage(makePackageZip(bytes,sourceBytes,encode(log)),after),/No recovery checksum/);
pass('Bind the two project roles to their names and reject swapped project contents');

// The outer recovery container must have no comment or extensions.
const commented=packed.slice();
commented[commented.length-2]=1;
await assert.rejects(resumePackage(new Blob([commented,'x']),after),/recovery package/);
const offsetOfDirectory=data=>new DataView(data.buffer,data.byteOffset,data.length).getUint32(data.length-6,true);
for(const [field,value] of [[8,0x808],[10,8],[30,2],[32,1]]){
 const edited=packed.slice();
 new DataView(edited.buffer).setUint16(offsetOfDirectory(edited)+field,value,true);
 await assert.rejects(resumePackage(new Blob([edited]),after),/recovery package/);
}
pass('Reject unsupported package metadata, comments, compression and streaming flags');

// Force a declared expansion above the project entry limit without allocating that much.
const largeEntry=sourceBytes.slice();
new DataView(largeEntry.buffer).setUint32(offsetOfDirectory(largeEntry)+24,80*1024*1024+1,true);
const largeSource=new Blob([largeEntry]);
const largeLayout=await sealLayout(raw,largeSource,log);
const overBudget=await createRecoveryPackage(largeSource,log,largeLayout);
await assert.rejects(resumePackage(overBudget,after),/safe size limits/);
pass('Enforce normal project entry limits inside a checksummed recovery package');

const badAsset=await zip(new Map(copy.files).set('plot.pdf',Uint8Array.of(1,2,4)));
const resealed=await sealLayout(badAsset,original,log);
await assert.rejects(resumePackage(await createRecoveryPackage(original,log,resealed),after),/differ/);
pass('Reconstruct the expected edited project even when a changed asset has a valid checksum');

const exactLog=log+' '.repeat(4*1024*1024-encode(log).length);
const atLimit=await createRecoveryPackage(original,exactLog,checked);
assert.equal((await readZip(await atLimit.arrayBuffer())).get('original.log').length,4*1024*1024);
await assert.rejects(createRecoveryPackage(original,exactLog+' ',checked),/4 MiB/);
pass('Preserve original log text at the exact 4 MiB boundary and reject one byte more');

const spanResult={...recovered,after:{...recovered.after,pages:2},pageDelta:1,spanning:1};
const over=checkPageLimit(spanResult,{limit:'1'});
assert.equal(over.status,'over');
assert.match(over.first,/At limit/);
assert.match(over.second,/Over by 1 page$/);
assert.match(over.advice,/one column.*readable/);
assert.equal(checkPageLimit(spanResult,{limit:2}).status,'at');
assert.equal(checkPageLimit(spanResult,{limit:' 3 '}).status,'within');
assert.equal(checkPageLimit(recovered,{}),null);
assert.equal(comparisonMarkdown(recovered,{limit:'',original:1}),md);
pass('Distinguish under, at and over the limit, with no report changes for an unset limit');
for(const n of [3,4]){
 const overBoth=checkPageLimit({before:{pages:n},after:{pages:3}},{limit:1});
 assert.equal(overBoth.status,'over');
 assert.match(overBoth.second,/Over by 2 pages/);
 assert.match(overBoth.advice,/Both copies/);
}
assert.equal(checkPageLimit({before:{pages:3},after:{pages:1}},{limit:2}).status,'within');
pass('Use absolute limits even for unchanged and reduced totals');
for(const partial of [{original:1},{adjusted:1}]){
 assert.equal(checkPageLimit(spanResult,{limit:1,...partial}).status,'pending');
 assert.match(comparisonMarkdown(spanResult,{limit:1,...partial}),/Check incomplete/);
}
const counts=checkPageLimit(spanResult,{limit:1,original:1,adjusted:1});
assert.equal(counts.basis,'Counted pages');
assert.equal(counts.status,'at');
assert.equal(spanResult.after.pages,2);
pass('Count exclusions independently without changing the measured PDF totals');
for(const input of [{original:2},{adjusted:3},{adjusted:'1.1'},{limit:'0'},{original:'01'},{limit:'1000000'},{limit:'<tag>'}]){
 const prefs={limit:1,...input};
 assert.equal(checkPageLimit(spanResult,prefs).status,'review');
 assert.doesNotMatch(comparisonMarkdown(spanResult,prefs),/<tag>|Within limit|At limit/);
}
await assert.rejects(createRecoveryPackage(original,log,checked,{limit:1,original:2}),/exceed/);
await assert.rejects(createRecoveryPackage(original,log,checked,{limit:'-2'}),/whole/);
pass('Reject invalid limits and counts above the PDF totals without echoing input');
const savedCap=await createRecoveryPackage(original,log,checked,{limit:999999});
const restoredCap=await resumePackage(savedCap,after);
assert.deepEqual(restoredCap.pageSettings,{limit:999999,original:null});
assert.match(comparisonMarkdown(restoredCap),/1 of 999999/);
assert.equal(comparisonMarkdown(restoredCap,{}),md);
const savedManual=await createRecoveryPackage(original,log,checked,{limit:1,original:1,adjusted:1});
const v2bytes=new Uint8Array(await savedManual.arrayBuffer());
const v2=await readZip(v2bytes,{preservePaths:true});
assert.equal(v2.size,4);
for(const [k,v] of unpacked)assert.deepEqual(v2.get(k.replace('v1/','v2/')),v);
assert.equal(decode(v2.get('recovery-v2/pages.txt')),'1\n1\n');
const restoredManual=await resumePackage(savedManual,after);
assert.equal(checkPageLimit(restoredManual).status,'pending');
assert.match(comparisonMarkdown(restoredManual),/Enter the adjusted/);
pass('Round-trip saved limits and original counts while requiring a fresh adjusted count');
for(const value of ['0\n\n','1\n0\n','1\n2\n','1\n\n\n','1\n1\n1\n','1\n','-1\n\n','01\n\n','1234567\n\n']){
 await assert.rejects(resumePackage(makePackageZip(sourceBytes,bytes,encode(log),encode(value)),after),/page settings|exceed/);
}
for(const map of [new Map(v2).set('extra.txt','abc'),new Map(unpacked).set('recovery-v2/pages.txt','2\n\n'),new Map(v2).set('recovery-v2/pages.txt','1'.repeat(15))]){
 await assert.rejects(resumePackage(makeZip(map),after),/recovery package/);
}
const damage=v2bytes.slice();
damage[Buffer.from(damage).indexOf('recovery-v2/pages.txt')+'recovery-v2/pages.txt'.length]^=1;
await assert.rejects(resumePackage(new Blob([damage]),after),/integrity/);
await assert.rejects(resumePackage(savedManual,after.replace(copy.exportId,'a'.repeat(32))),/mismatch/);
await assert.rejects(resumePackage(makePackageZip(repacked,bytes,encode(log),encode('1\n\n')),after),/Checksum mismatch/);
pass('Validate versioned settings, exact entry list, CRC, export ID and project checksum');
