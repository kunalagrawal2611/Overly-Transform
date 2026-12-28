// Insert line breaks in simple displays. Never substitute values or interpret
// macros. Keep the original display environment, numbering and label.
const blocked=/[%&#$~]|\\\\|\\(?:begin|end|tag|notag|nonumber|label|intertext|shortintertext|displaybreak|allowdisplaybreaks|cr|crcr|hfill|hfil|hbox|vbox|mbox|phantom|vphantom|hphantom|resizebox|scalebox|rule|makebox|raisebox|includegraphics|arraystretch|mathchoice|sideset|input|include|write|verb|special|aftergroup|def|let|if\w*|else|fi|newcommand|renewcommand|setcounter|stepcounter|refstepcounter|addtocounter|global|displaystyle|textstyle|scriptstyle|scriptscriptstyle|above|atop|choose|middle)\b/;
const pairs=new Map([['{','}'],['(',')'],['[',']'],['\\{','\\}'],['\\langle','\\rangle'],['\\lvert','\\rvert'],['\\lVert','\\rVert']]);
const ends=new Set(pairs.values());
const operators=new Set(['+','-','\\cdot','\\times','\\pm','\\mp']);
const relations=new Set(['=','\\approx','\\equiv','\\leq','\\geq','\\le','\\ge']);
function breaks(body){
 const stack=[],gaps=[],ops=[],rels=[];
 let prev='',left=0,weight=0;
 for(const match of body.matchAll(/\\[a-zA-Z]+|\\[^\n]|[^\s]/g)){
  const token=match[0],at=match.index;
  if(token==='\\left')left++;
  if(token==='\\right'&&--left<0)return;
  if(pairs.has(token))stack.push(pairs.get(token));
  else if(ends.has(token)){
   if(stack.pop()!==token)return;
  }else if(!stack.length&&!left){
   if(token==='\\over'||token==='\\' || token==='|' || token==='\\vert'||token==='\\Vert')return;
   if(token==='\\qquad'||token==='\\quad')gaps.push({at,len:token.length});
   if(relations.has(token))rels.push({at,weight});
   if(operators.has(token)&&prev&&!operators.has(prev)&&!relations.has(prev)&&!/^[_^,;:]$/.test(prev))
    ops.push({at,weight});
  }
  if(!['{','}','_','^','\\left','\\right'].includes(token))weight++;
  prev=token;
 }
 if(stack.length||left||!rels.length)return;
 // Only replace a spacing command between complete top-level relations.
 if(gaps.length&&gaps.length<=3&&rels.length===gaps.length+1&&
    gaps.every((g,i)=>rels[i].at<g.at&&g.at<rels[i+1].at)){
  const rows=[];let pos=0;
  for(const g of gaps){rows.push(body.slice(pos,g.at).trim());pos=g.at+g.len;}
  rows.push(body.slice(pos).trim());
  return {rows,method:'Put each definition on its own line'};
 }
 if(rels.length!==1||gaps.length)return;
 // A lexical midpoint is a suggestion, not a TeX width measurement.
 const options=ops.filter(o=>o.at>rels[0].at&&o.weight>=3&&weight-o.weight>=3);
 options.sort((a,b)=>Math.abs(weight-2*a.weight)-Math.abs(weight-2*b.weight));
 const op=options[0];
 if(!op)return;
 const a=body.slice(0,op.at).trimEnd(),b=body.slice(op.at).trimStart();
 if(/(?:[_^=+\-]|\\(?:sum|prod|int|frac|sqrt|overline|underbrace))$/.test(a))return;
 // The empty group keeps a leading +, - or product symbol binary.
 return {rows:[a,'{}'+b],method:'Continue at a top-level operator'};
}

export function equationCandidate(x,src,ranges){
 if(x.paragraph||x.count!==1||x.line!==x.end)return;
 const hits=ranges.filter(r=>r.start<=x.line&&r.end>=x.line);
 if(hits.length!==1)return;
 const {tag,start,end}=hits[0];
 if(!['equation','display','displaymath'].includes(tag)||end!==x.line||end-start>40)return;
 const before=src.lines.slice(start-1,end).join('\n');
 if(before.length>6000||before!==src.mask.slice(start-1,end).join('\n'))return;
 const match=before.match(/^(\s*\\begin\{(equation\*?|displaymath)\})([\s\S]*?)(\\end\{\2\}\s*)$/)||
  before.match(/^(\s*\\\[)()([\s\S]*?)(\\\]\s*)$/);
 if(!match)return;
 let [,head,env,body,tail]=match;
 body=body.trim();
 const label=body.match(/\\label\{[A-Za-z0-9:._/-]+\}/);
 if(label){
  if(env!=='equation')return;
  if(label.index===0){head+='\n'+label[0];body=body.slice(label[0].length).trim();}
  else if(label.index+label[0].length===body.length){tail=label[0]+'\n'+tail;body=body.slice(0,label.index).trim();}
  else return;
 }
 if(blocked.test(body)||/\n\s*\n/.test(body)||/\\(?:big|Big)[glr]*\b/.test(body))return;
 const split=breaks(body);
 if(!split)return;
 const {rows,method}=split;
 if(rows.some(s=>!s||/^[\[\]]/.test(s)||/[=^_]$/.test(s)))return;
 const after=[head,'\\begin{gathered}',rows.join(' \\\\\n'),'\\end{gathered}',tail].join('\n');
 return {start,end,before,after,method,rows:rows.length};
}
