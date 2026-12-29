import assert from 'node:assert/strict';
import {compareLayoutEvidence,compareLayoutLogs,comparisonSummary,comparisonMarkdown,comparisonRows} from '../docs/comparison.mjs';

const privateName='parts/reviewer-secret.tex';
const report={main:'main.tex',files:['main.tex',privateName],target:{className:'article'}};
const scan={lengths:new Map([['main.tex',12000],[privateName,500]])};
const eq={id:'math',file:privateName,start:5,end:7,kind:'Equation',after:'a\nb\nc\nd\ne'};
const table={id:'table',file:'main.tex',start:9,end:10,kind:'Table',after:'a\nb\nc\nd',span:{first:8,last:12}};
const plan={changes:[eq,table],at:3,setup:'setup\nsetup2'};
const build=(lines,pages=1,extra='')=>['This is pdfTeX, Version 3','**main.tex','(./main.tex','Document Class: article 2026',
 extra,'(./'+privateName,...lines,') )','Output written on output.pdf ('+pages+' pages, 199 bytes).','PDF statistics:'].join('\n');
const issue=(n,pt=5,file=privateName)=>file+':'+n+': Overfull \\hbox ('+pt+'pt too wide) detected at line '+n;
const warning='LaTeX Warning: Reference \'unpublished-secret\' undefined.';
const normal=build([issue(7,8),issue(25)]);
const adjusted=build([issue(27)]);
const expected='a'.repeat(32);
const compare=(b=adjusted,a=normal,ids=['math'],spans=[])=>compareLayoutLogs(a,b+'\nOT-Layout-Copy: '+expected,report,scan,plan,ids,spans,expected);
const test=(desc,fn)=>{fn();console.log('PASS',desc);};
test('Changed lines stay matched even when widths change',()=>{
 const r=compare(build([issue(27,2)]));
 assert.deepEqual(r.counts,{resolved:1,remaining:1,new:0,manualBefore:0,manualAfter:0});
 const row=r.rows.find(x=>x.status==='remaining');
 assert.equal(row.oldAmount,5);assert.equal(row.newAmount,2);
 assert.match(row.before,/line 25/);assert.match(row.after,/line 27/);
});
test('Equal totals can hide a new overflow in a different source',()=>{
 const r=compare(build([issue(27),issue(7,8,'main.tex')]));
 assert.equal(r.before.overflow,r.after.overflow);
 assert.equal(r.counts.new,1);assert.equal(r.counts.resolved,1);
 assert.equal(r.rows[0].after,'Main file · line 7');
});
test('Remaining warnings inside a rewritten equation retain the object identity',()=>{
 const r=compare(build([issue(9,1),issue(27)]));
 assert.equal(r.counts.remaining,2);assert.equal(r.counts.new,0);
 assert(r.rows.some(x=>x.label.includes('Equation')&&x.newAmount===1));
});
test('Repeated notices count individually and keep the maximum width',()=>{
 const r=compare(build([issue(27),issue(27,11)]),build([issue(25),issue(25),issue(25)]));
 assert.equal(r.counts.remaining,2);assert.equal(r.counts.resolved,1);
 assert.equal(r.worsened,1);assert.match(comparisonSummary(r),/larger overflow group/);
 assert.equal(r.rows[0].newAmount,11);assert.equal(r.rows[0].count,2);
});
test('Preamble setup and edit offsets stay local to each file',()=>{
 const r=compare(build([issue(27),issue(24,12,'main.tex')],2,'\\OTlayoutbox=\\box55'),build([issue(25),issue(20,12,'main.tex')]),['math','table'],['table']);
 assert.equal(r.spanning,1);assert.equal(r.counts.remaining,2);
 assert.equal(r.pageDelta,1);assert.match(comparisonSummary(r),/1 page added/);
});
test('Page decreases, loose spacing, general warnings and undefined references',()=>{
 const loose='main.tex:99: Underfull \\hbox (badness 1100) in paragraph at lines 99--100';
 const r=compare(build([loose,warning,warning]),build([issue(7),warning],3));
 assert.equal(r.pageDelta,-2);assert.match(comparisonSummary(r),/2 pages removed/);
 assert.equal(r.after.spacing,1);assert.equal(r.after.other,2);assert.equal(r.counts.remaining,1);assert.equal(r.counts.new,2);
 const exportText=comparisonMarkdown(r);
 assert.match(exportText,/Undefined reference/);
 assert(!/reviewer|secret|\.tex|LaTeX Warning|unpublished/.test(JSON.stringify(r)+exportText));
});
test('Unlocated output warnings and conflicting ranges require review',()=>{
 for(const msg of ['Overfull \\hbox (3pt too wide) while \\output is active','main.tex:4: Overfull \\hbox (2pt too wide) in paragraph at lines 9--10',issue(5010)]){
  const r=compare(build([msg]));
  assert.equal(r.counts.resolved,0);assert.equal(r.counts.manualBefore,2);assert.equal(r.counts.manualAfter,1);
 }
});
test('Overflows, vertical boxes, loose spacing and floats cannot cancel one another',()=>{
 const after=build([issue(27).replace('hbox','vbox'),'main.tex:77: LaTeX Warning: Float too large for page by 5pt on input line 77.']);
 const r=compare(after);
 assert.equal(r.counts.remaining,0);assert.equal(r.counts.new,2);assert.equal(r.counts.resolved,2);
});
test('The comparison is independent of the 100-item diagnostics view',()=>{
 const lines=Array.from({length:125},(_,i)=>issue(i+50,1,'main.tex'));
 const r=compare(build(lines.slice(1)),build(lines));
 assert.equal(r.counts.remaining,124);assert.equal(comparisonRows(r).length,125);
 assert.equal(r.counts.resolved,1);
});
test('Reject wrong main file, class, compiler, input set and IEEE mode',()=>{
 for(const raw of [adjusted.replace('**main','**other'),adjusted.replace('article','IEEEtran'),adjusted.replace('pdfTeX','XeTeX'),
  adjusted.replace('(./parts','(./wrong'),adjusted.replace('PDF statistics:','** Conference Paper **')])
  assert.throws(()=>compare(raw),/different|differ/);
});
test('Reject partial, mixed, repeated, binary, oversized or failed runs even with a PDF',()=>{
 for(const raw of [adjusted.split('Output written')[0],adjusted.replace('This is pdfTeX','Partial'),adjusted+'\n'+adjusted,
  adjusted+'\nOutput written on sample.pdf (2 pages).',adjusted+'\n! Undefined control sequence.',adjusted+'\nThis is BibTeX',
  adjusted+'\0','x'.repeat(4194305)])
  assert.throws(()=>compare(raw));
 assert.throws(()=>compare(adjusted,normal+'\n! Some error.'),/Original build/);
});
test('Withhold comparison for a missing resizing setup or invalid selection',()=>{
 assert.throws(()=>compare(adjusted,normal,['table']),/resizing setup/);
 assert.throws(()=>compare(adjusted,normal,[]),/Export/);
 assert.throws(()=>compare(adjusted,normal,['math'],['math']),/Export/);
});
test('Do not turn an omitted group into an apparent resolution',()=>{
 assert.throws(()=>compare(build(Array.from({length:2001},(_,i)=>issue(i+1,1,'main.tex')))),/Too many layout/);
});

