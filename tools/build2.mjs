// Rebuild the 58 segmented parts out of the (re)textured rigged model, triangle by triangle,
// so every part shares the model's full-resolution atlas, normals, UVs and skin weights.
// Usage: node build2.mjs <textured-rigged.glb> <seg.glb> <skeleton-clip.glb> <out.glb>
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, dedup, meshopt, textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const [,, RIG, SEG, ANIM, OUT] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder});
const rig = await io.read(RIG), seg = await io.read(SEG), anim = await io.read(ANIM);
const R = rig.getRoot();
const rnames = R.listSkins()[0].listJoints().map(j=>j.getName());
const anames = anim.getRoot().listSkins()[0].listJoints().map(j=>j.getName());
const remap = rnames.map(n=>anames.indexOf(n)); if (remap.some(i=>i<0)) throw new Error('joint mismatch');
const rprims = R.listMeshes().flatMap(m=>m.listPrimitives());
if (rprims.length !== 1) console.warn('rigged prims:', rprims.length);
const rp = rprims[0];
const A = n => rp.getAttribute(n);
const P = A('POSITION'), N = A('NORMAL'), UV = A('TEXCOORD_0'), J = A('JOINTS_0'), W = A('WEIGHTS_0');
const nv = P.getCount(), v = [0,0,0,0];
const pos = new Float32Array(nv*3); for (let i=0;i<nv;i++){P.getElement(i,v);pos.set(v.slice(0,3),i*3);}
// unique-position ids for rigged vertices (merge within 2e-5), grid for nearest lookup
const C=0.004, grid=new Map(), gk=(x,y,z)=>Math.floor(x/C)+','+Math.floor(y/C)+','+Math.floor(z/C);
for(let i=0;i<nv;i++){const k=gk(pos[i*3],pos[i*3+1],pos[i*3+2]);let a=grid.get(k);if(!a)grid.set(k,a=[]);a.push(i);}
const nearest=(x,y,z)=>{const cx=Math.floor(x/C),cy=Math.floor(y/C),cz=Math.floor(z/C);let b=-1,bd=1e9;
  for(let r=1;r<4&&b<0;r++)for(let a=-r;a<=r;a++)for(let e=-r;e<=r;e++)for(let f=-r;f<=r;f++){const L=grid.get((cx+a)+','+(cy+e)+','+(cz+f));if(!L)continue;
    for(const i of L){const d=(pos[i*3]-x)**2+(pos[i*3+1]-y)**2+(pos[i*3+2]-z)**2;if(d<bd){bd=d;b=i;}}}return b;};
const pid=new Int32Array(nv).fill(-1);let np=0;
for(let i=0;i<nv;i++){if(pid[i]>=0)continue;const k=gk(pos[i*3],pos[i*3+1],pos[i*3+2]);pid[i]=np;
  const cx=Math.floor(pos[i*3]/C),cy=Math.floor(pos[i*3+1]/C),cz=Math.floor(pos[i*3+2]/C);
  for(let a=-1;a<=1;a++)for(let e=-1;e<=1;e++)for(let f=-1;f<=1;f++){const L=grid.get((cx+a)+','+(cy+e)+','+(cz+f));if(!L)continue;
    for(const j of L){if(pid[j]<0&&(pos[i*3]-pos[j*3])**2+(pos[i*3+1]-pos[j*3+1])**2+(pos[i*3+2]-pos[j*3+2])**2<4e-10)pid[j]=np;}}np++;}
const ridx = rp.getIndices().getArray();
const triMap = new Map();
for (let t=0;t<ridx.length;t+=3){const k=[pid[ridx[t]],pid[ridx[t+1]],pid[ridx[t+2]]].sort((a,b)=>a-b).join('|'); if(!triMap.has(k)) triMap.set(k,t);}
console.log('rigged verts',nv,'tris',ridx.length/3,'attrs',rp.listSemantics());

// --- face projection setup (reference image front view; model faces +X, 1.0 tall, fits ref rows 48..894)
const REF = 941, S = 846, ZC = 0.0005910167507280983, YC = 0.500590845634757; // from front-view alignment
const CROP = {x0:426, y0:108, w:112, h:120}; // face crop in 941px ref coords
const toRef = (x,y,z) => [470.5 - (z - ZC)*S, 470.5 - (y - YC)*S];

