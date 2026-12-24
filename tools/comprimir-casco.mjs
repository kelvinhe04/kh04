// Comprime el GLB del casco: node tools/comprimir-casco.mjs entrada.glb salida.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, simplifyPrimitive, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const [entrada, salida] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(entrada);
// La pintura se queda intacta; solo se aligeran piezas pequeñas o poco visibles.
const ratio = { metal: 0.3, goma: 0.35, humo: 0.4, interior: 0.5, visera: 0.7 };
await doc.transform(dedup(), weld());
for (const m of doc.getRoot().listMeshes()) {
  const r = ratio[m.getName()];
  for (const p of m.listPrimitives()) {
    if (r) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: r, error: 0.0006 });
    console.log(m.getName(), p.getIndices().getCount() / 3);
  }
}
await doc.transform(prune({ keepAttributes: false }), meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 16, quantizeNormal: 10 }));
doc.getRoot().getAsset().copyright = 'Casco base: VTX (CC BY-NC-SA 4.0). Pintura KH04: Kelvin He.';
await io.write(salida, doc);
