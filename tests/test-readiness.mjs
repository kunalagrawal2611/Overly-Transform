import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {encode} from '../docs/zip.mjs';
import {convert} from '../docs/engine.mjs';
import {analyzeLog} from '../docs/diagnostics.mjs';
import {scanSubmission,assessReadiness,readinessMarkdown,locationOf} from '../docs/readiness.mjs';
import {articleTemplate,stressManuscript} from './stress-fixture.mjs';
const tex=String.raw;
const name='private-person.tex';
function run(source='',log='',params={},mode='anonymous',extra={}){
 const files=new Map([[name,encode(source)],...Object.entries(extra)]);
 const r={main:name,files:[...files.keys()].sort(),mode,checks:[],diagnostics:[],warnings:[]};
 if(log)r.log=analyzeLog(log);
 const scan=scanSubmission(files,r);
 const review=assessReadiness(r,scan,params);
 return {r,review,scan,rows:review.sections,md:readinessMarkdown(review,r)};
}
const good='Output written on secret.pdf (9 pages, 80233 bytes).';
const page=(limit,count,log=good)=>run('',log,{limit,count}).rows[1];
assert.equal(page(9).state,'clear');
assert.match(page(8).summary,/Over the limit by 1 page\./);
assert.equal(page(8).state,'block');
assert.equal(page(12).state,'clear');
assert.equal(page(8,7).state,'clear');
assert.match(page(8,7).summary,/manual count.*9 total/);
assert.equal(page(8,10).state,'review');
assert.equal(page(8,'','').state,'pending');
assert.equal(page(8,7,'').state,'clear');
assert.equal(page('',5).state,'pending');
for(const n of ['0','-1','7.1','9e2','NaN','1000000'])assert.equal(page(n).state,'review');
assert.equal(page(10,'',good+'\n'+good).state,'pending');
assert.equal(page(8,'','This is BibTeX, Version 0.99d').state,'pending');
assert.equal(run('','! Emergency stop.\n'+good).rows[0].state,'block');
console.log('PASS page caps, manual exclusions, conflicting counts, malformed inputs and mixed build logs.');
const identity=tex`\author{Anonymous authors}
\hypersetup{pdfauthor={Anonymous authors}}
\institute{Affiliations withheld for review}
\icmlcorrespondingauthor{Anonymous Author}{anon.email@domain.com}`;
assert.equal(run(identity).scan.privacy.total,0);
const leak=identity+'\n% private-person@example.org\n'+tex`\section*{Acknowledgements}
\author{Private Person}
\hypersetup{pdfauthor={Private Person}}
\url{https://github.com/private-person/pkg}
\orcidlink{0000-0000-0000-0000}`;
const risk=run(leak,'',{},'anonymous',{'author-abc.png':encode('x'),'private.bib':encode('private-person@example.org')});
assert.equal(risk.scan.privacy.total,8);
assert.equal(risk.rows[2].state,'review');
assert.equal(run(leak,'',{},'final').rows[2].state,'off');
assert.match(risk.md,/Main file · line 5/);
assert.doesNotMatch(risk.md,/private.person|example.org|0000|author-abc|github\.com/i);
assert.match(locationOf(risk.scan.privacy.items[0],risk.r,true),/private-person.tex/);
console.log('PASS identity findings across comments, affiliations, bylines, metadata, links, bibliography and filenames.');
const layout=tex`\newcommand\todo[1]{#1}
% \setlength{\textwidth}{10in}
\begin{verbatim}
\vspace{-1mm}\todo{example}
\end{verbatim}
\begin{align}
y &= 2x
\end{align}
\begin{table}
\resizebox{1.25\linewidth}{!}{contents}
\end{table}
\setlength{\textwidth}{9in}
\vspace{-2pt}
\todo{reauthor}`;
const flagged=run(layout,tex`Overfull \hbox (6.2pt too wide) detected at line 8
./private-person.tex:10: Overfull \hbox (8pt too wide) at lines 10--11
LaTeX Warning: Float too large for page by 3.0pt on input line 11.
Overfull \vbox (1pt too high) while output is active`);
assert.equal(flagged.scan.format.total,3);
assert.equal(flagged.scan.width.total,1);
assert.equal(flagged.rows[4].items.length,5);
assert.match(flagged.md,/Possible equation · Horizontal overflow \(6.2pt\)/);
assert.match(flagged.md,/Possible table · Horizontal overflow \(8pt\)/);
assert.match(flagged.md,/Oversized float/);assert.match(flagged.md,/Vertical overflow/);
const ambiguous=run(layout,'Overfull \\hbox (2pt too wide) detected at line 7',{},'anonymous',{'other.tex':encode(layout)});
assert.doesNotMatch(ambiguous.md,/Possible equation/);
console.log('PASS equation and table line matching, unassigned overflow, spacing, placeholders and literal examples.');
const paper=stressManuscript(3);
paper.set('sections/late.tex',encode(tex`See \cite{secretkey} and \ref{sec:secret}.`));
paper.set('paper.tex',encode(new TextDecoder().decode(paper.get('paper.tex')).replace('\\end{document}','\\input{sections/late}\n\\end{document}')));
const {files,report}=convert(paper,articleTemplate(),'paper.tex','sample.tex',{mode:'anonymous'});
const old=structuredClone(files);
const scan=scanSubmission(files,report);
report.log=analyzeLog("LaTeX Warning: Reference 'sec:secret' undefined on input line 6.\nWarning--I didn't find a database entry for \"secretkey\"\n! <img src=x>\n"+good);
const a=assessReadiness(report,scan,{limit:'9'});
assert.equal(a.sections[3].items.length,4);
assert.doesNotMatch(readinessMarkdown(a,report),/secret|img src|late.tex/);
assert.deepEqual(files,old);
assert.deepEqual(assessReadiness(report,scan,{limit:'9'}),a);
delete report.log;
assert.equal(assessReadiness(report,scan).sections[3].items.length,2);
console.log('PASS source and log citations, nested references, safe checklist output and unchanged project bytes.');
const flood=run('name@example.org\n'.repeat(70),Array.from({length:110},(_,i)=>'LaTeX Warning: note '+i).join('\n')+
 "\nOverfull \\hbox (5pt too wide) at lines 1--2\nLaTeX Warning: Citation 'abc' undefined.\n"+good);
