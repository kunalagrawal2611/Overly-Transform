import assert from 'node:assert/strict';
import {makeZip,readZip,encode,makeProjectZip} from '../docs/zip.mjs';

const raw=async entries=>new Uint8Array(await makeZip(new Map(entries)).arrayBuffer());
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const central=b=>view(b).getUint32(b.length-6,true);
const one=await raw([['paper.tex','text']]);
const two=await raw([['a.tex','a'],['b.tex','b']]);
let rejected=0;
async function invalid(data,pattern){
 await assert.rejects(readZip(data),pattern);
 rejected++;
}
async function changed(mutator,pattern,original=one){
 const b=original.slice();
 mutator(b,view(b),central(b));
 await invalid(b,pattern);
}
await invalid(one.slice(0,-1),/directory/);
await invalid(new Uint8Array(13),/invalid/);
await invalid(await raw([]),/no files/);
await changed((b,v,c)=>v.setUint16(c+34,1,true),/Multi-disk/);
await changed((b,v,c)=>v.setUint16(c+8,1,true),/Encrypted/);
await changed((b,v,c)=>v.setUint16(c+10,99,true),/unsupported/);
await changed((b,v,c)=>v.setUint32(c+38,0xa0000000,true),/linked/);
await changed((b,v,c)=>v.setUint32(c+24,81*1024*1024,true),/size limits/);
await changed((b,v,c)=>v.setUint32(c+20,1,true),/sizes disagree/);
await changed((b,v,c)=>b[c+46]=255,/UTF-8/);
await changed((b,v,c)=>b.set(encode('../ab.tex'),c+46),/unsafe/);
await changed(b=>b[30]=88,/Local ZIP path/);
await changed((b,v)=>v.setUint16(6,1,true),/local ZIP header/);
await changed((b,v)=>v.setUint16(8,8,true),/local ZIP header/);
await changed(b=>b[14]^=1,/integrity/);
await changed(b=>b[18]^=1,/integrity/);
await changed(b=>b[39]^=1,/integrity/);
await changed((b,v,c)=>v.setUint32(c+51+42,0,true),/Overlapping/,two);
await changed((b,v,c)=>b.set(encode('A.tex'),c+51+46),/Duplicate/,two);
for(const entries of [[['x','a'],['x/paper.tex','b']],[['X/paper.tex','a'],['x','b']],[['x/',''],['x','b']]]){
 await invalid(await raw(entries),/path conflict/);
}
await invalid(await raw([['é.tex','a'],['e\u0301.tex','b']]),/Duplicate/);
await changed((b,v,c)=>v.setUint32(b.length-6,0xffffffff,true),/ZIP64/);
await changed((b,v,c)=>{v.setUint16(b.length-14,3001,true);v.setUint16(b.length-12,3001,true);},/too many/);
console.log('PASS ZIP32 metadata, path collisions, checksums, size limits and local records.');

function streaming(signed){
 const c=central(one),len=signed?16:12;
 const b=new Uint8Array(one.length+len),v=view(b);
 b.set(one.subarray(0,c));b.set(one.subarray(c),c+len);
 if(signed)v.setUint32(c,0x08074b50,true);
 b.set(one.subarray(14,26),c+len-12);b.fill(0,14,26);
 v.setUint16(6,0x808,true);v.setUint16(c+len+8,0x808,true);
 v.setUint32(b.length-6,c+len,true);
 return b;
}
for(const signed of [false,true]){
 const ok=streaming(signed);
 assert.deepEqual(await readZip(ok),new Map([['paper.tex',encode('text')]]));
 await changed((b,v,c)=>b[c-1]^=1,/descriptor/,ok);
}
const nested=new Map([['folder/α.tex',encode('paper '.repeat(100))],['folder/empty.bib',encode('')]]);
const {archive}=await makeProjectZip(nested,'folder/α.tex');
const packed=new Uint8Array(await archive.arrayBuffer());
assert.deepEqual(await readZip(packed,{preservePaths:true}),nested);
assert.deepEqual([...await readZip(packed)].map(([name])=>name).sort(),['empty.bib','α.tex']);
console.log('PASS signed and unsigned streaming descriptors, Unicode names, nested DEFLATE and empty files.');
console.log('Rejected '+rejected+' malformed or unsupported inputs.');
