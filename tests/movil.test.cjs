const assert=require('node:assert/strict');
const {pack,unpack}=require('../movil.js');
(async()=>{
 const m={id:'a',group:'a',name:'Moños',filename:'moño.3mf',printer:'Flashforge',product:'Navidad'};
 const photo={name:'árbol.jpg',product:'Navidad',fileId:'a',blob:new Blob([Uint8Array.of(255,216,0,10,255,217)],{type:'image/jpeg'})};
 const data=await pack([m],[photo,photo]);const copy=await unpack(data);
 assert.deepEqual(copy.models,[m]);assert.equal(copy.photos.length,2);
 for(const p of copy.photos){assert.equal(p.fileId,m.group);assert.equal(p.name,photo.name);assert.deepEqual(await p.blob.arrayBuffer(),await photo.blob.arrayBuffer());}
 await assert.rejects(unpack(data.slice(0,-1)));await assert.rejects(unpack(new Blob(['invalid'])));
 assert.equal((await unpack(await pack([], [photo]))).photos.length,1);
 assert.equal((await unpack(await pack([m], []))).models.length,1);
 console.log('OK mobile');
})().catch(e=>{console.error(e);process.exitCode=1});