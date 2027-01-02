import assert from 'node:assert/strict';
import {pairReview} from '../docs/pairing.mjs';
import {alignPages,correctPages} from '../docs/alignment.mjs';

function test(name,run){run();console.log('PASS '+name);}
const phrase=n=>Array.from({length:12},(_,k)=>'sample'+n+'word'+k).join(' ');
const [a,b,c,d,x]=[1,2,3,4,5].map(phrase);
const pages=[a,b,c,d];
const repeated=alignPages(pages,[a,b,b,d]);
const state=(rows,i)=>pairReview(rows,rows[i].pages);
test('forward and backward steps visit only uncertain pairs in reading order',()=>{
 assert.deepEqual(state(repeated,0),{index:0,position:0,total:2,before:-1,after:1});
 assert.deepEqual(state(repeated,1),{index:1,position:1,total:2,before:-1,after:2});
 assert.deepEqual(state(repeated,2),{index:2,position:2,total:2,before:1,after:-1});
 assert.deepEqual(state(repeated,3),{index:3,position:0,total:2,before:2,after:-1});
});
test('single gaps can be reached from either side and do not loop',()=>{
 for(const adjusted of [[a,x,b,c,d],[a,c,d],[a,'',b,c,d]]){
  const rows=alignPages(pages,adjusted);
  assert.equal(state(rows,0).after,1);
  assert.deepEqual(state(rows,1),{index:1,before:-1,after:-1,position:1,total:1});
  assert.equal(state(rows,2).before,1);
 }
});
test('paired text between automatic gaps is skipped even when the lengths match',()=>{
 const mixed=alignPages(pages,[a,x,b,d]);
 assert.equal(state(mixed,1).after,3);
 assert.equal(state(mixed,3).before,1);
 assert.deepEqual(pairReview(mixed,[null,2]),state(mixed,1));
 assert.deepEqual(pairReview(mixed,[3,null]),state(mixed,3));
});
test('manual matches, explicit solo decisions and reset rebuild the target list',()=>{
 const anchored=correctPages(repeated,[[2,3]]);
 assert.deepEqual(state(anchored,2),{index:2,position:0,total:2,before:1,after:3});
 const single=correctPages(repeated,[[2,3],[null,2]]);
 assert.equal(state(single,1).total,1);
 assert.equal(state(single,1).after,3);
 const complete=correctPages(repeated,[[2,3],[null,2],[3,null]]);
 for(const [i] of complete.entries())assert.deepEqual(state(complete,i),{index:i,position:0,total:0,before:-1,after:-1});
 assert.equal(state(correctPages(repeated,[]),0).total,2);
});
test('removing a correction follows the original page or the available adjusted page',()=>{
 assert.equal(pairReview(repeated,[2,3]).index,1);
 assert.equal(pairReview(repeated,[3,null]).index,2);
 assert.equal(pairReview(repeated,[null,2]).index,1);
 const insert=alignPages([a],[b,c,a,d]);
 assert.equal(pairReview(insert,[null,4]).index,3);
});
test('all text matches yield no stops while confirming one by-order pair removes one stop',()=>{
 const same=alignPages(pages,pages);
 assert.equal(state(same,0).total,0);
 assert.equal(state(correctPages(repeated,[[2,2]]),1).total,1);
});
test('reviewing 500 pages does not mutate the rows or infer a manual decision',()=>{
 const doc=Array(500).fill('');
 const rows=alignPages(doc,doc);
 const original=JSON.stringify(rows);
 for(let i=0;i<rows.length;i++){
  const r=state(rows,i);
  assert.equal(r.position,i+1);assert.equal(r.total,500);
  assert.equal(r.before,i-1);assert.equal(r.after,i===499?-1:i+1);
 }
 assert.equal(JSON.stringify(rows),original);
});
test('all 4096 six-row basis combinations agree with an independent ordered list',()=>{
 const types=['order','gap','text','manual'];
 for(let mask=0;mask<4096;mask++){
  let a=0,b=0;
  const stops=[];
  const rows=Array.from({length:6},(_,i)=>{
   const basis=types[(mask>>(i*2))&3];
   if(basis==='gap'||basis==='order')stops.push(i);
   const pages=basis==='gap'?(i%2?[++a,null]:[null,++b]):[++a,++b];
   return {basis,pages};
  });
  for(let i=0;i<6;i++)assert.deepEqual(state(rows,i),{
   index:i,position:stops.indexOf(i)+1,total:stops.length,
   before:stops.filter(k=>k<i).at(-1)??-1,after:stops.find(k=>k>i)??-1
  });
 }
});
