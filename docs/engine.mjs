import {preflight,diagnosticMarkdown} from './diagnostics.mjs?v=2.10.0';
import {decode as decodeText,encode,makeZip,normalizeCommentEncoding} from './zip.mjs?v=2.10.0';

const decode=b=>decodeText(b).replace(/\r\n?/g,'\n');

const VERIFIED_FAMILIES=new Set(['Article','IEEE','ICLR','NeurIPS']);
const FORMATTING=new Set(['cite','stfloats','dblfloatfix','balance','flushend','geometry','fullpage','titlesec','titling','fancyhdr','setspace','savetrees','anysize','a4wide','lineno','authblk']);
const VENUE_STYLE=/^(?:sn-jnl|llncs|elsarticle|cas-sc|cas-dc|iclr\d{2,4}(?:_conference)?|neurips_?\d{4}|nips_?\d{4}|nips\d{2}submit_e|cvpr|eccv|iccv|acmart|IEEEtran|icml\d{4})$/i;
const TEXT_EXT=/\.(?:tex|ltx|sty|cls|bst|bib|def|clo|cfg|fd|bbx|cbx)$/i;
const FIG_EXT=['.pdf','.png','.jpg','.jpeg','.eps','.svg','.tif','.tiff','.bmp','.ps','.webp'];
const SUP_EXT=/\.(?:sty|cls|bst|def|clo|cfg|fd|bbx|cbx)$/i;
const CITE=/^(?:[A-Za-z]*cite[A-Za-z]*|nocite)$/i;
const REF=/^(?:ref|pageref|eqref|autoref|cref|Cref|vref|nameref|cpageref)$/;
const EXCLUDED_CITE=new Set(['citestyle','setcitestyle','citesetup','citename']);
const norm=x=>x.replace(/\\\s+/g,' ').trim();
const basename=x=>x.split('/').pop();
const dirname=x=>x.includes('/')?x.slice(0,x.lastIndexOf('/')):'';
const compact=x=>x.replace(/\s+/g,' ').trim();

