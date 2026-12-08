import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';
import {WorldView} from '../src/world.js';
import {BUILDINGS} from '../src/data.js';
import {buildingModel} from '../src/models-3d.js';
import {registerAuthoredAssets, clearAuthoredAssets} from '../src/authored-assets.js';
import {registerIronholdArtwork, clearIronholdArtwork} from '../src/ironhold-art.js';
import {registerJadeHeroesArtwork, clearJadeHeroesArtwork} from '../src/jade-heroes-art.js';
import {packBuildingModel} from '../src/structure-palette.js';
import {animateSceneDecorations} from '../src/scene-animation.js';

const BASE_WONDER_SPECS = [
  {
    key: 'building:wonder:alder:0',
    faction: 'alder',
    revision: 'aoe-cathedral-v1',
    roles: ['stone', 'stoneDark', 'plaster', 'darkwood', 'iron', 'gold', 'team', 'teamRoof', 'glass', 'glow', 'leaf', 'leafDark'],
    minHighTris: 4000,
    maxHighTris: 12000,
    maxLowTris: 6000,
  },
  {
    key: 'building:wonder:sun:0',
    faction: 'sun',
    revision: 'aoe-sultanate-v1',
    roles: ['stone', 'stoneDark', 'plaster', 'brick', 'darkwood', 'iron', 'gold', 'team', 'teamRoof', 'glass', 'glow', 'leaf', 'leafDark'],
    minHighTris: 4500,
    maxHighTris: 12000,
    maxLowTris: 6000,
  },
  {
    key: 'building:wonder:raven:0',
    faction: 'raven',
    revision: 'raven-stave-landmarks',
    roles: ['stone', 'stoneDark', 'wood', 'darkwood', 'iron', 'steel', 'gold', 'team', 'teamRoof', 'glass', 'glow', 'leaf', 'leafDark'],
    minHighTris: 4000,
    maxHighTris: 12000,
    maxLowTris: 6000,
  },
];

const SUPP_WONDER_SPECS = [
  {
    key: 'building:wonder:iron:0',
    faction: 'iron',
    revision: 'aoe-ironhold-wonder-v1',
    roles: ['stone', 'stoneDark', 'brick', 'darkwood', 'iron', 'steel', 'gold', 'team', 'teamRoof', 'glass', 'glow'],
    minTris: 4500,
    maxTris: 14000,
  },
  {
    key: 'building:wonder:jade:0',
    faction: 'jade',
    revision: 'aoe-jade-wonder-v1',
    roles: ['stone', 'stoneDark', 'plaster', 'wood', 'darkwood', 'lacquer', 'jadeRoof', 'gold', 'team', 'glass', 'glow'],
    minTris: 4500,
    maxTris: 16000,
  },
];

async function parseGlb(file) {
  const bytes = await fs.readFile(new URL(`../src/assets3d/${file}`, import.meta.url));
  const gltf = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  return {gltf, bytes: bytes.length};
}

function makeFixture(templates, detail, faction, age = 3) {
  const view = Object.create(WorldView.prototype);
  view.materials = {};
  for (const template of templates.values()) {
    template.traverse(part => {
      if (part.isMesh && part.userData.assetMaterial && !['team', 'teamRoof'].includes(part.userData.assetMaterial)) {
        view.materials[part.userData.assetMaterial] ??= part.material.clone();
      }
    });
  }
  for (const role of ['water', 'plaster', 'brick', 'wood', 'darkwood', 'stone', 'stoneDark', 'iron', 'steel', 'gold', 'glass', 'glow', 'lacquer', 'jadeRoof', 'leaf', 'leafDark', 'slate', 'roof']) {
    view.materials[role] ??= new THREE.MeshStandardMaterial({color: 0x888888});
  }
  view.teamMaterials = Array.from({length: 8}, (_, i) => new THREE.MeshStandardMaterial({color: i ? 0xc84030 : 0x2558c8}));
  view.roofMaterials = view.teamMaterials.map(mat => mat.clone());
  view.geo = {
    box: new THREE.BoxGeometry(1, 1, 1),
    sphere: new THREE.IcosahedronGeometry(1, 0),
    cylinder: new THREE.CylinderGeometry(1, 1, 1, 10),
    cone: new THREE.ConeGeometry(1, 1, 7),
    roof3d: new THREE.ConeGeometry(1, 1, 4),
    dome3d: new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5),
    cloth3d: new THREE.PlaneGeometry(1, 1, 4, 2),
  };
  view.sim = {players: Array.from({length: 8}, () => ({faction, age})), options: {seed: 512, map: 'highlands'}, isWater: () => false};
  view.settings = {quality: detail};
  view.foundationHeights = new Map();
  view.materials.wood.map = new THREE.Texture();
  view.materials.stone.map = new THREE.Texture();
  view.materials.plaster.map = new THREE.Texture();
  for (const roof of view.roofMaterials) roof.map = new THREE.Texture();
  return view;
}

