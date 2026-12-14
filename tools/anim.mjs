import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder});
const doc=await io.read(process.argv[2]);const root=doc.getRoot();
console.log('nodes',root.listNodes().length,'meshes',root.listMeshes().length,'skins',root.listSkins().length);
for(const a of root.listAnimations()){const ch=a.listChannels();console.log(a.getName(),ch.length);
 for(const c of ch.slice(0,6)){const s=c.getSampler();const inp=s.getInput();console.log(c.getTargetNode()?.getName(),c.getTargetPath(),inp.getCount(),inp.getMax([])[0]);}}
const h=root.listNodes().find(n=>n.getName()==='mixamorig:Hips');console.log('hips',h?.getTranslation(), root.listNodes().find(n=>n.getName()==='Armature')?.getScale());
