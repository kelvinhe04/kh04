// Empaqueta las líneas de la portada: node tools/empacar-malla.mjs lineas.json salida.glb
// El JSON trae dos piezas, malla (triángulos) y bordes (líneas), cada una con posiciones p, normales n e índices i.
import { readFile } from 'node:fs/promises';
import { Document, NodeIO, Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';

const [entrada, salida] = process.argv.slice(2);
await MeshoptEncoder.ready;
const datos = JSON.parse(await readFile(entrada, 'utf8')), doc = new Document(), b = doc.createBuffer(), escena = doc.createScene();
for (const [nombre, { p, n, i }] of Object.entries(datos)) {
  const dato = (tipo, v) => doc.createAccessor().setType(tipo).setArray(v).setBuffer(b);
  const pieza = doc.createPrimitive().setMode(nombre === 'malla' ? Primitive.Mode.TRIANGLES : Primitive.Mode.LINES)
    .setAttribute('POSITION', dato('VEC3', new Float32Array(p))).setAttribute('NORMAL', dato('VEC3', new Float32Array(n))).setIndices(dato('SCALAR', new Uint16Array(i)));
  escena.addChild(doc.createNode(nombre).setMesh(doc.createMesh(nombre).addPrimitive(pieza)));
}
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 14, quantizeNormal: 8 }));
doc.getRoot().getAsset().copyright = 'Casco base: VTX (CC BY-NC-SA 4.0). Pintura KH04: Kelvin He.';
await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder }).write(salida, doc);
