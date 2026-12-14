import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder});
const rig=await io.read('../work/rigged.glb'), seg=await io.read('../work/seg.glb'), anim=await io.read('../work/dance01.glb');
const rskin=rig.getRoot().listSkins()[0], rnames=rskin.listJoints().map(j=>j.getName());
const anames=anim.getRoot().listSkins()[0].listJoints().map(j=>j.getName());
const remap=rnames.map(n=>anames.indexOf(n)); if(remap.some(i=>i<0)) throw 'joint mismatch';
const rp=rig.getRoot().listMeshes()[0].listPrimitives()[0];
const P=rp.getAttribute('POSITION'),J=rp.getAttribute('JOINTS_0'),Wt=rp.getAttribute('WEIGHTS_0'),N=P.getCount();
const pos=new Float32Array(N*3),jo=new Uint16Array(N*4),we=new Float32Array(N*4),v=[0,0,0,0];
for(let i=0;i<N;i++){P.getElement(i,v);pos.set(v.slice(0,3),i*3);J.getElement(i,v);for(let k=0;k<4;k++)jo[i*4+k]=remap[v[k]];Wt.getElement(i,v);let s=v[0]+v[1]+v[2]+v[3]||1;for(let k=0;k<4;k++)we[i*4+k]=v[k]/s;}
const C=0.012,grid=new Map(),key=(x,y,z)=>x+','+y+','+z;
for(let i=0;i<N;i++){const k=key(Math.floor(pos[i*3]/C),Math.floor(pos[i*3+1]/C),Math.floor(pos[i*3+2]/C));let a=grid.get(k);if(!a)grid.set(k,a=[]);a.push(i);}
function nearest(x,y,z){const cx=Math.floor(x/C),cy=Math.floor(y/C),cz=Math.floor(z/C);for(let r=1;r<12;r++){let best=-1,bd=1e9;for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++)for(let c=-r;c<=r;c++){const L=grid.get(key(cx+a,cy+b,cz+c));if(!L)continue;for(const i of L){const dx=pos[i*3]-x,dy=pos[i*3+1]-y,dz=pos[i*3+2]-z,d=dx*dx+dy*dy+dz*dz;if(d<bd){bd=d;best=i;}}}if(best>=0)return best;}return 0;}
const CAT={hair:[0,1,3,8,18,19,20,22,24,25,34,35,36,37,38,42,48,49,50,53,54,55],bow:[17],coat:[2,5,6,13,15,56],jacket:[4,9,14,26,33,39,41,44,57],acc:[23,30,32,40,43,45,51,52],
 body:[31,7,10,16,27,28],boots:[11,12,21,29,46,47]};
const catOf={};for(const [c,l] of Object.entries(CAT))for(const i of l)catOf[i]=c;
const sroot=seg.getRoot();let maxd=0;
for(const n of sroot.listNodes()){const m=n.getMesh();if(!m)continue;const id=+n.getName().split('_').pop();const t=n.getTranslation();
  for(const p of m.listPrimitives()){const A=p.getAttribute('POSITION'),M=A.getCount();const np=new Float32Array(M*3),nj=new Uint16Array(M*4),nw=new Float32Array(M*4);
    for(let i=0;i<M;i++){A.getElement(i,v);const x=v[0]+t[0],y=v[1]+t[1],z=v[2]+t[2];np[i*3]=x;np[i*3+1]=y;np[i*3+2]=z;const r=nearest(x,y,z);
      const dx=pos[r*3]-x,dy=pos[r*3+1]-y,dz=pos[r*3+2]-z;maxd=Math.max(maxd,Math.hypot(dx,dy,dz));for(let k=0;k<4;k++){nj[i*4+k]=jo[r*4+k];nw[i*4+k]=we[r*4+k];}}
    const buf=sroot.listBuffers()[0];
    p.setAttribute('POSITION',seg.createAccessor().setType('VEC3').setArray(np).setBuffer(buf));
    p.setAttribute('JOINTS_0',seg.createAccessor().setType('VEC4').setArray(nj).setBuffer(buf));
    p.setAttribute('WEIGHTS_0',seg.createAccessor().setType('VEC4').setArray(nw).setBuffer(buf));}
  n.setTranslation([0,0,0]);n.setExtras({cat:catOf[id]||'body',pid:id});}
console.log('max nearest dist',maxd.toFixed(4));
await seg.transform(prune(),dedup(),meshopt({encoder:MeshoptEncoder,level:'medium'}));
await io.write('../assets/doll.glb',seg);
