import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {readMap,locateLines,warningList,linkedOffset,pageFor,checkPair} from '../docs/pdfmap.mjs';
const test=(title,fn)=>{fn();console.log('PASS '+title);};
const index={main:'main.tex',files:['main.tex','parts/body.tex']};
const file='Input:2:/work/./parts/body.tex';
const head=['SyncTeX Version:1','Input:1:/work/./main.tex',file,'Output:pdf','Magnification:1000','Unit:1','X Offset:0','Y Offset:0','Content:'];
const line='(2,7:657818,3289088:6578176,657818,0';
const map=[...head,'{1',line,'}1','Postamble:','Count:7'].join('\n');
const issues=warningList([{category:'spacing',status:'remaining',before:'File 2 · lines 6–8',after:'File 2 · line 9',label:'Horizontal spacing'},
 {category:'overflow',before:'Unlocated',after:'',status:'manualBefore',label:'Vertical overflow'},
 {category:'other',label:'Private details'}]);
const boxes=(s,side=0,n=1)=>locateLines(s,index,issues,side,n);
test('Keep extra PDF pages separate and validate totals on each side',()=>{
 assert.equal(pageFor(2,1),null);assert.equal(pageFor(2,2),2);
 assert.equal(pageFor(0,1),null);assert.equal(pageFor(1.5,2),null);
 assert(!checkPair([1,1],[1,2]));assert(!checkPair([0,1]));assert(checkPair([1,2],[1,2]));
});
test('Scroll proportionally and clamp overscroll and zero ranges',()=>{
 assert.equal(linkedOffset(50,100,400),200);
 assert.equal(linkedOffset(-1,200,10),0);assert.equal(linkedOffset(300,200,10),10);
 assert.equal(linkedOffset(4,0,200),0);
});
test('Match file and side-specific source line, turn TeX scaled points into PDF points',()=>{
 const [a,b]=boxes(map);
 assert.equal(a.pg,1);assert.deepEqual([a.x,a.y,a.w,a.h].map(Math.round),[10,40,100,10]);
 assert.equal(b,null);assert.equal(issues.length,2);assert(!JSON.stringify(issues).includes('Private'));
 assert.equal(boxes(map,1)[0],null);assert(boxes(map.replace('(2,7:','(2,9:'),1)[0]);
});
test('Unlocated notices, ambiguous input tags and multi-page ranges stay unmarked',()=>{
 assert.equal(boxes(map.replace(file,file+'\nInput:3:/work/parts/body.tex'))[0],null);
 assert.equal(boxes(map.replace('Postamble:','{2\n'+line+'\n}2\nPostamble:'),0,2)[0],null);
 assert.equal(boxes(map.replace('parts/body.tex','other/body.tex'))[0],null);
 assert.equal(boxes(map.replace('parts/body.tex','../parts/body.tex'))[0],null);
});
test('Reject incompatible SyncTeX units, missing metadata and page mismatch',()=>{
 for(const invalid of ['x',map.replace('main.tex','main2.tex'),map.replace('Unit:1','Unit:2'),map.replace('Postamble:',''),map.replace('}1','')])
  assert.throws(()=>boxes(invalid));
 assert.throws(()=>boxes(map,0,2));
});
assert.equal(await readMap(new Blob([map])),map);
assert.equal(await readMap(new Blob([gzipSync(map)])),map);
await assert.rejects(readMap(new Blob([new Uint8Array(8388609)])));
await assert.rejects(readMap(new Blob([gzipSync(Buffer.alloc(16777217))])));
console.log('PASS read raw and gzipped maps with compressed and expanded size bounds');
