import assert from 'node:assert/strict';
import {emptyOptions,addOption,rankOptions,removeOption,optionsMarkdown} from '../docs/alternatives.mjs';
function test(title,fn){fn();console.log('PASS '+title);}
const original={pages:6,overflow:4,spacing:1,other:1};
function copy(id,changes={},overrides={}){
 return {identity:{baseline:'same-source',exportId:'local-only-'+id,kinds:['Table','Figure']},
  result:{idMatched:true,checksumVerified:true,before:original,
   after:{...original,overflow:1,...changes},spanning:0,worsened:0,
   counts:{new:0,manualBefore:0,manualAfter:0,...overrides},
   rows:[{label:'secret.tex'}]}};
}
const a=copy('A'),b=copy('B',{pages:7});
b.result.spanning=1;
const one=addOption(emptyOptions(),a,{limit:6}),both=addOption(one,b);
const pair=(x,y,limit='6')=>addOption(addOption(emptyOptions(),x,{limit}),y);
test('Wait for a second build and a venue limit before recommending',()=>{
 assert.equal(rankOptions(one).winner,null);
 const r=rankOptions({...both,limit:''});
 assert.equal(r.winner,null);
 assert.equal(r.rows[1].rank,1);
});
test('Prefer the fitted layout in either insertion order',()=>{
 for(const board of [both,pair(b,a)]){
  const r=rankOptions(board);
  assert.equal(r.rows.find(x=>x.name===r.winner).id,a.identity.exportId);
  assert.match(r.rows.find(x=>x.rank===3).description,/spanning table/);
 }
});
test('Require the same baseline, checked export and unique copy',()=>{
 assert.throws(()=>addOption(one,a),/already/);
 assert.throws(()=>addOption(one,{...b,identity:{...b.identity,baseline:'elsewhere'}}),/Different original/);
 for(const key of ['idMatched','checksumVerified']){
  assert.throws(()=>addOption(one,{...b,result:{...b.result,[key]:false}}),/checksum/);
 }
});
test('Reject inconsistent venue rules, invalid counts and counts above the PDF total',()=>{
 const x=addOption(emptyOptions(),a,{original:5,limit:6});
 for(const args of [{original:6},{limit:7},{adjusted:8},{limit:'1.5'},{original:'0'}])
  assert.throws(()=>addOption(x,b,args));
 for(const limit of ['0','-1','9999999','6.3','abc'])
  assert.equal(rankOptions({...both,limit}).status,'review');
});
test('Use one counting basis across all PDFs and break count ties with total pages',()=>{
 const x=pair(a,b,5);
 assert.equal(rankOptions(x).status,'over');
 x.rows[0].manual='5';
 assert.equal(rankOptions(x).status,'pending');
 x.rows[1].manual='5';
 x.rows[2].manual='5';
 assert.equal(rankOptions(x).winner,'Layout A');
 x.rows[2].manual='4';
 assert.equal(rankOptions(x).winner,'Layout B');
 x.rows[2].manual='8';
 assert.equal(rankOptions(x).winner,null);
});
test('Keep the original when both adjustments make things worse',()=>{
 const worse=copy('worse');
 worse.result.worsened=1;
 const x=pair(copy('new',{overflow:0},{new:1}),worse);
 assert.equal(rankOptions(x).winner,'Original');
});
test('Withhold a recommendation if every fitting layout adds warnings or worsens an overflow',()=>{
 const y=copy('y',{pages:5});
 y.result.worsened=1;
 const r=rankOptions(pair(copy('x',{pages:5},{new:1}),y,5));
 assert.equal(r.winner,null);
 assert.equal(r.status,'review');
});
test('Pause ranking if either log has unmatched warnings',()=>{
 for(const k of ['manualBefore','manualAfter']){
  const r=rankOptions(pair(copy('x',{},{[k]:1}),b));
  assert.equal(r.status,'review');
  assert.ok(r.rows.every(row=>!row.rank));
 }
});
test('Resolve warning counts before page count and preserve ties',()=>{
 for(const key of ['overflow','other','spacing']){
  const x=pair(a,copy('y',{[key]:2,pages:5}));
  assert.equal(rankOptions(x).winner,'Layout A');
 }
 const r=rankOptions(pair(a,copy('tie')));
 assert.equal(r.status,'tie');
 assert.deepEqual(r.rows.map(x=>x.rank),[3,1,1]);
 assert.equal(r.winner,null);
});
test('Limit to three alternatives, preserve labels and reset stale decisions',()=>{
 const x=addOption({...both,choice:'Original'},copy('C'));
 assert.equal(x.choice,null);
 assert.throws(()=>addOption(x,copy('D')),/three/);
 const y=removeOption({...x,choice:'Layout A'},'Layout A');
 assert.equal(y.choice,null);
 assert.deepEqual(y.rows.map(x=>x.name),['Original','Layout B','Layout C']);
 assert.deepEqual(removeOption(one,'Layout A'),emptyOptions());
 assert.equal(removeOption(one,'Original'),one);
});
test('Keep author choice independent and omit raw data, paths and IDs from reports',()=>{
 const text=optionsMarkdown({...both,choice:'Original'});
 assert.match(text,/Layout A is recommended/);
 assert.match(text,/Author choice · Original/);
 assert.doesNotMatch(text,/secret|local-only|same-source/);
 assert.doesNotMatch(JSON.stringify(both),/secret/);
 assert.doesNotMatch(optionsMarkdown({...both,limit:'private-name'}),/private-name/);
});
function reviewed(id,pages=6,evidence={spacing:1,packages:0}){
 const x=copy(id,{pages},{manualBefore:1,manualAfter:1});
 x.identity.evidence=evidence;
 return x;
}
test('Provisional choices carry review counts, uncertainty and next steps in Markdown',()=>{
 const x=pair(reviewed('A'),reviewed('B',7,{spacing:0,packages:1}));
 const r=rankOptions(x);
 assert.equal(r.winner,'Layout A');
 assert.ok(r.provisional);
 const md=optionsMarkdown(x);
 for(const token of ['Provisional recommendation','2 · spacing','2 · package','inferred source lines','page breaks','Author choice · None'])assert.ok(md.includes(token));
 assert.doesNotMatch(md,/no new or worsened warnings/);
});
test('An unresolved over-limit layout stays visible and is reconsidered on recount',()=>{
 const x=pair(a,reviewed('B',7,null));
 const r=rankOptions(x);
 assert.equal(r.winner,'Layout A');
 assert.ok(r.rows[2].excluded);
 assert.equal(r.rows[2].rank,undefined);
 assert.match(optionsMarkdown(x),/left unranked/);
 for(const limit of ['7','']){
  const q=rankOptions({...x,limit});
  assert.equal(q.status,'review');
  assert.equal(q.winner,null);
 }
 for(const row of x.rows)row.manual='6';
 assert.equal(rankOptions(x).status,'review');
});
test('Missing or inconsistent evidence cannot qualify a layout for a recommendation',()=>{
 for(const e of [null,{spacing:0,packages:0},{spacing:-1,packages:2},{spacing:1.5,packages:0},{spacing:1,packages:1}]){
  const x=pair(reviewed('A',6,e),b);
  assert.equal(rankOptions(x).status,'review');
 }
});
test('Uncertain warnings never override ties, a new warning or an exceeded cap',()=>{
 const x=reviewed('X'),y=reviewed('Y');
 assert.equal(rankOptions(pair(x,y)).status,'tie');
 assert.equal(rankOptions(pair(x,y,5)).winner,null);
 x.result.counts.new=1;
 y.result.worsened=1;
 assert.equal(rankOptions(pair(x,y)).winner,'Original');
 const z=pair(reviewed('Z',7,null),reviewed('Q',8,null),5);
 assert.match(rankOptions(z).message,/1 page over/);
 assert.equal(rankOptions(z).winner,null);
});
