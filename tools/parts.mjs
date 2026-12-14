import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
const doc=await io.read(process.argv[2]);
const root=doc.getRoot();
console.log('meshes',root.listMeshes().length,'nodes',root.listNodes().length,'tex',root.listTextures().length);
for(const t of root.listTextures().slice(0,4)) console.log('tex',t.getName(),t.getMimeType(),t.getSize(),t.getImage().byteLength);
let rows=[];
for(const n of root.listNodes()){const m=n.getMesh(); if(!m)continue; for(const p of m.listPrimitives()){const pos=p.getAttribute('POSITION'); const mn=[1e9,1e9,1e9],mx=[-1e9,-1e9,-1e9]; const v=[0,0,0]; const N=pos.getCount(); for(let i=0;i<N;i++){pos.getElement(i,v); for(let k=0;k<3;k++){mn[k]=Math.min(mn[k],v[k]);mx[k]=Math.max(mx[k],v[k]);}}
 const mat=p.getMaterial(); const bc=mat?.getBaseColorTexture(); rows.push([n.getName(), N, (p.getIndices()?.getCount()||0)/3, mn.map(x=>x.toFixed(2)).join(','), mx.map(x=>x.toFixed(2)).join(','), bc?bc.getSize()?.join('x'):'', JSON.stringify(n.getTranslation()), JSON.stringify(n.getScale())]);}}
rows.forEach(r=>console.log(r.join(' | ')));