function geometryStats(root) {
  root.updateMatrixWorld(true);
  let tris = 0;
  let degen = 0;
  let teamTris = 0;
  let flagMeshes = 0;
  const roles = new Set();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), cr = new THREE.Vector3();
  root.traverse(part => {
    if (!part.isMesh || !part.geometry) return;
    const role = part.userData.assetMaterial;
    if (role) roles.add(role);
    if (part.userData.flag) flagMeshes++;
    const pos = part.geometry.attributes.position;
    const idx = part.geometry.index;
    const count = Math.floor((idx ? idx.count : pos.count) / 3);
    tris += count;
    if (role === 'team') teamTris += count;
    for (let i = 0; i < count; i++) {
      a.fromBufferAttribute(pos, idx ? idx.getX(i * 3) : i * 3).applyMatrix4(part.matrixWorld);
      b.fromBufferAttribute(pos, idx ? idx.getX(i * 3 + 1) : i * 3 + 1).applyMatrix4(part.matrixWorld);
      c.fromBufferAttribute(pos, idx ? idx.getX(i * 3 + 2) : i * 3 + 2).applyMatrix4(part.matrixWorld);
      ab.subVectors(b, a); ac.subVectors(c, a); cr.crossVectors(ab, ac);
      if (0.5 * cr.length() < 1e-8) degen++;
    }
  });
  const bounds = new THREE.Box3().setFromObject(root);
  const size = bounds.getSize(new THREE.Vector3());
  return {tris, degen, teamTris, flagMeshes, roles, bounds, size};
}

