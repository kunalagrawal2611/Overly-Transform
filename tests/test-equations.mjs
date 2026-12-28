import assert from 'node:assert/strict';
import {encode,decode} from '../docs/zip.mjs';
import {planResizes} from '../docs/resize.mjs';
const report={main:'main.tex',files:['main.tex'],target:{className:'article',family:'Article'},conversionMode:'adapter',mode:'final',checks:Array.from({length:11},()=>({ok:true}))};
const opening='\\begin{equation}',closing='\\end{equation}';
const expr='r = a_1 + a_2 + a_3 + a_4 + a_5';
const label='\\label{eq:demo}';
const log=(at)=>['This is pdfTeX, Version 3.14','**main.tex','(./main.tex','Document Class: article 2024',
 'Overfull \\hbox (46.75pt too wide) detected at line '+at,'[]',')','Output written on main.pdf (1 page, 4500 bytes).'].join('\n');
const wrap=s=>opening+'\n'+s+'\n'+closing;
async function make(block,options={}){
 const lines=['\\documentclass{article}',options.pkg??'\\usepackage{amsmath}','\\begin{document}',block,'\\end{document}'];
 const source=lines.join('\n').replaceAll('\n',options.eol||'\n');
 const files=new Map([['main.tex',encode(source)]]);
 const raw=log(3+block.split('\n').length);
 const plan=await planResizes(files,report,options.change?options.change(raw):raw);
 return {plan,source,files,raw};
}
const {plan,source,files,raw}=await make(wrap(expr+'\n'+label));
assert.equal(plan.changes.length,1,plan.reason);
assert.equal(plan.setup,'');
const c=plan.changes[0];
assert.equal(c.kind,'Equation');
assert.equal(c.rows,2);
assert(c.after.includes('\\end{gathered}\n'+label+'\n'+closing));
assert(c.after.includes('\\\\\n{}+'));
const result=plan.apply([c.id]);
assert.equal(decode(result.get('main.tex')),source.replace(c.before,()=>c.after));
assert.equal(decode(files.get('main.tex')),source);
assert.equal((await planResizes(result,report,raw)).changes.length,0);
assert.throws(()=>plan.apply([c.id],[c.id]));
console.log('PASS Equation numbering, end label, equation-only preamble and original bytes preserved');

const defs='x = a+b \\qquad y = c+d \\qquad z = \\frac{a+b}{c+d}';
const multi=await make(wrap(label+'\n'+defs),{eol:'\r\n'});
const edit=multi.plan.changes[0];assert(edit,multi.plan.reason);
assert.equal(edit.rows,3);
assert(edit.after.includes(label+'\n\\begin{gathered}'));
assert(edit.after.includes('x = a+b \\\\\ny = c+d \\\\\nz = \\frac{a+b}{c+d}'));
assert(!/(^|[^\r])\n/.test(decode(multi.plan.apply([edit.id]).get('main.tex'))));
console.log('PASS Independent definitions stack at spacing commands with leading label and CRLF retained');

for(const [a,b] of [['\\[','\\]'],['\\begin{displaymath}','\\end{displaymath}'],['\\begin{equation*}','\\end{equation*}']]){
 const {plan:p}=await make(a+expr+b);
 assert.equal(p.changes.length,1,p.reason);
 assert(p.changes[0].after.startsWith(a+'\n')&&p.changes[0].after.endsWith('\n'+b));
 assert.equal((await make(a+expr+label+b)).plan.changes.length,0);
}
console.log('PASS Single-line unnumbered displays keep their original delimiters');

for(const body of ['x = \\frac{a+b}{c+d}', 'x = (a+b+c+d)', 'x = \\left[a+b+c+d\\right]', 'x = a_{k+1}', 'x = a^{x+y+z}',
 'x = a+b+c % note', 'x = a+b+c \\tag{A}', 'x = a+b+c \\nonumber', 'x = a+b+c \\notag', 'x = a+b+c \\\\ d+e',
 'x = a+b+c & d+e', 'x = a+b+c \\begin{matrix}d\\end{matrix}',expr+'\\resizebox{1cm}{!}{x}',expr+'{',expr+']',expr+'\\left(',
 expr+label+label,'a + b + c + d','x = a \\quad b + c + d','x = a + b + c = d',expr+'\\over y',expr+'\\input{unsafe}']){
 const {plan:p}=await make(wrap(body));
 assert.equal(p.changes.length,0,body);
}
for(const env of ['align','gather','eqnarray','multline']){
 const {plan:p}=await make(wrap(expr).replaceAll('equation',env));
 assert.equal(p.changes.length,0);
 assert.match(p.reason,/manual review/);
}
console.log('PASS Leave grouped terms, tags, custom alignments, nested displays and ambiguous math alone');

for(const change of [s=>s.replace('at line 6','at line 5'),s=>s.replace('detected at line 6','in paragraph at lines 6--6'),
 s=>s.replace('[]',s.split('\n')[4]),s=>s.replace('Overfull','Underfull'),s=>s.replace('hbox','vbox'),
 s=>s.replace('main.tex','other.tex'),s=>s.replace('[]','! Undefined control sequence.'),s=>s+s]){
 assert.equal((await make(wrap(expr),{change})).plan.changes.length,0);
}
for(const pkg of ['% \\usepackage{amsmath}','\\usepackage{graphicx}','\\usepackage{amsmath}\\renewenvironment{gathered}{}{}']){
 assert.equal((await make(wrap(expr),{pkg})).plan.changes.length,0);
}
console.log('PASS Require one matching closing-line overflow, explicit amsmath and no conflicting environment');

const mixed=await make(wrap('m = \\left(a+b\\right) \\cdot \\min(x+y,z)'));
const m=mixed.plan.changes[0];
assert(m.after.includes('{}\\cdot \\min(x+y,z)'));
m.after='forged';
assert(!decode(mixed.plan.apply([m.id]).get('main.tex')).includes('forged'));
mixed.files.get('main.tex')[0]=0;
assert.throws(()=>mixed.plan.apply([m.id]),/changed/);
console.log('PASS Use top-level product boundaries and reject stale input or modified preview text');

for(const pkg of ['\\usepackage{amsmath-extra}','\\usepackage{my-amsmath}','\\usepackage{math-tools,amsmath-patch}']){
 assert.equal((await make(wrap(expr),{pkg})).plan.changes.length,0,pkg);
}
for(const pkg of ['\\usepackage [fleqn] { amsmath }','\\usepackage{graphicx, amsmath, amsfonts}']){
 assert.equal((await make(wrap(expr),{pkg})).plan.changes.length,1,pkg);
}
console.log('PASS Match complete amsmath package names, including spaced and grouped imports');