{
 const {requireExportId,stampLine}=await import('../docs/exportid.mjs');
 const tag='OT-Layout-Copy: '+expected;
 const check=(text,id=expected,base=normal)=>compareLayoutLogs(base,text,report,scan,plan,['math'],[],id);
 test('A single exact generated line is required even for otherwise plausible older logs',()=>{
  for(const log of [adjusted,normal,normal.replaceAll('\n','\r\n')])assert.throws(()=>check(log),/Unverified/);
  assert.throws(()=>check(adjusted+'\n'+tag,'b'.repeat(32)),/mismatch/);
  assert.throws(()=>check(adjusted+'\n'+tag,'invalid'),/Download/);
  assert.throws(()=>check(adjusted+'\n'+tag,expected,normal+'\n'+tag),/original log already/);
 });
 test('Reject duplicate, cut-off, partial, quoted and malformed markers',()=>{
  for(const bad of [tag+'\n'+tag,tag+'\nOT-Layout-Copy: ?',tag+'0',tag.substring(0,tag.length-1),tag.toUpperCase(),
    ' '+tag,'quoted '+tag,'\\typeout{'+tag+'}',tag+' trailing',tag+'\n'+tag.toLowerCase(),tag.replace(': ',':\n')]){
   assert.throws(()=>check(adjusted+'\n'+bad),/Invalid or repeated/);
  }
 });
 test('Matching IDs retain all other checks and stay out of the result and report',()=>{
  for(const eol of ['\r\n','\n','\r']){
   const r=check(adjusted.split('\n').join(eol)+eol+tag+eol);
   assert.equal(r.idMatched,true);assert.equal(r.counts.resolved,1);
   assert(!JSON.stringify(r).includes(expected)&&!comparisonMarkdown(r).includes(expected));
   assert.match(comparisonMarkdown(r),/Export ID matched/);
  }
  assert.throws(()=>check(adjusted.replace('**main','**wrong')+'\n'+tag),/different main/);
  assert.throws(()=>check(adjusted+'\n'+tag+'\n! Undefined control sequence.'),/compiler error/);
  assert.throws(()=>check(adjusted+'\n'+tag+'\n'+adjusted),/one complete/);
 });
 test('Only a verified document boundary can receive a safe marker',()=>{
  const line='  \\begin{document} % note';
  assert(stampLine(line,expected).endsWith('\\begin{document} % note'));
  for(const value of ['','a'.repeat(31),'b'.repeat(33),'a'.repeat(32)+'\n','\\input{bad}']){
   assert.throws(()=>stampLine(line,value));
   assert.throws(()=>requireExportId(tag,value));
  }
  for(const bad of ['% \\begin{document}','x\\begin{document}','\\begin{document}\\foo'])assert.throws(()=>stampLine(bad,expected));
 });
}

