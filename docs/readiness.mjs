// A read-only review of the exported project. Never execute TeX or reproduce
// untrusted excerpts, names, file paths or log messages in the shared checklist.
import {scanMask} from './engine.mjs?v=2.14.0';
import {decode} from './zip.mjs?v=2.14.0';

const PER_FILE=2*1024*1024,TOTAL=12*1024*1024,LIMIT=40;
function bucket(){return {total:0,items:[]};}
function add(b,message,file='',line=null){
 b.total++;
 if(b.items.length<LIMIT)b.items.push({message,file,line});
}
const equations='equation|align|alignat|aligned|flalign|gather|multline|displaymath|eqnarray|split|mathpar';
const figures='figure|sidewaysfigure|wrapfigure|subfigure';
const tables='table|tabular|tabularx|tabulary|longtable|sidewaystable|threeparttable';
const env=new RegExp('\\\\(begin|end)\\s*\\{('+equations+'|'+tables+'|'+figures+')\\*?\\}|\\\\(\\[|\\]|bea\\b|eea\\b)','g');
const isFigure=new RegExp('^(?:'+figures+')$');
const isTable=new RegExp('^(?:'+tables+')$');
const contact=/[\w.+%-]{1,80}@[\w.-]{1,160}\.[a-z]{2,24}\b/i;
const author=/\\(?:authors?|authorrunning|icmlauthor|institute|affil|affiliation|affaddr|institution|email|address|authornote|thanks|icmlcorrespondingauthor|correspondingauthor|IEEEauthorblock[AN]|collaboration|authorname|AuthorNames|corrauthor)\*?\s*(?:\[[^\]]{0,140}\]\s*)?\{\s*([^}\n]{1,150})|(?:pdfauthor\s*=\s*\{?|\\pdfauthor\s*\{)\s*([^,}\n]{1,150})|\/Author\s*\(\s*([^)\n]{1,150})\)|\\icmlaffiliation\s*\{[^}]{0,80}\}\s*\{([^}\n]{1,150})/gi;
const hidden=/^(?:anonymous(?: (?:authors?|author\(s\)|submission|institution|institute|affiliation|paper))?(?: for (?:double[- ]blind )?review)?|(?:affiliations? )?(?:withheld|omitted|blinded|removed|hidden|redacted)(?: for (?:double[- ]blind )?review)?|(?:double[- ]?)?blind review|anon|\\anon(?:ymous)?)$/i;
function researcherId(s){
 // ISO 7064 MOD 11-2 check digit reduces noise from unrelated numeric IDs.
 for(const m of s.matchAll(/\b(\d{4}-\d{4}-\d{4}-\d{3})([\dX])\b/gi)){
  let n=0;
  for(const c of m[1])if(c!=='-')n=(n+Number(c))*2%11;
  if('0123456789X'[(12-n)%11]===m[2].toUpperCase())return true;
 }
 return /(?:orcid\.org\/|\\orcid(?:link|id)?\s*\{\s*)\d{4}[-\s]?\d{4}[-\s]?\d{4}[-\s]?\d{3}[\dX]\b/i.test(s);
}
// Keep byline tokens local to this scan. Neither the checklist nor the
// returned findings should carry the original author names.
function words(s){
 return ' '+s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim()+' ';
}
function bylines(original){
 const names=new Set();
 if(!original)return names;
 const front=scanMask(original.slice(0,65536)).split(/\\(?:(?:section|chapter)\b|begin\{abstract\})/,1)[0];
 for(const m of front.matchAll(/\\(?:authors?|icmlauthor|IEEEauthorblockN)\*?\s*(?:\[[^\]]{0,140}\]\s*)?\{([^{}]{1,400})/gi)){
  for(const piece of m[1].split(/\\and\b|,|;|\\\\|\s+and\s+/i)){
   const text=piece.split(/\\(?:thanks|inst|email|footnote|textsuperscript|orcid|orcidlink)\b/i,1)[0].trim().replace(/[~\s]+/g,' ');
   if(!/^(?:[\p{L}\p{M}.'’\-]{1,40} ){1,5}[\p{L}\p{M}'’\-]{2,40}$/u.test(text))continue;
   if(hidden.test(text)||/\b(?:anonymous|author|university|institute|department|affiliation|your name|first last)\b/i.test(text))continue;
   names.add(words(text));
   if(names.size>=32)return names;
  }
 }
 return names;
}
function mentionsName(s,names,prev){
 if(!names.size||!s.trim())return false;
 const normalized=words(s);
 for(const name of names)if(normalized.includes(name))return true;
 // Count a wrapped name only on the line where it ends. Exclude
 // complete names on the previous line and sentence boundaries.
 if(/[\p{L}\p{M}~]\s*$/u.test(prev)&&/^\s*[\p{L}]/u.test(s)){
  const left=words(prev),joined=left+normalized.slice(1,260);
  for(const name of names){
   const at=joined.indexOf(name,Math.max(0,left.length-name.length+1));
   if(at>=0&&at<left.length-1)return true;
  }
 }
 return false;
}
const namedRole=/\b(?:(?:(?:my|our|the)\s+)?(?:corresponding|first|lead|senior|contact|submitting|co[- ]?)\s*authors?\s*(?:(?:is|are|was)\b|[:,=])|(?:this (?:paper|work|article|manuscript)|our (?:paper|article|manuscript))\s+(?:is |was )?(?:written|authored|co-authored)\s+by\b)\s*/i;
const correspondence=/\b(?:address (?:all )?correspondence to|(?:all )?correspondence (?:should (?:be )?(?:addressed|sent) )?to|contact (?:person|author))\b\s*[:,-]?\s*/i;
const roleCues=new RegExp(namedRole.source+'|'+correspondence.source,'gi');
function roleDisclosure(s){
 // An initial and surname alone are common in citations. Require an
 // explicit authorship statement to classify that form on its own.
 if(/(?:^|[^\p{L}])(?:\p{Lu}\.\s*){1,3}\p{Lu}[\p{L}\p{M}'’.-]+\s+(?:is|was)\s+(?:the |a |our )?(?:(?:lead|corresponding|first|senior) )?author\b/u.test(s))return true;
 if(/(?:^|[^\p{L}])(?:\p{Lu}[\p{L}\p{M}'’-]{1,40}\s+){1,3}\p{Lu}[\p{L}\p{M}'’-]{1,40}\s+(?:is|was)\s+(?:the |a |our )?(?:lead|corresponding|first|senior) author\b/u.test(s))return true;
 // Titles can look like names. Limit the exception to a complete job
 // title and keep searching for another author statement on the line.
 for(const m of s.matchAll(roleCues)){
  const tail=s.slice(m.index+m[0].length,m.index+m[0].length+120).replace(/^\\(?:textbf|textit|emph)\s*\{\s*/,'');
  if(/^(?:anonymous|withheld|not (?:listed|shown|disclosed)|omitted|redacted|blinded|removed|hidden|to be determined|TBD)\b/i.test(tail))continue;
  if(/^(?:(?:Senior|Junior|Principal|Lead) )?(?:Data Scientist|Data Analyst|Software Engineer|Research Scientist|Research Assistant|Machine Learning Engineer)(?:\s+(?:in this example|in this exercise|in the example|in this scenario)\b|[.}]\s*$|\s*$)/i.test(tail))continue;
  if(/^(?:(?:Dr|Prof|Professor|Mr|Mrs|Ms)\.?\s+)?(?:[\p{Lu}\p{Lt}][\p{L}\p{M}’'.-]*\s+)(?:(?:da|de|del|van|von|al|di)\s+){0,2}[\p{Lu}\p{Lt}][\p{L}\p{M}’'.-]+/u.test(tail))return true;
 }
 return false;
}
const repository=/(?:^|[^\w.-])(?:www\.)?(?:github\.com|gitlab\.com|bitbucket\.org|codeberg\.org|gitlab\.[\w.-]+|git\.sr\.ht|sourceforge\.net|gitee\.com)\/[~\w.-]+/gi;
const dependency=/\b(?:upstream|third[- ]party|external|off[- ]the[- ]shelf)\s+(?:open[- ]source\s+)?(?:library|implementation|toolkit|dependency|package|software|repository|project|framework|code)\b(?:\s+(?:at|from|(?:is )?(?:available|hosted) (?:at|on)))?\s*:?\s*(?:\\(?:url|href)\s*\{)?(?:https?:\/\/)?$/i;
const personal=/\b(?:(?:my|our|author['’]?s?|personal|lab(?:oratory)?|group|team|project)\s+(?:(?:personal|lab|group|project|research)\s+)?(?:home\s?page|website|web\s?page|site|profile|portfolio)|(?:homepage|webpage)\s+of the author)\b|^\s*(?:homepage|webpage|website)\s*:/i;
// Connect generic "our implementation" phrases only to nearby destinations.
// A long paragraph can contain unrelated references to software documentation.
const projectLink=/\bour\s+(?:code|data(?:set)?|source(?: code)?|software|repository|implementation|project|supplementary material)\b(?:\s+(?:is|are|can be|at|on|here|found|hosted|available|published|released|from|online|publicly|provided|via)){0,7}\s*[:(]?\s*(?:\\(?:url|href|texttt|footnote)\s*\{\s*){0,2}(?:https?:\/\/|www\.)/i;
// A neutral project citation must name the software and point to its
// matching organization and project. A fork or stand-alone URL still flags.
function softwareReference(prefix,match,line){
 const cue=prefix.match(/(?:^|[.!?]\s+)([\w.-]{2,60})\s+is\s+(?:maintained|hosted|developed)\s+(?:at|on)\s+(?:\\(?:url|href)\s*\{)?(?:https?:\/\/)?$/i);
 if(!cue||match.index>=150&&cue.index===0)return false;
 const owner=match[0].split('/').pop().toLowerCase();
 const project=line.slice(match.index+match[0].length,match.index+match[0].length+78).match(/^\/([\w.-]+?)(?:\.git)?(?=[.,;:!?]?(?:\s|[})]|$))/i);
 return owner===cue[1].toLowerCase()&&project?.[1].toLowerCase()===owner;
}
function linkRisk(s){
 if(/(?:\/(?:Users|home)\/|[a-z]:[\\/]Users[\\/])[^/\s]+/i.test(s))return 'Home directory path. Inspect the source for local account names.';
 for(const m of s.matchAll(repository)){
  const prefix=s.slice(Math.max(0,m.index-150),m.index+1);
  if(softwareReference(prefix,m,s))continue;
  if(!dependency.test(prefix)||/\b(?:our|my)\s+(?:own\s+)?(?:upstream|external|third[- ]party)\b/i.test(prefix))
   return 'Repository link. Check ownership and use an anonymous resource if required.';
 }
 if(/(?:https?:\/\/|www\.|\\(?:url|href)\s*\{)/i.test(s)&&
    (personal.test(s)||projectLink.test(s)||/(?:https?:\/\/)(?:[\w-]+\.(?:github|gitlab|codeberg)\.(?:io|page)\b|[^\s/]+\/~[\w-]+)/i.test(s)))
  return 'Possible personal or project website. Inspect the destination and linked profile.';
 return '';
}
function authorField(s){
 for(const m of s.matchAll(author)){
  const value=m.slice(1).find(Boolean)?.trim();
  // Limit exceptions to short technical notes with no trailing credit.
  if(/^\\thanks\b/i.test(m[0])&&/^(?:(?:all|reported|numerical)\s+)?(?:results|values|figures|measurements|numbers|scores)\s+(?:are|were)\s+(?:rounded to (?:\d+|one|two|three|four|five|six) (?:decimal places?|significant digits?)|reported as percentages|in (?:seconds|milliseconds|percent))\.?$/i.test(value))continue;
  if(value&&!hidden.test(value))return true;
 }
 return false;
}
function hasEmail(s){
 if(!/@|[\[({]\s*at\s*[\])}]/i.test(s))return false;
 const normalized=s.replace(/\\([_%])/g,'$1').replace(/\s{0,12}[\[({]\s{0,6}(at|dot)\s{0,6}[\])}]\s{0,12}/gi,(_,token)=>token.toLowerCase()==='at'?'@':'.');
 return contact.test(normalized.replace(/\banon\.email@domain\.com\b/gi,''));
}
const size=/\\(?:includegraphics|resizebox|begin\{(?:tabularx|tabulary|minipage|subfigure)\})\*?[^\n]{0,180}?(?:width\s*=\s*|\{)\s*(\d+(?:\.\d+)?)\s*\\(?:line|column|text)width\b/g;
const margin=/\\(?:geometry|newgeometry|addtolength|setlength)\s*\{\s*(?:\\(?:textwidth|textheight|oddsidemargin|evensidemargin|topmargin|columnsep|hoffset|voffset)\b|(?:margin|left|right|top|bottom|hmargin|vmargin)\s*=)|\\(?:textwidth|textheight|oddsidemargin|evensidemargin|topmargin|hoffset|voffset)\s*=?\s*[-+.\d]|\\usepackage(?:\[[^\]]*\])?\{(?:geometry|fullpage|savetrees)\}/;
const compact=/\\(?:vspace\*?|vskip|hspace\*?|hskip)\s*\{?\s*-\s*[.\d]|\\(?:linespread|setstretch)\s*\{\s*0?\.\d+/;
function identity(s,b,file,line,source,names){
 // Preserve checks for actual names and emails even inside comments or code.
 // Only ignore literal author commands with unambiguous teaching placeholders.
 const literal=s.replace(/\\verb\*?([^\sA-Za-z])\\author\s*\{\s*(?:your (?:full )?name|first(?:name)? last(?:name)?|author name|name here)\s*\}\1/gi,'');
 const prev=line>1?source[line-2].slice(-160):'';
 const join=/(?:correspondence (?:should be (?:sent|addressed) )?to|\b(?:author|authors)\s*(?:is|are|:|,)|\b(?:home\s?page|website|profile|repository|our code)\s*(?:is|at|:|is at)?)\s*$/i.test(prev);
 const context=join?prev+' '+s:s;
 if(roleDisclosure(context)||(names&&mentionsName(s,names,prev)))
  add(b,'Possible author name in manuscript text. Check the byline, prose and credits.',file,line);
 if(hasEmail(s))add(b,'Possible email address. Inspect the distributed source, including comments.',file,line);
 if(researcherId(s))add(b,'Researcher identifier. Check whether it identifies an author.',file,line);
 const risk=linkRisk(context);
 if(risk)add(b,risk,file,line);
 if(/\\(?:section\*?|subsection\*?|paragraph\*?|begin)\s*\{\s*(?:acknowledg(?:e)?ments?|acks|funding|author contributions?|conflicts? of interest)\s*\}/i.test(s))add(b,'Disclosure section. Check for names, grants and venue requirements.',file,line);
 // Only look ahead for fields whose argument starts on a later line.
 let field=literal;
 if(/(?:\\[a-zA-Z]+\*?(?:\[[^\]]{0,140}\])?\s*\{|pdfauthor\s*=\s*\{?|\/Author\s*\()\s*%?\s*$/i.test(s)){
  for(let j=line;j<Math.min(line+4,source.length);j++){
   const next=source[j].slice(0,300).trim();
   if(next&&!next.startsWith('%')){field=literal.replace(/%\s*$/,'')+next;break;}
  }
 }
 if(authorField(field))
  add(b,'Possible author or affiliation field. Verify the byline and PDF metadata.',file,line);
}

// Keep resource use independent of the number of log edits. Store only ranges
// for standard environments. Unqualified log lines can have multiple matches.
export function scanSubmission(files,report,original=''){
 const privacy=bucket(),format=bucket(),width=bucket(),ranges=new Map(),sources=new Set(),lengths=new Map();
 let remaining=TOTAL,scanned=0,skipped=0;
 const anon=report.mode==='anonymous';
 const names=anon?bylines(original):null;
 for(const name of new Set([report.main,...report.files])){
  if(anon&&(/(?:^|\/)(?:author[s]?|cv|bio(?:graphy)?|acknowledg(?:e)?ments?)[-_.]/i.test(name)||contact.test(name)))
   add(privacy,'Filename may identify an author. Review and rename if appropriate.',name);
  if(!/\.(?:tex|ltx|bbl|bib)$/i.test(name))continue;
  const bytes=files.get(name);
  if(!bytes||bytes.length>PER_FILE||bytes.length>remaining){skipped++;continue;}
  remaining-=bytes.length;
  let raw;
  try{raw=decode(bytes).replace(/\r\n?/g,'\n');}catch{skipped++;continue;}
  scanned++;
  const bib=/\.(bib|bbl)$/i.test(name);
  if(raw.length-raw.replaceAll('\n','').length>100000){skipped++;scanned--;continue;}
  const source=raw.split('\n'),masked=bib?null:scanMask(raw).split('\n');
  if(!bib){sources.add(name);lengths.set(name,source.length);}
  const stack=[],spans=[];
  for(let i=0;i<source.length;i++){
   const n=i+1;
   if(anon)identity(source[i],privacy,name,n,source,bib?null:names);
   if(!masked)continue;
   const s=masked[i]||'';
   if(margin.test(s))add(format,'Layout override. Compare margins and column dimensions with the template.',name,n);
   if(compact.test(s))add(format,'Negative spacing or reduced line spacing. Check venue restrictions.',name,n);
   const active=s.replace(/\\(?:(?:re)?newcommand|providecommand|DeclareRobustCommand|[egx]?def)\*?\s*\{?\s*\\(?:todo|fixme)\b/g,'');
   if(/\\(?:todo|fixme)\b|\[(?:Complete the AI-use disclosure|Corresponding author not provided|Email not provided|Affiliation not provided)|\\documentclass\[[^\]]*\bdraft\b/.test(active))
    add(format,'Draft option or unresolved placeholder. Resolve it before submission.',name,n);
   // A line break with optional spacing (double backslash followed by
   // a bracket) is not the opening delimiter for display math.
   for(const m of s.replace(/\\\\/g,'  ').matchAll(env)){
    const start=m[1]==='begin'||m[3]==='['||m[3]==='bea';
    const tag=m[2]||(m[3].length===1?'display':'align-alias');
    if(start)stack.push({type:isTable.test(tag)?'Table':isFigure.test(tag)?'Figure':'Equation',start:n,tag});
    else if(stack.at(-1)?.tag===tag)spans.push({...stack.pop(),end:n});
   }
   if([...s.matchAll(size)].some(m=>Number(m[1])>1))
    add(width,'Explicit width exceeds the referenced width. Check the rendered object for clipping.',name,n);
  }
  // Never extend an unmatched delimiter through the rest of the file.
  if(spans.length)ranges.set(name,spans);
 }
 return {privacy,format,width,ranges,sources,lengths,scanned,skipped};
}

function overflowLocation(d,scan){
 const explicit=d.file?.replace(/^\.\//,'')||'';
 const inferred=!explicit&&d.line&&scan.sources.has(d.contextFile)?d.contextFile:'';
 const file=explicit||inferred;
 if(!d.line)return {file,kind:'Layout',evidence:''};
 const last=Number(d.message.match(/\bat lines\s+\d+--(\d+)/)?.[1])||d.line;
 if(last<d.line||last-d.line>200)return {file:explicit,kind:'Layout',evidence:''};
 const hits=[];
 for(const [name,ranges] of scan.ranges){
  if(file&&name!==file)continue;
  const types=new Set();
  for(const r of ranges)if(r.start<=last&&r.end>=d.line)types.add(r.type);
  if(types.size>1)types.delete('Figure');
  if(types.size>1)return {file,kind:'Layout',evidence:inferred?' File inferred from log context.':''};
  if(types.size)hits.push({file:name,kind:'Possible '+[...types][0].toLowerCase()});
 }
 const match=hits.length===1?hits[0]:{file,kind:'Layout'};
 return {...match,evidence:inferred?' File inferred from log context.':!explicit&&match.file?' File inferred from the line range.':''};
}
export const pageNumber=s=>/^[1-9]\d{0,5}$/.test(String(s).trim())?Number(s):null;
function pageCheck(log,limit,count){
 const cap=pageNumber(limit),entered=pageNumber(count),pages=entered||log?.pages;
 const basis=entered?'manual count':'total from log';
 const total=entered&&log?.pages?' The log reports '+log.pages+' total PDF pages.':'';
 if((String(limit).trim()&&!cap)||(String(count).trim()&&!entered))return ['review','Enter whole numbers from 1 to 999999.'];
 if(entered&&log?.pages&&entered>log.pages)return ['review','The manual count exceeds the PDF total. Verify the revision and page count.'+total];
 if(!pages)return ['pending',(log?.pdfSummaries>1?'Multiple PDF totals found. Use a single build log. ':'')+(cap?'Limit of '+cap+' pages. ':'')+'Analyze the latest LaTeX log or enter a page count.'];
 if(!cap)return ['pending',pages+' pages ('+basis+'). Enter the venue limit to compare.'+total];
 const delta=pages-cap;
 return [delta>0?'block':'clear',pages+' of '+cap+(cap===1?' page (':' pages (')+basis+'). '+(delta>0?'Over the limit by '+delta+' page'+(delta===1?'':'s')+'.':delta===0?'At the limit.':'Within the limit.')+total];
}
const references=new Set(['undefined-label','undefined-citation','duplicate-label','duplicate-key','citation-case','citation-style','bibliography']);
const label={block:'Fix first',review:'Review',pending:'Needs input',clear:'Checked',off:'Named mode'};
const descriptions={
 'undefined-label':'Unresolved reference. Check the label and rebuild twice.',
 'undefined-citation':'Unresolved citation. Check the key and run the bibliography tool.',
 'duplicate-label':'Duplicate label. Make each label unique.',
 'duplicate-key':'Duplicate bibliography entry. Resolve conflicting keys.',
 'citation-case':'Citation capitalization differs from the bibliography.',
 'citation-style':'Citation style and bibliography may be incompatible.',
 'bibliography':'Bibliography tool error. Check the database and style.'
};
function section(title,state,summary,b=bucket()){
 return {title,state,status:label[state],summary,items:b.items,omitted:b.total-b.items.length};
}
export function assessReadiness(r,scan,{limit='',count=''}={}){
 const log=r.log,refs=bucket(),build=bucket(),width={...scan.width,items:[...scan.width.items]},format={...scan.format,items:[...scan.format.items]};
 const complete=!!log?.pages&&!log.errors&&!log.omitted;
 let errors=!!log?.errors;
 const privacy={...scan.privacy,items:[...scan.privacy.items]};
 for(const c of r.checks)if(!c.ok){errors=true;add(build,'Preservation check changed. Compare the original and converted files.');}
 for(const d of r.diagnostics){
  if(d.severity==='error')errors=true;
  if(references.has(d.code))add(refs,'Source · '+descriptions[d.code],d.file,d.line);
  else add(build,'Source · '+d.hint,d.file,d.line);
 }
 let pageGroups=0;
 for(const d of log?.issues||[]){
  if(references.has(d.code))add(refs,'Log · '+(d.code==='bibliography'&&d.severity==='warning'?'Bibliography tool warning. Check the full log.':descriptions[d.code]),d.file,d.line);
  else if(d.code==='overflow'||d.code==='underfull'){
   const mismatch=log.multipleRuns||log.pdfSummaries>1||(log.root&&log.root!==r.main&&log.root+'.tex'!==r.main);
   const {file,kind,evidence}=mismatch?{file:'',kind:'Layout',evidence:' Check the log and project match.'}:overflowLocation(d,scan);
   const repeated=d.occurrences>1?' Reported '+d.occurrences+' times.':'';
   const amount=d.message.match(/\b\d{1,6}(?:\.\d{1,8})?\s*pt\b/i)?.[0];
   if(d.code==='underfull'){
    add(width,kind+' · Underfull '+(/\\vbox/.test(d.message)?'vertical':'horizontal')+' box. Check for loose spacing.'+evidence+repeated,file,mismatch?null:d.line);
    continue;
   }
   const what=/Float too large/i.test(d.message)?'Oversized float':/\\vbox/.test(d.message)?'Vertical overflow':'Horizontal overflow';
   add(width,kind+' · '+what+(amount?' ('+amount+')':'')+'. Inspect the PDF at this location.'+evidence+repeated,file,mismatch?null:d.line);
  }else if(d.code==='missing-glyph'){
   const n=d.occurrences||1;
   add(build,'Log · Missing character in a font.'+(n>1?' Reported '+n+' times.':'')+' Check text and mathematical symbols in the PDF.',d.file,d.line);
  }else if(d.severity==='warning'&&/^pdfTeX warning:.*PDF inclusion:\s*multiple pdfs with page group/i.test(d.message)){
   pageGroups+=d.occurrences||1;
  }else add(build,'Log · '+d.hint,d.file,d.line);
 }
 if(pageGroups)add(build,'Log · '+pageGroups+' PDF page group warning'+(pageGroups===1?'':'s')+'. Check overlapping figures and transparency in the rendered PDF. See the full log for filenames.');
 if(log?.omitted){
  add(build,'Some diagnostics were omitted. Inspect the full log.');
  for(const code of [...references,'overflow','underfull']){
   const n=(log.counts?.[code]||0)-log.issues.filter(d=>d.code===code).length;
   if(n>0)add(code==='overflow'||code==='underfull'?width:refs,n+' more findings in the full log.');
  }
 }
 if(r.aiStatement?.requirement==='required'&&['omitted','not-reviewed','not-detected'].includes(r.aiStatement.status))
  add(format,'The supplied template requires an AI-use statement. Complete the disclosure before submission.');
 if(r.conversionMode==='experimental')add(format,'Template inferred from the example. Check front matter and required statements.');
 if(r.warnings.some(s=>/^Kept \d+ complex or nonstandard/.test(s)))add(width,'Review unchanged complex tables in the rendered PDF.');
 if(r.warnings.some(s=>/^Overleaf upload/.test(s)))add(build,'Check the upload limits listed in the conversion report.');
 if(r.mode==='anonymous'&&r.warnings.some(s=>/^Acknowledgments or funding may remain/.test(s))&&!scan.privacy.total){
  add(privacy,'Check complex funding or acknowledgment blocks in the anonymous copy.');
 }
 const missing=scan.skipped>0;
 const stateFor=b=>b.total?'review':missing?'review':!complete?'pending':'clear';
 const sections=[
  section('Project and build',errors?'block':build.total?'review':complete?'clear':'pending',
   errors?'Resolve errors or preservation differences before submission.':log?.pages?'Log reports '+log.pages+' PDF page'+(log.pages===1?'':'s')+'. Confirm the project and revision.':'Compile the ZIP and analyze a full LaTeX log above.',build),
  section('Page limit',...pageCheck(log,limit,count)),
  section('Anonymity',r.mode!=='anonymous'?'off':privacy.total||missing?'review':'clear',
   r.mode!=='anonymous'?'Identity scan skipped for named output.':(privacy.total?'Inspect potential identifiers. ':'No supported identifiers detected in scanned text. ')+'Check names, personal links, credits, figures and metadata manually.',privacy),
  section('Citations and references',refs.total?'review':complete?'clear':'pending',
   refs.total?'Inspect the listed locations and compiler diagnostics.':complete?'No unresolved references detected by source or log checks.':'No issue detected so far. Verify with a complete build log.',refs),
  section('Equations, tables and figures',stateFor(width),
   width.total?'Check widths and line breaks. Locations inferred from logs can be approximate.':complete?'No reported overflow. Inspect equation size and numbering in the PDF.':'Analyze a full LaTeX log to check for overflow.',width),
  section('Template and formatting',format.total||missing?'review':'clear',
   format.total?'Compare the flagged items with the official template.':'No supported overrides detected. Verify typography, margins and disclosures.',format)
 ];
 const n=s=>sections.filter(x=>x.state===s).length;
 const summary=[['block','to fix'],['review','to review'],['pending','need input']].filter(([s])=>n(s)).map(([s,v])=>n(s)+' '+v).join(' · ')||'Manual review remains';
 return {sections,summary,mode:r.mode,coverage:scan.scanned+' text files scanned. '+(missing?scan.skipped+' files skipped due to size or encoding. Check them manually. ':'')+'Checks are advisory. Verify the current venue rules and rendered PDF.'};
}

// File numbers correspond to the sorted inventory. Keep all user data out
// of report prose, including the manuscript title and exact warning text.
export function locationOf(d,r,privateView=false){
 const i=r.files.indexOf(d.file);
 const file=d.file===r.main?'Main file':i>=0?'File '+(i+1):d.file?'External file':'';
 return [file+(privateView&&i>=0?' · '+d.file:''),d.line&&Number.isSafeInteger(d.line)?'line '+d.line:''].filter(Boolean).join(' · ');
}
export function readinessMarkdown(result,report){
 const out=['# Submission readiness review','','Overleaf Transform v2.14.0 · '+(result.mode==='anonymous'?'Anonymous review':'Named submission'),'',result.summary,'',result.coverage,
  'This review covers the original converted ZIP. No compilation was performed by the checker. Any imported log is unverified.',
  'File numbers refer to the Included project files list. Names, paths, source excerpts and raw log messages are omitted.'];
 for(const s of result.sections){
  out.push('','## '+s.title,'','**'+s.status+'** · '+s.summary,'');
  for(const d of s.items)out.push('- '+[locationOf(d,report),d.message].filter(Boolean).join(' — '));
  if(s.omitted)out.push('- '+s.omitted+' further findings omitted. Inspect the project and log.');
 }
 out.push('','## Before submitting','','- [ ] Compile the exact ZIP and match the log to that revision.',
  '- [ ] Verify the page-counting rules, including references and appendices.',
  '- [ ] Inspect the PDF for clipping, small text, missing glyphs and broken references.',
  '- [ ] Confirm authorship, required disclosures and supplementary files.',
  '- [ ] Review every warning in the conversion report.','');
 return out.join('\n');
}
