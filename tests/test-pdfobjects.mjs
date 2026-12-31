import {readFileSync} from "node:fs";
import assert from 'node:assert/strict';
import {pageObjects,inspectInk,compareObjects,objectCollector,pdfReport} from '../docs/pdfobjects.mjs';
function test(name,fn){fn();console.log('PASS '+name);}
const view={width:600,height:800,convertToViewportRectangle:([x,y,r,b])=>[x,800-y,r,800-b]};
const item=(str,x=50,y=700)=>({str,transform:[10,0,0,10,x,y],width:120,height:10});
const page=(...items)=>pageObjects(items,view,1);
const original=page(item('Fig. 1. Confidential example'),item('TABLE IV',50,600),item('a = b + c',210,300),item('(1)',470,300));
const states=r=>r.rows.map(m=>m.state);
test('Identify captions, Roman numerals and separate equation tags',()=>{
 assert.deepEqual(original.map(m=>[m.kind,m.id]),[['Figure','1'],['Table','IV'],['Equation','1']]);
 assert.equal(page(item('Figure'),item('2a. North station',173))[0].id,'2A');
 assert.equal(page(item('Equation (3.2)'))[0].id,'3.2');
});
test('Exclude prose, list numbers and unsupported equation guesses',()=>{
 assert.deepEqual(page(item('Figure 1 shows the comparison.'),item('see Table 2',50,660),item('(3)',50,500),item('x = (4)',50,400)),[]);
});
test('Identify losses and additions separately across types',()=>{
 const r=compareObjects(original,page(item('Table 1. Other results')));
 assert.equal(r.flags,3);
 assert.deepEqual(states(r),[...Array(3).fill('Possibly missing'),'Adjusted only']);
});
test('Match distinctive captions before reused numbers',()=>{
 const a=page(item('Fig. 1. Alpha records'),item('Fig. 2. Beta records',50,500));
 const b=page(item('Fig. 2. Alpha records'),item('Fig. 1. Beta records',50,500));
 assert.deepEqual(states(compareObjects(a,b)),['Renumbered','Renumbered']);
 assert.deepEqual(states(compareObjects(a,[{...a[1],page:3},a[0]])),['Page changed','Label matched']);
});
test('Duplicate identifiers remain ambiguous and changed captions need review',()=>{
 const [m]=original;
 assert.deepEqual(states(compareObjects([m,{...m,page:2}],[m])),['Ambiguous','Ambiguous','Adjusted only']);
 assert.deepEqual(states(compareObjects([m],[{...m,key:'newcaption'}])),['Text changed']);
});
test('Partial extraction and text-free pages cannot establish missing labels',()=>{
 const c=objectCollector(); c.read([item('Table I')],view,1,0); c.read([],view,1,1);
 const r=c.finish(false);assert.equal(r.partial,true);assert.deepEqual(states(r),['Unverified']);
 assert.equal('key' in r.rows[0].a,false);
});
test('Cap dense pages and preserve already collected labels',()=>{
 const c=objectCollector();c.read([item('Table I')],view,1,0);
 c.read(Array(151).fill(item('Table 1')),view,1,1);
 assert.deepEqual(states(c.finish(false)),['Unverified']);
});
test('Use nearby ink loss only for stationary labels',()=>{
 const m={...original[0]},n={...m},data=new Uint8Array(200*300*4).fill(255);
 inspectInk([n],data,200,300); data.fill(0,200*4*13,200*4*23);inspectInk([m],data,200,300);
 assert.deepEqual(states(compareObjects([m],[n])),['Nearby area nearly blank']);
 assert.deepEqual(states(compareObjects([m],[{...n,page:2}])),['Page changed']);
});
test('Keep excerpts and formula signatures out of the exported report',()=>{
 const md=pdfReport([{kind:'same'},{kind:'right'}],[],[{sample:'secret',pair:[{page:1},{page:2}]}],compareObjects(original,[]),false);
 assert.match(md,/3 labels need inspection/);assert.match(md,/Table IV · p. 1/);
 assert.doesNotMatch(md,/secret|confidential|a=b/i);
});
test('Explain incomplete coverage and empty inventories in exports',()=>{
 for(const partial of [true,false]){
  const md=pdfReport([{kind:'failed'}],[],[],compareObjects([],[],partial),false);
  assert.match(md,partial?/Incomplete coverage/:/No supported labels/);
 }
});
test('Separate common prose references from punctuated caption titles',()=>{
 const refs=['Table II details the subset.','Fig. 2 indicates an increase.','Figure 4 displays sample masks.','Eq. (1) defines a score.','Equation (6) yields a bound.','Table 4 records the totals.'];
 for(const ref of refs)assert.equal(page(item(ref)).length,0);
 assert.equal(page(item('Figure 3. In the valley'))[0].id,'3');
 assert.equal(page(item('Table IV: Records by county'))[0].id,'IV');
});
test('Recognize hyphenated caption reflow and still detect a changed second line',()=>{
 const a=page(item('Fig. 2. Daily observa-'),item('tions of the lake.',50,688));
 const b=page(item('Fig. 2. Daily observations of'),item('the lake.',50,688));
 const c=page(item('Fig. 2. Daily observa-'),item('tions of the ocean.',50,688));
 assert.deepEqual(states(compareObjects(a,b)),['Label matched']);
 assert.deepEqual(states(compareObjects(a,c)),['Text changed']);
});
test('Match a centered multiline table heading when its number changes',()=>{
 const a=page(item('TABLE I',110),item('TIDES AT FOUR',60,689),item('COASTAL SITES',75,678));
 const b=page(item('TABLE V. Tides at four coastal sites'));
 assert.deepEqual(states(compareObjects(a,b)),['Renumbered']);
});
test('Isolate a formula from the sentence on the preceding line',()=>{
 const a=page(item('A sentence before the expression.',50,718),item('n = a + b',100),item('(2)',420));
 const b=page(item('n = a + b',100),item('(2)',420));
 assert.deepEqual(states(compareObjects(a,b)),['Label matched']);
 assert.equal(page(item('The cutoff is p = 1.',50,719),item('(7)',405)).length,0);
});
const twoColumns=[750,737,724].flatMap(y=>[item('Measurements taken in the west',40,y),item('Measurements taken in the east',326,y)]);
test('Avoid importing formulas or partial labels across a column break',()=>{
 assert.equal(page(...twoColumns,item('x = 50',140),item('(5)',460)).length,0);
 assert.equal(page(...twoColumns,item('Figure',50),item('7. Test',324)).length,0);
 const a=page(...twoColumns,item('x = 50',140),item('w = 6',325),item('(4)',460));
 assert.equal(a.length,1);assert.equal(a[0].key,'w=6');
});
test('Exclude the neighboring column from pixel evidence',()=>{
 const [m]=page(...twoColumns,item('Table 1. Autumn totals',324,620));
 assert.equal(m.column,1);
 const data=new Uint8Array(600*800*4).fill(255);
 for(let y=110;y<154;y++)data.fill(0,(y*600+250)*4,(y*600+298)*4);
 inspectInk([m],data,600,800);assert.deepEqual(m.ink,[0,0]);
 for(let y=201;y<230;y++)data.fill(0,(y*600+350)*4,(y*600+430)*4);
 inspectInk([m],data,600,800);assert.ok(m.ink[1]>100);
});
test('Keep ambiguous repeated labels visible after reflow',()=>{
 const a=page(item('Fig. 1. Field notes',40,680),item('Fig. 1. Field notes',332,610));
 assert.deepEqual(states(compareObjects(a,a)),['Ambiguous','Ambiguous','Adjusted only','Adjusted only']);
});
test('Recover a lowered equation tag following a brace without using an incomplete key',()=>{
 const marks=page(item('x',50,723),item('=',61,723),item('|',80,719),item('{z',180,719),item('}',325,719),item('sensor range',170,710),item('(1)',288,700));
 assert.equal(marks.length,1);assert.equal(marks[0].key,'');
});
test('Find a tag centered beside multiple equation lines and ignore a prose reference',()=>{
 const marks=page(item('r',90,700),item('=',110,700),item('s',130,700),item('+',150,700),item('t',170,700),item('u',100,665),item('(1)',275,700),item('Equation (1) already fits the column.',90,640));
 assert.equal(marks.length,1);assert.equal(marks[0].id,'1');
});
test('IEEE report retains the rendering note, move and labels at the reference pixel count',()=>{
 const results=[{kind:'changed',changed:20868,pixels:918*1188},{kind:'right'}];
 const labels=['Table','Equation','Figure'].map((kind,i)=>({kind,id:i?'1':'I',page:1}));
 const adjusted=labels.map((m,i)=>({...m,page:i?1:2}));
 const md=pdfReport(results,Array.from({length:6},()=>({page:1})),[{pair:[{page:1},{page:2}]}],
                    compareObjects(labels,adjusted),false);
 assert.equal(md,readFileSync(new URL('./ieee/reference.md',import.meta.url),'utf8'));
});