test('The displayed filename prefix cannot identify the full export',()=>{
 const similar=expected.slice(0,8)+'b'.repeat(24);
 const log=adjusted+'\nOT-Layout-Copy: '+similar;
 assert.throws(()=>compareLayoutLogs(normal,log,report,scan,plan,['math'],[],expected),/Export ID mismatch/);
 assert.equal(compareLayoutLogs(normal,log,report,scan,plan,['math'],[],similar).idMatched,true);
});
test('A tag printed at the document boundary can precede the first included file',()=>{
 const line='OT-Layout-Copy: '+expected;
 const raw=adjusted.replace('(./'+privateName,line+'\n(./'+privateName);
 const run=s=>compareLayoutLogs(normal,s,report,scan,plan,['math'],[],expected);
 assert.equal(run(raw).counts.resolved,1);
 assert.throws(()=>run(raw+'\n'+line),/Invalid or repeated/);
 assert.throws(()=>run('OT-Layout-Copy: partial\n'+raw),/Invalid or repeated/);
});
test('An unlocated increased overflow still appears in the summary and report',()=>{
 const r=compare(build([issue(27),'Overfull \\vbox (3pt too high) while \\output is active'],2));
 assert.equal(r.counts.manualAfter,1);
 assert.equal(r.after.overflow,2);
 for(const text of [comparisonSummary(r),comparisonMarkdown(r)]){
  assert.match(text,/1 page added/);
  assert.match(text,/0 confirmed new/);
  assert.match(text,/to review across both logs/);
 }
});

const proof=(left,right)=>compareLayoutEvidence(build(left),build(right)+'\nOT-Layout-Copy: '+expected,report,scan,plan,['math'],[],expected);
const space=n=>'Underfull \\vbox (badness '+n+') has occurred while \\output is active []';
const pkg=(n,word='private-token')=>'Package folded Warning: '+word+' on input line '+n+'.';
test('Compare vertical spacing by severity and multiplicity without assigning a location',()=>{
 const a=[space(1200),space(9500),space(1200)];
 const r=proof(a,[...a].reverse());
 assert.deepEqual(r.evidence,{spacing:3,packages:0});
 assert.equal(r.result.counts.manualAfter,3);
 assert.equal(r.result.counts.manualBefore,3);
 assert.equal(r.result.counts.remaining,0);
 for(const b of [[],a.slice(1),[space(9500),space(9500),space(1200)],[...a,space(900)]])
  assert.equal(proof(a,b).evidence,null);
});
test('Require a complete, canonical output notice with a valid severity',()=>{
 for(const msg of [space(10001),space(45)+' changed',space(5).replace('vbox','hbox'),
  'Underfull \\vbox while \\output is active','Overfull \\vbox (3pt too high) while \\output is active']){
  assert.equal(proof([msg],[msg]).evidence,null);
 }
});
test('Match package text and tracked source lines across edit offsets only',()=>{
 const r=proof([pkg(25)],[pkg(27)]);
 assert.deepEqual(r.evidence,{spacing:0,packages:1});
 assert.equal(r.result.counts.manualAfter,1);
 assert.doesNotMatch(JSON.stringify(r),/private-token|reviewer-secret|folded/);
 for(const b of [[pkg(28)],[pkg(27,'different')],[pkg(27),pkg(27)],[')',pkg(27)]]){
  assert.equal(proof([pkg(25)],b).evidence,null);
 }
 assert.equal(proof([pkg(6)],[pkg(6)]).evidence,null);
 assert.equal(proof([pkg(90)],[') )',pkg(92)]).evidence,null);
});
test('Matching one group cannot excuse an unmatched overflow or critical warning',()=>{
 const a=[space(10000),pkg(25)],b=[pkg(27),space(10000)];
 assert.deepEqual(proof(a,b).evidence,{spacing:1,packages:1});
 for(const msg of ['Overfull \\hbox (3pt too wide) while \\output is active',
  'Package refs Warning: Reference missing undefined on input line 3.',
  'main.tex:4: Overfull \\hbox (2pt too wide) in paragraph at lines 9--10']){
  assert.equal(proof([...a,msg],[...b,msg]).evidence,null);
 }
});