// --- new document: copy rigged doc wholesale (materials/textures/skeleton), then rebuild meshes
const out = rig; const root = out.getRoot(); const buf = root.listBuffers()[0];
const mat = rp.getMaterial();
const scene = root.listScenes()[0];
const skin = R.listSkins()[0];
const CAT={hair:[0,1,3,8,18,19,20,22,24,25,34,35,36,37,38,42,48,49,50,53,54,55],bow:[17],coat:[2,5,6,13,15,56],jacket:[4,9,14,26,33,39,41,44,57],acc:[23,30,32,40,43,45,51,52],body:[31,7,10,16,27,28],boots:[11,12,21,29,46,47]};
const catOf={};for(const [c,l] of Object.entries(CAT))for(const i of l)catOf[i]=c;
// depth map of the face skin (part 31) over (y,z): lets us project only onto surfaces lying on the skin
const HC=0.002, hm=new Map(), hk=(y,z)=>Math.floor(y/HC)+','+Math.floor(z/HC);
{const fn=seg.getRoot().listNodes().find(n=>n.getName().endsWith('_31'));const t=fn.getTranslation();
 for(const p of fn.getMesh().listPrimitives()){const a=p.getAttribute('POSITION');for(let i=0;i<a.getCount();i++){a.getElement(i,v);const x=v[0]+t[0],y=v[1]+t[1],z=v[2]+t[2];const k=hk(y,z);if(!hm.has(k)||hm.get(k)<x)hm.set(k,x);}}}
const faceDepth=(y,z)=>{const cy=Math.floor(y/HC),cz=Math.floor(z/HC);let s=0,n=0;for(let r=0;r<=8&&n<3;r++){for(let a=-r;a<=r;a++)for(let b=-r;b<=r;b++){if(Math.max(Math.abs(a),Math.abs(b))!==r)continue;const h=hm.get((cy+a)+','+(cz+b));if(h!==undefined){s+=h;n++;}}}return n?s/n:-1e9;};
let miss=0, total=0;
// pass 1: map every segment triangle to a rigged triangle
const parts=new Map();
for (const n of seg.getRoot().listNodes()){
  const m=n.getMesh(); if(!m) continue; const id=+n.getName().split('_').pop(); const t=n.getTranslation(); const tris=[];
  for (const p of m.listPrimitives()){
    const SP=p.getAttribute('POSITION'), si=p.getIndices().getArray(), sp=[];
    for(let i=0;i<SP.getCount();i++){SP.getElement(i,v);sp.push(pid[nearest(v[0]+t[0],v[1]+t[1],v[2]+t[2])]);}
    for(let k=0;k<si.length;k+=3){total++;const key=[sp[si[k]],sp[si[k+1]],sp[si[k+2]]].sort((a,b)=>a-b).join('|');const rt=triMap.get(key);
      if(rt===undefined){miss++;continue;} tris.push(rt);}
  }
  parts.set(id,tris);
}
// pass 2: hair triangles lying on the face skin belong to the face (segmentation put eye areas into hair locks)
const onSkin=rt=>{let cx=0,cy=0,cz=0;for(let c=0;c<3;c++){const i=ridx[rt+c];cx+=pos[i*3]/3;cy+=pos[i*3+1]/3;cz+=pos[i*3+2]/3;}
  const [px,py]=toRef(cx,cy,cz);const fu=(px-CROP.x0)/CROP.w,fv=(py-CROP.y0)/CROP.h;
  const du=(fu-0.54)/0.29,dv=(fv-0.53)/0.33; if(du*du+dv*dv>1) return false;
  return cx<=faceDepth(cy,cz)+0.007;};
// hair triangles hanging in front of the eyes carry a baked eye texture; in the drawing the eyes are uncovered
const EYES=[[462,163],[504,163]];
const overEye=rt=>{let cx=0,cy=0,cz=0;for(let c=0;c<3;c++){const i=ridx[rt+c];cx+=pos[i*3]/3;cy+=pos[i*3+1]/3;cz+=pos[i*3+2]/3;}
  const [px,py]=toRef(cx,cy,cz);return EYES.some(([ex,ey])=>((px-ex)/16)**2+((py-ey)/11)**2<1);};
