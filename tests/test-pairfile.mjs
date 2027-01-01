import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {alignPages,correctPages} from '../docs/alignment.mjs';
import {encodePairs,readPairs,pairFileLimit,pdfFingerprint} from '../docs/pairfile.mjs';

async function test(name,fn){await fn();console.log('PASS '+name);}
const bytes=['private original notes','private adjusted draft'].map(s=>new TextEncoder().encode(s));
const hashes=await Promise.all(bytes.map(pdfFingerprint));
const base=alignPages(['','','',''],['','','','']);
const choices=[[null,2],[2,3],[3,null]];
const raw=encodePairs(base,hashes,choices);
const shape=JSON.parse(raw);
const file=content=>new Blob([content]);
const load=data=>readPairs(file(JSON.stringify(data)),base,hashes);
await test('Identify exact PDF bytes independently of odd filenames and browser metadata',async()=>{
 assert.deepEqual(hashes,bytes.map(b=>createHash('sha256').update(b).digest('hex')));
 assert.notEqual(await pdfFingerprint(bytes[0].subarray(1)),hashes[0]);
 const renamed=new File([raw],'not-the-original-name.json',{lastModified:100});
 assert.deepEqual(await readPairs(renamed,base,hashes),choices);
});
await test('Only manual decisions, format, page totals and PDF fingerprints are serialized',()=>{
 assert.deepEqual(shape,{format:'overleaf-transform/page-corrections',version:1,
  original:{pages:4,sha256:hashes[0]},adjusted:{pages:4,sha256:hashes[1]},corrections:choices});
 assert.equal(raw,encodePairs(base,hashes,choices.toReversed()));
 assert.throws(()=>encodePairs(base,hashes,[]),/before saving/);
});
await test('Restore prior edits against the current automatic plan without mutating it',async()=>{
 const copy=structuredClone(base);
 const restored=await load(shape);
 assert.deepEqual(correctPages(base,restored),correctPages(base,choices));
 assert.deepEqual(base,copy);
 assert.equal(encodePairs(base,hashes,restored),raw);
});
await test('Reject reversed, replaced, altered and miscounted PDFs',async()=>{
 await assert.rejects(readPairs(file(raw),base,hashes.toReversed()),/reversed/);
 for(const side of ['original','adjusted']){
  for(const patch of [{pages:3},{sha256:'e'.repeat(64)}]){
   await assert.rejects(load({...shape,[side]:{...shape[side],...patch}}),/different PDF pair/);
  }
 }
});
await test('Unavailable fingerprints never fall back to matching page counts',async()=>{
 for(const invalid of [[],[null,null],[hashes[0],'bad'],[hashes[0],undefined]]){
  assert.throws(()=>encodePairs(base,invalid,choices),/unavailable/);
  await assert.rejects(readPairs(file(raw),base,invalid),/unavailable/);
 }
});
await test('Reject corrupt, foreign and unsupported files without echoing their contents',async()=>{
 for(const data of ['private-input',new Uint8Array([0xff]),'null','[]','{}','{"secret":"private-input"}']){
  await assert.rejects(readPairs(file(data),base,hashes),e=>/valid page/.test(e.message)&&!e.message.includes('private-input'));
 }
 for(const patch of [{version:2},{format:'something else'},{extra:{}},{corrections:null},{corrections:[]},
  {original:{...shape.original,name:'private-input'}},{adjusted:{...shape.adjusted,sha256:[]}}]){
  await assert.rejects(load({...shape,...patch}),/Unsupported|valid page/);
 }
});
await test('Reject duplicate pages, crossing pairs and invalid imported coordinates',async()=>{
 for(const bad of [[[1,1],[1,2]],[[null,1],[2,1]],[[2,1],[1,3]],[[null,null]],[[1,5]],[[1.1,1]],
  [['1',1]],[[true,1]],[[0,1]],[[2,1,3]],[{pages:[1,1]}],Array(9).fill([1,1])]){
  await assert.rejects(load({...shape,corrections:bad}));
 }
});
await test('Enforce the byte limit before reading and accept a file at the boundary',async()=>{
 assert.deepEqual(await readPairs(file(raw.padEnd(pairFileLimit)),base,hashes),choices);
 for(const size of [0,pairFileLimit+1]){
  await assert.rejects(readPairs({size,arrayBuffer(){assert.fail('unexpected read');}},base,hashes),/32 KiB/);
 }
});
await test('Save and restore 1,000 solo pages below the file size limit',async()=>{
 const empty=Array(500).fill('');
 const big=alignPages(empty,empty);
 const edits=big.flatMap(({pages:[x,y]})=>[[x,null],[null,y]]);
 const json=file(encodePairs(big,hashes,edits));
 assert.ok(json.size<pairFileLimit);
 const restored=await readPairs(json,big,hashes);
 assert.equal(restored.length,1000);
 assert.deepEqual(correctPages(big,restored),correctPages(big,edits));
});
