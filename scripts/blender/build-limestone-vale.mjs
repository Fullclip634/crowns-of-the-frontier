import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const blenderExe = process.env.BLENDER_BIN || process.env.BLENDER_EXE || path.join(root, '.tools', 'blender-4.5.14-windows-x64', 'blender.exe');
const scriptPath = path.join(root, 'scripts', 'blender', 'author-limestone-vale.py');
const outputGlb = path.join(root, 'src', 'assets3d', 'limestone-vale.glb');

if (!existsSync(blenderExe)) {
  throw new Error(`Blender executable not found at ${blenderExe}. Set BLENDER_EXE or install Blender 4.5 LTS.`);
}

console.log(`Running Blender 4.5 LTS: ${blenderExe}`);
execFileSync(blenderExe, ['--background', '--factory-startup', '--python', scriptPath, '--', outputGlb], {
  stdio: 'inherit',
  cwd: root,
});

// Validate GLB structure & budget immediately against Chapter XX invariants.
const bytes = readFileSync(outputGlb);
const jsonLen = bytes.readUInt32LE(12);
const doc = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLen));
const meshNodes = doc.nodes.filter(n => n.mesh !== undefined);
console.log(`\nValidated ${outputGlb}: ${(bytes.length / 1024).toFixed(1)} KB, ${meshNodes.length} meshes, ${doc.images?.length || 0} images, ${doc.materials?.length || 0} materials`);
for (const n of meshNodes) {
  const prim = doc.meshes[n.mesh].primitives[0];
  const tris = doc.accessors[prim.indices].count / 3;
  const pos = doc.accessors[prim.attributes.POSITION];
  const attrs = Object.keys(prim.attributes).join(',');
  console.log(`  ${n.name.padEnd(16)} tris=${String(tris).padEnd(5)} min=[${pos.min.map(v => v.toFixed(2)).join(',')}] max=[${pos.max.map(v => v.toFixed(2)).join(',')}] attrs=${attrs}`);
}
if (bytes.length >= 2_200_000) throw new Error(`GLB too large: ${bytes.length} bytes >= 2,200,000`);
if ((doc.images?.length || 0) !== 1) throw new Error(`Expected 1 image, got ${doc.images?.length}`);
if ((doc.materials?.length || 0) !== 1) throw new Error(`Expected 1 material, got ${doc.materials?.length}`);