assert.equal(flood.rows[2].omitted,30);
assert.match(flood.rows[4].items[0].message,/full log/);
assert.equal(flood.rows[3].state,'review');
assert.equal(flood.rows[0].state,'review');
const skipped=run('',good,{},'anonymous',{'extra.tex':new Uint8Array(2*1024*1024+1),'bad.bib':new Uint8Array([255])});
assert.equal(skipped.scan.skipped,2);assert.equal(skipped.rows[2].state,'review');
console.log('PASS truncated logs, large inputs, skipped files and bounded finding lists.');

for(const line of [
 'Contact lab [at] example [dot] org', 'lab (at) institute.edu',
 '\\author{\nAda Fiction}', '\\hypersetup{pdfauthor={\nAda Fiction}}',
 '\\pdfinfo{/Author (Ada Fiction)}','\\icmlaffiliation{org}{Fictional University}',
 '\\correspondingauthor{A. Example}', 'ID 0000-0002-1825-0097'
]){
 const result=run(line);
 assert.equal(result.rows[2].state,'review',line);
 assert.doesNotMatch(result.md,/Fiction|example \[dot\]|0000-0002|institute\.edu/);
}
for(const line of [
 '\\author{Anonymous submission for review}', '\\institute{Blinded for review}',
 '\\institution{Withheld for review}', '\\newcommand{\\orcid}[1]{#1}',
 'See https://orcid.org/', 'Batch 1234-2345-3456-4567', '\\orcidlink{}'
])assert.equal(run(line).scan.privacy.total,0,line);
console.log('PASS multiline metadata, review placeholders, disguised contact details and ambiguous numeric identifiers.');

const parts={'parts/a.tex':encode('\\begin{align*}\nx&=1\n\\end{align*}'),
 'parts/b.tex':encode('\\begin{table}\nExample\n\\end{table}')};
