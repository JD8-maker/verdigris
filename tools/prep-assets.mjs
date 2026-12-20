// Trims the CC0 Quaternius glTFs for Quest: drops normal/roughness maps (we light with baked
// vertex lighting), keeps base colour only. Idempotent.
import fs from 'fs'; import path from 'path';
const dir = process.argv[2] || 'assets/chars';
const files = [...fs.readdirSync(dir).map((f) => path.join(dir, f)), ...fs.readdirSync(path.join(dir, 'hair')).map((f) => path.join(dir, 'hair', f))].filter((f) => f.endsWith('.gltf'));
for (const f of files) {
  const j = JSON.parse(fs.readFileSync(f, 'utf8'));
  for (const m of j.materials || []) { delete m.normalTexture; delete m.occlusionTexture; if (m.pbrMetallicRoughness) delete m.pbrMetallicRoughness.metallicRoughnessTexture; }
  const used = new Set((j.materials || []).flatMap((m) => [m.pbrMetallicRoughness?.baseColorTexture?.index, m.emissiveTexture?.index]).filter((x) => x !== undefined));
  const texMap = new Map(), imgMap = new Map(), tex = [], img = [];
  (j.textures || []).forEach((t, i) => { if (!used.has(i)) return; if (!imgMap.has(t.source)) { imgMap.set(t.source, img.length); img.push(j.images[t.source]); } texMap.set(i, tex.length); tex.push({ ...t, source: imgMap.get(t.source) }); });
  for (const m of j.materials || []) { const b = m.pbrMetallicRoughness?.baseColorTexture; if (b) b.index = texMap.get(b.index); }
  j.textures = tex; j.images = img;
  for (const im of img) if (im.uri && !fs.existsSync(path.join(path.dirname(f), im.uri))) { const alt = ['..', '.'].map((d) => path.join(path.dirname(f), d, im.uri)).find(fs.existsSync); if (alt) im.uri = path.relative(path.dirname(f), alt).replace(/\\/g, '/'); else console.log('missing', f, im.uri); }
  fs.writeFileSync(f, JSON.stringify(j)); console.log(path.basename(f), img.map((i) => i.uri).join(' '));
}
