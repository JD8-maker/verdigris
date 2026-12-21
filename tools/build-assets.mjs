// Developer tool: shrinks the CC0 Poly Haven sources to headset size. Usage: node tools/build-assets.mjs <raw dir>
// Writes assets/world/props.glb (every model as a named node, one 512px texture each) and assets/world/tex/*.jpg.
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, simplify, dedup, prune, quantize, flatten, joinPrimitives, transformMesh, mergeDocuments } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp'; import fs from 'node:fs'; import path from 'node:path';
const raw = process.argv[2], out = 'assets/world'; fs.mkdirSync(out + '/tex', { recursive: true }); await MeshoptSimplifier.ready;
const TRI = { cardboard_box_01: 240, hanging_picture_frame_01: 120, standing_picture_frame_01: 200, wall_clock: 260, plastic_bottle_gallon: 280, can_rusted: 150, russian_food_cans_01: 300, SchoolDesk_01: 420, SchoolChair_01: 460, throw_pillows_01: 420, metal_toolbox: 1500, covered_car: 3200, sofa_02: 900, Sofa_01: 1000, service_pistol: 2600, bolt_action_rifle_7_62: 2600, shrub_04: 1400, fern_02: 700, trashbag: 500, hatchet: 900, crowbar_01: 700, baseball_bat: 400, wheelchair_01: 1800, street_lamp_02: 900, steel_frame_shelves_01: 900, wooden_bookshelf_worn: 1000, book_encyclopedia_set_01: 700 };
const BIG = new Set(['covered_car', 'service_pistol', 'bolt_action_rifle_7_62', 'sofa_02']);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS), all = new Document(), names = fs.readdirSync(raw + '/m'); const rows = [];
for (const id of names) {
  const doc = await io.read(path.join(raw, 'm', id, id + '.gltf')); const root = doc.getRoot(); let before = 0;
  for (const m of root.listMaterials()) { m.setNormalTexture(null); m.setMetallicRoughnessTexture(null); m.setOcclusionTexture(null); m.setEmissiveTexture(null); }
  for (const m of root.listMeshes()) for (const p of m.listPrimitives()) { before += p.getIndices().getCount() / 3; for (const s of p.listSemantics()) if (!['POSITION', 'NORMAL', 'TEXCOORD_0'].includes(s)) p.setAttribute(s, null); }
  await doc.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, (TRI[id] || 800) / before), error: (TRI[id] || 800) < 500 ? .08 : .02, lockBorder: false }), prune());
  let after = 0; for (const m of root.listMeshes()) for (const p of m.listPrimitives()) after += p.getIndices().getCount() / 3;
  const S = BIG.has(id) ? 1024 : 512;
  for (const t of root.listTextures()) { const im = sharp(Buffer.from(t.getImage())); const meta = await im.metadata(); const alpha = meta.hasAlpha && !(await sharp(Buffer.from(t.getImage())).stats()).isOpaque; const r = im.resize(S, S, { fit: 'fill' }); t.setImage(new Uint8Array(await (alpha ? r.png({ palette: true, quality: 80 }) : r.jpeg({ quality: 80 })).toBuffer())).setMimeType(alpha ? 'image/png' : 'image/jpeg').setURI(''); }
  const sc = root.listScenes()[0], group = doc.createNode('P_' + id); const kids = sc.listChildren(); for (const k of kids) { sc.removeChild(k); group.addChild(k); } sc.addChild(group);
  rows.push(`${id} ${before | 0}->${after | 0} nodes:${root.listNodes().filter((n) => n.getMesh()).map((n) => n.getName()).join('|').slice(0, 120)} mats:${root.listMaterials().length}`);
  mergeDocuments(all, doc);
}
const scenes = all.getRoot().listScenes(), main = scenes[0]; for (const s of scenes.slice(1)) { for (const k of s.listChildren()) main.addChild(k); s.dispose(); }
const buf = all.getRoot().listBuffers(); for (const a of all.getRoot().listAccessors()) a.setBuffer(buf[0]); for (const b of buf.slice(1)) b.dispose();
await all.transform(prune(), quantize()); await io.write(out + '/props.glb', all);
for (const f of fs.readdirSync(raw + '/t')) await sharp(path.join(raw, 't', f)).resize(512, 512).jpeg({ quality: 82 }).toFile(path.join(out, 'tex', f));
console.log(rows.join('\n')); console.log('props.glb', (fs.statSync(out + '/props.glb').size / 1e6).toFixed(1), 'MB; tex', (fs.readdirSync(out + '/tex').reduce((s, f) => s + fs.statSync(out + '/tex/' + f).size, 0) / 1e6).toFixed(1), 'MB');
