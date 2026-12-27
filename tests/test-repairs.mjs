import assert from 'node:assert/strict';
import {encode,decode,readZip,makeProjectZip} from '../docs/zip.mjs';
import {planRepairs,planTemplateRepairs} from '../docs/repairs.mjs';
const main='paper.tex', part='parts/data.tex';
const report={main,checks:[{ok:true}],target:{family:'Article',className:'article'},conversionMode:'adapter'};
const document=pre=>'\\documentclass{article}\n'+pre+'\n\\begin{document}\n\\input{parts/data}\n\\end{document}\n';
const project=(body='\\toprule',pre='')=>new Map([[main,encode(document(pre))],[part,encode(body)]]);
const evidence=(snippet='\\toprule',n=1,file=part)=>'./'+file+':'+n+': Undefined control sequence.\nl.'+n+' '+snippet+'\n';
const plan=(files=project(),raw=evidence(),extra={})=>planRepairs(files,{...report,...extra},raw);
const none=(...args)=>assert.equal(plan(...args).changes.length,0);
const ids=p=>p.changes.map(x=>x.id);
{
 const files=project('\\toprule\n\\midrule\n$x\\in\\mathbb{R}$\n\\multirow{2}{*}{A}');
 const saved=structuredClone(files);
 const raw=evidence()+evidence('\\midrule',2)+evidence('$x\\in\\mathbb',3)+evidence('\\multirow',4);
 const p=plan(files,raw);
 assert.deepEqual(ids(p),['booktabs','multirow','amsfonts']);
 assert.equal(p.changes[0].at,3);
 const one=p.apply(['multirow']);
 assert.equal(decode(one.get(main)),document('').replace('\\begin','\\usepackage{multirow}\n\\begin'));
 const all=p.apply(ids(p));
 assert.deepEqual(files,saved);
 assert.equal(decode(all.get(main)).split('\\begin{document}')[1],document('').split('\\begin{document}')[1]);
 assert.deepEqual(all.get(part),saved.get(part));
 none(all,raw);
 const {archive}=await makeProjectZip(all,main);
 assert.deepEqual(await readZip(new Uint8Array(await archive.arrayBuffer()),{preservePaths:true}),all);
 assert.throws(()=>p.apply(['booktabs','booktabs']));
 assert.throws(()=>p.apply(['arbitrary']));
 assert.throws(()=>p.apply([]));
 files.set(part,encode('edited'));
 assert.throws(()=>p.apply(['booktabs']));
 console.log('PASS selective repair, package deduplication, unchanged body, ZIP round trip and stale plan rejection');
}
{
 for(const name of ['toprule','midrule','cmidrule','bottomrule','addlinespace','multirow','mathbb','mathfrak']){
  const raw='(./paper.tex\n(./parts/data.tex\n! Undefined control sequence.\n<recently read> \\'+name+' \n\nl.1 \\'+name+'\n)';
  const p=plan(project('\\'+name),raw);
  assert.equal(p.changes[0].inferred,true);
  assert.equal(p.changes[0].file,part);
 }
 const files=project();files.set(main,encode(document('').replace('\\input{parts/data}','\\toprule')));
 assert.deepEqual(ids(plan(files,evidence('\\toprule',4,main))),['booktabs']);
 none(files,evidence('\\toprule',2,main));
 console.log('PASS explicit and nested TeX file locations for all eight supported commands');
}
{
 for(const raw of [evidence('\\midrule'),evidence('\\toprule',2),evidence('\\toprule',1,'other.tex'),
  evidence().replace('l.1','l.2'),evidence().replace('l.1','<recently read> \\multirow\nl.1'),
  '**other.tex\n'+evidence(),'! Undefined control sequence.\nl.1 \\toprule',
  'This is pdfTeX\nThis is pdfTeX\n'+evidence(),evidence()+'Output written on a.pdf (1 page).\nOutput written on b.pdf (2 pages).',
  './parts/data.tex:1: Undefined control sequence.','./parts/data.tex:1: LaTeX Warning: Undefined control sequence.\nl.1 \\toprule',
  evidence()+'! LaTeX Error: File `booktabs.sty\' not found.',evidence()+'! LaTeX Error: Option clash for package booktabs.',
  '! LaTeX Error: Missing $ inserted.\nl.1 \\toprule', 'Output written on paper.pdf (1 page).'])none(undefined,raw);
 none(project('\\topruleX'));none(project('\\\\toprule'));none(project('% \\toprule'));
 none(project('\\begin{verbatim}\n\\toprule\n\\end{verbatim}'),evidence('\\toprule',2));
 none(project('\\verb|\\toprule|'),evidence('\\verb|\\toprule'));
 none(project('\\PrivateMacro'),evidence('\\PrivateMacro'));
 none(project('\\input{secret}'),evidence('\\input'));
 none(project('\\toprule'),evidence('\\toprule\\input'));
 console.log('PASS mismatched, ambiguous, stale, warning-only, literal and unsupported evidence rejected');
}
{
 for(const pre of ['\\usepackage{booktabs}','\\RequirePackage[foo]{abc,booktabs}','\\newcommand{\\midrule}{X}',
  '\\def\\toprule{xx}','\\providecommand{\\toprule}{}','\\PassOptionsToPackage{x}{booktabs}',
  '\\usepackage{\\something}','\\AtBeginDocument{}','\\begin{document}'])none(project(undefined,pre));
 for(const path of ['Booktabs.sty','local/booktabs.sty','article.cls'])none(project().set(path,encode('')));
 for(const name of ['amsfonts','amssymb','unicode-math','bbold'])none(project('\\mathbb','\\usepackage{'+name+'}'),evidence('\\mathbb'));
 none(undefined,undefined,{target:{className:'article',family:'ICLR'}});
 none(undefined,undefined,{conversionMode:'experimental'});
 none(undefined,undefined,{checks:[{ok:false}]});
 none(project().set(part,new Uint8Array([255,254])));
 none(project().set('big.tex',new Uint8Array(4*1024*1024)));
 assert.throws(()=>plan(project(),'\0'));
 console.log('PASS custom classes, local packages, preloaded alternatives, unsafe input and incomplete preservation blocked');
}
{
 const raw='./paper.tex:4: pdfTeX error (font expansion): auto expansion is only possible with scalable fonts\n';
 const files=project('\\toprule','\\usepackage{microtype}');
 const p=plan(files,raw+evidence());
 assert.deepEqual(ids(p),['booktabs','font']);
 const fixed=p.apply(ids(p));
 assert.equal(decode(fixed.get(main)),document('\\usepackage[expansion=false]{microtype}\n\\usepackage{booktabs}'));
 none(fixed,raw+evidence());
 none(files,raw.replace(':4:',':900:'));
 none(files,raw.replace(main,'other.tex'));
 none(project('\\toprule','\\usepackage[final]{microtype}'),raw);
 assert.equal(decode(files.get(main)),document('\\usepackage{microtype}'));
 console.log('PASS existing pdfTeX font fix combined with package insertion and reapplication guards');
}
{
 const raw='This is pdfTeX\n**paper.tex\nDocument Class: article 2025\n'+evidence();
 const p=await planTemplateRepairs(project(),report,raw);
 assert.equal(p.profile,'Standard article');
 assert.deepEqual(ids(p),['booktabs']);
 for(const invalid of [raw.replace('article','IEEEtran'),raw.replace('article','custom'),raw+'(./iclr2027_conference.sty )\n',raw+'\n**other.tex\n']){
  assert.deepEqual(ids(await planTemplateRepairs(project(),report,invalid)),[]);
 }
 console.log('PASS standard article routing and mismatched document classes, venue logs and main files');
}
{
 for(const [family,className,style,filename] of [['IEEE','IEEEtran','','IEEEtran.cls'],['ICLR','article','iclr2027_conference','iclr2027_conference.sty']]){
  const target={family,className,style};
  const info={...report,target};
  const raw='This is pdfTeX\n**paper.tex\nDocument Class: '+className+' 2015/08/26 V1.8b\n'+evidence();
  for(const files of [project(),project().set(filename,encode('% modified')),project().set(filename,new Uint8Array(1024*1024+1)),project().set('nested/'+filename,encode('copy'))]){
   const result=await planTemplateRepairs(files,info,raw);
   assert.deepEqual(result.changes,[]);
   assert.match(result.reason,/template files differ/i);
   assert.deepEqual(ids(planRepairs(files,info,raw)),[]);
  }
 }
 console.log('PASS absent, modified, oversized and shadowed venue files stay manual for IEEE and ICLR');
}
{
 for(const target of [{family:'IEEE',className:'article'},{family:'ICLR',className:'article',style:'iclr2026_conference'},{family:'NeurIPS',className:'article'}]){
  const r=await planTemplateRepairs(project(),{...report,target},evidence());
  assert.deepEqual(r.changes,[]);
 }
 const files=project('\\toprule','\\usepackage{iclr2027_conference,times}');
 assert.deepEqual(ids(await planTemplateRepairs(files,report,evidence())),[]);
 console.log('PASS unsupported editions and disguised venue packages cannot inherit standard article edits');
}
{
 const warnings=Array.from({length:120},(_,i)=>'LaTeX Warning: Item '+i+'.').join('\n')+'\n';
 const p=plan(project(),warnings+evidence());
 assert.deepEqual(ids(p),['booktabs']);
 none(project(),warnings.replaceAll('LaTeX Warning:','! LaTeX Error:')+evidence());
 assert.deepEqual(ids(plan(project(),'**paper.tex\n**********\n'+evidence())),['booktabs']);
 none(project(),'**paper.tex\n**second.tex\n'+evidence());
 console.log('PASS large warning counts and decorative banners do not hide original error evidence');
}
{
 const files=project('\\toprule','\\PassOptionsToPackage{numbers, compress}{natbib}');
 files.set('ot-references.tex',encode('\\expandafter\\ifx\\csname urlstyle\\endcsname\\relax\n\\fi'));
 assert.deepEqual(ids(plan(files)),['booktabs']);
 none(new Map(files).set('ot-references.tex',encode('\\expandafter\\ifx\\csname someCommand\\endcsname\\relax\n\\fi')));
 none(project('\\toprule','\\PassOptionsToPackage{numbers, compress}{booktabs}'));
 console.log('PASS narrow bibliography exceptions retain the dynamic loading guard');
}
{
 const files=project('\\mu = \\expectation_{x}','\\newcommand{\\expectation}{\\mathop{\\mathbb{E}}}');
 const raw='./parts/data.tex:1: Undefined control sequence.\n\\expectation ->\\mathop {\\mathbb \n            {E}}\nl.1 \\mu = \\expectation\n';
 const p=plan(files,raw);
 assert.deepEqual(ids(p),['amsfonts']);
 assert.equal(p.changes[0].trigger,'\\mathbb via \\expectation');
 for(const bad of [raw.replace('{E}','{F}'),raw.replace('mathbb','mathfrak'),raw.replace('l.1','l.2'),raw.replace('\\mu','\\pi'),raw.replace('expectation ->','other ->')])none(files,bad);
 none(new Map(files).set('macros.tex',encode('\\renewcommand{\\expectation}{42}')),raw);
 none(project('\\mu = \\expectation_{x}','\\newcommand{\\expectation}[1]{\\mathbb{#1}}'),raw);
 console.log('PASS math-alphabet proposals require matching macro definition, argument, expansion and call site');
}
{
 const extra={source:{family:'Springer LNCS',className:'llncs'},conversionMode:'experimental',templateProfile:{tier:'adapter',...report.target},checks:Array.from({length:11},()=>({ok:true}))};
 const log='This is pdfTeX\n**paper.tex\nDocument Class: article 2025\n'+evidence();
 assert.deepEqual(ids(plan(project(),log,extra)),['booktabs']);
 none(project(),evidence(),extra);
 none(project().set('local.sty',encode('')),log,extra);
 none(project(),log,{...extra,templateProfile:{...extra.templateProfile,tier:'experimental'}});
 none(project(),log,{...extra,source:{family:'Custom',className:'other'}});
 console.log('PASS recognized LNCS input still requires a verified target, full log, clean inventory and no extra loaders');
}
