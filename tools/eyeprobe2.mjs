import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
const d=await io.read(process.argv[2]);const v=[0,0,0];
const S=846,ZC=0.0005910167507280983,YC=0.500590845634757;
for(const [name,cx] of [['screenL',462],['screenR',504]]){const out={};
for(const n of d.getRoot().listNodes()){const m=n.getMesh();if(!m)continue;const id=n.getName();const M=n.getMatrix();
 for(const p of m.listPrimitives()){const a=p.getAttribute('POSITION'),nn=p.getAttribute('NORMAL'),u1=p.getAttribute('TEXCOORD_1');for(let i=0;i<a.getCount();i++){a.getElement(i,v);
  const x=M[0]*v[0]+M[4]*v[1]+M[8]*v[2]+M[12],y=M[1]*v[0]+M[5]*v[1]+M[9]*v[2]+M[13],z=M[2]*v[0]+M[6]*v[1]+M[10]*v[2]+M[14];
  const px=470.5-(z-ZC)*S,py=470.5-(y-YC)*S;if(Math.abs(px-cx)<12&&Math.abs(py-163)<9){nn.getElement(i,v);const nx=v[0];let ok='-';if(u1){u1.getElement(i,v);ok=v[0]>-1?'Y':'n';}(out[id]=out[id]||[]).push(ok+(nx>0.2?'':'b'));}}}}
console.log(name,Object.entries(out).map(([k,a])=>k+': '+a.length+' '+[...new Set(a)].map(s=>s+':'+a.filter(x=>x===s).length).join(',')).join(' | '));}