function commentMask(s,anonymous=false){
 let out='',i=0;
 while(i<s.length){
  if(s[i]==='\\'){
   // Protect literal code from comment sanitization; inspect it manually for identities.
   const rest=s.slice(i), env=rest.match(/^\\begin\{(verbatim\*?|Verbatim|lstlisting|minted)\}/);
   if(env){const marker='\\end{'+env[1]+'}',j=s.indexOf(marker,i+env[0].length);if(j>=0){const end=j+marker.length;out+=s.slice(i,end);i=end;continue;}}
   const verb=rest.match(/^\\verb\*?([^\sA-Za-z])/);
   if(verb){const j=s.indexOf(verb[1],i+verb[0].length);if(j>=0){out+=s.slice(i,j+1);i=j+1;continue;}}
   out+=s[i]+(s[i+1]||'');i+=2;continue;
  }
  if(s[i]==='%'){
   let j=s.indexOf('\n',i);if(j<0)j=s.length;
   out+=anonymous?'%':' '.repeat(j-i);i=j;continue;
  }
  out+=s[i++];
 }
 return out;
}
export function scanMask(s){
 let m=commentMask(s);
 m=m.replace(/\\begin\{(?:verbatim\*?|Verbatim|lstlisting|minted)\}[\s\S]*?\\end\{(?:verbatim\*?|Verbatim|lstlisting|minted)\}/g,x=>x.replace(/[^\n]/g,' '));
 m=m.replace(/\\verb\*?([^\s])(?:(?!\1)[^\n])*?\1/g,x=>x.replace(/[^\n]/g,' '));
 return m;
}
function skip(s,i){while(i<s.length&&/\s/.test(s[i]))i++;return i;}
export function group(s,i,open='{',close='}'){
 i=skip(s,i);if(s[i]!==open)return null;let depth=1,curly=0;
 for(let j=i+1;j<s.length;j++){
  if(s[j]==='\\'){j++;continue;}
  if(open==='['&&s[j]==='{')curly++;
  else if(open==='['&&s[j]==='}'&&curly)curly--;
  else if(!curly&&s[j]===open)depth++;
  else if(!curly&&s[j]===close&&--depth===0)return {start:i,end:j+1,value:s.slice(i+1,j)};
 }
 return null;
}
function cmds(s,count={}) {
 const mask=scanMask(s),re=/\\([A-Za-z@]+)(\*)?/g,out=[];let m;
 while((m=re.exec(mask))){
  if(m.index>0&&mask[m.index-1]==='\\')continue;
  let p=re.lastIndex,opts=[],args=[];
  while(true){const g=group(mask,p,'[',']');if(!g)break;opts.push(s.slice(g.start+1,g.end-1));p=g.end;}
  const n=count[m[1]]??(['icmlauthor','icmlaffiliation','icmlcorrespondingauthor','icmlsetsymbol'].includes(m[1])?2:1);
  for(let j=0;j<n;j++){const g=group(mask,p);if(!g)break;args.push(s.slice(g.start+1,g.end-1));p=g.end;}
  if(m[1]==='input'&&!args.length){const a=mask.slice(p).match(/^\s+([^\s{}\\]+)(?=\s|$)/);if(a){args=[a[1]];p+=a[0].length;}}
  out.push({name:m[1],star:!!m[2],start:m.index,end:p,nameEnd:re.lastIndex,args,opts,raw:s.slice(m.index,p)});
 }
 return out;
}
function edit(s,list){
 const ordered=list.sort((a,b)=>a.start-b.start||b.end-a.end),chosen=[];let end=-1;
 for(const e of ordered){if(e.start>=end){chosen.push(e);end=e.end;}}
 for(let i=chosen.length-1;i>=0;i--){let e=chosen[i];s=s.slice(0,e.start)+(e.value??'')+s.slice(e.end);}
 return s;
}
const find=(s,n)=>cmds(s,{markboth:2,href:2,hypersetup:1,IEEEPARstart:2}).filter(x=>x.name===n);
function envBlock(s,name){
 const tokens=cmds(s).filter(c=>(c.name==='begin'||c.name==='end')&&c.args[0]===name);let depth=0,st;
 for(const c of tokens){if(c.name==='begin'){if(depth++===0)st=c;}else if(--depth===0&&st)return{start:st.start,end:c.end,body:s.slice(st.end,c.start),begin:st,finish:c};}
 return null;
}
function docInfo(s){
 const cls=find(s,'documentclass')[0],env=envBlock(s,'document');
 if(!cls||!env)return null;
 const sty=find(s.slice(0,env.begin.start),'usepackage').flatMap(x=>(x.args[0]||'').split(',').map(z=>z.trim())).find(x=>VENUE_STYLE.test(x));
 const name=cls.args[0]?.trim()||'unknown';
 const family=/^iclr/i.test(sty||'')?'ICLR':/^neurips|^nips/i.test(sty||'')?'NeurIPS':name==='IEEEtran'?'IEEE':name==='llncs'?'Springer LNCS':name==='sn-jnl'?'Springer Nature':name==='elsarticle'?'Elsevier':/^cas-(?:sc|dc)$/.test(name)?'Elsevier CAS':name==='acmart'?'ACM':sty&&/^(?:cvpr|eccv|iccv|icml)/i.test(sty)?sty.toUpperCase():name==='article'&&!sty?'Article':'Custom';
 const title=['title','papertitle','articletitle','icmltitle'].flatMap(x=>find(s,x)).filter(x=>x.args.length).sort((a,b)=>a.start-b.start)[0];
 return {className:name,classDeclaration:cls.raw,classOptions:cls.opts.join(','),style:sty||'',family,env,pre:s.slice(0,env.begin.start),body:env.body,title:title?.args[0]||'',titleRaw:title?.raw||'',titleCommand:title?.name||'title'};
}
// Structural profiles are inferred from the active example, not the venue
// name alone. Unfamiliar classes are offered only as experimental drafts.
const ICML_META=['icmlauthor','icmlaffiliation','icmlcorrespondingauthor','icmlsetsymbol','icmltitlerunning','printAffiliationsAndNotice'];
const METADATA=[...ICML_META,'thanks','author','authors','name','affiliation','affil','address','institute','email','ead','correspondingauthor','authorrunning','titlerunning','orcid','orcidID','cortext','corref','fntext','fnref','tnotetext','tnoteref','subtitle','shorttitle','shortauthors','journal','received','accepted','date','authornote','authornotemark','authorinfo','additionalaffiliation','authorbio','equalcont','presentaddress'];
const KEYWORDS=['IEEEkeywords','keywords','keyword','keywordslist','icmlkeywords'];
const TITLE_COMMANDS=['title','papertitle','articletitle','icmltitle'];
const HEADER_NAMES=new Set([...METADATA,...TITLE_COMMANDS,'maketitle','abstract','keywords','keyword','bibliographystyle']);
function topMetadata(text,names){
 const set=new Set(names),commands=cmds(text).filter(c=>set.has(c.name));
 let end=-1;return commands.filter(c=>{if(c.start<end)return false;end=c.end;return true;});
}
function findForm(d,names){
 for(const [placement,part] of [['preamble',d.pre],['body',d.body]]){
  for(const name of names){const env=envBlock(part,name);if(env)return {kind:'environment',name,placement,block:env};}
  const c=topMetadata(part,names).find(x=>x.args.length);if(c)return {kind:'command',name:c.name,placement,block:c};
 }
 return null;
}
function profile(d,files=null,main=''){
 const raw=d.pre+'\n'+d.body,front=envBlock(d.body,'frontmatter');
 const authorCmd=topMetadata(raw,['author','authors','name','icmlauthor']).find(x=>x.args.length);
 const icml=/^ICML\d{4}$/.test(d.family)&&d.titleCommand==='icmltitle'&&authorCmd?.name==='icmlauthor';
 const wideTitle=icml?find(d.body,'twocolumn').find(c=>c.opts.length&&/\\icmltitle\b/.test(scanMask(c.opts[0]))):null;
 const icmlTitleSpacing=wideTitle?scanMask(wideTitle.opts[0]).match(/\\vskip\s+[0-9.]+\s*(?:in|pt|mm|cm)\b/)?.[0]||'':'';
 const abstract=findForm(d,['abstract']);
 const keyword=findForm(d,KEYWORDS);
 const maketitle=find(d.body,'maketitle')[0];
 const authorPattern=icml?'icml':d.family==='ACM'?'acm':d.family==='Springer LNCS'||/\\inst\b/.test(scanMask(raw))||find(raw,'institute').length?'institute':d.family==='Springer Nature'||/\\fnm\b|\\sur\b/.test(scanMask(raw))?'structured':d.family==='Elsevier'||d.family==='Elsevier CAS'||front||topMetadata(raw,['author']).length>1?'individual':'standard';
 const layout=icml&&wideTitle?'icml-twocolumn':front?'frontmatter':d.family==='Elsevier'?'frontmatter':maketitle?(abstract?.placement==='preamble'||abstract?.placement==='body'&&abstract.block.start<maketitle.start?'maketitle-after-abstract':'maketitle-before-abstract'):d.family==='Springer Nature'?'maketitle-after-abstract':find(raw,d.titleCommand).length?'automatic':'standard';
 const packages=find(d.pre,'usepackage').flatMap(c=>(c.args[0]||'').split(',').map(x=>x.trim()));
 const citations=/^(?:ICLR|NeurIPS|CVPR|ICML\d{4}|Elsevier|Elsevier CAS|Springer Nature|ACM)$/.test(d.family)||packages.includes('natbib')||/\\cite[pt]\b/.test(scanMask(d.body))?'natbib':'standard';
 let bibliography=topMetadata(raw,['bibliographystyle'])[0]?.args[0]||null;
 if(!bibliography&&d.family==='Springer LNCS')bibliography='splncs04';
 if(!bibliography&&d.family==='Elsevier'){
  // The stock examples often use a literal thebibliography block and
  // document their corresponding BibTeX style in a commented template line.
  // Recognize only the known Elsevier style names, and only when the selected
  // archive actually supplies the corresponding .bst file.
  const hints=[...new Set([...raw.matchAll(/^\s*%+\s*\\bibliographystyle\s*\{(elsarticle-(?:num-names|num|harv))\}/gm)].map(m=>m[1]))];
  if(hints.length===1&&files&&[...files.keys()].some(k=>basename(k)===hints[0]+'.bst'))bibliography=hints[0];
  else bibliography=/authoryear/.test(d.classOptions)?'elsarticle-harv':'elsarticle-num';
 }
 if(!bibliography&&d.family==='ACM')bibliography='ACM-Reference-Format';
 if(!bibliography&&d.family==='Springer Nature')bibliography='class-managed';
 if(!bibliography&&files){
  const bst=[...files.keys()].filter(n=>/\.bst$/i.test(n));if(bst.length===1)bibliography=basename(bst[0]).replace(/\.bst$/i,'');
 }
 const twoColumn=/\b(?:twocolumn|iicol|sigconf|5p)\b/.test(d.classOptions)||d.family==='IEEE'||d.family==='Elsevier CAS'&&d.className==='cas-dc'||/\\begin\{(?:figure|table)\*\}/.test(scanMask(d.body))||/^(?:CVPR|ICCV|ECCV|ICML)/i.test(d.family);
 const special=!!front||d.titleCommand!=='title'||authorCmd&&authorCmd.name!=='author'||abstract?.kind==='command'||keyword?.kind==='command'||authorPattern!=='standard';
 const localCustom=d.family==='Article'&&files&&packages.some(k=>!FORMATTING.has(k)&&!['amsmath','amssymb','amsfonts','graphicx','array','booktabs','tabularx','hyperref','url','natbib','xcolor','algorithm','algorithmic','subfig','caption','subcaption','times','textcomp','verbatim'].includes(k)&&[...files.keys()].some(n=>basename(n)===k+'.sty'));
 const tier=VERIFIED_FAMILIES.has(d.family)&&!special&&!localCustom?'adapter':'experimental';
 return {tier,icmlTitleSpacing,family:d.family,className:d.className,style:d.style,titleCommand:d.titleCommand||'title',authorCommand:authorCmd?.name||'author',authorPattern,layout,
  abstractForm:abstract?.kind||(d.family==='Springer Nature'?'command':'environment'),abstractPlacement:abstract?.placement||'body',
  keywordForm:keyword?.kind||(d.family==='Springer LNCS'||d.family==='Springer Nature'?'command':d.family==='Elsevier'?'environment':'text'),
  keywordName:keyword?.name||(d.family==='Elsevier'?'keyword':'keywords'),
  keywordInAbstract:!!(abstract&&keyword&&abstract.placement===keyword.placement&&keyword.block.start>abstract.block.start&&keyword.block.end<abstract.block.end),
  keywordsBeforeTitle:!!(maketitle&&keyword&&keyword.placement==='body'&&keyword.block.start<maketitle.start),
  titleInPreamble:find(d.pre,d.titleCommand).length>0,authorInPreamble:!!topMetadata(d.pre,['author','authors','name']).length,
  bibliography:bibliography||'plain',citations,twoColumn,
  hasTitleExample:!!find(raw,d.titleCommand).length,hasAuthorExample:!!authorCmd,hasAbstractExample:!!abstract,hasMaketitle:!!maketitle};
}
export function projectInfo(files){
 const candidates=[];
 for(const [name,b] of files)if(/\.tex$/i.test(name)){
  try{const d=docInfo(decode(b));if(d){const spec=profile(d,files,name);candidates.push({path:name,title:compact(d.title).slice(0,160),className:d.className,style:d.style,family:d.family,profile:spec});}}catch{}
 }
 candidates.sort((a,b)=>Number(b.path==='main.tex')-Number(a.path==='main.tex')||a.path.localeCompare(b.path));
 return {candidates,totalFiles:files.size,bytes:[...files.values()].reduce((n,b)=>n+b.length,0)};
}
export function inspectConversionPlan(source,target,sourceMain,targetMain){
 const s=docInfo(decode(source.get(sourceMain))),t=docInfo(decode(target.get(targetMain)));
 if(!s||!t)throw Error('Select valid main LaTeX documents.');
 const sp=profile(s,source,sourceMain),tp=profile(t,target,targetMain);
 return {experimental:sp.tier==='experimental'||tp.tier==='experimental',source:sp,target:tp};
}
function pathResolve(base,p){
 if(!p||/^[\/]|[:\\{}$#]/.test(p))return null;
 const arr=[];for(const a of ((base?base+'/':'')+p).split('/')){if(!a||a==='.')continue;if(a==='..'){if(!arr.length)return null;arr.pop();}else arr.push(a);}return arr.join('/');
}
function resolve(files,request,from,main,extensions=[],graphics=[]){
 const clean=request.trim();if(!clean)return null;
 const candidates=/\.[A-Za-z\d]+$/.test(clean)?[clean]:[clean,...extensions.map(x=>clean+x)];
 const bases=[dirname(from),dirname(main),'',...graphics.flatMap(g=>[pathResolve(dirname(main),g),pathResolve(dirname(from),g)]).filter(x=>x!==null)];
 for(const base of [...new Set(bases)])for(const p of candidates){const k=pathResolve(base,p);if(k!==null&&files.has(k))return k;}
 return null;
}
// Offsets from cmds and matchAll arrive in increasing order for each file.
function locations(file,raw){
 let at=0,line=1;
 return pos=>{
  while(at<pos)if(raw[at++]==='\n')line++;
  return {file,line};
 };
}
// arXiv exports can contain a rendered bibliography without the database.
// Only accept a literal job-name companion with a complete classic list.
function companionBibliography(files,main,citations){
 const path=main.replace(/\.(?:tex|ltx)$/i,'.bbl');
 if(path===main||!files.has(path)||!/^[\w.-]+$/.test(basename(path)))return null;
 const raw=scanMask(decode(files.get(path)));
 // BibTeX alpha.bst may put its standard label helper before the list.
 // Accept this exact definition only. Keep the full original bytes on export.
 const list=raw.replace(/^\s*\\newcommand\{\\etalchar\}\[1\]\{\$\^\{#1\}\$\}\s*/,'');
 if(!/^\s*\\begin\s*\{thebibliography\}\s*\{[^{}]*\}[\s\S]*\\end\s*\{thebibliography\}\s*$/.test(list))return null;
 // Permit only the standard natbib URL style probe, not arbitrary constructed commands.
 const checked=raw.replace(/^\\expandafter\\ifx\\csname urlstyle\\endcsname\\relax[ \t]*$/gm,'');
 if(/\\(?:input|include|openin|openout|read|write|immediate|directlua|special|catcode|csname|usepackage|documentclass|bibliography|endinput)\b/.test(checked))return null;
 if(find(raw,'begin').filter(c=>c.args[0]==='thebibliography').length!==1)return null;
 const keys=new Set(find(raw,'bibitem').map(c=>c.args[0]?.trim()).filter(Boolean));
 if(!keys.size||Object.keys(citations).some(k=>k!=='*'&&!keys.has(k)))return null;
 return path;
}
function inventory(files,main,diagnostics=null){
 let companion=null;
 const databases=[];
 const visited=new Set(),active=new Set(),needed=new Set(),warnings=[],missing=[],figures=[],labels=Object.create(null),refs=Object.create(null),citations=Object.create(null),headings=[],equations=[],tabularCells=[],envs={};
 let graphicDirs=[],emptyCut=false;
 const inc=(m,k)=>{m[k]=(m[k]||0)+1;};
 function visit(path,from){
  if(active.has(path)){diagnostics?.cycle(path,from);warnings.push('Input cycle: '+path);return;}
  if(visited.has(path))return;visited.add(path);needed.add(path);active.add(path);
  const raw=decode(files.get(path)),cs=cmds(raw,{href:2,import:2,subimport:2,inputminted:2});
  const locate=locations(path,raw);
  let cutEnd=0;
  for(const c of cs){
   // Only ignore references inside \cut after seeing a literal empty
   // definition in this file or an earlier input. Keep the source intact.
   if(c.start<cutEnd&&(CITE.test(c.name)||REF.test(c.name)||c.name==='label'))continue;
   if(['newcommand','renewcommand','def','let'].includes(c.name)&&
      /^\\(?:newcommand|renewcommand|def|let)\*?\s*\{?\s*\\cut\b/.test(raw.slice(c.start,c.start+80))){
    emptyCut=/^\\(?:newcommand|renewcommand)\*?\s*\{\\cut\}\s*\[1\]\s*\{\s*\}/.test(raw.slice(c.start,c.start+100));
   }
   if(c.name==='cut'&&emptyCut&&c.args.length){cutEnd=Math.max(cutEnd,c.end);continue;}
   const at=diagnostics&&locate(c.start);
   diagnostics?.command(c,at);
   const missingFile=message=>{missing.push(message);diagnostics?.missing(message.slice(path.length+2),at);};
   const a=c.args[0]?.trim();
   if(!a)continue;
   if(c.name==='graphicspath'){graphicDirs.push(...[...a.matchAll(/\{([^{}]+)\}/g)].map(m=>m[1]));}
   else if(['input','include','subfile'].includes(c.name)){
    const k=resolve(files,a,path,main,['.tex','.ltx']);if(k&&/\.(?:tex|ltx)$/i.test(k))visit(k,at);else if(k)needed.add(k);else missingFile(path+': '+c.name+'{'+a+'}');
   }else if(c.name==='includegraphics'){
    const k=resolve(files,a,path,main,FIG_EXT,graphicDirs);if(k){needed.add(k);figures.push(k);}else missingFile(path+': graphic '+a);
   }else if(['bibliography','addbibresource'].includes(c.name)){
    databases.push({path,at,c,a});
   }else if(['lstinputlisting','verbatiminput','inputminted'].includes(c.name)){
    const target=c.name==='inputminted'?c.args[1]:a,k=resolve(files,target||'',path,main);if(k)needed.add(k);else missingFile(path+': file '+target);
   }else if(c.name==='usetikzlibrary'){
    for(const entry of a.split(',')){
     const id=entry.trim();
     if(!/^[\w.-]+$/.test(id))continue;
     const k=resolve(files,'tikzlibrary'+id+'.code.tex',path,main);
     if(k){needed.add(k);visitSupport(k);}
    }
   }else if(['usepackage','RequirePackage','documentclass','LoadClass','bibliographystyle'].includes(c.name)){
    const ext=['documentclass','LoadClass'].includes(c.name)?'.cls':c.name==='bibliographystyle'?'.bst':'.sty';
    for(const p of a.split(',')){const k=resolve(files,p,path,main,[ext]);if(k){needed.add(k);if(/\.(?:cls|sty)$/i.test(k))visitSupport(k);}}
   }else if(['import','subimport','subfileinclude','input@path','includeonly','externaldocument'].includes(c.name))warnings.push('Review package-specific dependency \\'+c.name+' in '+path);
   else if(c.name==='label')inc(labels,a);
   else if(REF.test(c.name))a.split(',').forEach(k=>{inc(refs,k.trim());diagnostics?.use('label',k.trim(),at);});
   else if(CITE.test(c.name)&&!EXCLUDED_CITE.has(c.name))a.split(',').forEach(k=>{if(/^#[1-9]$/.test(k.trim()))return;inc(citations,k.trim());diagnostics?.use('citation',k.trim(),at);});
   else if(['section','subsection','subsubsection','paragraph','chapter'].includes(c.name))headings.push(compact(a));
   else if(c.name==='begin')inc(envs,a.replace(/\*$/,''));
  }
  const masked=scanMask(raw);
  for(const m of masked.matchAll(/\\begin\s*\{(tabularx|tabular\*?|longtable)\}/g)){
   let pos=m.index+m[0].length;
   const optional=group(masked,pos,'[',']');if(optional)pos=optional.end;
   const width=['tabularx','tabular*'].includes(m[1])?group(masked,pos):null;if(width)pos=width.end;
   const spec=group(masked,pos);if(!spec)continue;
   const end=masked.indexOf('\\end{'+m[1]+'}',spec.end);if(end<0)continue;
   const cells=masked.slice(spec.end,end).replace(/\\cite[pt]\b/g,'\\cite').replace(/\\vspace\*?\s*\{[^}]+\}/g,'');
   tabularCells.push(compact(cells));
  }
  for(const m of masked.matchAll(/\\begin\{(equation\*?|align\*?|gather\*?|multline\*?|displaymath)\}([\s\S]*?)\\end\{\1\}/g))equations.push(compact(m[2]));
  active.delete(path);
 }
 const supVisited=new Set();
 function visitSupport(path){
  if(supVisited.has(path))return;supVisited.add(path);
  const raw=decode(files.get(path));
  for(const c of cmds(raw)){
   const a=c.args[0]?.trim();if(!a)continue;
   if(['RequirePackage','usepackage','LoadClass','documentclass'].includes(c.name)){
    const ext=['LoadClass','documentclass'].includes(c.name)?'.cls':'.sty';
    for(const p of a.split(',')){const k=resolve(files,p,path,main,[ext]);if(k){needed.add(k);visitSupport(k);}}
   }else if(['input','InputIfFileExists'].includes(c.name)){
    const k=resolve(files,a,path,main,['.tex','.def','.cfg']);if(k){needed.add(k);if(TEXT_EXT.test(k))visitSupport(k);}
   }
  }
 }
 visit(main);
 for(const {path,at,c,a} of databases){
  const items=a.split(',');
  const resolved=items.map(item=>resolve(files,item,path,main,['.bib']));
  if(databases.length===1&&path===main&&c.name==='bibliography'&&
     items.every(x=>/^[\w./-]+$/.test(x.trim()))&&resolved.every(k=>!k)&&
     !envs.thebibliography&&!Array.from(files.keys()).some(k=>/\.bib$/i.test(k))){
   companion=companionBibliography(files,main,citations);
   if(companion){needed.add(companion);continue;}
  }
  resolved.forEach((key,i)=>{
   if(key)needed.add(key);
   else{const msg='bibliography '+items[i];missing.push(path+': '+msg);diagnostics?.missing(msg,at);}
  });
 }
 const bibkeys=new Set(),databaseKeys=new Map();
 for(const k of needed)if(/\.bbl$/i.test(k)){
  const raw=decode(files.get(k)),locate=locations(k,raw);
  for(const c of find(raw,'bibitem'))if(c.args[0]){
   const key=c.args[0].trim();bibkeys.add(key);diagnostics?.bib(key,locate(c.start));
  }
 }
 for(const k of needed)if(/\.bib$/i.test(k)){
  const raw=decode(files.get(k)),locate=locations(k,raw);for(const m of raw.matchAll(/@([A-Za-z]+)\s*[({]\s*([^,\s{}()]+)\s*,/g))if(!['string','comment','preamble'].includes(m[1].toLowerCase())){bibkeys.add(m[2]);databaseKeys.set(m[2].toLowerCase(),m[2]);diagnostics?.bib(m[2],locate(m.index));}
 }
 // Inline bibliography entries are also supported.
 for(const k of visited)for(const c of find(decode(files.get(k)),'bibitem'))if(c.args[0])bibkeys.add(c.args[0].trim());
 return {visited,needed,companion,databaseKeys,missing:[...new Set(missing)],warnings:[...new Set(warnings)],figures,labels,refs,citations,headings,equations,tabularCells,envs,bibkeys,undefinedRefs:Object.keys(refs).filter(k=>!(k in labels)),undefinedCites:Object.keys(citations).filter(k=>k!=='*'&&!bibkeys.has(k)),duplicateLabels:Object.keys(labels).filter(k=>labels[k]>1)};
}
function stripPreamble(pre,source,sourceMain,targetPkgNames,targetFamily,notes,opts,unused=new Set()){
 const list=[];const tokens=cmds(pre,{markboth:2,IEEEPARstart:2,href:2});
 const packageNames=new Set(targetPkgNames);
 const sourceFamily=docInfo(decode(source.get(sourceMain)))?.family;
 for(const m of scanMask(pre).matchAll(/\\newcommand\s*\{\\theHalgorithm\}\s*\{\\arabic\{algorithm\}\}/g)){
  list.push({start:m.index,end:m.index+'\\newcommand'.length,value:'\\providecommand'});
  notes.push('Kept the source algorithm hyperlink counter only when the target has no definition.');
 }
 for(const c of tokens){
  if(['documentclass','title','author','date','markboth','maketitle','IEEEpubid','IEEEpubidadjcol','iclrfinalcopy','nipsfinalcopy','neuripsfinalcopy','hypersetup'].includes(c.name)){list.push({...c,value:''});continue;}
  if(opts.mode==='anonymous'&&(['affiliation','affil','email','address','institute','thanks','authorrunning','titlerunning'].includes(c.name)||opts.universal&&['authors','authorinfo','correspondingauthor','ead','orcid','orcidID','cortext','corref','fntext','fnref','tnotetext','tnoteref','shortauthors','authornote','authornotemark','additionalaffiliation'].includes(c.name))){list.push({...c,value:''});continue;}
  if(sourceFamily==='ICLR'&&c.name==='iclrconference'&&!pre.slice(pre.lastIndexOf('\n',c.start-1)+1,c.start).trim()&&
     !/\\(?:newcommand|renewcommand|def)\s*\{?\\iclrconference\b/.test(scanMask(pre))){
   list.push({start:c.start,end:c.nameEnd,value:''});
   notes.push('Removed the legacy ICLR submission-type switch.');continue;
  }
  if(['CVPR','ICCV'].includes(sourceFamily)&&targetFamily!==sourceFamily&&c.name===sourceFamily.toLowerCase()+'finalcopy'&&
     !pre.slice(pre.lastIndexOf('\n',c.start-1)+1,c.start).trim()){
   list.push({start:c.start,end:c.nameEnd,value:''});notes.push('Removed the source '+sourceFamily+' final-copy switch.');continue;
  }
  if(sourceFamily==='ACM'&&targetFamily!=='ACM'&&['setcopyright','settopmatter'].includes(c.name)){list.push({...c,value:''});notes.push('Removed source ACM publication-layout command '+c.name+'.');continue;}
  if(c.name==='usepackage'){
   const names=(c.args[0]||'').split(',').map(n=>n.trim()).filter(Boolean);
   const kept=names.filter(n=>!packageNames.has(n)&&!VENUE_STYLE.test(n)&&!unused.has(n)&&!(sourceFamily==='Springer LNCS'&&targetFamily!=='Springer LNCS'&&['newtxtext','newtxmath'].includes(n))&&!(FORMATTING.has(n))&&!((['ICLR','NeurIPS','CVPR','Elsevier','Springer Nature','ACM'].includes(targetFamily)||/^ICML\d{4}$/.test(targetFamily)||opts.universal&&!opts.keepNatbib&&opts.targetProfile.citations==='standard')&&n==='natbib'));
   for(const n of kept)packageNames.add(n);
   // acmart selects its math fonts at compile time. On installations
   // without newtxmath the same source still needs the AMS fallback.
   if(targetFamily==='ACM'&&kept.includes('amssymb')){
    const use='\\usepackage'+c.opts.map(o=>'['+o+']').join('');
    const others=kept.filter(n=>n!=='amssymb');
    list.push({...c,value:[others.length?use+'{'+others.join(',')+'}':'',
     '\\IfPackageLoadedTF{newtxmath}{}{'+use+'{amssymb}}'].filter(Boolean).join('\n')});
    notes.push('Retained amssymb as a fallback when acmart does not load newtxmath, avoiding duplicate AMS symbols.');
    continue;
   }
   if(kept.length<names.length){const removed=names.filter(n=>!kept.includes(n));notes.push('Removed or replaced source formatting package(s): '+removed.join(', ')+'.');list.push({...c,value:kept.length?'\\usepackage'+c.opts.map(o=>'['+o+']').join('')+'{'+kept.join(',')+'}':''});}
  }
  if(c.name==='hyphenation'&&targetFamily!=='IEEE'&&find(pre,'documentclass')[0]?.args[0]==='IEEEtran'&&compact(c.args[0]||'')==='op-tical net-works semi-conduc-tor IEEE-Xplore'){
   list.push({...c,value:''});
   notes.push('Removed the standard IEEE sample hyphenation list; custom hyphenation rules are retained.');
  }
  if(['bibliographystyle'].includes(c.name))list.push({...c,value:''});
 }
 return edit(pre,list).trim();
}
function targetSetup(target,main,ti,opts,notes){

 const lines=[],names=new Set();
 const style=ti.style;
 // CVPR's released author kit uses literal conference identifiers and an
 // explicitly defined link colour. Carry only these bounded declarations,
 // not arbitrary example macros or venue boilerplate.
 const cvpr=ti.family==='CVPR'&&style==='cvpr';
 const icml=opts.targetProfile.layout==='icml-twocolumn';
 const acm=ti.family==='ACM';
 const els=ti.family==='Elsevier';
 // Some CVPR kits defer cleveref until the end of the preamble. If a
 // source loads it earlier, pass the same required option before either load.
 if(cvpr&&find(opts.sourcePre,'usepackage').some(c=>c.args[0]?.split(',').some(x=>x.trim()==='cleveref'))){
  const styleFiles=[...target.keys()].filter(k=>basename(k)==='cvpr.sty');
  if(styleFiles.length===1){
   const styleText=scanMask(decode(target.get(styleFiles[0])));
   if(/\\AtEndPreamble\s*\{\s*\\usepackage\s*\[\s*capitalize\s*\]\s*\{cleveref\}/.test(styleText)){
    lines.push('\\PassOptionsToPackage{capitalize}{cleveref}');
    notes.push('Matched the uploaded CVPR style’s deferred cleveref capitalization option to avoid a package clash.');
   }
  }
 }
 const cvprDefinitions=cvpr?[...scanMask(ti.pre).matchAll(/\\def\s*\\(confName|confYear)\s*\{([A-Za-z0-9][A-Za-z0-9 -]{0,24})\}/g)].map(m=>m[0]):[];
 const cvprColors=cvpr?[...scanMask(ti.pre).matchAll(/\\definecolor\s*\{cvprblue\}\s*\{rgb\}\s*\{[\d.,\s]+\}/g)].map(m=>m[0]):[];
 let packages=find(ti.pre,'usepackage');
 // Preserve target package declarations; strip sample-only definitions and author data.
 for(const c of packages){
  let n=(c.args[0]||'').split(',').map(x=>x.trim()).filter(Boolean);
  let options=c.opts.slice();
  if(ti.family==='NeurIPS'&&n.some(x=>/^neurips|^nips/i.test(x))){
   const orig=options.join(',').split(',').map(x=>x.trim()).filter(x=>x&&!['final','preprint'].includes(x));
   if(opts.mode==='final')orig.push('final');
   options=orig.length?[orig.join(',')]:[];
  }
  if(icml&&n.includes(style)){
   const original=options.join(',').split(',').map(x=>x.trim()).filter(x=>x&&!['accepted','preprint'].includes(x));
   if(opts.mode==='final')original.push('accepted');
   options=original.length?[original.join(',')]:[];
   notes.push('Selected ICML blind-review or accepted mode to match the requested draft.');
  }
  if(cvpr&&n.includes('cvpr')){
   const original=options.join(',').split(',').map(x=>x.trim()).filter(x=>x&&!['review','rebuttal','pagenumbers'].includes(x));
   if(opts.mode==='anonymous')original.push('review');
   options=original.length?[original.join(',')]:[];
   notes.push('Set CVPR review or camera-ready mode according to the selected submission mode.');
  }
  if(cvpr&&n.includes('hyperref'))lines.push(...cvprColors);
  n=n.filter(x=>!names.has(x));
  if(n.length){n.forEach(x=>names.add(x));lines.push('\\usepackage'+options.map(x=>'['+x+']').join('')+'{'+n.join(',')+'}');}
 }
 if(cvpr){lines.push(...cvprDefinitions);if(cvprDefinitions.length)notes.push('Preserved literal conference identifiers from the supplied CVPR example.');}
 if(ti.family==='ICLR'&&style&&!names.has(style)){names.add(style);lines.unshift('\\usepackage{'+style+',times}');names.add('times');}
 let styleCmd=find(ti.body,'bibliographystyle')[0]||find(ti.pre,'bibliographystyle')[0];
 let bibstyle=styleCmd?.args[0]?.trim()||(ti.family==='ICLR'?style:ti.family==='IEEE'?'IEEEtran':null);
 if(ti.family==='NeurIPS'&&!bibstyle)bibstyle='plainnat';
 if(!bibstyle)bibstyle=opts.universal?opts.targetProfile.bibliography:'plain';
 if(opts.mode==='anonymous'&&!icml&&!acm&&!els&&!['ICLR','NeurIPS','CVPR'].includes(ti.family))notes.push('The target sample has no recognized automatic review mode; generic anonymous author text will be used. Review venue-specific anonymity requirements.');
 let classDeclaration=ti.classDeclaration;
 if(acm){
  const original=ti.classOptions.split(',').map(x=>x.trim()).filter(x=>x&&!['review','anonymous','authordraft','authorversion','nonacm','nonacm=true','nonacm=false'].includes(x));
  const formats=['manuscript','acmsmall','acmlarge','acmtog','sigconf','sigchi','sigchi-a','sigplan','acmengage','acmcp'];
  const selected=original.find(x=>formats.includes(x));
  const classOpts=opts.mode==='anonymous'?['manuscript',...original.filter(x=>!formats.includes(x)),'review','anonymous']:original;
  if(opts.mode!=='anonymous'&&(!selected||selected==='manuscript'))notes.push('ACM: named draft retains the selected template format; choose the final publication format explicitly if this is a manuscript review template.');
  classOpts.push('nonacm');
  classDeclaration='\\documentclass'+(classOpts.length?'['+classOpts.join(',')+']':'')+'{acmart}';
  // The public template contains example rights identifiers, not rights
  // information for this manuscript. Produce a clearly incomplete draft.
  lines.push('\\setcopyright{none}','\\settopmatter{printacmref=false}');
  notes.push('Selected ACM submission layout and nonacm draft mode to suppress the class default fictitious publication identifiers.');
  if(opts.mode==='anonymous')opts.targetProfile.twoColumn=false;
 }
 if(els){
  const clsEntry=[...target.entries()].find(([k])=>basename(k)==='elsarticle.cls');
  const clsText=clsEntry?scanMask(decode(clsEntry[1])):'';
  const classOpts=ti.classOptions.split(',').map(x=>x.trim()).filter(x=>x&&!['doubleblind','review'].includes(x));
  const supports=key=>new RegExp('\\\\DeclareOption\\s*\\{'+key+'\\}').test(clsText)||ti.classOptions.split(',').map(x=>x.trim()).includes(key);
  if(opts.mode==='anonymous'){
   if(supports('doubleblind')){classOpts.push('doubleblind');notes.push('Selected the supplied elsarticle class native doubleblind option, in addition to replacing identifying front matter.');}
   else notes.push('The supplied elsarticle class does not expose a recognized doubleblind option; used generic anonymous front matter. Verify journal policy.');
   if(classOpts.includes('preprint')&&supports('review'))classOpts.push('review');
  }else if(classOpts.includes('preprint'))notes.push('The selected Elsevier template is a preprint layout. Named output retains that layout, not a typeset final publication.');
  classDeclaration='\\documentclass'+(classOpts.length?'['+classOpts.join(',')+']':'')+'{elsarticle}';
  notes.push('Preserved the selected Elsevier citation style: '+bibstyle+'. No sample journal metadata was copied.');
 }
 return {lines,names,bibstyle,classDeclaration};
}
const HEADING_LEVEL={chapter:0,section:1,subsection:2,subsubsection:3,paragraph:4,subparagraph:5};
function disclosureHeading(title){
 const clean=scanMask(title||'').replace(/[~\u2010-\u2015-]/g,' ').replace(/\\[A-Za-z@]+\*?/g,'').replace(/[{}]/g,' ').replace(/\s+/g,' ').trim();
 const ai=/\b(?:ai|artificial intelligence|large language models?|llms?)\b/i.test(clean);
 return ai&&(/\b(?:statement|disclosure|declaration)\b/i.test(clean)||/^(?:(?:use|usage) of )?(?:generative )?(?:ai|artificial intelligence|large language models?|llms?)(?: (?:use|usage))?$/i.test(clean));
}
function disclosureSections(raw){
 const d=docInfo(raw),body=d?d.body:raw;
 const headings=cmds(body).filter(c=>Object.hasOwn(HEADING_LEVEL,c.name)&&c.args[0]);
 return headings.flatMap((c,i)=>{
  if(!disclosureHeading(c.args[0]))return [];
  const next=headings.slice(i+1).find(x=>HEADING_LEVEL[x.name]<=HEADING_LEVEL[c.name]);
  const end=next?.start??body.length;
  return [{heading:c.name,title:c.args[0],raw:body.slice(c.start,end).trim(),body:body.slice(c.end,end)}];
 });
}
function disclosureRequirement(text){
 const plain=scanMask(text).replace(/\\[A-Za-z@]+\*?/g,' ').replace(/[{}~]/g,' ').replace(/\s+/g,' ').trim();
 const start=plain.slice(0,1200);
 if(/\b(?:section|statement|disclosure|declaration)\s+(?:is\s+)?(?:not\s+required|optional)\b/i.test(start))return 'optional';
 if(/\b(?:section|statement|disclosure|declaration)\s+(?:is\s+)?(?:required|mandatory)\b|\b(?:must|are required to)\s+(?:include|provide|submit)\b[^.]{0,120}\b(?:statement|disclosure|declaration)\b/i.test(start))return 'required';
 if(/\b(?:section|statement|disclosure|declaration)\s+(?:is\s+)?(?:recommended|encouraged)\b/i.test(start))return 'recommended';
 return 'unclear';
}
// Inspect only the selected main documents and their reachable manuscript TeX.
// The template's disclosure instructions are reference material, never claims
// about the user's research. The editable starter is deliberately neutral.
export function inspectAIStatement(source,target,sourceMain,targetMain,sourceInventory=null){
 const targetInv=inventory(target,targetMain);
 let sections=[];
 for(const path of targetInv.visited)for(const section of disclosureSections(decode(target.get(path))))sections.push({...section,path});
 // A template can explicitly require a statement in prose without a heading.
 if(!sections.length){
  for(const path of targetInv.visited){
   const raw=decode(target.get(path)),d=docInfo(raw),body=scanMask(d?d.body:raw);
   const match=body.match(/(?:^|\n)([^\n]*(?:(?:ai[\s-]+(?:use|usage)|generative[\s-]+ai)[\s-]+(?:statement|disclosure|declaration))[^\n]*)/i);
   if(match&&/\b(?:required|mandatory|must include|must provide)\b/i.test(match[1])&&!/\bnot required\b/i.test(match[1])){
    sections.push({heading:'subsection',title:'AI use statement',raw:match[1].trim(),body:'This statement is required.',path});break;
   }
  }
 }
 if(!sections.length)return {needed:false,requirement:'not-detected',existing:false};
 const section=sections.find(x=>disclosureRequirement(x.body)==='required')||sections[0];
 const inv=sourceInventory||inventory(source,sourceMain);
 const existing=[...inv.visited].some(path=>disclosureSections(decode(source.get(path))).length>0);
 return {needed:!existing,existing,requirement:disclosureRequirement(section.body),templateText:section.raw,templatePath:section.path,
  // Keep the target's literal heading text but use a conventional unnumbered
  // section; the user sees and can change the complete snippet before approval.
  proposed:'\\'+section.heading+'*{'+section.title+'}\n[Complete the AI-use disclosure in accordance with the target venue policy.]'};
}
export function validateAIStatement(text){
 if(typeof text!=='string'||!text.trim())return 'Enter the LaTeX statement or choose not to include it.';
 if(/\\(?:documentclass|usepackage|RequirePackage|maketitle)\b|\\(?:begin|end)\s*\{document\}/.test(scanMask(text)))return 'Enter only the statement section, not a LaTeX preamble or complete document.';
 return '';
}
// Withhold only self-contained, plain-text acknowledgments. An unsupported
// block must remain visible to the author for review rather than lose data.
const REVIEW_HEADING=/^(?:acknowledg(?:e)?ments?|funding(?: statement)?)$/i;
const REVIEW_ENV=/^(?:acks?|acknowledg(?:e)?ments?|funding)$/i;
function reviewText(text,opts,fragment=false){
 if(opts.mode!=='anonymous')return text;
 const masked=scanMask(text),tokens=cmds(text),edits=[];
 const stop=new Set(['section','subsection','subsubsection','chapter','paragraph','subparagraph','bibliography','bibliographystyle','printbibliography','appendix','pagebreak','newpage','clearpage','end','begin','input','include']);
 const simple=part=>{
  const m=scanMask(part);
  return !/[$]|\\(?:[([)]|verb\b)|\\begin\s*\{/.test(part)&&
    !/\\(?!vspace\b|smallskip\b|medskip\b|bigskip\b|emph\b|text(?:bf|it|tt|normal)\b|url\b|href\b|footnote\b|[%&_$#~{}\\ ])[A-Za-z@]/.test(m)&&
    !/(?:^|\n)\s*\\(?:if|else|fi|end|begin)\b/.test(m)&&
    group('{'+m+'}',0)?.end===m.length+2;
 };
 function withhold(a,b,content,value){
  if(!opts.withholdAcknowledgments||!simple(content)||/\\(?:begin|end)\s*\{(?:verbatim\*?|minted|Verbatim|lstlisting)\}|\\verb\*?[^a-zA-Z]/.test(content)){opts.reviewPending=true;return;}
  edits.push({start:a,end:b,value});opts.withheld++;
 }
 let depth=0,at=0,until=0;
 for(let i=0;i<tokens.length;i++){
  const c=tokens[i];
  while(at<c.start){
   const char=masked[at++];
   if(char==='\\')at++;
   else if(char==='{')depth++;
   else if(char==='}')depth--;
  }
  if(depth||c.start<until)continue;
  const arg=c.args[0]?.trim()||'';
  if(['pdfinfo','pdfauthor','pdfsubject','pdfcreator','pdfkeywords','pdfproducer','authorrunning','shortauthors','shortauthor','authornote','authormark','pdfcontact'].includes(c.name)&&c.args.length){
   edits.push({...c,value:''});opts.privateFields++;continue;
  }
  if(c.name==='pdfextension'&&/^\s*info\b/.test(masked.slice(c.nameEnd))){
   const m=masked.slice(c.nameEnd).match(/^\s*info\s*/);
   const g=group(masked,c.nameEnd+m[0].length);
   if(g){edits.push({start:c.start,end:g.end,value:''});opts.privateFields++;}
   continue;
  }
  if(['newcommand','renewcommand','providecommand'].includes(c.name)&&/^\\(?:authorname|authornames|authorshort|shortauthor|authorEmail|authoremail|authoraffiliation|authororcid|correspondingemail|authoraddress|AuthorName|AuthorEmail)$/.test(arg)){
   const g=group(masked,c.end);
   if(g){edits.push({start:g.start,end:g.end,value:'{Anonymous}'});opts.privateFields++;}
   continue;
  }
  if(c.name==='begin'&&REVIEW_ENV.test(arg)){
   const end=tokens.slice(i+1).find(x=>x.name==='end'&&x.args[0]===arg);
   if(!end){opts.reviewPending=true;continue;}
   until=end.end;
   withhold(c.start,until,text.slice(c.end,end.start),'\\par\n');
  }else if(['acknowledgments','acknowledgements','acknowledgment','acknowledgement','funding'].includes(c.name)&&c.args.length){
   withhold(c.start,c.end,arg,'');until=c.end;
  }else if(['section','subsection','subsubsection','paragraph','chapter'].includes(c.name)&&REVIEW_HEADING.test(arg)){
   const boundary=tokens.slice(i+1).find(x=>x.start>=c.end&&stop.has(x.name));
   const end=boundary?.start??text.length;
   const content=text.slice(c.end,end);
   if(!scanMask(content).trim()||boundary&&['include','input'].includes(boundary.name)&&boundary.args[0]!==opts.referencePath){
    opts.reviewPending=true;continue;
   }
   until=end;
   // A run-in heading only owns its own paragraph.
   const split=c.name==='paragraph'?content.search(/\n[ \t]*\n/):-1;
   if(split>=0&&content.slice(split).trim()){opts.reviewPending=true;continue;}
   const marker=c.star||c.name==='paragraph'?'\\par\n':'\\'+c.name+'{Withheld for review}\n';
   withhold(c.start,end,content,marker);
  }
 }
 if(fragment&&opts.ackFragment&&opts.withholdAcknowledgments&&!edits.length&&/\b(?:thank\w*|grateful|grant|funded|supported|support|funding)\b/i.test(masked)){
  if(simple(text)){opts.withheld++;return '\\par\n';}
  opts.reviewPending=true;
 }
 return edit(text,edits);
}

function fitConferenceLayout(text,opts,notes){
 const {family,className,twoColumn}=opts.targetProfile;
 if(!['Article','ICLR'].includes(family)||className!=='article')return text;
 const mask=scanMask(text),edits=[];
 if(opts.reflowTables&&twoColumn){
  // A full quad before a fixed algorithm comment can exceed a narrow column.
  for(const m of mask.matchAll(/\\begin\{algorithmic\}[\s\S]*?\\end\{algorithmic\}/g)){
   for(const t of m[0].matchAll(/\\quad[ \t]*(?=\\begin\{tabular\}\[t\]\{@\{\}l\}\s*\\COMMENT\b)/g)){
    const a=m.index+t.index;edits.push({start:a,end:a+t[0].length,value:'\\,'});
   }
  }
 }else if(opts.reflowTables&&opts.sourceProfile.family==='NeurIPS'){
  for(const m of mask.matchAll(/\\begin\{tabulary\}\{\\linewidth\}\{[LCR|]+\}[\s\S]*?\\end\{tabulary\}/g)){
   if((m[0].split('}')[2].match(/[LCR]/g)||[]).length<7||/\\(?:tabcolsep|setlength|footnote)\b/.test(m[0]))continue;
   edits.push({start:m.index,end:m.index,value:'\\begingroup\\setlength{\\tabcolsep}{2.5pt}'},
    {start:m.index+m[0].length,end:m.index+m[0].length,value:'\\endgroup'});
  }
  for(const c of find(text,'mbox')){
   const images=find(c.raw,'includegraphics');
   if(images.length!==3||find(c.raw,'subfigure').length!==3||images.some(x=>x.opts[0]!=='width=0.33\\columnwidth'))continue;
   for(const image of images){
    const a=c.start+image.start;
    edits.push({start:a,end:a+image.raw.length,value:image.raw.replace('0.33\\columnwidth','0.317\\columnwidth')});
   }
  }
 }
 if(edits.length)notes.push('Adjusted spacing in dense tables, grouped subfigures or algorithm comments. Verify widths in the PDF.');
 let result=edit(text,edits);
 if(twoColumn||!opts.fitDisplays||!opts.alignAlias)return result;
 // Only adapt a known alias for amsmath align. Keep both matrix bodies,
 // all labels and the original number of numbered rows.
 const changes=[];
 for(const m of scanMask(result).matchAll(/^\\bea[ \t]*\n[\s\S]*?^\\eea\b/gm)){
  const block=m[0];
  if(/\\(?:intertext|tag|begin\{(?:split|aligned)|bea\b(?![ \t]*\n))/.test(block))continue;
  const pair=block.match(/^(\\bea[ \t]*\n[^&\n]+?) = (\\begin\{bmatrix\}.*?\\end\{bmatrix\},)\n\\quad\n(?=[^&\n]+&=[^\n]*\\begin\{bmatrix\})/);
  if(pair&&pair[0]===result.slice(m.index,m.index+pair[0].length)){
   changes.push({start:m.index,end:m.index+pair[0].length,value:pair[1]+' &= '+pair[2]+'\\notag\\\\\n'});
   notes.push('Broke a pair of adjacent matrix expressions across two lines with an unnumbered continuation. Confirm equation numbering.');
  }else if(family==='Article'&&block.length>=240&&(block.match(/\\vecop\b/g)||[]).length>=2&&
     (block.match(/\\frac\b/g)||[]).length>=3&&/\\delta(?![a-zA-Z])/.test(block)){
   changes.push({start:m.index,end:m.index,value:'\\begingroup\\footnotesize\\setlength{\\arraycolsep}{4pt}\n'},
    {start:m.index+block.length,end:m.index+block.length,value:'\n\\endgroup'});
   notes.push('Used a locally smaller font for long vector displays. Check equation readability and venue font requirements.');
  }
 }
 return edit(result,changes);
}

function transformedBody(text,family,opts,notes,removedLinks,main=false){
 text=fitConferenceLayout(reviewText(text,opts,!main),opts,notes);
 const commands=cmds(text,{markboth:2,IEEEPARstart:2,href:2});
 const edits=[];let keywords='';
 // Converting both sides of this forwarding definition would make it recursive.
 for(const m of scanMask(text).matchAll(/\\renewcommand\s*\{\\cite\}\s*\[1\]\s*\{\\citep\s*\{#1\}\s*\}/g)){
  if(['ICLR','NeurIPS'].includes(family)||opts.universal&&!opts.keepNatbib&&opts.targetProfile.citations==='standard'){
   edits.push({start:m.index,end:m.index+m[0].length,value:''});
   notes.push('Removed a source citation alias to prevent recursive citation expansion.');
  }
 }
 if(opts.reflowTables&&opts.sourceProfile.family==='ICLR'&&['Article','ICLR'].includes(family)&&!opts.targetProfile.twoColumn){
  const mask=scanMask(text);
  for(const m of mask.matchAll(/^\\fbox\{\s*\\parbox\{\\textwidth\}\s*\{/gm)){
   edits.push({start:m.index,end:m.index+m[0].length,value:'\\noindent\\fbox{\\parbox{\\dimexpr\\linewidth-2\\fboxsep-2\\fboxrule-1em\\relax}{'});
  }
  for(const c of commands){
   if(c.name!=='includegraphics'||c.opts.length!==1||!/^width\s*=\s*(?:1[3-9]|[2-9]\d)(?:\.\d+)?cm$/.test(c.opts[0]))continue;
   if(text.slice(text.lastIndexOf('\n',c.start)+1,c.start).trim()||!/^[ \t]*(?:\n|$)/.test(text.slice(c.end)))continue;
   edits.push({...c,value:c.raw.replace('['+c.opts[0]+']','[width=\\ifdim '+c.opts[0].split('=')[1]+'<\\linewidth '+c.opts[0].split('=')[1]+'\\else\\linewidth\\fi,height=0.70\\textheight,keepaspectratio]')});
   notes.push('Capped large fixed-width conference figures at the available line width and 70% of the page text height.');
  }
 }
 function fitTabular(a,b){
  edits.push({start:a,end:a,value:'\\begin{lrbox}{\\OTtablebox}'},
   {start:b,end:b,value:'\\end{lrbox}\\ifdim\\wd\\OTtablebox>\\linewidth\\resizebox{\\linewidth}{!}{\\usebox{\\OTtablebox}}\\else\\usebox{\\OTtablebox}\\fi'});
  opts.fitTables=true;
 }
 // Only wrap a standalone, single, conventional table. Typeset once so
 // citation writes and counters are not repeated by a second trial pass.
 if(opts.reflowTables&&['NeurIPS','ICLR'].includes(opts.sourceProfile.family)&&['Article','ICLR'].includes(family)&&!opts.targetProfile.twoColumn){
  const mask=scanMask(text);
  for(const m of mask.matchAll(/\\begin\{table\*?\}[\s\S]*?\\end\{table\*?\}/g)){
   const part=m[0];
   if(/\\(?:resizebox|scalebox|footnote|sbox|verb|savebox|adjustbox|input|include)\b|\\begin\{(?:minipage|tabularx|subtable|lrbox)\}/.test(part))continue;
   const tabs=[...part.matchAll(/\\begin\{tabular\}/g)];
   if(tabs.length!==1||!/^\\begin\{tabular\}\{[lcr| ]+\}/.test(part.slice(tabs[0].index)))continue;
   const end=part.indexOf('\\end{tabular}',tabs[0].index);
   if(end<0)continue;
   const a=m.index+tabs[0].index,b=m.index+end+'\\end{tabular}'.length;
   if(text.slice(text.lastIndexOf('\n',a)+1,a).trim()||!/^[ \t]*(?:\n|$)/.test(text.slice(b)))continue;
   if(/\\(?:label|caption|refstepcounter|stepcounter|tag|begin\{verbatim)/.test(text.slice(a,b)))continue;
   fitTabular(a,b);
  }
  // A newline between two half-width minipages adds interword space.
  for(const m of mask.matchAll(/\\begin\{minipage\}(?:\[[tbc]\])?\{0?\.5\\textwidth\}[\s\S]*?\\end\{minipage\}([ \t]*\n[ \t]*)\\begin\{minipage\}(?:\[[tbc]\])?\{0?\.5\\textwidth\}/g)){
   const a=m.index+m[0].lastIndexOf('\\begin{minipage}')-m[1].length;
   if(/^\s+$/.test(text.slice(a,a+m[1].length)))edits.push({start:a,end:a+m[1].length,value:'%\n'});
  }
 }
 if(opts.reflowTables&&opts.sourceProfile.family==='Article'&&['Article','ICLR'].includes(family)){
  // Legacy architecture diagrams often use a wide tabular inside a figure.
  const mask=scanMask(text);
  for(const m of mask.matchAll(/\\begin\{figure\*\}[\s\S]*?\\end\{figure\*\}/g)){
   const part=m[0],tabs=[...part.matchAll(/\\begin\{tabular\}/g)];
   if(tabs.length!==1||/\\(?:resizebox|scalebox|includegraphics|savebox|adjustbox|input|include)\b/.test(part))continue;
   const tab=envBlock(part,'tabular');
   if(!tab||!/^\\begin\{tabular\}(?:\[[Hctb]\])?\{@\{\}[|lcr ]{8,}\}/.test(part.slice(tab.start))||/\\(?:label|caption|footnote|verb|stepcounter|refstepcounter)\b/.test(tab.body))continue;
   const a=m.index+tab.start,b=m.index+tab.end;
   fitTabular(a,b);
  }
 }
 if(opts.prefixedSections?.size){
  const mask=scanMask(text);
  for(const c of commands){
   if(c.name!=='ref'||!opts.prefixedSections.has(c.args[0]))continue;
   const prefix=mask.slice(Math.max(0,c.start-24),c.start).match(/(?<![A-Za-z\\])Appendix(?:~|[ \t]+)$/);
   if(opts.restoreAppendixPrefix){
    // elsarticle prints a prefix in the reference itself. ACM prints only
    // the letter. Avoid repeating an explicit prefix already in the prose.
    const before=text.slice(Math.max(0,c.start-80),c.start);
    if(!/(?:appendi(?:x|ces)|\\appendixname|app\.)(?:[~\s]|\{\})*$/i.test(before)){
     edits.push({start:c.start,end:c.start,value:'Appendix~'});
     notes.push('Restored the elsarticle appendix prefix for ACM reference '+c.args[0]+'.');
    }
   }else if(prefix&&text.endsWith(prefix[0],c.start)){
    edits.push({start:c.start-prefix[0].length,end:c.start,value:''});
    notes.push('Used the appendix prefix supplied by elsarticle for '+c.args[0]+'.');
   }
  }
 }
 // ICML 2027 uses 10 pt Courier in a 3.25 inch column. A 40–43
 // character line fits in the template's small size. Leave code intact.
 if(family==='ICML2027'&&opts.targetProfile.twoColumn&&text.includes('\\begin{verbatim}')){
  const visible=commentMask(text);
  for(const block of visible.matchAll(/\\begin\{(verbatim\*?|Verbatim|lstlisting|minted)\}[\s\S]*?\\end\{\1\}/g)){
   if(block[1]!=='verbatim')continue;
   const start=block.index,end=start+block[0].length,raw=text.slice(start,end);
   if(!/^\s*$/.test(text.slice(text.lastIndexOf('\n',start-1)+1,start))||!/^[ \t]*(?:\r?\n|$)/.test(text.slice(end)))continue;
   if(!/^\\begin\{verbatim\}\r?\n[\s\S]*\n\\end\{verbatim\}$/.test(raw)||/[^\x20-\x7e\r\n]/.test(raw))continue;
   const width=raw.split(/\r?\n/).reduce((w,line)=>Math.max(w,line.length),0);
   if(width<40||width>43||text.slice(0,start).trimEnd().endsWith('\\begingroup\\small'))continue;
   edits.push({start,end,value:'\\begingroup\\small\n'+raw+'\n\\endgroup'});
   notes.push('Applied the ICML small type size locally to a wide verbatim block. Literal text is unchanged.');
  }
 }
 // A fixed paragraph column can overflow internally even when the entire
 // table is resized. Only center unbreakable identifiers at natural width
 // when the source defines the simple centered point-width column below.
 if(opts.reflowTables&&opts.sourceProfile.family==='CVPR'&&family==='ICLR'){
  const mask=scanMask(text);
  const definitions=[...mask.matchAll(/\\(?:new|renew)columntype\{x\}[^\n]*/g)];
  if(definitions.length&&definitions.every(m=>m[0].trim()==='\\newcolumntype{x}[1]{>{\\centering}p{#1pt}}')){
   for(const box of cmds(text,{resizebox:3})){
    if(box.name!=='resizebox'||box.start<definitions[0].index||box.args[0]!=='\\linewidth'||box.args[1]!=='!'||!box.args[2])continue;
    const inner=box.args[2];
    const match=/^\s*\\begin\{tabular\}\{((?:[lcry|]|x\{\d{1,3}\})+)\}([\s\S]*?)\\end\{tabular\}\s*$/.exec(inner);
    if(!match||/\\(?:begin|end|multicolumn|multirow)\b/.test(match[2]))continue;
    const columns=match[1].match(/[lcry]|x\{\d+\}/g);
    if(!columns||columns.length>64)continue;
    const rows=tableRows(match[2],columns.length);
    if(!rows||rows.length<2)continue;
    let i=0;
    const spec=match[1].replace(/[lcry]|x\{(\d+)\}/g,(col,width)=>{
     const j=i++;
     if(!width||!rows.every(r=>/^[A-Za-z0-9+.-]{1,30}$/.test(r[j])))return col;
     return rows.some(r=>r[j].length*5>Number(width))?'c':col;
    });
    if(spec!==match[1]){
     const a=box.end-1-inner.length+inner.indexOf(match[1]);
     edits.push({start:a,end:a+match[1].length,value:spec});
     notes.push('Allowed short identifiers in a resized table to use their natural centered width. Check the final font size.');
    }
   }
  }
 }
 // A full-width graphic or table in an ordinary two-column float
 // overlays the adjacent column. Change only the matched outer pair.
 const twoColumns=opts.targetProfile.twoColumn;
 const boundedFigures=new Set();
 if(opts.sourceProfile.family==='CVPR'&&['ICLR','Article'].includes(family)){
  let figure=null;
  for(const c of commands){
   if(c.name==='begin'&&/^figure\*?$/.test(c.args[0]))figure=[];
   else if(figure&&c.name==='includegraphics')figure.push(c);
   else if(figure&&c.name==='end'&&/^figure\*?$/.test(c.args[0])){
    if(figure.length===1)boundedFigures.add(figure[0]);
    figure=null;
   }
  }
 }
 if(twoColumns){
  let open=null;
  for(const c of commands){
   const name=c.args[0];
   if(!['figure','table','figure*','table*'].includes(name))continue;
   if(c.name==='begin'){open=open?{nested:true}:c;continue;}
   if(c.name!=='end')continue;
   const begin=open;open=null;
   if(!begin||begin.nested||begin.args[0]!==name||name.endsWith('*'))continue;
   const content=scanMask(text.slice(begin.end,c.start));
   if(/\\begin\s*\{(?:minipage|subfigure|subtable|wrapfigure|wraptable)\}|\\(?:setlength|renewcommand)\s*\{?\\textwidth/.test(content))continue;
   const wide=name==='figure'?find(content,'includegraphics').some(g=>g.opts.some(o=>{
    const m=o.match(/(?:^|,)\s*width\s*=\s*(\d*\.?\d+)?\s*\\textwidth\s*(?:,|$)/);
    return !!m&&(!m[1]||Number(m[1])>0.5);
   })):/\\resizebox\*?\s*\{\s*(?:1(?:\.0+)?\s*)?\\textwidth\s*\}\s*\{\s*!\s*\}\s*\{\s*\\begin\s*\{tabular(?:x|\*)?\}/.test(content);
   if(!wide)continue;
   for(const token of [begin,c])edits.push({...token,value:token.raw.replace('{'+name+'}','{'+name+'*}')});
   notes.push('Promoted a full-text-width source '+(name==='figure'?'graphic':'table')+' to a native two-column '+name+'; content and width are preserved.');
  }
 }
 for(const c of commands){
  if(['title','author','date','maketitle','markboth','IEEEpubid','IEEEpubidadjcol','bibliographystyle','iclrfinalcopy','nipsfinalcopy','neuripsfinalcopy','hypersetup'].includes(c.name)){
   edits.push({...c,value:''});continue;
  }
  if(opts.mode==='anonymous'&&(['affiliation','affil','email','address','institute','thanks','authorrunning','titlerunning'].includes(c.name)||opts.universal&&['authors','authorinfo','correspondingauthor','ead','orcid','orcidID','cortext','corref','fntext','fnref','tnotetext','tnoteref','shortauthors','authornote','authornotemark','additionalaffiliation'].includes(c.name))){edits.push({...c,value:''});continue;}
  if(main&&opts.sourceProfile.family==='Springer LNCS'&&['Article','ICLR'].includes(family)&&
     c.name==='mainmatter'&&!text.slice(text.lastIndexOf('\n',c.start-1)+1,c.start).trim()){
   edits.push({start:c.start,end:c.nameEnd,value:''});
   notes.push('Removed the LNCS main-matter switch for the article layout.');continue;
  }
  if(main&&opts.companion&&c.name==='bibliography'){
   edits.push({...c,value:'\\input{'+basename(opts.referencePath)+'}'});continue;
  }
  if(boundedFigures.has(c)&&c.opts.length===1&&/^width\s*=\s*1(?:\.0+)?\\linewidth$/.test(c.opts[0].trim())){
   edits.push({...c,value:c.raw.replace(']',',height=0.68\\textheight,keepaspectratio]')});
   notes.push('Bound full-line CVPR graphics to 68% of the text height to leave room for captions. Aspect ratios are preserved.');
  }
  if(c.name==='IEEEPARstart'&&c.args.length===2){edits.push({...c,value:c.args.join('')});continue;}
  if(!twoColumns&&(c.name==='begin'||c.name==='end')&&['figure*','table*'].includes(c.args[0])){
   // Preserve any placement argument after the mandatory environment name.
   edits.push({...c,value:c.raw.replace(/\{(figure|table)\*\}/,'{$1}')});continue;
  }
  if(opts.universal&&!opts.keepNatbib&&opts.targetProfile.citations==='standard'&&['citep','citet'].includes(c.name)){edits.push({start:c.start,end:c.nameEnd,value:'\\cite'});continue;}
  if(['ICLR','NeurIPS'].includes(family)&&c.name==='cite'){edits.push({start:c.start,end:c.nameEnd,value:'\\citep'+(c.star?'*':'')});continue;}
  if(opts.mode==='anonymous'&&opts.redactLinks&&['url','href'].includes(c.name)&&c.args[0]&&/(?:github\.com|gitlab\.com|bitbucket\.org)\//i.test(c.args[0])){
   removedLinks.push(c.args[0]);edits.push({...c,value:c.name==='href'&&c.args[1]?c.args[1]+' (repository link withheld for review)':'\\textit{[repository link withheld for review]}'});
  }
  if(c.name==='vspace'&&opts.removeSpacing){
   // Leaving a blank line inside a moving argument creates a paragraph.
   const inside=commands.some(x=>x.name==='caption'&&x.start<c.start&&x.end>=c.end);
   const newline=inside&&/^[ \t]*$/.test(text.slice(text.lastIndexOf('\n',c.start)+1,c.start))&&text.slice(c.end).match(/^[ \t]*\r?\n/);
   edits.push({...c,end:c.end+(newline?newline[0].length:0),value:''});
  }
 }
 for(const name of ['IEEEkeywords']){
  const block=envBlock(text,name);
  if(block&&family!=='IEEE'){keywords=compact(block.body).replace(/%/g,'');edits.push({...block,value:''});notes.push('Kept IEEE keywords in a non-rendered comment because the target has no mapped keyword block.');}
 }
 const result=edit(text,edits);
 return (opts.mode==='anonymous'?commentMask(result,true):result)+(keywords?'\n% Original keywords: '+keywords+'\n':'');
}
// Preserve offsets and stream lengths. Only accept classic, single-revision
// cross-reference tables and literal, uncompressed metadata objects.
// Never run replacements across arbitrary PDF content or compressed data.
function reviewPdf(bytes){
 if(bytes.length>16*1024*1024||bytes.length<64)return bytes;
 const s=new TextDecoder('latin1').decode(bytes);
 if(!s.startsWith('%PDF-')||/\/(?:Encrypt|ByteRange|Prev|XRefStm|ObjStm)\b/.test(s))return bytes;
 const anchor=/startxref\s+(\d+)\s+%%EOF\s*$/.exec(s);
 if(!anchor||s.indexOf('startxref')!==anchor.index)return bytes;
 const pos=Number(anchor[1]),head=/^xref\s+0\s+(\d+)\s*\r?\n/.exec(s.slice(pos,pos+70));
 if(!head||+head[1]>100000)return bytes;
 const end=pos+head[0].length+20*Number(head[1]),tail=s.slice(end,anchor.index);
 if(!/^\s*trailer\s*<<[^]*>>\s*$/.test(tail))return bytes;
 function object(id){
  if(!id||id>=+head[1])return null;
  const off=pos+head[0].length+id*20,entry=s.slice(off,off+20);
  if(!/^\d{10} 00000 n\s+$/.test(entry))return null;
  const start=Number(entry.slice(0,10)),tag=id+' 0 obj';
  if(start>=pos||!s.startsWith(tag,start))return null;
  return start+tag.length;
 }
 const info=object(Number(/\/Info\s+(\d+)\s+0\s+R\b/.exec(tail)?.[1]));
 const root=object(Number(/\/Root\s+(\d+)\s+0\s+R\b/.exec(tail)?.[1]));
 if(!root)return bytes;
 const ranges=[],path=/\/(?:home|Users)\/|[A-Za-z]:[\\/]+Users[\\/]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/i;
 if(info){
  const dict=/^\s*<<\s*(?:\/\w+\s*\((?:\\[\s\S]|[^\\()])*\)\s*)*>>\s*endobj\b/.exec(s.slice(info,info+32768))?.[0];
  if(!dict)return bytes;
  for(const m of dict.matchAll(/\/(\w+)\s*\(((?:\\[\s\S]|[^\\()])*)\)/g)){
   if(m[1]==='Author'||(['Title','Subject','Creator','Keywords'].includes(m[1])&&path.test(m[2])))ranges.push([info+m.index,info+m.index+m[0].length]);
  }
 }
 const catalog=s.slice(root,root+32768).split('endobj')[0];
 const ref=/\/Metadata\s+(\d+)\s+0\s+R\b/.exec(catalog);
 if(ref){
  const obj=object(Number(ref[1]));
  if(!obj)return bytes;
  const stream=/^\s*<<\s*\/Type\s*\/Metadata\s*\/Subtype\s*\/XML\s*\/Length\s+(\d+)\s*>>\s*stream\r?\n/.exec(s.slice(obj,obj+256));
  if(!stream||+stream[1]>1024*1024)return bytes;
  const a=obj+stream[0].length,b=a+Number(stream[1]),xml=s.slice(a,b);
  if(!/^\s*endstream\s*endobj\b/.test(s.slice(b,b+60))||!xml.includes('<x:xmpmeta')||xml.includes('\0'))return bytes;
  for(const m of xml.matchAll(/<dc:(creator|title|description)(?:\s[^>]*)?>[\s\S]*?<\/dc:\1>/g)){
   if(m[1]==='creator'||path.test(m[0]))ranges.push([a+m.index,a+m.index+m[0].length]);
  }
 }
 if(!ranges.length)return bytes;
 const copy=new Uint8Array(bytes);
 for(const [a,b] of ranges)copy.fill(32,a,b);
 return copy;
}

function safePng(b){
 if(b.length<8||b[0]!==137||b[1]!==80)return b;
 const parts=[b.slice(0,8)];let pos=8,total=8,changed=false;
 while(pos+12<=b.length){
  const n=new DataView(b.buffer,b.byteOffset+pos,4).getUint32(0),end=pos+12+n;if(end>b.length)return b;
  const typ=String.fromCharCode(...b.slice(pos+4,pos+8));
  if(['tEXt','zTXt','iTXt','eXIf'].includes(typ))changed=true;else{const chunk=b.slice(pos,end);parts.push(chunk);total+=chunk.length;}
  pos=end;
 }
 if(pos!==b.length||!changed)return b;
 const out=new Uint8Array(total);let i=0;for(const p of parts){out.set(p,i);i+=p.length;}return out;
}
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const sortedEntries=x=>Object.entries(x).sort(([a],[b])=>a.localeCompare(b));
const countDiff=(a,b)=>Object.keys(a).filter(k=>(b[k]||0)<a[k]);
// Read only real top-level cell and row separators. The original cell stream
// is kept byte-for-byte, including macros, math and booktabs rules.
function tableRows(rows,n){
 const mask=scanMask(rows),out=[];let depth=0,start=0,row=[];
 const cleanRules=x=>x.replace(/\\(?:toprule|midrule|bottomrule|hline|addlinespace)(?:\s*\[[^\]]*\])?|\\cmidrule(?:\s*\[[^\]]*\])?(?:\s*\([^)]*\))?\s*\{[^}]*\}/g,'').trim();
 function finish(end){
  row.push(cleanRules(mask.slice(start,end)));
  if(row.some(Boolean)){
   if(row.length===n)out.push(row);
   // Whole-table group headings take no part in estimating column widths.
   else if(row.length!==1||!new RegExp('^\\\\multicolumn\\s*\\{'+n+'\\}').test(row[0]))return false;
  }
  row=[];return true;
 }
 for(let i=0;i<mask.length;i++){
  const ch=mask[i];
  if(ch==='\\'){
   if(mask[i+1]==='\\'&&depth===0){
    if(!finish(i))return null;
    i++;
    if(mask[i+1]==='*')i++;
    const opt=group(mask,i+1,'[',']');if(opt)i=opt.end-1;
    start=i+1;
   }else i++;
   continue;
  }
  if(ch==='{')depth++;
  else if(ch==='}')depth--;
  else if(ch==='&'&&depth===0){row.push(cleanRules(mask.slice(start,i)));start=i+1;}
  if(depth<0)return null;
 }
 if(depth!==0||!finish(mask.length))return null;
 return out.length?out:null;
}
function cellMeasure(cell){
 // Citations will render authors and years, rather than literal BibTeX keys.
 const plain=cell.replace(/\\(?:[A-Za-z]*cite[A-Za-z]*|nocite)\*?(?:\s*\[[^\]]*\])*\s*\{[^}]*\}/g,'Author et al., 2020')
  .replace(/\\(?:uparrow|downarrow|alpha|beta|gamma|pm|times|leq|geq)\b/g,'x')
  .replace(/\\[A-Za-z@]+\*?/g,'').replace(/\\([_&%#])/g,'$1')
  .replace(/[{}$~]/g,' ').replace(/\s+/g,' ').trim();
 const numeric=/^(?:[+\-−]?(?:\d+(?:\.\d*)?|\.\d+)(?:\s*(?:x|%|[+\-−])\s*\d*\.?\d*)*|[-–—]+|n\/?a|x)$/i.test(plain);
 return {plain,length:plain.length,word:Math.max(0,...plain.split(/[\s\-–—]+/).map(x=>x.length)),numeric};
}
function flexibleColumns(spec,rows){
 const n=spec.length,columns=Array.from({length:n},(_,i)=>rows.map(r=>cellMeasure(r[i])));
 const info=columns.map((col,i)=>{
  const data=col.slice(1).filter(x=>x.plain),numeric=data.length>0&&data.filter(x=>x.numeric).length/data.length>=.75;
  const maxWord=Math.max(0,...col.map(x=>x.word));
  const lengths=data.map(x=>x.length).sort((a,b)=>a-b);
  const p80=lengths[Math.max(0,Math.ceil(lengths.length*.8)-1)]||0;
  const max=Math.max(0,...lengths);
  // Keep short benchmark metrics in naturally sized columns; text or
  // unusually long headers need wrapping. The first label column flexes.
  const flex=i===0||!numeric||col[0].length>27;
  const score=Math.max(9,Math.min(38,Math.max(maxWord*1.25,.60*p80+.40*max,.85*col[0].length)))*(i===0?1.12:1);
  const citedHeader=/\\(?:[A-Za-z]*cite[A-Za-z]*|nocite)\b/.test(rows[0][i]);
  return {flex,numeric,score,min:i===0?1.02:citedHeader?.97:.70,align:spec[i]};
 });
 const flex=info.filter(x=>x.flex);
 // Reallocate constrained widths so labels and citation-bearing headers
 // cannot be starved merely because their body cells are short.
 if(flex.length===1)flex[0].min=1;
 const minTotal=flex.reduce((a,x)=>a+x.min,0),minScale=Math.min(1,flex.length/minTotal);
 let available=flex.length,pending=flex.map((_,i)=>i),widths=[];
 while(pending.length){
  const sum=pending.reduce((a,i)=>a+flex[i].score,0);
  const constrained=pending.filter(i=>available*flex[i].score/sum<flex[i].min*minScale);
  if(!constrained.length){for(const i of pending)widths[i]=available*flex[i].score/sum;break;}
  for(const i of constrained){widths[i]=flex[i].min*minScale;available-=widths[i];}
  pending=pending.filter(i=>!constrained.includes(i));
 }
 let remaining=flex.length*100;
 const weights=widths.map((w,i)=>{const v=i===widths.length-1?remaining:Math.round(w*100);remaining-=v;return v;});
 let k=0;
 const columnsSpec=info.map((x,i)=>{
  if(!x.flex)return x.align;
  const w=weights[k++]/100;
  // Prose is easier to scan left-aligned. Preserve original r alignment
  // and numeric column alignment. No changes to the actual cell text.
  const align=x.align==='r'?'\\raggedleft':x.numeric&&x.align==='c'?'\\centering':'\\raggedright';
  return '>{'+(flex.length>1?'\\hsize='+w.toFixed(2)+'\\hsize\\linewidth=\\hsize':'')+align+'\\arraybackslash}X';
 }).join('');
 return {columnsSpec,textHeavy:flex.length>1};
}
function reflowTables(text,nativeTables=false){
 // sn-jnl wraps table in threeparttable, which measures the tabular itself.
 // A nested resizebox breaks the measurement group. For unsupported cell
 // layouts, retain the literal tabular and let the native wrapper size it.
 const native=new Set();
 if(nativeTables){
  let table=false;
  for(const c of cmds(text,{resizebox:3})){
   if(c.args[0]==='table'&&['begin','end'].includes(c.name))table=c.name==='begin';
   if(table&&c.name==='resizebox')native.add(c.start);
  }
 }
 // Only known full-width resizebox-wrapped plain l/c/r tabulars.
 // Preserve unsupported contents and report them for visual review.
 const candidates=cmds(text,{resizebox:3}).filter(c=>c.name==='resizebox'&&c.args.length===3&&c.args[1].trim()==='!');
 const edits=[];let skipped=0,unwrapped=0;
 for(const c of candidates){
  const inner=c.args[2],mask=scanMask(inner);
  const keepNative=()=>{
   if(native.has(c.start)&&/^\\(?:textwidth|linewidth|columnwidth)$/.test(c.args[0].trim())&&
      /^\s*\\begin\s*\{tabular\}[\s\S]*\\end\s*\{tabular\}\s*$/.test(mask)&&
      (mask.match(/\\begin\s*\{/g)||[]).length===1){
     edits.push({...c,value:inner});unwrapped++;
   }else skipped++;
  };
  const m=mask.match(/^\s*\\begin\s*\{tabular\}\s*\{([lcr]{2,12})\}/);
  if(!m){if(/\\begin\s*\{(?:tabular|tabularx|tabular\*)\}/.test(mask))keepNative();continue;}
  const e=[...mask.matchAll(/\\end\s*\{tabular\}/g)].pop();
  if(!e||mask.slice(e.index+e[0].length).trim()||/\\begin\s*\{/.test(mask.slice(m[0].length,e.index))||/\\multirow\b/.test(mask)||!/^\\(?:linewidth|textwidth|columnwidth)$/.test(c.args[0].trim())){keepNative();continue;}
  const rows=inner.slice(m[0].length,e.index),parsed=tableRows(rows,m[1].length);
  if(!parsed||parsed.some(row=>row.some(cell=>/\\multicolumn\b/.test(cell)))){keepNative();continue;}
  const {columnsSpec,textHeavy}=flexibleColumns(m[1],parsed);
  const value=String.raw`{\small\setlength{\tabcolsep}{3pt}\renewcommand{\arraystretch}{`+(textHeavy?'1.20':'1.12')+String.raw`}\setlength{\extrarowheight}{1pt}\begin{tabularx}{\linewidth}{`+columnsSpec+'}'+rows+String.raw`\end{tabularx}}`;
  edits.push({...c,value});
 }
 return {text:edit(text,edits),count:edits.length-unwrapped,skipped,unwrapped};
}
// Convert recognized IEEE journal author notes without manufacturing
// author-to-affiliation relationships or changing the note text.
function adaptIEEEAuthorNotes(content,notes,{relocateAffiliations=true}={}){
 const commands=find(content,'thanks').filter(c=>c.args.length===1&&!c.opts.length);
 const masked=scanMask(content),edits=[],affiliations=[];
 const manualStar=/(?:\$\s*\^\s*(?:\{\s*\*\s*\}|\*)\s*\$|\\textsuperscript\s*\{\s*\*\s*\})\s*$/;
 const noteStar=/^\s*(?:\$\s*\^\s*(?:\{\s*\*\s*\}|\*)\s*\$|\\textsuperscript\s*\{\s*\*\s*\}|\*)\s*/;
 let removed=0;
 for(const c of commands){
  const marker=masked.slice(0,c.start).match(manualStar);
  const note=c.args[0].replace(noteStar,'');
  if(marker&&/^corresponding\s+author\b/i.test(note.trim())){
   // \\thanks supplies the venue's own single symbol.
   edits.push({start:c.start-marker[0].length,end:c.end,value:'\\thanks{'+note+'}'});
   removed++;
  }
 }
 // Trailing notes explicitly identifying affiliations are not footnotes
 // of the last named author. Preserve their literal author associations
 // and institution/contact details as nonbold, unmarked author-block text.
 // Stop at any intervening author text or unrecognized footnote.
 let boundary=content.length;
 for(let i=commands.length-1;relocateAffiliations&&i>=0;i--){
  const c=commands[i],note=c.args[0];
  if(masked.slice(c.end,boundary).trim()||
     !/\b(?:is|are|was|were)\s+(?:with|at|affiliated\s+with)\s+/i.test(scanMask(note))||
     !/\b(?:university|college|institute|school|department|laborator(?:y|ies)|research|hospital|company|corporation|e-?mail)\b/i.test(scanMask(note)))break;
  affiliations.unshift(note);
  edits.push({...c,value:''});
  boundary=c.start;
 }
 if(removed)notes.push('Removed the redundant manually entered corresponding-author asterisk; the target style creates its own footnote marker.');
 if(affiliations.length)notes.push('Moved '+affiliations.length+' explicit IEEE affiliation note(s) below the author list, preserving author associations and contact details.');
 const cleaned=edit(content,edits);
 // Spaces/comments left after moving the trailing notes can form a blank
 // paragraph in the non-long author macro. Remove only empty comment lines
 // in this newly adapted author block; preserve the TeX content itself.
 const body=!relocateAffiliations?cleaned:affiliations.length?cleaned.replace(/^[ \t]*(?:%[^\n]*)?\n/gm,'').trimEnd():cleaned.trimEnd();
 return {body,affiliations};
}
// Splits lists without treating commas or row separators inside TeX
// arguments as delimiters. Used for author names, affiliations and keywords.
function splitTop(text,separator){
 const parts=[];let depth=0,start=0;
 for(let i=0;i<text.length;i++){
  if(depth===0){const m=text.slice(i).match(separator);if(m){parts.push(text.slice(start,i).trim());i+=m[0].length-1;start=i+1;continue;}}
  if(text[i]==='\\'){i++;continue;}
  if(text[i]==='{')depth++;
  else if(text[i]==='}')depth--;
 }
 parts.push(text.slice(start).trim());
 return parts.filter(Boolean);
}
function withoutComments(text){return commentMask(text,true).replace(/%\s*\n/g,' ').trim();}
const NAME_WRAPPERS=['fnm','sur','givenname','familyname','surname','firstname','lastname'];
const AFF_WRAPPERS=['orgdiv','orgname','orgaddress','street','city','state','country','postcode','institution','department','position','institutionname','affiliationname'];
function unwrapMetadata(value,wrappers){
 let result=value;
 for(let pass=0;pass<8;pass++){
  const tokens=cmds(result).filter(c=>wrappers.includes(c.name)&&c.args.length);
  if(!tokens.length)break;
  result=edit(result,tokens.map(c=>({...c,value:c.args[0]+' '})));
 }
 return compact(withoutComments(result));
}
function affiliationText(value){
 const raw=withoutComments(value);
 const kv=splitTop(raw,/^\s*,\s*/);
 if(kv.length&&kv.every(x=>/^\s*[a-z]+\s*=\s*\{/i.test(x))){
  return kv.map(v=>{const start=v.indexOf('=')+1;return group(v,start)?.value||v;}).filter(Boolean).join(', ');
 }
 return unwrapMetadata(raw,AFF_WRAPPERS);
}
function authorModel(d){
 const raw=d.pre+'\n'+d.body;
 // Read the active declarations, not example comments or identities embedded
 // in later research sections. Keep exact source metadata for named review.
 const firstHeading=cmds(d.body).find(c=>['section','chapter'].includes(c.name));
 const front=d.pre+'\n'+d.body.slice(0,firstHeading?.start??d.body.length);
 const meta=topMetadata(front,METADATA);
 if(/^ICML\d{4}$/.test(d.family)){
  const authors=[],affiliations=[],notes=[],symbols=new Set(),original=meta.map(c=>c.raw);
  for(const c of meta.filter(c=>c.name==='icmlsetsymbol'))symbols.add(c.args[0]);
  for(const c of meta){
   if(c.name==='icmlauthor'&&c.args.length===2)authors.push({name:withoutComments(c.args[0]),ids:c.args[1].split(',').map(x=>x.trim()).filter(x=>x&&!symbols.has(x)),corresponding:false});
   if(c.name==='icmlaffiliation'&&c.args.length===2)affiliations.push({id:c.args[0].trim(),text:withoutComments(c.args[1])});
  }
  let uncertain=false;
  for(const c of meta){
   if(c.name==='icmlcorrespondingauthor'&&c.args.length===2){
    const matches=authors.filter(a=>compact(a.name)===compact(withoutComments(c.args[0])));
    if(matches.length===1&&!matches[0].email){matches[0].corresponding=true;matches[0].email=withoutComments(c.args[1]);}
    else{notes.push('Correspondence: '+withoutComments(c.args[0])+', '+withoutComments(c.args[1]));uncertain=true;}
   }else if(c.name==='printAffiliationsAndNotice'&&c.args[0]?.trim()){
    notes.push(c.args[0].includes('\\icmlEqualContribution')?'Equal contribution (check original author symbols)':withoutComments(c.args[0]));uncertain=true;
   }
  }
  if(authors.some(a=>!a.ids.length||a.ids.some(id=>!affiliations.some(x=>x.id===id))))uncertain=true;
  return {authors,affiliations,notes,original,uncertain};
 }
 const tokens=meta.filter(c=>['author','authors','name'].includes(c.name)&&c.args.length);
 const authors=[],affiliations=[],notes=[],original=meta.map(c=>c.raw);
 let uncertain=false;
 const acmOwner=new Map();let owner=null;
 if(d.family==='ACM'){
  for(const c of meta){
   if(tokens.includes(c))owner=c;
   else if(owner&&['email','affiliation','correspondingauthor'].includes(c.name))acmOwner.set(c,owner);
   else if(!['orcid','orcidID'].includes(c.name))owner=null;
  }
 }
 const simpleEmail=value=>/^[-+.\w]+(?:\\_[-+.\w]+)*@[\w.-]+\.[A-Za-z]{2,}$/.test(value);
 for(const c of meta){
  if(!c.args.length)continue;
  if(c.name==='institute'){
   splitTop(withoutComments(c.args[0]),/^\s*\\(?:and|And|AND)\b\s*/).forEach((t,i)=>{
    const email=[...t.matchAll(/(?:^|\\\\)\s*\\email\b/g)];
    const arg=email.length===1?group(t,email[0].index+email[0][0].length):null;
    const terminal=arg&&arg.end===t.length;
    const addresses=terminal?arg.value.split(',').map(x=>x.trim()):[];
    const body=terminal?t.slice(0,email[0].index):t;
    affiliations.push({id:String(i+1),text:affiliationText(body),emails:addresses});
   });
  }else if(['affiliation','affil','address'].includes(c.name)){
   const id=c.opts[0]?.trim()||(acmOwner.has(c)?'acm-'+(meta.indexOf(c)+1):'');
   affiliations.push({id,text:affiliationText(c.args[0]),raw:c.args[0]});if(!id)uncertain=true;
  }else if(!['author','authors','name','authorrunning','titlerunning','shorttitle','shortauthors','date','journal','received','accepted'].includes(c.name)){
   if(c.name==='cortext'&&d.family==='Elsevier'&&/^Corresponding author[. ]*$/i.test(withoutComments(c.args[0]||'')))continue;
   if(c.name==='email'&&acmOwner.has(c))continue;
   if(c.args[0]?.trim())notes.push((['email','ead'].includes(c.name)?'Contact: ':'')+withoutComments(c.args[0]));
  }
 }
 for(const token of tokens){
  let text=withoutComments(token.args[0]||'');
  if(/^sig-alternate(?:-|$)/.test(d.className)){
   text=text.replace(/\\\\(?=\\(?:affaddr|alignauthor|titlenote)\b)/g,'\\\\ ').replace(/\\alignauthor\b/g,' ').trim();
   text=edit(text,find(text,'affaddr').map(c=>({...c,value:c.args[0]||''})));
   text=edit(text,find(text,'titlenote').map(c=>({...c,value:'\\thanks{'+(c.args[0]||'')+'}'})));
  }
  // Standard IEEE conference blocks have nested author and address groups.
  const ieeeNames=find(text,'IEEEauthorblockN'),ieeeAff=find(text,'IEEEauthorblockA');
  if(ieeeNames.length){
   for(const x of ieeeAff)notes.push(affiliationText(x.args[0]||''));
   uncertain=true;
  }
  const groups=(ieeeNames.length?ieeeNames.map(c=>c.args[0]):splitTop(text,/^\s*\\(?:and|And|AND)\b\s*/));
  for(const chunk of groups){
   // Retain original explicit author-associated notes. No guessing based on
   // surname similarity or email addresses.
   const thanks=find(chunk,'thanks'),inst=find(chunk,'inst'),cor=find(chunk,'corref');
   const corr=thanks.some(c=>/corresponding\s+author/i.test(c.args[0]||''))||cor.length>0||token.star;
   for(const t of thanks){const detail=withoutComments(t.args[0]||'');if(!/^(?:\$\^\*\$|\*)?\s*corresponding\s+author[. ]*$/i.test(detail))notes.push(detail);}
   const markers=cmds(chunk).filter(c=>['thanks','inst','orcidID','orcid','corref','fnref','IEEEauthorrefmark','textsuperscript'].includes(c.name)&&c.args.length);
   let namePart=edit(chunk,markers.map(c=>({...c,value:''})));
   const lines=splitTop(namePart,/^\s*\\\\(?:\s*\[[^\]]*\])?\s*/);
   let cvprAff=null,cvprEmail='';
   if(lines.length>1){
    const last=lines.at(-1),em=find(last,'texttt');
    const address=em.length===1&&em[0].start===0&&em[0].end===last.length?withoutComments(em[0].args[0]):'';
    const institutional=lines.slice(1,-1);
    if(d.family==='CVPR'&&simpleEmail(address)&&institutional.length===1&&!/[\\{}]/.test(institutional[0])&&/^[\p{L}\p{M}. ’'\-]+$/u.test(lines[0])){
     cvprAff={id:'cvpr-'+(affiliations.length+1),text:institutional[0]};affiliations.push(cvprAff);cvprEmail=address;
    }else{notes.push(...lines.slice(1).map(affiliationText));uncertain=true;}
    namePart=lines[0];
   }
   namePart=unwrapMetadata(namePart,NAME_WRAPPERS).replace(/\$\s*\^\s*(?:\{\s*\*\s*\}|\*)\s*\$/g,'').trim();
   const names=splitTop(namePart,/^(?:\s*,\s*(?:and\s+)?|\s+and\s+)/i);
   const ids=[...inst.flatMap(c=>(c.args[0]||'').split(',')),...(token.opts[0]||'').split(',')].map(x=>x.trim()).filter(Boolean);
   if(cvprAff)ids.push(cvprAff.id);
   const acmFields=[...acmOwner.entries()].filter(([,owner])=>owner===token).map(([c])=>c);
   if(names.length===1&&groups.length===1)ids.push(...acmFields.filter(c=>c.name==='affiliation').map(c=>c.opts[0]?.trim()||'acm-'+(meta.indexOf(c)+1)));
   if(acmFields.length&&(names.length!==1||groups.length!==1||acmFields.filter(c=>c.name==='email').length>1)){notes.push(...acmFields.filter(c=>c.name==='email').map(c=>'Contact: '+withoutComments(c.args[0]||'')));uncertain=true;}
   names.forEach((name,i)=>{if(name){
    const a={name,ids:[...new Set(ids)],corresponding:(corr||(names.length===1&&groups.length===1&&acmFields.some(c=>c.name==='correspondingauthor')))&&i===names.length-1};
    if(cvprEmail)a.email=cvprEmail;
    const acmEmails=acmFields.filter(c=>c.name==='email');
    if(names.length===1&&groups.length===1&&acmEmails.length===1)a.email=withoutComments(acmEmails[0].args[0]);
    if(names.length===1&&find(chunk,'fnm').length&&find(chunk,'sur').length)a.structuredName=withoutComments(edit(chunk,markers.map(c=>({...c,value:''}))));
    if(names.length===1&&groups.length===1){
     const next=meta[meta.indexOf(token)+1];
     if((next?.name==='email'||next?.name==='ead'&&!next.opts.length)&&next.args[0])a.email=withoutComments(next.args[0]);
    }
    authors.push(a);
   }});
   if(names.length>1&&ids.length)uncertain=true;
   if(thanks.length&&!inst.length)uncertain=true;
  }
 }
 // Metadata with no known author association remains explicit text rather
 // than being automatically attached to the last author.
 for(const aff of affiliations){
  if(aff.emails?.length){
   const linkedAuthors=authors.filter(a=>a.ids.includes(aff.id));
   if(linkedAuthors.length===1&&aff.emails.length===1&&simpleEmail(aff.emails[0])&&!linkedAuthors[0].email)linkedAuthors[0].email=aff.emails[0];
   else{notes.push('Contact for '+aff.text+': '+aff.emails.join(', '));uncertain=true;}
  }
  if(!aff.id||!authors.some(a=>a.ids.includes(aff.id))){notes.push(aff.text);uncertain=true;}
 }
 const linked=affiliations.filter(a=>a.id&&authors.some(x=>x.ids.includes(a.id)));
 if(authors.some(a=>a.ids.some(id=>!linked.some(x=>x.id===id))))uncertain=true;
 return {authors,affiliations:linked,notes:[...new Set(notes.filter(Boolean))],original,uncertain};
}
function extractUniversal(d){
 const abs=findForm(d,['abstract']),kw=findForm(d,KEYWORDS),edits={preamble:[],body:[]};
 let abstract=abs?(abs.kind==='environment'?abs.block.body:abs.block.args[0]):'';
 let keywords=kw?(kw.kind==='environment'?kw.block.body:kw.block.args[0]):'';
 if(abs&&kw&&abs.placement===kw.placement&&kw.block.start>abs.block.start&&kw.block.end<abs.block.end){
  const base=abs.kind==='environment'?abs.block.begin.end:abs.block.end-abs.block.args[0].length-1;
  abstract=edit(abstract,[{start:kw.block.start-base,end:kw.block.end-base,value:''}]);
 }
 for(const form of [abs,kw])if(form)edits[form.placement].push({...form.block,value:''});
 const meta=authorModel(d);
 if(/^sig-alternate(?:-|$)/.test(d.className)){
  const xml=envBlock(d.body,'CCSXML');
  if(xml)edits.body.push({...xml,value:'% '+d.body.slice(xml.start,xml.end).replace(/\n/g,'\n% ')+'\n'});
  for(const c of cmds(d.body)){
   if(['numberofauthors','printccsdesc'].includes(c.name))edits.body.push({...c,value:''});
   if(c.name==='ccsdesc'&&c.args.length)edits.body.push({...c,value:'\\par\\noindent\\textbf{CCS:} '+c.args[0]+'\\par'});
  }
 }
 if(/^ICML\d{4}$/.test(d.family)){
  if(d.titleCommand!=='icmltitle')throw Error('ICML source does not expose a literal ICML title. Select the actual main document.');
  const wide=find(d.body,'twocolumn').find(c=>c.opts.length&&/\\icmltitle\b/.test(scanMask(c.opts[0])));
  if(!wide)throw Error('Unsupported ICML source header; migrate the title block manually before conversion.');
  const inner=wide.opts[0];
  const removable=topMetadata(inner,[...ICML_META,'icmltitle','icmlkeywords']);
  const authorEnv=envBlock(inner,'icmlauthorlist');
  if(authorEnv)removable.push(authorEnv.begin,authorEnv.finish);
  const residue=scanMask(edit(inner,removable.map(c=>({...c,value:''})))).replace(/\\vskip\s*[0-9.]+\s*(?:in|pt|mm|cm)\b/g,'').trim();
  if(residue)throw Error('ICML title block contains extra material (such as a teaser or custom macros). Manual migration is required to avoid losing content.');
  edits.body.push({...wide,value:''});
 }
 for(const [placement,text] of [['preamble',d.pre],['body',d.body]]){
  const end=placement==='body'?(cmds(text).find(c=>['section','chapter'].includes(c.name))?.start??text.length):text.length;
  for(const c of topMetadata(text.slice(0,end),[...METADATA,...TITLE_COMMANDS,'maketitle']))edits[placement].push({...c,value:''});
  const front=envBlock(text,'frontmatter');
  if(front)edits[placement].push({...front.begin,value:''},{...front.finish,value:''});
 }
 const pre=edit(d.pre,edits.preamble),body=edit(d.body,edits.body);
 if(/^ICML\d{4}$/.test(d.family)&&cmds(pre+'\n'+body).some(c=>[...ICML_META,'icmltitle','icmlkeywords'].includes(c.name)))throw Error('ICML source contains author or title metadata outside the supported header. Move it into the standard title block before conversion.');
 return {pre,body,abstract,keywords,meta};
}
function cleanKeywords(raw){
 const s=withoutComments(raw||'');
 return splitTop(s,/^(?:\s*,\s*|\s*;\s*|\s*\\(?:and|sep)\b\s*)/);
}
function renderKeywords(raw,p){
 const words=cleanKeywords(raw);if(!words.length)return '';
 if(p.keywordForm==='command')return '\\'+p.keywordName+'{'+words.join(p.family==='Springer LNCS'?' \\and ':p.family==='Springer Nature'||['icml','acm'].includes(p.authorPattern)?', ':'; ')+'}';
 if(p.keywordForm==='environment')return '\\begin{'+p.keywordName+'}\n'+words.join(p.keywordName==='keyword'?' \\sep ':', ')+'\n\\end{'+p.keywordName+'}';
 return '\\noindent\\textbf{Keywords:} '+words.join(', ')+'.';
}
// Map only explicitly named IEEE affiliation-note groups. Match exact names
// first, then unique first-initial/surname pairs; never use email similarity.
function structuredSpringerModel(model){
 const authors=model.authors.map(a=>({...a,ids:[...a.ids]}));
 const affiliations=model.affiliations.map(a=>({...a})),remaining=[];
 const parts=n=>n.normalize('NFKD').toLowerCase().match(/[\p{L}]+/gu)||[];
 const match=n=>{
  const p=parts(n),exact=authors.filter(a=>parts(a.name).join(' ')===p.join(' '));
  if(exact.length===1)return exact[0];
  if(p.length<2)return null;
  const candidates=authors.filter(a=>{const q=parts(a.name);return q.length>=2&&q.at(-1)===p.at(-1)&&q[0][0]===p[0][0];});
  return candidates.length===1?candidates[0]:null;
 };
 let mappedNotes=0,orderedEmails=false;
 for(const note of model.notes){
  const m=note.match(/^(.+?)\s+(?:are|is)\s+with\s+(.+?)(?:\s*\(e-?mails?\s*:\s*([^()]+)\))?\.?$/i);
  if(!m||/[\\{}]/.test(m[1])){if(!authors.some(a=>a.email&&note==='Contact: '+a.email))remaining.push(note);continue;}
  const names=splitTop(m[1],/^(?:\s*,\s*(?:and\s+)?|\s+and\s+)/i);
  const group=names.map(match);
  if(!group.length||group.some(a=>!a)||new Set(group).size!==group.length){remaining.push(note);continue;}
  const emails=m[3]?m[3].split(/[;,]/).map(x=>x.trim().replace(/\.$/,'')):[];
  if(emails.length&&(emails.length!==group.length||emails.some(x=>!/^[-+.\w]+@[\w.-]+\.[A-Za-z]{2,}$/.test(x)))){remaining.push(note);continue;}
  const text=m[2].trim().replace(/\.$/,'');
  if(!text){remaining.push(note);continue;}
  let aff=affiliations.find(a=>a.text===text);
  if(!aff){let id='note-'+(affiliations.length+1);aff={id,text};affiliations.push(aff);}
  group.forEach((a,i)=>{if(!a.ids.includes(aff.id))a.ids.push(aff.id);if(emails.length&&!a.email)a.email=emails[i];});
  if(emails.length)orderedEmails=true;
  mappedNotes++;
 }
 return {...model,authors,affiliations,notes:remaining,mappedNotes,orderedEmails};
}
function springerName(a){
 // Keep name order and only split plain names at the last space. Complex
 // TeX names stay literal; explicit source fields (when present) take priority.
 if(a.structuredName)return a.structuredName;
 const m=a.name.match(/^([\p{L}\p{M}. '\-]+)\s+([\p{L}\p{M}'\-]+)$/u);
 return m?'\\fnm{'+m[1]+'} \\sur{'+m[2]+'}':a.name;
}
function renderUniversalHeader(sourceMeta,title,abstract,keywords,p,opts,warnings,notes){
 const anon=opts.mode==='anonymous',model=!anon&&(['Springer Nature','Springer LNCS','Elsevier','CVPR','ACM'].includes(p.family)||p.authorPattern==='icml')?structuredSpringerModel(sourceMeta):sourceMeta,authorCommand='\\'+p.authorCommand;
 const titleText=edit(title,cmds(title).filter(c=>['tnoteref','corref','author','email'].includes(c.name)||anon&&c.name==='thanks').map(c=>({...c,value:''})));
 const titleLine='\\'+p.titleCommand+'{'+titleText+'}';
 const people=anon?[{name:'Anonymous authors',ids:[],corresponding:false}]:model.authors;
 const authors=people.length?people:[{name:'',ids:[],corresponding:false}];
 const affs=anon?[]:model.affiliations;
 const ids=new Map(affs.map((x,i)=>[x.id,String(i+1)]));
 const mapped=a=>a.ids.map(id=>ids.get(id)).filter(Boolean).join(',');
 let authorLines=[],affLines=[],unmapped=anon?[]:model.notes.slice();
 if(!anon&&!people.length)warnings.push('No literal author names were recognized. Fill the empty author field before named submission.');
 if(p.authorPattern==='acm'){
  if(anon){authorLines=['\\author{Anonymous Author(s)}'];}
  else{
   for(const a of authors){
    authorLines.push('\\author{'+(a.name||'[Author name not provided]')+'}');
    if(a.corresponding)authorLines.push('\\correspondingauthor');
    if(a.email)authorLines.push('\\email{'+a.email.replace(/(?<!\\)[_%&#]/g,x=>'\\'+x)+'}');
    else warnings.push('ACM: email not supplied for '+(a.name||'an author')+'. Verify author contact details.');
    const linked=a.ids.flatMap(id=>affs.filter(x=>x.id===id));
    if(!linked.length)linked.push({text:'[Institution not provided]'});
    for(const aff of linked){
     const raw=aff.raw||'';
     const field=n=>find(raw,n)[0]?.args[0]||'';
     const inst=field('institution')||field('orgname')||aff.text;
     const city=field('city'),country=field('country'),state=field('state');
     const extra=[['department',field('department')||field('orgdiv')],['streetaddress',field('streetaddress')||field('street')],['postcode',field('postcode')]].filter(x=>x[1]).map(([name,value])=>'\\'+name+'{'+value+'}').join('');
     if(!city||!country||!a.ids.length)warnings.push('ACM: complete the marked affiliation fields for '+(a.name||'an author')+'; city/country and institution were not inferred.');
     authorLines.push('\\affiliation{\\institution{'+inst+'}'+extra+'\\city{'+(city||'[City not provided]')+'}'+(state?'\\state{'+state+'}':'')+'\\country{'+(country||'[Country not provided]')+'}}');
    }
   }
   if(model.mappedNotes)notes.push('Mapped explicitly named IEEE affiliation notes to ACM author-specific blocks.');
   if(model.orderedEmails)warnings.push('Verify email ordering and all ACM affiliation associations.');
  }
 }else if(p.authorPattern==='icml'){
  const authorList=[],affiliationList=[],used=new Set();
  if(anon){
   authorList.push('\\icmlauthor{Anonymous Authors}{anon}');
   affiliationList.push('\\icmlaffiliation{anon}{Anonymous Institution}','\\icmlcorrespondingauthor{Anonymous Author}{anon.email@domain.com}');
  }else{
   for(const a of authors){
    const labels=a.ids.map(id=>ids.get(id)).filter(Boolean);
    if(!labels.length){labels.push('missing');warnings.push('ICML: affiliation not supplied for '+(a.name||'an author')+'. Fill the marked field before submission.');}
    labels.forEach(id=>used.add(id));
    authorList.push('\\icmlauthor{'+(a.name||'[Author name not provided]')+'}{'+labels.join(',')+'}');
   }
   for(const a of affs){const id=ids.get(a.id);if(used.has(id))affiliationList.push('\\icmlaffiliation{'+id+'}{'+a.text+'}');else unmapped.push(a.text);}
   if(used.has('missing'))affiliationList.push('\\icmlaffiliation{missing}{[Affiliation not provided]}');
   const corr=authors.filter(a=>a.corresponding);
   for(const a of corr){
    if(!a.email)warnings.push('ICML: corresponding email not provided for '+a.name+'. Fill the marked field.');
    affiliationList.push('\\icmlcorrespondingauthor{'+a.name+'}{'+(a.email?a.email.replace(/(?<!\\)[_%&#]/g,x=>'\\'+x):'[Email not provided]')+'}');
   }
   if(!corr.length){affiliationList.push('\\icmlcorrespondingauthor{[Corresponding author not provided]}{[Email not provided]}');warnings.push('ICML: corresponding author was not explicitly identified. Fill the marked fields; no identity was inferred.');}
   if(authors.some(a=>a.email&&!a.corresponding))notes.push('The ICML author block displays corresponding-author emails only. Other supplied contacts are retained in the original named metadata comments.');
   if(model.mappedNotes)notes.push('Mapped explicitly named source affiliations to ICML affiliation labels.');
   if(model.orderedEmails)warnings.push('Verify email ordering and all author-affiliation associations from source notes.');
  }
  authorLines=['\\begin{icmlauthorlist}',...authorList,'\\end{icmlauthorlist}',...affiliationList];
 }else if(p.authorPattern==='institute'){
  if(p.family==='Springer LNCS'){
   if(anon){authorLines=['\\author{Anonymous authors}'];affLines=['\\institute{Affiliations withheld for review}'];}
   else{
    const missing=authors.some(a=>!mapped(a));
    const missingId=String(affs.length+1);
    authorLines=[authorCommand+'{'+authors.map(a=>(a.name||'[Author name not provided]')+'\\inst{'+(mapped(a)||missingId)+'}'+(a.corresponding?'\\thanks{Corresponding author}':'')).join(' \\and ')+'}'];
    const blocks=affs.map(aff=>{
     const emails=[...new Set(authors.filter(a=>a.ids.find(id=>ids.has(id))===aff.id&&a.email).map(a=>a.email.replace(/(?<!\\)[_%&#]/g,x=>'\\'+x)))];
     return aff.text+(emails.length?'\\\\\\email{'+emails.join(', ')+'}':'');
    });
    if(missing){blocks.push('[Affiliation not provided]');warnings.push('LNCS: one or more author affiliations were not supplied. Complete the marked institute and verify author indices.');}
    affLines=['\\institute{'+blocks.join(' \\and ')+'}'];
    if(authors.length>2&&authors[0].name)authorLines.push('\\authorrunning{'+authors[0].name+' et al.}');
    if(model.mappedNotes)notes.push('Mapped explicitly named source affiliations and emails into the LNCS institute block.');
    if(model.orderedEmails)warnings.push('Verify email ordering and LNCS affiliation indices.');
    if(authors.some(a=>a.email&&!mapped(a)))warnings.push('LNCS: email associated with an unresolved affiliation remains in the original named source metadata; verify it manually.');
   }
  }else{
   authorLines=[authorCommand+'{'+authors.map(a=>a.name+(mapped(a)?'\\inst{'+mapped(a)+'}':'')+(a.corresponding?'\\thanks{Corresponding author}':'')).join(' \\and ')+'}'];
   affLines=['\\institute{'+(affs.length?affs.map(a=>a.text).join(' \\and '):anon?'Affiliations withheld for review':'')+'}'];
  }
 }else if(p.authorPattern==='structured'||p.authorPattern==='individual'){
  const elsevier=p.family==='Elsevier',springer=p.family==='Springer Nature';
  const individualAff=elsevier||springer;
  authorLines=authors.map(a=>authorCommand+(springer&&a.corresponding?'*':'')+(individualAff&&mapped(a)?'['+mapped(a)+']':'')+'{'+(springer?springerName(a):a.name)+(elsevier&&a.corresponding?'\\corref{cor1}':'')+'}'+(springer&&a.email?'\\email{'+a.email.replace(/(?<!\\)[_%&#]/g,x=>'\\'+x)+'}':''));
  if(elsevier&&!anon){
   const missing=authors.some(a=>!mapped(a));
   const placeholder=String(affs.length+1);
   authorLines=authors.flatMap(a=>[authorCommand+'['+(mapped(a)||placeholder)+']{'+(a.name||'[Author name not provided]')+(a.corresponding?'\\corref{cor1}':'')+'}',...(a.email?['\\ead{'+a.email.replace(/(?<!\\)[_%&#]/g,x=>'\\'+x)+'}']:[])]);
   if(missing)warnings.push('Elsevier: one or more author affiliations were not supplied. Complete the marked affiliation and verify each label.');
   if(authors.some(a=>a.corresponding&&!a.email))warnings.push('Elsevier: corresponding-author email was not supplied; complete it before submission.');
   if(model.mappedNotes)notes.push('Mapped explicitly named source author affiliations and emails to Elsevier front matter.');
   if(model.orderedEmails)warnings.push('Verify email ordering and Elsevier affiliation associations.');
  }
  if(elsevier&&authors.some(a=>a.corresponding))authorLines.push('\\cortext[cor1]{Corresponding author}');
  if(springer&&model.mappedNotes)notes.push('Mapped explicitly named IEEE affiliation groups into Springer affiliation labels; verify abbreviated names and the inferred associations.');
  if(springer&&model.orderedEmails)warnings.push('Email addresses were mapped in the order given in each explicit IEEE affiliation note. Verify every address and corresponding author.');
  if(springer&&authors.some(a=>a.corresponding))warnings.push('Verify the corresponding author and email mapping in the Springer author block.');
  if(springer&&!anon)warnings.push('Verify Springer given-name/surname fields and author-affiliation labels; original name text is preserved.');
  if(springer&&anon){authorLines=['\\author[1]{\\fnm{Anonymous} \\sur{authors}}'];affLines=['\\affil[1]{\\orgname{Affiliations withheld for review}}'];}
  else if(elsevier){
   affLines=affs.map(a=>{
    // Preserve only explicitly structured address fields. Never guess a
    // city, country or journal from an unstructured affiliation string.
    const known=['organization','addressline','city','postcode','state','country'];
    const parts=splitTop(withoutComments(a.raw||''),/^\s*,\s*/);
    const fields=parts.map(x=>{const m=x.match(/^([a-z]+)\s*=\s*/i);const val=m?group(x,m[0].length):null;return m&&val&&known.includes(m[1])?{k:m[1],v:val.value}:null;}).filter(Boolean);
    const structured=fields.length===parts.length&&fields.some(f=>f.k==='organization');
    return '\\affiliation['+ids.get(a.id)+']{'+(structured?fields.map(f=>f.k+'={'+f.v+'}').join(','):'organization={'+a.text+'}')+'}';
   });
   if(!anon&&authors.some(a=>!mapped(a)))affLines.push('\\affiliation['+(affs.length+1)+']{organization={[Affiliation not provided]}}');
  }else if(individualAff)affLines=affs.map(a=>'\\affil'+(authors.some(x=>x.corresponding&&x.ids.includes(a.id))?'*':'')+'['+ids.get(a.id)+']{\\orgname{'+a.text+'}}');
  else unmapped.push(...affs.map(a=>a.text));
 }else if(p.family==='CVPR'&&!anon){
  const blocks=authors.map(a=>{
   const affiliations=a.ids.flatMap(id=>affs.filter(aff=>aff.id===id).map(aff=>aff.text));
   const email=a.email?'\\texttt{'+a.email.replace(/(?<!\\)[_%&#]/g,x=>'\\'+x)+'}':'';
   return [a.name+(a.corresponding?'\\thanks{Corresponding author}':''),...affiliations,email].filter(Boolean).join('\\\\\n');
  });
  // The official CVPR example uses one tabular block per author via \and.
  authorLines=[authorCommand+'{'+blocks.join('\n\\and\n')+'}'];
  if(model.mappedNotes)notes.push('Mapped explicitly named affiliation notes to CVPR author blocks; verify each association.');
  if(model.orderedEmails)warnings.push('Verify email ordering from the source affiliation notes.');
 }else{
  const names=authors.map(a=>a.name+(a.corresponding?'\\thanks{Corresponding author}':''));
  const wrap=p.authorCommand==='author'&&names.length>1;
  const content=wrap||['ICLR','NeurIPS','IEEE'].includes(p.family)?names.join(', '):names.join(' \\and ');
  authorLines=[authorCommand+'{'+(wrap?'\\parbox[t]{0.94\\textwidth}{'+(p.family==='ICLR'?'\\raggedright':'\\centering')+' '+content+'}':content)+'}'];
  unmapped.push(...affs.map(a=>a.text));
 }
 if(!anon&&unmapped.length)warnings.push('Author details without explicit label associations are kept as separate text; verify all affiliation and correspondence mappings manually.');
 if(!anon&&model.uncertain&&!unmapped.length)warnings.push('Verify inferred author-affiliation associations and source metadata before submission.');
 if(!anon&&model.original.length)notes.push('Preserved original named author declarations in non-rendered comments for manual metadata review.');
 if(!p.hasAuthorExample||!p.hasTitleExample)warnings.push('Template does not expose a complete literal title/author example. The generated header uses inferred commands; review it manually.');
 if(!p.hasAbstractExample&&abstract)warnings.push('Template abstract syntax was inferred. Verify placement after compiling.');
 const keywordLine=renderKeywords(keywords,p);
 const abstractBody=abstract.trim()+(p.keywordInAbstract&&keywordLine?'\n'+keywordLine:'');
 const abstractLine=abstract.trim()||p.keywordInAbstract&&keywordLine?p.abstractForm==='command'?'\\abstract{'+abstractBody+'}':'\\begin{abstract}\n'+abstractBody+'\n\\end{abstract}':'';
 const kw=p.keywordInAbstract?'':keywordLine;
 const titleBlock=[titleLine,...authorLines,...affLines].filter(Boolean);
 const pre=[],body=[];
 const placeTitle=()=>{(p.titleInPreamble?pre:body).push(titleLine);(p.authorInPreamble?pre:body).push(...authorLines,...affLines);};
 if(p.layout==='icml-twocolumn'){
  body.push('\\twocolumn[',...titleBlock,kw,p.icmlTitleSpacing,']','\\printAffiliationsAndNotice{}',abstractLine);
  notes.push('Used the target ICML full-width title, author list and required affiliation notice.');
 }else if(p.layout==='frontmatter'){
  body.push('\\begin{frontmatter}',...titleBlock,abstractLine,kw,'\\end{frontmatter}');
 }else if(p.layout==='automatic'){
  placeTitle();
  if(p.abstractPlacement==='preamble')pre.push(abstractLine,kw);else body.push(abstractLine,kw);
  warnings.push('The selected template does not show a maketitle command. Preserved its apparent automatic title layout; confirm after compiling.');
 }else if(p.layout==='maketitle-after-abstract'){
  placeTitle();
  const before=[abstractLine,p.keywordsBeforeTitle?kw:''];
  if(p.abstractPlacement==='preamble')pre.push(...before);else body.push(...before);
  body.push('\\maketitle',!p.keywordsBeforeTitle?kw:'');
 }else{
  placeTitle();
  body.push('\\maketitle',abstractLine,kw);
 }
 if(!anon&&unmapped.length)body.push('\\begin{sloppypar}\\noindent\\textbf{Author information (verify affiliations):} '+unmapped.map(x=>x.replace(/\\(?:sep|and)\b/g,', ')).join('; ')+'.\\end{sloppypar}');
 if(!anon&&model.original.length)pre.push('% Original source author metadata (review mapping below):\n'+model.original.join('\n').split('\n').map(x=>'% '+x).join('\n'));
 return {pre:pre.filter(Boolean),body:body.filter(Boolean).join('\n')+'\n'};
}
export function convert(source,target,sourceMain,targetMain,options={}){
 const opts={mode:'anonymous',redactLinks:true,withholdAcknowledgments:true,fitDisplays:true,removeSpacing:true,reflowTables:true,hideLinkBorders:true,...options};
 const raw=decode(source.get(sourceMain)),tpl=decode(target.get(targetMain)),si=docInfo(raw),ti=docInfo(tpl);
 if(!si||!ti)throw Error('Select valid source and template main documents.');
 const plan=inspectConversionPlan(source,target,sourceMain,targetMain);
 if(plan.experimental&&!opts.experimental)throw Error('No adapter for this template structure. Enable experimental template-driven conversion to generate a draft for manual review.');
 opts.universal=plan.experimental||opts.experimental===true;
 opts.targetProfile=plan.target;
 opts.sourceProfile=plan.source;
 opts.sourcePre=si.pre;
 opts.withheld=0;opts.privateFields=0;opts.reviewPending=false;opts.ackFragment=false;
 if(/^ICML\d{4}$/.test(ti.family)&&plan.target.layout!=='icml-twocolumn')throw Error('Unsupported ICML target header. Select the official ICML example containing the full-width author block.');
 if(/\\includepdf\b/.test(scanMask(si.body))&&!/\\(?:section|maketitle|input|include|chapter)\b/.test(scanMask(si.body)))throw Error('This document embeds a finished PDF. Upload the editable LaTeX manuscript and dependencies to convert it.');
 if(!si.title)throw Error('No literal \\title{...} was detected in the source. Choose the correct main file.');
 const notes=[],warnings=[],removedLinks=[];
 const original=inventory(source,sourceMain);
 opts.companion=original.companion;
 opts.referencePath=null;
 opts.fitTables=false;
 if(opts.companion){
  if(!find(si.body,'bibliography').length)throw Error('Move the bibliography command into the main document body before using a prebuilt bibliography.');
  // ZIP importers can drop generated .bbl files. Link an ordinary TeX
  // input instead, retaining every byte and avoiding existing filenames.
  const reserved=new Set();
  for(const path of [...source.keys(),...target.keys()])for(const part of path.split('/'))reserved.add(part.toLowerCase());
  let name='ot-references.tex';
  for(let n=2;reserved.has(name);n++)name='ot-references-'+n+'.tex';
  opts.referencePath=pathResolve(dirname(sourceMain),name);
  notes.push('Packaged the prebuilt reference list as '+opts.referencePath+' for Overleaf ZIP import. The contents are unchanged.');
  warnings.push('Using a prebuilt bibliography from '+opts.companion+'. Entries cannot be restyled or refreshed without the .bib database. Check citations, identity details and venue rules.');
 }
 if(original.missing.length)warnings.push('The original manuscript already contains missing or dynamic dependencies: '+original.missing.join('; '));
 if(original.warnings.length)warnings.push(...original.warnings);
 const allTex=[...original.visited].map(k=>decode(source.get(k))).join('\n');
 if(/^ICML\d{4}$/.test(si.family))for(const k of original.visited)if(k!==sourceMain&&cmds(decode(source.get(k))).some(c=>[...ICML_META,'icmltitle','icmlkeywords'].includes(c.name)))throw Error('ICML source metadata in included file '+k+' is not supported. Consolidate the standard title block in the main document before conversion.');
 if(/\\(?:usepackage(?:\[[^\]]*\])?\{[^}]*biblatex|addbibresource)\b/.test(scanMask(allTex)))throw Error('The manuscript uses biblatex/Biber, which this release cannot safely migrate. Convert bibliography workflow first.');
 if(/\\(?:usepackage(?:\[[^\]]*\])?\{[^}]*biblatex|addbibresource)\b/.test(scanMask(tpl)))throw Error('The target template requires BibLaTeX/Biber. This workflow is not yet supported; use a BibTeX-compatible target example.');
 const setup=targetSetup(target,targetMain,ti,opts,notes);
 // Some elsarticle classes already print "Appendix" in the section number.
 // Only touch direct section labels after a literal appendix command.
 opts.restoreAppendixPrefix=si.family==='Elsevier'&&ti.family==='ACM';
 if(ti.family==='Elsevier'||opts.restoreAppendixPrefix){
  const cls=[...(opts.restoreAppendixPrefix?source:target)].find(([k])=>basename(k)==='elsarticle.cls');
  const appendix=find(si.body,'appendix')[0];
  if(cls&&appendix&&/\\gdef\s*\\thesection\s*\{\s*\\appendixname\b/.test(scanMask(decode(cls[1])))){
   const sections=scanMask(si.body.slice(appendix.end));
   opts.prefixedSections=new Set([...sections.matchAll(/\\section\s*\{[^{}]*\}\s*\\label\s*\{([^{}]+)\}/g)].map(m=>m[1]));
  }
 }
 // Springer sample includes optional algorithm demonstrations. Do not
 // require their packages for a paper with no algorithm-related commands.
 if(ti.family==='Springer Nature'&&!/\\(?:begin\s*\{algorithm\*?|begin\s*\{algorithmic|(?:STATE|State|Procedure|Function|For|While|Require|Ensure|algorithmic[A-Za-z]*|listofalgorithms|algnewcommand|algdef|algblock|algloop|algrenewcommand|algtext|algstore|algrestore)\b)/.test(scanMask(allTex))){
  const optional=new Set(['algorithm','algorithmicx','algpseudocode']);
  setup.lines=setup.lines.filter(line=>!find(line,'usepackage').some(c=>optional.has(c.args[0])));
  for(const n of optional)setup.names.delete(n);
  notes.push('Skipped unused optional algorithm packages from the Springer sample.');
 }
 if(opts.universal&&!['article','report','book','IEEEtran'].includes(ti.className)&&![...target.keys()].some(k=>basename(k)===ti.className+'.cls'))warnings.push('The selected custom class is not included in the uploaded target archive. The LaTeX compiler must provide '+ti.className+'.cls; otherwise add the official class file.');
 const sourcePackages=new Set(find(si.pre,'usepackage').flatMap(c=>(c.args[0]||'').split(',').map(n=>n.trim())));
 const usage=scanMask(allTex);
 opts.alignAlias=/\\def\\bea#1\\eea\{\\begin\{align\}#1\\end\{align\}\}/.test(usage)&&
   (usage.match(/\\(?:def|let|newcommand|renewcommand)\s*\{?\\bea\b/g)||[]).length===1;
 opts.keepNatbib=ti.family==='Article'&&sourcePackages.has('natbib')&&/\\setcitestyle\b/.test(usage);
 const unused=new Set();
 // LNCS defines its own theorem/proof machinery. The official modern
 // template also supplies AMS symbols via newtxmath. Retaining conflicting
 // source packages produces real compile errors even when a PDF is generated.
 if(ti.family==='Springer LNCS'){
  if(sourcePackages.has('amsthm')&&!setup.names.has('amsthm')){
   if(/\\(?:newtheorem\*?|newtheoremstyle|theoremstyle|swapnumbers|qedhere|pushQED|popQED|qedsymbol|openbox)\b/.test(usage))throw Error('The LNCS class has native theorem/proof definitions that conflict with amsthm. Adapt custom theorem declarations or amsthm-specific commands to the supplied LNCS class before conversion.');
   unused.add('amsthm');
   notes.push('Used native LNCS theorem/proof machinery instead of the conflicting source amsthm package.');
  }
  const targetNewtx=setup.lines.flatMap(line=>find(line,'usepackage')).find(c=>(c.args[0]||'').split(',').map(n=>n.trim()).includes('newtxmath'));
  if(sourcePackages.has('amssymb')&&!setup.names.has('amssymb')&&targetNewtx&&!targetNewtx.opts.join(',').split(',').some(o=>/^noams(?:symbols?|symb)$/i.test(o.trim()))){
   unused.add('amssymb');
   notes.push('Used target newtxmath AMS symbols in place of the conflicting source amssymb package.');
   warnings.push('Review mathematical glyphs in the compiled LNCS draft; the target mathematical font provides the standard AMS symbols.');
  }
  if(sourcePackages.has('subcaption')&&!setup.names.has('subcaption')&&!/\\(?:subfloat|subfigure|subtable|subref|subcaption\w*|captionsetup|captionof|captionlistentry|DeclareCaption\w*)\b|\\begin\s*\{(?:subfigure|subtable)\}/.test(usage)){
   unused.add('subcaption');
   notes.push('Omitted unused source subcaption package to retain LNCS caption formatting.');
  }
 }
 if(!/\\begin\s*\{algorithm\*?\}|\\(?:listofalgorithms|algorithmname|algorithmicrequire|algorithmicensure)\b/i.test(usage))unused.add('algorithm');
 if(!/\\begin\s*\{algorithmic\}|\\(?:STATE|IF|ELSE|ENDIF|FOR|ENDFOR|WHILE|ENDWHILE|REQUIRE|ENSURE|algorithmic[A-Za-z]*)\b/.test(usage))unused.add('algorithmic');
 if(!/\\(?:subfloat|subfigure|subref|subcaptionbox)\b|\\begin\s*\{subfigure\}/.test(usage))unused.add('subfig');
 if(setup.names.has('algorithm'))unused.delete('algorithm');
 if(setup.names.has('algorithmic'))unused.delete('algorithmic');
 if(setup.names.has('subfig'))unused.delete('subfig');
 const universal=opts.universal?extractUniversal(si):null;
 if(universal){notes.push('Template-driven conversion: inferred title, author, abstract, keyword, bibliography and column layout from the selected target example.');warnings.push('Experimental conversion: the target structure is inferred, not a fully tested venue adapter. Compile the draft and review all metadata, citations, custom macros and venue requirements.');if(plan.target.bibliography==='plain'&&!find(ti.body,'bibliographystyle').length&&!find(ti.pre,'bibliographystyle').length)warnings.push('No explicit target bibliography style was detected. Used plain BibTeX as a fallback; select the venue-required style manually.');if(/\\(?:newcommand|renewcommand|def|newenvironment|AtBeginDocument|setlength)\b/.test(scanMask(ti.pre)))warnings.push('Target example contains custom preamble definitions or layout commands. The converter uses uploaded class/style files and package declarations; review any template-specific setup that is not automatically mapped.');}
 const authorTokens=find(raw,'author');
 let author='\\author{Anonymous authors}';
 if(!universal&&opts.mode!=='anonymous'){
  if(authorTokens.length!==1)throw Error('Named mode requires exactly one standard author block; adapt multiple or class-specific author declarations manually.');
  if(ti.family!=='IEEE'&&/\\IEEEauthorblock[NA]|\\(?:affiliation|institute|email)\b/.test(authorTokens[0].args[0]||''))throw Error('The source author block uses class-specific syntax that needs manual mapping. Use anonymous mode or simplify authors first.');
  author=authorTokens[0].raw;
  if(ti.family==='Article'&&ti.className==='article'&&['NeurIPS','ICLR'].includes(si.family)){
   const content=authorTokens[0].args[0]||'';
   const separators=cmds(content).filter(c=>['And','AND'].includes(c.name));
   if(separators.length){
    const visible=scanMask(content);
    author='\\author{'+edit(content,separators.map(c=>({start:visible.slice(0,c.start).trim()?c.start:0,end:c.nameEnd,value:visible.slice(0,c.start).trim()?'\\and ':''})))+'}';
    notes.push('Mapped venue author separators to standard article author blocks, retaining affiliations and footnotes.');
   }
  }
  // NeurIPS / ICLR supply \And and \AND. IEEEtran has neither.
  // Map only flat, standalone separators. Preserve each block and notes.
  if(ti.className==='IEEEtran'&&['NeurIPS','ICLR'].includes(si.family)){
   const content=authorTokens[0].args[0]||'',mask=scanMask(content);
   const separators=[...mask.matchAll(/^[ \t]*\\(?:And|AND)[ \t]*$/gm)];
   if(separators.length&&separators.length===(mask.match(/\\(?:And|AND)\b/g)||[]).length){
    const blocks=[];
    let start=0;
    for(const sep of separators){
     if(mask.slice(start,sep.index).trim())blocks.push(content.slice(start,sep.index).trim());
     start=sep.index+sep[0].length;
    }
    if(mask.slice(start).trim())blocks.push(content.slice(start).trim());
    const balanced=x=>{const m=scanMask(x);return group('{'+m+'}',0)?.end===m.length+2;};
    if(blocks.length&&blocks.every(balanced)){
     const rows=[];
     for(let i=0;i<blocks.length;i+=2){
      const cells=blocks.slice(i,i+2).map(b=>'\\parbox[t]{0.46\\textwidth}{\\centering\n'+b.replace(/\\\\\s*$/,'')+'\n}');
      rows.push(cells.join('\\hspace{0.02\\textwidth}'));
     }
     author='\\author{\\parbox[t]{0.98\\textwidth}{\\centering\n'+rows.join('\\\\[4pt]\n')+'\n}}';
     notes.push('Mapped standalone venue author separators into paired IEEE author blocks.');
     warnings.push('Inspect the IEEE author rows, footnotes and affiliation layout in the rendered PDF.');
    }
   }
  }
  // Standard article already assigns its own footnote symbols. Preserve
  // affiliation footnotes and remove only an explicit duplicated star.
  if(ti.family==='Article'&&ti.className==='article'&&si.family==='IEEE'){
   const content=authorTokens[0].args[0]||'';
   const fixed=adaptIEEEAuthorNotes(content,notes,{relocateAffiliations:false});
   if(fixed.body!==content)author='\\author{'+fixed.body+'}';
  }
  if(['ICLR','NeurIPS'].includes(ti.family)){
   const originalAuthor=authorTokens[0].args[0]||'';
   const originalMask=scanMask(originalAuthor);
   const adapted=si.family==='IEEE'&&!/\\(?:and|And|AND)\b/.test(originalMask)?adaptIEEEAuthorNotes(originalAuthor,notes):{body:originalAuthor,affiliations:[]};
   const content=adapted.body;
   const masked=scanMask(content);
   if(!/\\(?:And|AND)\b/.test(masked)){
    if(/\\and\b/.test(masked)){
     author='\\author{'+edit(content,find(content,'and').map(c=>({start:c.start,end:c.nameEnd,value:'\\And'})))+'}';
     notes.push('Mapped standard author separators to the target venue author blocks.');
    }else{
     // These target styles place author content in an unbreakable tabular cell.
     // Use a bounded paragraph inside that cell without changing its font size
     // or changing/reordering names, affiliation notes, emails or footnote text.
     const align=ti.family==='ICLR'?'\\raggedright':'\\centering';
     const affiliationRows=adapted.affiliations.map(note=>'\\\\[3pt]{\\normalfont\\small '+note+'}').join('\n');
     author='\\author{\\parbox[t]{0.94\\textwidth}{'+align+'\n'+content.trimEnd()+'\n'+(affiliationRows?affiliationRows+'\n':'')+'}}';
     notes.push('Wrapped the named author block within the target page width; original author metadata and order retained.');
     warnings.push('Review the formatted author block and affiliations in the PDF; complex institution grouping may require manual mapping to the template.');
    }
   }
  }
 }
 let pre=stripPreamble(reviewText(universal?universal.pre:si.pre,opts),source,sourceMain,[...setup.names],ti.family,notes,opts,unused);
 if(opts.mode==='anonymous')pre=commentMask(pre,true);
 let body=transformedBody(universal?universal.body:si.body,ti.family,opts,notes,removedLinks,true);
 if(universal){
  for(const [env,label] of [['highlights','Research highlights'],['graphicalabstract','Graphical abstract']]){
   const block=envBlock(body,env);if(!block)continue;
   const content=env==='highlights'&&/\\item\b/.test(scanMask(block.body))?'\\begin{itemize}'+block.body+'\\end{itemize}':block.body;
   body=edit(body,[{...block,value:'\\section*{'+label+'}\n'+content}]);
   warnings.push('Preserved source '+env+' content as a regular section; check the target venue requirements for this material.');
  }
 }

 const nativeTables=ti.family==='Springer Nature'&&[...target].some(([path,data])=>
  basename(path)==='sn-jnl.cls'&&/\\renewenvironment\s*\{table\}[\s\S]{0,300}?\\begin\s*\{threeparttable\}/.test(scanMask(decode(data))));
 let reflowed=0,skippedTables=0,unwrapped=0;
 if(opts.reflowTables&&ti.family!=='IEEE'){const result=reflowTables(body,nativeTables);unwrapped+=result.unwrapped;body=result.text;reflowed+=result.count;skippedTables+=result.skipped;}
 if(opts.mode==='anonymous'&&/\\(?:section\*?|subsection\*?|begin)\{(?:acknowledg(?:e)?ments?|funding|author contributions?)\}/i.test(scanMask(body)))warnings.push('Potential identifying acknowledgment/funding/author contribution section retained. Review and remove identifying content before double-blind submission.');
 if(ti.family==='ACM'){
  warnings.push('ACM: this is a formatting draft, not a publication-ready file. Remove the nonacm draft option, supply the official rights/conference metadata and enable the required ACM Reference Format before publication.');
  if(!/\\ccsdesc\b/.test(scanMask(allTex)))warnings.push('ACM: no CCS classification was found; provide the appropriate ACM concepts if required. No sample classifications were copied.');
  if(original.figures.length&&(scanMask(allTex).match(/\\Description\b/g)||[]).length<original.figures.length)warnings.push('ACM: one or more figures may lack descriptions. Add accurate accessible descriptions before submission.');
  if(!/\\(?:section|subsection)\*?\s*\{\s*Ethics and Privacy Statement\s*\}/i.test(scanMask(allTex)))warnings.push('ACM: no Ethics and Privacy Statement was found. Check the applicable venue requirements and supply your own if required.');
 }
 if(plan.target.layout==='icml-twocolumn'&&!/\\(?:section|subsection)\*?\s*\{\s*Impact Statement\s*\}/i.test(scanMask(allTex)))warnings.push('ICML: no Impact Statement detected. Check the applicable contribution-type requirements and supply your own statement before submission if required.');
 const aiReview=inspectAIStatement(source,target,sourceMain,targetMain,original);
 let aiStatus='not-detected';
 if(aiReview.existing){
  aiStatus='preserved';
  notes.push('Existing AI-use statement detected in the source manuscript and preserved; no duplicate was added.');
 }else if(aiReview.needed){
  const choice=opts.aiStatement;
  if(choice?.action==='include'){
   const problem=validateAIStatement(choice.text);if(problem)throw Error(problem);
   const statement='\n\n'+choice.text+'\n\n';
   const insert=cmds(body).find(c=>c.name==='bibliography'||c.name==='appendix'||(c.name==='begin'&&c.args[0]==='thebibliography'));
   body=insert?body.slice(0,insert.start)+statement+body.slice(insert.start):body.trimEnd()+statement;
   aiStatus='included';
   notes.push('Inserted the AI-use statement exactly as approved by the user.');
   if(choice.text.includes('[Complete the AI-use disclosure'))warnings.push('AI-use statement still contains the editable placeholder. Complete it truthfully before submission.');
   if(opts.mode==='anonymous')warnings.push('Check the approved AI-use statement for identifying details before anonymous submission.');
  }else{
   aiStatus=choice?.action==='omit'?'omitted':'not-reviewed';
   if(aiReview.requirement==='required')warnings.push('The target template requires an AI-use statement. '+(aiStatus==='omitted'?'You chose to omit it.':'No approved statement was supplied; nothing was inserted.')+' Add a compliant statement before submission.');
   else notes.push('Target template mentions an AI-use statement; no new statement was inserted.');
  }
 }

 const output=new Map();
 let metadataStripped=0;
 const cleanedPdfs=new Map();
 for(const k of original.needed){
  if(k===sourceMain)continue;
  if(original.visited.has(k)){
   let content=decode(source.get(k));
   if(docInfo(content))throw Error('Included file '+k+' contains its own document class/environment; subfiles conversion is not supported.');
   opts.ackFragment=/^(?:acks?|acknowledg(?:e)?ments?|funding)\.(?:tex|ltx)$/i.test(basename(k));
   let edited=transformedBody(content,ti.family,opts,notes,removedLinks);if(opts.reflowTables&&ti.family!=='IEEE'){const r=reflowTables(edited,nativeTables);unwrapped+=r.unwrapped;edited=r.text;reflowed+=r.count;skippedTables+=r.skipped;}output.set(k,encode(edited));
  }else{
   let b=source.get(k);
   // Remove obsolete source venue class/style/bibliography style support.
   if(basename(k)===si.className+'.cls'&&si.className!==ti.className)continue;
   if(VENUE_STYLE.test(basename(k).replace(/\.(?:cls|sty|bst)$/i,''))&&basename(k)!==ti.style+'.sty'&&basename(k)!==setup.bibstyle+'.bst'&&basename(k)!==ti.className+'.cls')continue;
   if(/\.bst$/i.test(k)&&basename(k)!==setup.bibstyle+'.bst')continue;
   if(opts.mode==='anonymous'&&/\.png$/i.test(k)){const n=safePng(b);if(n!==b)metadataStripped++;b=n;}
   if(opts.mode==='anonymous'&&/\.pdf$/i.test(k)&&original.figures.includes(k)){
    const clean=reviewPdf(b);
    if(clean!==b){cleanedPdfs.set(k,clean);b=clean;}
   }
   output.set(k===opts.companion?opts.referencePath:k,b);
  }
 }
 const tplDir=dirname(targetMain);
 let supportCount=0;
 for(const [k,b] of target){
  if(!SUP_EXT.test(k))continue;
  let rel=tplDir&&k.startsWith(tplDir+'/')?k.slice(tplDir.length+1):k;
  // TeX classes often select a bare .bst name internally. A vendor archive
  // may store it under bst/; place unique names at the main file's level.
  if(/\.bst$/i.test(rel)&&rel.includes('/')&&
     [...target.keys()].filter(x=>basename(x).toLowerCase()===basename(k).toLowerCase()).length===1&&
     (setup.bibstyle==='class-managed'||setup.bibstyle===basename(k).replace(/\.bst$/i,''))){
   rel=(dirname(sourceMain)?dirname(sourceMain)+'/':'')+basename(k);
   if(ti.family==='Springer Nature'&&basename(k)==='sn-aps.bst')rel=rel.replace(/sn-aps\.bst$/,'sn-APS.bst');
   notes.push('Placed '+k+' at '+rel+' so BibTeX can find the template style.');
  }
  let support=b;
  try{support=normalizeCommentEncoding(b);if(support!==b)notes.push('Normalized legacy encoding in full-line comments of '+rel+'; active code unchanged.');}
  catch{warnings.push('Target support file '+rel+' contains non-UTF-8 active content; review its encoding before upload.');}
  if(output.has(rel)){
   const old=output.get(rel);if(old.length!==b.length||old.some((x,i)=>x!==b[i]))warnings.push('Target support file '+rel+' replaced a same-named source support file. Review custom-package compatibility.');
  }
  output.set(rel,support);supportCount++;
 }
 if(si.className!==ti.className)notes.push('Document class: '+si.className+' → '+ti.className+'.');
 if(ti.style)notes.push('Using the exact uploaded target style: '+ti.style+'.');
 if(['ICLR','NeurIPS'].includes(ti.family))notes.push('Converted plain numeric-style \\cite commands to parenthetical natbib citations. Narrative citations need author review.');
 if(!plan.target.twoColumn)notes.push('Converted two-column figure/table environments into single-column floats.');
 if(opts.mode==='anonymous')notes.push('Removed source author information from front matter; stripped manuscript comments and non-rendering PNG text metadata where present.');
 if(removedLinks.length)warnings.push(removedLinks.length+' repository link occurrence(s) withheld. Third-party links may need restoration; replace author-linked URLs with anonymous resources where allowed.');
 if(cleanedPdfs.size)notes.push('Cleared supported author or path metadata in '+cleanedPdfs.size+' PDF figure(s). Content streams are unchanged. Review other metadata manually.');
 if(metadataStripped)notes.push('Removed textual metadata from '+metadataStripped+' PNG image(s), retaining image data chunks.');
 if(/\\(?:write18|directlua|openout|openin|immediate|special)\b/.test(scanMask(allTex+'\n'+body)))warnings.push('Potentially sensitive TeX operations present. Do not compile untrusted content with shell escape.');
 if(opts.mode==='anonymous')warnings.push('Anonymity is not guaranteed: inspect prose, acknowledgments, bibliography, filenames, embedded text and asset metadata. Compressed, encrypted, signed and unsupported PDF metadata may remain.');
 // Avoid accidental duplicates of bibliography style and insert before the end of the document.
 const usesBibtex=!opts.companion&&/\\bibliography\s*\{/.test(scanMask(allTex));
 if(reflowed){notes.push('Reflowed '+reflowed+' simple resizebox-wrapped table(s) with content-aware column widths, wrapping prose and improved row spacing. Table cells were preserved. Inspect rendered widths.');}
 if(unwrapped){
  notes.push('Removed '+unwrapped+' resizebox wrapper(s) incompatible with the supplied Springer threeparttable layout. Preserved the original tabular contents.');
  warnings.push('Check the natural width of the unscaled Springer table(s) in the PDF.');
 }
 if(skippedTables)warnings.push('Kept '+skippedTables+' complex or nonstandard resizebox-wrapped table(s) unchanged instead of risking cell corruption; review rendered widths and alignment.');
 const addReflow=reflowed&&!setup.names.has('tabularx')&&!/\\usepackage(?:\[[^\]]*\])?\{[^}]*tabularx/.test(pre)?['\\usepackage{tabularx}']:[];
 opts.ackFragment=false;
 const header=universal?renderUniversalHeader(universal.meta,si.title,transformedBody(universal.abstract,ti.family,opts,notes,removedLinks),universal.keywords,plan.target,opts,warnings,notes):null;
 const extra=[];
 // Plain BibTeX discards the author metadata needed by narrative citations.
 if(usesBibtex&&ti.family==='Article'&&setup.bibstyle==='plain'&&si.family==='ICLR'&&
    sourcePackages.has('natbib')&&/\\citet\b/.test(usage)&&!opts.universal&&!source.has('plain.bst')&&!target.has('plain.bst')){
  setup.bibstyle='plainnat';
  extra.push('\\setcitestyle{numbers,square}');
  warnings.push('Used plainnat with numeric citations so narrative citations can print author names. Verify the change from plain against the target requirements.');
 }
 if((opts.fitTables||/^sig-alternate(?:-|$)/.test(si.className)&&/\\includegraphics\b/.test(usage))&&!setup.names.has('graphicx')&&!sourcePackages.has('graphicx'))extra.push('\\usepackage{graphicx}');
 if(opts.fitTables){
  extra.push('\\newsavebox{\\OTtablebox}');
  notes.push('Measured standalone tables once and scaled only those wider than the available line. Check text size in the rendered PDF.');
 }
 if(opts.mode==='anonymous'){
  if(opts.withheld)notes.push('Withheld '+opts.withheld+' acknowledgment or funding block(s) from this review copy. Restore from the original manuscript for a named version.');
  if(opts.privateFields)notes.push('Removed '+opts.privateFields+' source PDF or running-author metadata declaration(s).');
  if(opts.reviewPending)warnings.push('Acknowledgments or funding may remain in the review copy. Inspect complex blocks, included files and any mandatory disclosures before sharing.');
 }
 if((['NeurIPS','ICLR'].includes(si.family)||opts.keepNatbib||/^sig-alternate(?:-|$)/.test(si.className))&&ti.family==='Article'&&ti.className==='article'){
  extra.push('\\setlength{\\emergencystretch}{2em}');
 }
 if(['CVPR','ICCV'].includes(si.family)&&ti.family!==si.family){
  const style=resolve(source,si.style+'.sty',sourceMain,sourceMain);
  const definitions=style?scanMask(decode(source.get(style))):'';
  const used=new Set(cmds(allTex).map(c=>c.name));
  const abbreviations=Object.entries({eg:'e.g',Eg:'E.g',ie:'i.e',Ie:'I.e',vs:'vs',etal:'et al',etc:'etc',cf:'c.f',Cf:'C.f'})
   .filter(([key,word])=>used.has(key)&&definitions.includes('\\def\\'+key+'{\\emph{'+word+'}\\onedot}'));
  if(abbreviations.length){
   // Protect the punctuation lookahead while a caption is written
   // to the list of figures by hyperref.
   const dot='\\providecommand{\\OTabbrdot}{\\@ifnextchar.{}{.\\null\\xspace}}';
   const moving=find(allTex,'caption').some(c=>abbreviations.some(([key])=>new RegExp('\\\\'+key+'\\b').test(c.raw)));
   extra.push('\\usepackage{xspace}','\\makeatletter',moving?'\\@ifundefined{OTabbrdot}{'+dot.replace('\\providecommand','\\DeclareRobustCommand')+'}{}':dot,
    ...abbreviations.map(([key,word])=>'\\providecommand{\\'+key+'}{\\emph{'+word+'}\\OTabbrdot}'),'\\makeatother');
   notes.push('Restored abbreviations supplied by the source '+si.family+' style.');
  }
 }
 const bibText=[allTex,...[...original.needed].filter(k=>/\.bbl$/i.test(k)).map(k=>decode(source.get(k)))].join('\n');
 const items=find(bibText,'bibitem');
 const numeric=items.length>0&&items.every(c=>!c.opts.length)&&!usesBibtex;
 if(ti.className==='IEEEtran'&&!universal&&['NeurIPS','ICLR'].includes(si.family)&&
    !['cite','natbib','biblatex'].some(n=>setup.names.has(n)||sourcePackages.has(n))&&
    /\\cite[pt]\b/.test(usage)){
  extra.push('\\usepackage[numbers,square]{natbib}');
  notes.push('Restored numeric natbib support for citation commands inherited from the source style.');
  warnings.push('Check numbered citations and the reference list against the IEEE venue requirements.');
 }
 if(ti.family==='Article'&&ti.className==='article'&&!universal&&
    !setup.names.has('natbib')&&!sourcePackages.has('natbib')&&
    ['ICLR','NeurIPS'].includes(si.family)&&/\\cite[pt]\b/.test(scanMask(allTex))){
  extra.push('\\usepackage'+(numeric?'[numbers]':'')+'{natbib}');
  notes.push('Loaded natbib for citations previously supplied by the source conference style.');
 }
 const alpha=opts.companion&&items.length&&items.every(c=>c.opts.length===1&&/^[A-Za-z0-9+{}\\.-]+$/.test(c.opts[0]))&&
  /\\newcommand\{\\etalchar\}\[1\]\{\$\^\{#1\}\$\}/.test(scanMask(decode(source.get(opts.companion))));
 if(alpha&&ti.family==='ICLR'){
  extra.push('\\setcitestyle{numbers,square,citesep={,}}');
  warnings.push('Prebuilt alphabetic labels lack author–year metadata. Check numbered citations against the unchanged reference list and obtain the .bib database for author–year formatting.');
 }
 if(numeric&&ti.family==='ICLR'){
  extra.push('\\setcitestyle{numbers,square,citesep={,}}');
  warnings.push('The supplied reference list has numeric entries without author–year metadata. Numeric citations were retained. Obtain the original .bib database to use the ICLR author–year style.');
 }
 const preamble=[setup.classDeclaration,...setup.lines,pre,...extra,...addReflow,...(header?header.pre:[si.titleRaw||'\\title{'+si.title+'}',author])];
 if(ti.family==='Springer Nature'&&/\bsn-mathphys-(?:num|ay)\b/.test(ti.classOptions)&&[...target.keys()].some(k=>/sn-mathphys-(?:num|ay)\.bst$/i.test(k))){
  preamble.push('\\providecommand{\\burl}[1]{\\url{#1}}');
  notes.push('Enabled URL-safe rendering of bibliography links for the Springer math/physics style, including underscores in DOI URLs. Bibliography records are unchanged.');
 }
 // The numerical elsarticle-numeric style's no-hyperref fallback
 // redefines path as plain text, causing underscore DOI values to fail.
 // Load hyperref only if neither the selected example nor source supplied it.
 const hasHyperref=setup.names.has('hyperref')||find(pre,'usepackage').some(c=>(c.args[0]||'').split(',').map(x=>x.trim()).includes('hyperref'));
 const elsNumericLinks=ti.family==='Elsevier'&&setup.bibstyle==='elsarticle-num'&&usesBibtex;
 if(elsNumericLinks&&!hasHyperref){
  const clever=find(pre,'usepackage').find(c=>c.args[0]?.split(',').some(x=>x.trim()==='cleveref'));
  if(clever){
   const index=1+setup.lines.length;
   preamble[index]=pre.slice(0,clever.start)+'\\usepackage{hyperref}\n'+pre.slice(clever.start);
   notes.push('Loaded the added Elsevier hyperref package before cleveref to preserve cross-references.');
  }else preamble.push('\\usepackage{hyperref}');
  notes.push('Enabled URL-safe rendering in the Elsevier numerical bibliography, including DOI underscores. The bibliography records are unchanged.');
 }
 if(ti.family==='Article')preamble.push('\\date{}');
 if(opts.mode==='final'&&ti.family==='ICLR')preamble.push('\\iclrfinalcopy');
 if(ti.family==='Springer Nature'||hasHyperref||elsNumericLinks){
  if(opts.hideLinkBorders){preamble.push('\\hypersetup{hidelinks}');notes.push('Removed visible hyperlink borders while keeping links clickable.');}
  if(opts.mode==='anonymous')preamble.push('\\hypersetup{pdfauthor={Anonymous authors}}');
  else if(ti.family==='Elsevier'&&universal){
   // The class's author macro includes correspondence markers; do not let
   // hyperref expand those commands when generating PDF metadata.
   const names=universal.meta.authors.map(a=>a.name);
   const literal=names.length&&names.every(n=>/^[\p{L}\p{M} .’'\-]+$/u.test(n));
   if(literal)preamble.push('\\hypersetup{pdfauthor={'+names.join(', ')+'}}');
   else{
    preamble.push('\\hypersetup{pdfauthor={Not specified}}');
    warnings.push('Elsevier: complex or missing author names require manual review of PDF author metadata.');
   }
  }
 }
 // Single-column top floats inherited from IEEE can otherwise precede
 // the ICLR title in short papers. Suppress only title-page top floats;
 // leave subsequent placement specifiers and all float content unchanged.
 const protectICLRTitle=ti.family==='ICLR'&&!header&&((original.envs.figure||0)+(original.envs.table||0)>0);
 if(protectICLRTitle)notes.push('Prevented top-positioned floats from appearing above the ICLR title on the first page; later float placements are unchanged.');
 const protectElsevierTitle=ti.family==='Elsevier'&&header&&!plan.target.twoColumn&&((original.envs.figure||0)+(original.envs.table||0)>0);
 if(protectElsevierTitle)notes.push('Prevented top-positioned floats from appearing above the Elsevier title on the first page; later float placements and contents are unchanged.');
 const result=preamble.filter(Boolean).join('\n')+'\n\n\\begin{document}\n'+(header?header.body+(protectElsevierTitle?'\\suppressfloats[t]\n':''):'\\maketitle\n'+(protectICLRTitle?'\\suppressfloats[t]\n':''))+body.trim()+'\n'+(usesBibtex&&setup.bibstyle!=='class-managed'?'\\bibliographystyle{'+setup.bibstyle+'}\n':'')+'\\end{document}\n';
 // Output only source dependencies and target support; retain root path of the selected source main.
 output.set(sourceMain,encode(result));
 const audit=preflight();
 const final=inventory(output,sourceMain,audit);
 const diagnostics=audit.finish(final);
 const binarySame=(x,y)=>!!y&&x.length===y.length&&x.every((v,i)=>v===y[i]);
 const allFig=[...new Set(original.figures)];
 const figsPreserved=allFig.filter(k=>{const originalData=source.get(k);const expected=opts.mode==='anonymous'&&/\.png$/i.test(k)?safePng(originalData):cleanedPdfs.get(k)??originalData;return binarySame(expected,output.get(k));}).length;
 const allBib=[...original.needed].filter(k=>/\.(?:bib|bbl)$/i.test(k));
 const preservedBib=allBib.filter(k=>binarySame(source.get(k),output.get(k===opts.companion?opts.referencePath:k))).length;
 // An unresolved database can leave two empty inventories. Equality
 // cannot establish preservation when the bibliography was never read.
 const unresolvedBib=[...original.missing,...final.missing].some(x=>x.includes(': bibliography '));
 const checks=[
  {name:'Citation key occurrences',before:Object.values(original.citations).reduce((a,b)=>a+b,0),after:Object.values(final.citations).reduce((a,b)=>a+b,0),ok:eq(sortedEntries(original.citations),sortedEntries(final.citations))},
  {name:'Labels',before:Object.keys(original.labels).length,after:Object.keys(final.labels).length,ok:!countDiff(original.labels,final.labels).length},
  {name:'Cross-reference occurrences',before:Object.values(original.refs).reduce((a,b)=>a+b,0),after:Object.values(final.refs).reduce((a,b)=>a+b,0),ok:!countDiff(original.refs,final.refs).length},
  {name:'Figure references',before:original.figures.length,after:final.figures.length,ok:eq([...original.figures].sort(),[...final.figures].sort())},
  {name:'Figure file integrity',before:allFig.length,after:figsPreserved,ok:allFig.length===figsPreserved},
  {name:'Figure environments',before:original.envs.figure||0,after:final.envs.figure||0,ok:(original.envs.figure||0)===(final.envs.figure||0)},
  {name:'Table environments',before:original.envs.table||0,after:final.envs.table||0,ok:(original.envs.table||0)===(final.envs.table||0)},
  {name:'Literal tabular cell blocks',before:original.tabularCells.length,after:final.tabularCells.length,ok:eq(original.tabularCells,final.tabularCells)},
  {name:'Display equations',before:original.equations.length,after:final.equations.length,ok:eq(original.equations,final.equations)},
  {name:'BibTeX file integrity',before:allBib.length,after:preservedBib,ok:allBib.length===preservedBib},
  {name:'Bibliography keys',before:original.bibkeys.size,after:final.bibkeys.size,ok:!unresolvedBib&&![...original.bibkeys].some(x=>!final.bibkeys.has(x))}
 ];
 if(ti.family!=='IEEE'&&/\\IEEE[A-Za-z@]+/.test(scanMask(result)))warnings.push('IEEE-specific commands remain in converted source. Check class-specific macros manually.');
 if(opts.universal&&/\\(?:affil|affiliation|inst|corref|tnoteref|fnref|authorrunning|titlerunning)\b/.test(scanMask(body)))warnings.push('Unmapped source-specific metadata commands remain in the manuscript body. Review them for compatibility and anonymity.');
 if(final.missing.length)warnings.push('Unresolved file references: '+final.missing.join('; '));
 if(final.undefinedRefs.length)warnings.push('Possible undefined labels: '+final.undefinedRefs.join(', '));
 const unresolved=final.undefinedCites.filter(k=>!final.databaseKeys.has(k.toLowerCase()));
 if(unresolved.length)warnings.push('Possible undefined citations: '+unresolved.join(', '));
 if(final.duplicateLabels.length)warnings.push('Duplicate labels: '+final.duplicateLabels.join(', '));
 if(final.warnings.length)warnings.push(...final.warnings);
 if(original.headings.some(x=>!final.headings.includes(x)&&!(opts.withheld&&REVIEW_HEADING.test(x))))warnings.push('One or more original section headings were not detected after conversion. Review the draft carefully.');
 if(sourceMain.includes('/'))warnings.push('Main document is in a subdirectory. Select '+sourceMain+' in Overleaf and verify relative paths.');
 if(checks.some(x=>!x.ok))warnings.push('At least one static preservation check differs. Inspect the generated project before relying on it.');
 warnings.push('The browser does not run TeX. Use the readiness panel to compare page counts with your venue limit. Compile in Overleaf, inspect visuals, check target venue requirements, and fix any reported issues.');
 const report={diagnostics,source:{family:si.family,style:si.style,className:si.className,main:sourceMain},target:{family:ti.family,style:ti.style,className:ti.className,main:targetMain,bibliographyStyle:setup.bibstyle},mode:opts.mode,conversionMode:opts.universal?'experimental':'adapter',templateProfile:plan.target,aiStatement:{status:aiStatus,requirement:aiReview.requirement},title:compact(si.title),main:sourceMain,files:[...output.keys()].sort(),checks,notes:[...new Set(notes)],warnings:[...new Set(warnings)],removedRepositoryLinks:[...new Set(removedLinks)],supportCount,validation:'Static inventory only; not compiled. No semantic or anonymity guarantee.'};
 return {files:output,report,preview:result,original:raw};
}
export function reportMarkdown(r){
 const esc=s=>String(s).replace(/[\r\n]+/g,' ').replace(/\|/g,'\\|');
 return ['# Overleaf Transform — Conversion report','', '**Manuscript:** '+r.title,'**Source:** '+r.source.family+' ('+r.source.className+')','**Target:** '+r.target.family+' ('+(r.target.style||r.target.className)+')','**Submission mode:** '+r.mode,'**Conversion mode:** '+(r.conversionMode||'adapter'),'**Detected layout:** '+(r.templateProfile?.layout||'standard')+'; author pattern: '+(r.templateProfile?.authorPattern||'standard')+'; abstract: '+(r.templateProfile?.abstractForm||'environment')+'; columns: '+(r.templateProfile?.twoColumn?'two':'one (inferred)'),'**Main document:** `'+r.main+'`','**Bibliography style:** '+r.target.bibliographyStyle,'**AI-use statement:** '+(r.aiStatement?.status||'not-detected')+' ('+(r.aiStatement?.requirement||'not-detected')+')','', '## Integrity checks','| Check | Source | Converted | Static result |','|---|---:|---:|---|',...r.checks.map(c=>'| '+esc(c.name)+' | '+c.before+' | '+c.after+' | '+(c.ok?'Preserved':'Review')+' |'),'',...diagnosticMarkdown(r),'','## Changes',...r.notes.map(x=>'- '+x),'','## Review required',...r.warnings.map(x=>'- '+x),'','## Included files',...r.files.map(x=>'- `'+x+'`'),'','Validation is static and heuristic. Neither LaTeX compilation, semantic equivalence, anonymity, page limits nor submission-policy compliance are certified. The original project is unchanged.'].join('\n');
}

// Only offer a fixed, reversible edit. Never insert text from a compiler log.
export function fontRepair(files,main,log){
 if(!log?.issues?.some(d=>d.severity==='error'&&d.code==='font-expansion'&&
     d.file&&files.has(d.file)&&/\.tex$/i.test(d.file)&&/^pdfTeX error \(font expansion\)/i.test(d.message)))return null;
 if(!files.has(main))return null;
 const raw=decode(files.get(main)),info=docInfo(raw);
 if(!info||info.family!=='Article'||info.className!=='article')return null;
 const mask=scanMask(info.pre);
 if(/\\(?:microtypesetup|UseMicrotypeSet|PassOptionsToPackage\s*\{[^}]*\}\s*\{microtype\})/.test(mask))return null;
 const packages=find(mask,'usepackage').filter(c=>c.args[0]?.split(',').some(x=>x.trim()==='microtype'));
 if(packages.length!==1||packages[0].raw!=='\\usepackage{microtype}')return null;
 const {start,end}=packages[0];
 if(mask.slice(mask.lastIndexOf('\n',start)+1,start).trim()||!/^[ \t]*(\n|$)/.test(mask.slice(end)))return null;
 const copy=new Map(files);
 copy.set(main,encode(raw.slice(0,start)+'\\usepackage[expansion=false]{microtype}'+raw.slice(end)));
 return copy;
}