const msg='Overfull \\hbox (8pt too wide) in paragraph at lines 2--3';
const nested=run('','(./main.tex (./parts/a.tex\n'+msg+'\n) (./parts/b.tex\n'+msg+'\n) )\n'+msg,{},'anonymous',parts);
const findings=nested.rows[4].items;
assert.deepEqual(findings.map(d=>d.file),['parts/a.tex','parts/b.tex','']);
assert.match(findings[0].message,/Possible equation.*log context/);
assert.match(findings[1].message,/Possible table.*log context/);
assert.match(findings[2].message,/^Layout/);
assert.doesNotMatch(nested.md,/parts\//);
const explicit=run('','(./parts/a.tex\n./parts/b.tex:2: '+msg,{},'anonymous',parts);
assert.match(explicit.md,/Possible table/);
assert.doesNotMatch(explicit.md,/log context/);
const repeated=run('','(./parts/b.tex\n'+msg+'\n'+msg,{},'anonymous',parts);
assert.match(repeated.md,/Reported 2 times/);
console.log('PASS nested TeX input changes, equal line numbers, explicit locations, ambiguity and duplicate counts.');

const spacing='Line break\\\\[-.1in]\n\\begin{table}\n\\begin{tabular}{l}X\\end{tabular}\n\\end{table}';
assert.match(run(spacing,msg).md,/Possible table/);
assert.doesNotMatch(run('\\[\nMissing closing delimiter',msg).md,/Possible equation/);
assert.match(run('Intro\n\\begin{table}\nA\n\\end{table}',msg.replace('2--3','1--3')).md,/Possible table/);
const deep=run('','('.repeat(300)+'(./parts/a.tex\n'+msg,{},'anonymous',parts);
assert.equal(deep.rows[4].items[0].file,'');
console.log('PASS optional line-break spacing, line ranges and bounded context recovery.');
const fig=run('\\begin{figure}\n\\mbox{example}\\\\[-2mm]\n\\end{figure}\nText',msg);
assert.match(fig.md,/Possible figure/);
assert.doesNotMatch(fig.md,/Possible equation/);
console.log('PASS figure warning localization with optional vertical line-break spacing.');
const groupWarning='pdfTeX warning: pdflatex (file ./private-folder/one.pdf): PDF inclusion: multiple pdfs with page group included in a single page';
const groups=run('',[groupWarning,groupWarning,groupWarning.replace('one.pdf','two.pdf'),good].join('\n'));
assert.equal(groups.rows[0].items.length,1);
assert.match(groups.md,/3 PDF page group warnings/);
assert.doesNotMatch(groups.md,/private-folder|one\.pdf|two\.pdf/);
assert.equal(groups.r.log.issues.length,2);
console.log('PASS PDF page group warnings summarized without revealing source filenames.');

const checkPrivacy=(text,positive)=>{
 const {scan,md}=run(text);
 assert.equal(scan.privacy.total>0,positive,text);
 assert.doesNotMatch(md,/Ada Fiction|codeberg\.org|example\.org|github\.com|survey-team|Unique Contact/);
};
for(const s of [
 'Our corresponding author is Ada Fiction of Fictional University.',
 'First author:\nÉlodie Dubois', 'The lead author is Dr. I. Tan.',
 'Our code is at https://codeberg.org/fictional-lab/method',
 'My homepage is https://ada-fiction.example.org/',
 'Author website:\n\\url{https://faculty.example.org/people/ada}',
 'The supplement is at https://survey-team.github.io/archive/',
 'Data from https://git.sr.ht/~ada/trial',
 'We use the upstream library https://github.com/demo/library. Our code is at https://codeberg.org/team/research.',
 'Our own external project https://gitlab.com/ada/research',
 '\\verb|\\author{Unique Contact}|','\\verb|\\author{Your Name}| % ada@example.org',
 '\\thanks{All results are rounded to two decimal places. Supported by Ada Fiction.}'
])checkPrivacy(s,true);
for(const s of [
 'We use the upstream library https://github.com/numpy/numpy.',
 'We cite the third-party implementation at \\url{https://gitlab.com/vendor/library}.',
 '\\thanks{All results are rounded to two decimal places.}',
 '\\verb|\\author{Your Name}| is an example command.',
 '\\verb+\\author{First Last}+','The corresponding author is anonymous.',
 'The first author is omitted for review.','The lead author is responsible for the final version.'
])checkPrivacy(s,false);
console.log('PASS author disclosures, personal links, repository ownership cues and teaching or technical examples.');

const original=tex`\documentclass{article}
\title{Synthetic byline test}
\author{Zoë Martín \and Ada Fiction\thanks{Contact}}
\begin{document}
\section{Protocol}See \input{method}.
\end{document}`;
const originalFiles=new Map([['paper.tex',encode(original)],['method.tex',encode('The experiment was led by ZOE\u0308 MARTI\u0301N.\nAda Fiction curated the data.')]]);
const converted=convert(originalFiles,articleTemplate(),'paper.tex','sample.tex',{mode:'anonymous'});
const before=structuredClone(converted.files);
const scanned=scanSubmission(converted.files,converted.report,converted.original);
assert.deepEqual(scanned.privacy.items.map(d=>[d.file,d.line]),[['method.tex',1],['method.tex',2]]);
const review=assessReadiness(converted.report,scanned);
assert.doesNotMatch(JSON.stringify(scanned)+readinessMarkdown(review,converted.report),/Ada Fiction|Zoë|Martín|curated|method\.tex.*curated/i);
assert.deepEqual(converted.files,before);
const bylineFiles=new Map([['paper.tex',encode('Ada Fictional and Martín conducted the study.')],['refs.bib',encode('@book{a,author={Ada Fiction}}')]]);
const bylineReport={mode:'anonymous',main:'paper.tex',files:[...bylineFiles.keys()]};
assert.equal(scanSubmission(bylineFiles,bylineReport,original).privacy.total,0);
bylineFiles.set('paper.tex',encode('Ada Fiction'));
assert.equal(scanSubmission(bylineFiles,{...bylineReport,mode:'final'},original).privacy.total,0);
assert.equal(scanSubmission(bylineFiles,bylineReport,'% \\author{Ada Fiction}\n\\begin{abstract}\n\\author{Ada Fiction}').privacy.total,0);
console.log('PASS in-memory Unicode byline comparison, file locations, boundaries, bibliography exclusions, named mode and report privacy.');
checkPrivacy('We released our implementation along with a high-level API in a framework. Documentation at https://framework.example.org.',false);
checkPrivacy('Our implementation is publicly available at \\url{https://host.example.org/group}.',true);
checkPrivacy('This manuscript was written by Ada Fiction.',true);
checkPrivacy('We use a third-party library at https://github.com/vendor/lib. Our code: https://host.example.org/ada.',true);
console.log('PASS author-linked project pages distinguished from unrelated documentation on the same line.');
checkPrivacy('All correspondence should be sent to Camille Petit.',true);
checkPrivacy('Please address correspondence to\nDr. I. Marquez.',true);
checkPrivacy('J. L. Price is the first author of this study.',true);
checkPrivacy('See J. L. Price for a summary of prior work.',false);
checkPrivacy('Address correspondence to the editor.',false);
checkPrivacy('The third-party toolkit is available on https://github.com/vendor/util.',false);
console.log('PASS correspondence statements, abbreviated authors and external implementation references.');
checkPrivacy('Isabel Marín was the lead author of this study.',true);
checkPrivacy('Rita Park is our corresponding author.',true);
checkPrivacy('See Isabel Marín for related work.',false);
checkPrivacy('The first author was responsible for this figure.',false);
bylineFiles.set('paper.tex',encode('Prepared by Ada\nFiction in 2025.\nZoë Martín\ncontributed.\nAda.\nFiction\nAda\nFictional'));
assert.deepEqual(scanSubmission(bylineFiles,bylineReport,original).privacy.items.map(x=>x.line),[2,3]);
console.log('PASS names across a line break and full names preceding explicit author roles.');

const releaseFile=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const releaseVersion=JSON.parse(releaseFile('package.json')).version;
const landing=releaseFile('docs/index.html');
assert.ok(landing.includes('Browser-local engine · v'+releaseVersion+'</span>'));
assert.ok(landing.includes('styles.css?v='+releaseVersion+'"'));
assert.ok(landing.includes('app.mjs?v='+releaseVersion+'"'));
for(const mod of ['app','engine','readiness','diagnostics','zip']){
 for(const [,dep,version] of releaseFile('docs/'+mod+'.mjs').matchAll(/from ['"]\.\/(\w+\.mjs)(?:\?v=([^'"]+))?['"]/g)){
  assert.equal(version,releaseVersion,mod+' imports '+dep+' with a stale version');
 }
}
assert.ok(readinessMarkdown(review,converted.report).includes('Overleaf Transform v'+releaseVersion+' · '));
console.log('PASS app, module imports, styles and downloadable checklist match the package version.');

for(const sample of [
 'Our first author is Data Scientist in this example role-playing exercise.',
 'Lead author: Software Engineer in this scenario.',
 'NumPy is maintained at https://github.com/numpy/numpy.',
 'ExampleLib is hosted on \\url{https://gitlab.com/examplelib/ExampleLib}.'
])checkPrivacy(sample,false);
for(const sample of [
 'Our first author is Data Scientist Ada Fiction.',
 'The first author is Data Scientist in this example. Corresponding author: Ada Fiction.',
 'Our software is hosted at https://github.com/ourlab/ourlab.',
 'NumPy is maintained at https://github.com/ada/numpy.',
 'NumPy is maintained at https://github.com/numpy/numpy-private.',
 'NumPy is maintained at https://github.com/numpy/numpy. Our code is at https://github.com/ada/demo.',
 'https://github.com/numpy/numpy', 'Our NumPy is maintained at https://github.com/numpy/numpy.',
 'Our first author is Data Scientist in this example. Send feedback to ada@example.org.'
])checkPrivacy(sample,true);
console.log('PASS occupational examples and matching software citations without hiding personal links, forks or adjacent identities.');

const loose=run(layout,tex`(./private-person.tex
Underfull \hbox (badness 9500) in paragraph at lines 7--8
Underfull \hbox (badness 9500) in paragraph at lines 7--8
Underfull \vbox (badness 10000) has occurred while \output is active []
Missing character: There is no Ω in font DemoPrivateFont!
Missing character: There is no Ω in font DemoPrivateFont!
Output written on output.pdf (1 page, 801 bytes).`);
assert.equal(loose.r.log.counts.underfull,2);
assert.equal(loose.r.log.counts['missing-glyph'],1);
assert.equal(loose.rows[0].state,'review');
assert.equal(loose.rows[4].state,'review');
assert.match(loose.md,/Possible equation · Underfull horizontal box.*Reported 2 times/);
assert.match(loose.md,/Underfull vertical box/);
assert.match(loose.md,/Missing character in a font. Reported 2 times/);
assert.doesNotMatch(loose.md,/DemoPrivateFont|Ω|private-person|overflow/i);
const explicitBox=analyzeLog('./notes.tex:33: Underfull \\hbox (badness 9000) in paragraph at lines 1--3');
assert.equal(explicitBox.issues[0].line,33);
assert.equal(explicitBox.errors,0);
console.log('PASS underfull boxes and missing glyphs are grouped, located and kept out of private checklist text.');

const multi=analyzeLog("Package hyperref Warning: Token not allowed in a PDF string (Unicode):\n(hyperref) removing a command on input line 42.\n"+
 "pdfTeX warning: pdflatex (file ./figures/very-long-figure-name.pdf): PDF inclusi\non: multiple pdfs with page group included in a single page\n"+
 "Package sample Warning: "+'x'.repeat(60)+"\n! Undefined control sequence.\nl.99 \\bad");
assert.equal(multi.warnings,3);
assert.equal(multi.errors,1);
assert.equal(multi.issues[0].line,99);
assert.equal(multi.issues[1].line,42);
assert.match(multi.issues[2].message,/PDF inclusion: multiple pdfs/);
assert.doesNotMatch(multi.issues[3].message,/Undefined/);
const bibRun=run('',"[123] Biber.pm:130> WARN - I didn't find a database entry for 'private-key'\n[124] Utils.pm:410> ERROR - Cannot find 'private-file.bib'\n"+good);
assert.equal(bibRun.r.log.warnings,1);assert.equal(bibRun.r.log.errors,1);
assert.equal(bibRun.rows[0].state,'block');
assert.equal(bibRun.rows[3].state,'review');
assert.match(bibRun.md,/Unresolved citation/);
assert.doesNotMatch(bibRun.md,/private-key|private-file/);
console.log('PASS continued package and PDF warnings, Biber diagnostics and later errors remain distinct.');
