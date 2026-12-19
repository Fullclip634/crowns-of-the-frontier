import {execFileSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const blenderExe = process.env.BLENDER_BIN || process.env.BLENDER_EXE || path.join(root, '.tools', 'blender-4.5.14-windows-x64', 'blender.exe');
const scriptPath = path.join(root, 'scripts', 'blender', 'author-skinned-rigs.py');
const outputGlb = path.join(root, 'src', 'assets3d', 'frontier-skeletal-rigs.glb');
const outputBlend = path.join(root, 'art', 'figures', 'frontier-rigged-armature.blend');

if (!existsSync(blenderExe)) {
  throw new Error(`Blender 4.5 LTS not found at ${blenderExe}`);
}

console.log(`Running Blender 4.5 LTS skeletal rigging: ${blenderExe}`);
execFileSync(blenderExe, ['--background', '--factory-startup', '--python-exit-code', '1', '--python', scriptPath, '--', outputGlb, outputBlend], {
  stdio: 'inherit',
  cwd: root,
});

const bytes = readFileSync(outputGlb);
const jsonLen = bytes.readUInt32LE(12);
const doc = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLen));
const clips = (doc.animations || []).map(a => a.name);
const skins = (doc.skins || []).map(s => `${s.name || 'skin'}(${s.joints.length} bones)`);
console.log(`\nValidated ${outputGlb}: ${(bytes.length / 1024).toFixed(1)} KB`);
console.log(`  Skins (${skins.length}): ${skins.join(', ')}`);
console.log(`  Clips (${clips.length}): ${clips.join(', ')}`);
if (skins.length < 2) throw new Error('Expected 2 skeletal skins (humanoid + cavalry)');
for (const required of ['idle', 'walk', 'charge', 'attack', 'gather', 'die']) {
  if (!clips.includes(required)) throw new Error(`Missing required skeletal clip: ${required}`);
}
if (bytes.length > 500_000) throw new Error(`Skeletal rig GLB too large: ${bytes.length} bytes`);