test('All 5 civilization Wonders meet AAA standard: Blender-authored, zero degen, native team & animated flag, 2 draws, and taller than every Castle', async () => {
  await MeshoptDecoder.ready;
  const ironGlb = await parseGlb('frontier-ironhold.glb');
  const jadeGlb = await parseGlb('frontier-jade-heroes.glb');
  const ironArt = registerIronholdArtwork(ironGlb.gltf.scene);
  const jadeArt = registerJadeHeroesArtwork(jadeGlb.gltf.scene);
  try {
    const baseStats = {};
    for (const detail of ['low', 'medium', 'high']) {
      const file = detail === 'high' ? 'frontier-near.glb' : detail === 'medium' ? 'frontier-balanced.glb' : 'frontier-low.glb';
      const {gltf, bytes} = await parseGlb(file);
      const assets = registerAuthoredAssets(gltf, detail, bytes);
      baseStats[detail] = {};

      for (const spec of BASE_WONDER_SPECS) {
        const root = assets.templates.get(spec.key);
        assert.ok(root, `${detail} missing ${spec.key}`);
        assert.equal(root.userData.model3d?.artRevision, spec.revision, `${detail} ${spec.key} revision`);
        assert.equal(root.userData.model3d?.preserveRoofSilhouette, true, `${detail} ${spec.key} preserves silhouette`);
        assert.equal(root.userData.model3d?.skipGenericFortification, true, `${detail} ${spec.key} skips generic corner boxes`);
        const st = geometryStats(root);
        assert.equal(st.degen, 0, `${detail} ${spec.key} has zero degenerate triangles (found ${st.degen})`);
        assert.equal(st.flagMeshes, 1, `${detail} ${spec.key} has 1 animated fluttering flag mesh`);
        assert.ok(st.teamTris >= 120, `${detail} ${spec.key} carries rich native team surfaces (${st.teamTris} tris)`);
        assert.ok(st.bounds.min.y <= -0.35, `${detail} ${spec.key} grounds plinth below -0.35m (${st.bounds.min.y.toFixed(2)})`);
        for (const role of spec.roles) {
          assert.ok(st.roles.has(role), `${detail} ${spec.key} includes '${role}' material role`);
        }
        baseStats[detail][spec.faction] = st;
      }
    }

    for (const spec of BASE_WONDER_SPECS) {
      const lo = baseStats.low[spec.faction];
      const md = baseStats.medium[spec.faction];
      const hi = baseStats.high[spec.faction];
      assert.ok(hi.tris >= spec.minHighTris && hi.tris <= spec.maxHighTris, `${spec.faction} High wonder tris (${hi.tris}) within AAA band`);
      assert.ok(lo.tris <= spec.maxLowTris, `${spec.faction} Low wonder tris (${lo.tris}) lean for phones`);
      assert.ok(lo.tris < hi.tris * 0.78, `${spec.faction} Low (${lo.tris}) meaningfully lighter than High (${hi.tris})`);
      assert.equal(md.tris, hi.tris, `${spec.faction} Balanced keeps full High wonder geometry`);
      for (const axis of ['x', 'y', 'z']) {
        const drift = Math.abs(lo.size[axis] - hi.size[axis]) / Math.max(0.01, hi.size[axis]);
        assert.ok(drift < 0.03, `${spec.faction} wonder Low/High drift on ${axis}: ${(drift * 100).toFixed(2)}%`);
      }
    }

    // Validate supplementary Wonders (Ironhold & Jade)
    for (const spec of SUPP_WONDER_SPECS) {
      const pool = spec.faction === 'iron' ? ironArt.templates : jadeArt.templates;
      const root = pool.get(spec.key);
      assert.ok(root, `missing ${spec.key}`);
      assert.equal(root.userData.model3d?.artRevision, spec.revision, `${spec.key} revision`);
      const st = geometryStats(root);
      assert.equal(st.degen, 0, `${spec.key} has zero degenerate triangles (found ${st.degen})`);
      assert.equal(st.flagMeshes, 1, `${spec.key} has 1 animated fluttering flag mesh`);
      assert.ok(st.teamTris >= 200, `${spec.key} carries rich 360-deg native team surfaces (${st.teamTris} tris)`);
      assert.ok(st.tris >= spec.minTris && st.tris <= spec.maxTris, `${spec.key} tris (${st.tris}) within AAA band`);
      assert.ok(st.bounds.min.y <= -0.50, `${spec.key} deep grounded plinth (${st.bounds.min.y.toFixed(2)}m)`);
      for (const role of spec.roles) {
        assert.ok(st.roles.has(role), `${spec.key} includes '${role}' material role`);
      }
    }

    // Live Imperial packed draw calls, flag animation, and strict AoE Wonder > Keep > TC hierarchy across ALL 5 civs
    const {gltf: nearGltf, bytes: nearBytes} = await parseGlb('frontier-near.glb');
    const nearAssets = registerAuthoredAssets(nearGltf, 'high', nearBytes);
    const allTemplates = new Map([...nearAssets.templates, ...ironArt.templates, ...jadeArt.templates]);
    const wonderHeights = {};

    for (const faction of ['alder', 'sun', 'raven', 'iron', 'jade']) {
      const view = makeFixture(allTemplates, 'high', faction, 3);
      const tcE = {id: 10, kind: 'building', type: 'towncenter', owner: 0, r: BUILDINGS.towncenter.r, x: 0, z: 0};
      const keepE = {id: 11, kind: 'building', type: 'keep', owner: 0, r: BUILDINGS.keep.r, x: 0, z: 0};
      const wonderE = {id: 12, kind: 'building', type: 'wonder', owner: 0, r: BUILDINGS.wonder.r, x: 0, z: 0};

      const rawWonder = buildingModel(view, wonderE);
      assert.equal(rawWonder.userData.model3d?.authored, true, `${faction} wonder is loaded from Blender (not procedural boxes)`);
      let genericClippers = 0;
      rawWonder.traverse(part => { if (part.userData.ageFortification) genericClippers++; });
      assert.equal(genericClippers, 0, `${faction} wonder has zero generic corner fortification boxes`);

      const packedWonder = packBuildingModel(view, rawWonder, wonderE);
      const packedKeep = packBuildingModel(view, buildingModel(view, keepE), keepE);
      const packedTc = packBuildingModel(view, buildingModel(view, tcE), tcE);

      const meshes = [];
      packedWonder.traverse(node => { if (node.isMesh) meshes.push(node); });
      assert.equal(meshes.filter(m => m.userData.structureSurface).length, 1, `${faction} wonder merges into 1 static opaque surface`);
      assert.equal(meshes.length, 2, `${faction} wonder draws in exactly 2 draw calls (static monument + animated flag)`);

      const flag = meshes.find(m => m.userData.flag);
      assert.ok(flag, `${faction} wonder exposes animated flag mesh`);
      assert.equal(flag.material, view.teamMaterials[0], `${faction} wonder flag uses owner team material`);
      view.clock = 1;
      animateSceneDecorations(view, packedWonder, wonderE);
      const yawA = flag.rotation.y;
      view.clock = 2.1;
      animateSceneDecorations(view, packedWonder, wonderE);
      assert.notEqual(flag.rotation.y, yawA, `${faction} wonder flag animates in the wind`);

      packedWonder.updateMatrixWorld(true);
      packedKeep.updateMatrixWorld(true);
      packedTc.updateMatrixWorld(true);
      const wb = new THREE.Box3().setFromObject(packedWonder);
      const kb = new THREE.Box3().setFromObject(packedKeep);
      const tb = new THREE.Box3().setFromObject(packedTc);
      const ws = wb.getSize(new THREE.Vector3());

      assert.ok(ws.x >= 11.5 && ws.x <= 13.6, `${faction} wonder width (${ws.x.toFixed(2)}m) matches monumental footprint`);
      assert.ok(wb.max.y >= kb.max.y + 3.5, `${faction} Imperial wonder (${wb.max.y.toFixed(2)}m) towers >=3.5m above its Keep (${kb.max.y.toFixed(2)}m)`);
      assert.ok(wb.max.y >= tb.max.y * 1.85, `${faction} Imperial wonder (${wb.max.y.toFixed(2)}m) towers over Town Center (${tb.max.y.toFixed(2)}m)`);
      wonderHeights[faction] = wb.max.y;
    }

    // All 5 rival Wonders stand within a balanced monumental skyline band (~21.0 - 23.5m, max spread <= 1.8m)
    const vals = Object.values(wonderHeights);
    const spread = Math.max(...vals) - Math.min(...vals);
    assert.ok(spread <= 1.8, `Cross-civ wonder height spread (${spread.toFixed(2)}m) stays tightly rivaled: ${JSON.stringify(wonderHeights)}`);
  } finally {
    clearIronholdArtwork();
    clearJadeHeroesArtwork();
    clearAuthoredAssets();
  }
});