let moved=0,dropped=0;const NOFIX=process.env.FACEFIX!=='1'; // face fixes + projection are opt-in (FACEFIX=1); they looked worse in motion
for(const [id,tris] of parts){ if(NOFIX||catOf[id]!=='hair') continue; const keep=[];
  for(const rt of tris){ if(onSkin(rt)){parts.get(31).push(rt);moved++;} else if(overEye(rt)){dropped++;} else keep.push(rt);} parts.set(id,keep);}
console.log('moved hair->face triangles',moved,'dropped over-eye hair triangles',dropped);
// pass 3: build primitives
for (const [id,tris] of parts){
  const verts=new Map(), idx=[];
  for(const rt of tris)for(let c=0;c<3;c++){const ri=ridx[rt+c];if(!verts.has(ri))verts.set(ri,verts.size);idx.push(verts.get(ri));}
  if(!idx.length) continue;
  const list=[...verts.keys()], M=list.length;
  const po=new Float32Array(M*3),no=new Float32Array(M*3),uo=new Float32Array(M*2),jo=new Uint16Array(M*4),wo=new Float32Array(M*4);
  const u1=new Float32Array(M*2);let inr=0;
  list.forEach((ri,i)=>{P.getElement(ri,v);po.set(v.slice(0,3),i*3);const [x,y,z]=v;N.getElement(ri,v);no.set(v.slice(0,3),i*3);const nx=v[0];
    UV.getElement(ri,v);uo.set(v.slice(0,2),i*2);J.getElement(ri,v);for(let k=0;k<4;k++)jo[i*4+k]=remap[v[k]];
    W.getElement(ri,v);const s=v[0]+v[1]+v[2]+v[3]||1;for(let k=0;k<4;k++)wo[i*4+k]=v[k]/s;
    const [px,py]=toRef(x,y,z);const fu=(px-CROP.x0)/CROP.w,fv=(py-CROP.y0)/CROP.h;const ok=!NOFIX&&nx>0.2&&fu>=0&&fu<=1&&fv>=0&&fv<=1&&(id===31||(catOf[id]!=='hair'&&x<=faceDepth(y,z)+0.0025));
    u1[i*2]=ok?fu:-4;u1[i*2+1]=ok?fv:-4;if(ok)inr++;});
  const acc=(type,arr)=>out.createAccessor().setType(type).setArray(arr).setBuffer(buf);
  const prim=out.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR',M>65535?Uint32Array.from(idx):Uint16Array.from(idx)))
    .setAttribute('POSITION',acc('VEC3',po)).setAttribute('NORMAL',acc('VEC3',no)).setAttribute('TEXCOORD_0',acc('VEC2',uo))
    .setAttribute('JOINTS_0',acc('VEC4',jo)).setAttribute('WEIGHTS_0',acc('VEC4',wo));
  if(inr>0){prim.setAttribute('TEXCOORD_1',acc('VEC2',u1));console.log('face-projected part',id,inr);}
  const mesh=out.createMesh('part_'+id).addPrimitive(prim);
  scene.addChild(out.createNode('part_'+id).setMesh(mesh).setExtras({cat:catOf[id]||'body',pid:id}));
}
console.log('triangles matched',total-miss,'/',total);
// drop the original whole mesh + skeleton nodes (runtime uses dance01.glb's skeleton)
for (const n of root.listNodes()) if (n.getSkin() || (n.getMesh() && !n.getName().startsWith('part_'))) n.dispose();
for (const n of root.listNodes()) if (!n.getMesh()) n.dispose();
skin.dispose();
for (const a of root.listAnimations()) a.dispose();
await out.transform(prune({keepAttributes:true}), dedup(),
  textureCompress({encoder:sharp, targetFormat:'jpeg', slots:/^(baseColorTexture)$/, resize:[4096,4096], quality:90}),
  textureCompress({encoder:sharp, targetFormat:'jpeg', slots:/^(normalTexture|metallicRoughnessTexture)$/, resize:[2048,2048], quality:88}),
  meshopt({encoder:MeshoptEncoder, level:'medium'}));
await io.write(OUT, out);
console.log('textures', root.listTextures().map(t=>t.getMimeType()+' '+t.getSize()?.join('x')+' '+(t.getImage().byteLength/1024|0)+'KB').join(' | '));
