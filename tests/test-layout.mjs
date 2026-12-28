import assert from 'node:assert/strict';
import {encode} from '../docs/zip.mjs';
import {analyzeLog} from '../docs/diagnostics.mjs';
import {scanSubmission} from '../docs/readiness.mjs';
import {analyzeLayout,layoutMarkdown,points} from '../docs/layout.mjs';

const tex=String.raw;
const files=new Map([
 ['main.tex',encode(tex`\begin{figure}
\includegraphics{chart}
\end{figure}
\begin{equation}
x=2
\end{equation}
A long paragraph
Another line
\begin{verbatim}
\begin{table}
\end{table}
\end{verbatim}`)],
 ['parts/private-name.tex',encode(tex`\begin{table*}
\begin{tabular}{cc}
secret@example.org
\end{tabular}
\end{table*}`)]
]);
const report={main:'main.tex',files:[...files.keys()],mode:'final'};
const scan=scanSubmission(files,report);
const check=raw=>analyzeLayout(analyzeLog(raw),scan,report);
const notice=tex`Overfull \hbox (8.51012pt too wide) in paragraph at lines 2--4`;
const nested=tex`This is pdfTeX
**main.tex
(./main.tex
(./parts/private-name.tex
`+notice+'\n'+notice+'\n'+notice.replace('8.51012','12.1')+tex`
)
Overfull \hbox (23pt too wide) detected at line 6
Underfull \hbox (badness 10000) in paragraph at lines 7--8
)`;
{
 const r=check(nested);
 assert.deepEqual(r.rows.map(x=>[x.kind,x.count,x.amount]),[['Equation',1,23],['Table',3,12.1],['Paragraph',1,null]]);
 assert.equal(r.overflow,4);assert.equal(r.spacing,1);
 assert.equal(r.rows[1].file,'parts/private-name.tex');
 assert.equal(r.rows[1].range,'lines 2–4');
 assert.equal(r.max,23);
 assert.match(r.rows[1].basis,/Inferred/);
 console.log('PASS nested source context, measured maxima, grouping, sorting and spacing separation');
}
{
 const r=check(nested+'\n./main.tex:2: LaTeX Warning: Float too large for page by 4.03pt on input line 2.\n'+tex`Overfull \vbox (1.75pt too high) has occurred while \output is active`);
 const f=r.rows.find(x=>x.axis==='float'),v=r.rows.find(x=>x.axis==='vertical');
 assert.equal(f.kind,'Figure');assert.equal(f.basis,'Explicit file');assert.equal(f.amount,4.03);
 assert.equal(v.kind,'Page');assert.equal(v.file,'');assert.equal(v.amount,1.75);
 assert.equal(points(0.003),'<0.01 pt');
 assert.equal(points(null),'Size unknown');
 console.log('PASS explicit float and output-routine diagnostics do not invent page or file matches');
}
{
 const md=layoutMarkdown(check(nested.replace('12.1pt too wide','12.1pt too wide <script>injected</script>')));
 assert.match(md,/File 2 · lines 2–4/);
 assert.doesNotMatch(md,/private-name|main\.tex|example\.org|injected|script|Overfull|\.tex:/);
 assert.equal(check(notice).rows[0].file,'');
 assert.equal(check('./main.tex:5: '+notice).rows[0].file,'');
 assert.equal(check('./main.tex:2: '+notice.replace('--4','--1000')).rows[0].file,'');
 assert.equal(check('./main.tex:2: '+notice).rows[0].kind,'Unresolved');
 assert.equal(check('./main.tex:10: '+notice.replace('2--4','10--11')).rows[0].kind,'Paragraph');
 console.log('PASS private report, ambiguous environments, literal examples and inconsistent source bounds');
}
{
 for(const raw of [nested.replace('**main.tex','**wrong.tex'),nested+'\n'+nested,nested+'\nOutput written on main.pdf (2 pages).\nOutput written on main.pdf (1 page).']){
  const r=check(raw);
  assert(r.blocked&&r.rows.every(x=>!x.file&&!x.line&&!x.ref));
 }
 const real=check(nested+'\n** Conference Paper **\n**********\n** WARNING: Ignoring useless \\section in Appendix (line 841).');
 assert(!real.blocked);
 assert.equal(check('main.tex:7: '+notice.replace('2--4','7--\n8')).rows[0].end,8);
 console.log('PASS reject mixed and mismatched runs, accept IEEE banners and recover wrapped ranges');
}
{
 const warnings=Array.from({length:180},(_,i)=>'LaTeX Warning: Long list '+i+'.').join('\n');
 const r=analyzeLog(warnings+'\n'+nested+'\n! Undefined control sequence.');
 assert(r.issues.length===100&&r.issues[0].severity==='error');
 assert.equal(analyzeLayout(r,scan,report).overflow,4);
 const huge=check(Array.from({length:2100},(_,i)=>'main.tex:'+(i+1)+': '+notice.replace('2--4',String(i+1))).join('\n'));
 assert.equal(huge.rows.length,2000);assert.equal(huge.overflow,2100);assert.equal(huge.omitted,100);
 assert.equal(check('Output written on x.pdf (1 page).').rows.length,0);
 console.log('PASS layout groups survive the general display cap and have an independent storage bound');
}
