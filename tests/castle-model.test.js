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
import {packBuildingModel} from '../src/structure-palette.js';
import {registerJadeHeroesArtwork, clearJadeHeroesArtwork} from '../src/jade-heroes-art.js';
import {animateSceneDecorations} from '../src/scene-animation.js';

const KEEP_SPECS = [
  {
    key: 'building:keep:alder:0',
    faction: 'alder',
    revision: 'aoe2-fortress-v1',
    roles: ['stone', 'stoneDark', 'wood', 'darkwood', 'iron', 'team', 'snow', 'glass', 'glow', 'leaf', 'leafDark', 'gold'],
    maxLowTris: 5500,
    maxHighTris: 7800,
  },
  {
    key: 'building:keep:sun:0',
    faction: 'sun',
    revision: 'aoe-sultanate-v1',
    roles: ['stone', 'stoneDark', 'plaster', 'brick', 'wood', 'darkwood', 'canvas', 'team', 'teamRoof', 'gold', 'iron', 'glass', 'glow', 'snow'],
    maxLowTris: 5500,
    maxHighTris: 7800,
  },
  {
    key: 'building:keep:raven:0',
    faction: 'raven',
    revision: 'raven-stave-landmarks',
    roles: ['stone', 'stoneDark', 'wood', 'darkwood', 'iron', 'steel', 'gold', 'team', 'teamRoof', 'glass', 'glow', 'snow', 'leaf', 'leafDark'],
    maxLowTris: 5500,
    maxHighTris: 7800,
  },
];

async function loadCatalogue(detail) {
  const file = detail === 'high' ? 'near' : detail === 'medium' ? 'balanced' : detail;
  const bytes = await fs.readFile(new URL(`../src/assets3d/frontier-${file}.glb`, import.meta.url));
  const gltf = await new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  return registerAuthoredAssets(gltf, detail, bytes.length);
}

function fixture(assets, faction = 'alder', age = 2) {
  const view = Object.create(WorldView.prototype);
  view.materials = {};
  for (const template of assets.templates.values()) {
    template.traverse(part => {
      if (part.isMesh && part.userData.assetMaterial && !['team', 'teamRoof'].includes(part.userData.assetMaterial)) {
        view.materials[part.userData.assetMaterial] ??= part.material.clone();
      }
    });
  }
  view.materials.water ??= new THREE.MeshStandardMaterial();
  view.teamMaterials = Array.from({length: 8}, (_, i) => new THREE.MeshStandardMaterial({color: i ? 0x9a687d : 0x2558c8}));
  view.roofMaterials = view.teamMaterials.map(mat => mat.clone());
  view.geo = {
    box: new THREE.BoxGeometry(1, 1, 1),
    sphere: new THREE.IcosahedronGeometry(1, 0),
    cylinder: new THREE.CylinderGeometry(1, 1, 1, 10),
    cone: new THREE.ConeGeometry(1, 1, 7),
  };
  view.sim = {players: Array.from({length: 8}, () => ({faction, age})), options: {seed: 512, map: 'highlands'}, isWater: () => false};
  view.settings = {quality: assets.detail};
  view.foundationHeights = new Map();
  view.materials.wood.map = new THREE.Texture();
  view.materials.stone.map = new THREE.Texture();
  for (const roof of view.roofMaterials) roof.map = new THREE.Texture();
  return view;
}

function meshTriangles(root) {
  let count = 0;
  root.traverse(part => {
    if (!part.isMesh) return;
    count += (part.geometry.index?.count ?? part.geometry.attributes.position.count) / 3;
  });
  return Math.round(count);
}

test('AoE2 castle models preserve rich faction architecture, grounded plinth, animated flag and low-lag budgets', async () => {
  try {
    const stats = {};
    for (const detail of ['low', 'medium', 'high']) {
      const assets = await loadCatalogue(detail);
      stats[detail] = {};
      for (const spec of KEEP_SPECS) {
        const root = assets.templates.get(spec.key);
        assert.ok(root, `${detail} missing ${spec.key}`);
        assert.equal(root.userData.model3d?.artRevision, spec.revision, `${detail} ${spec.key} carries castle revision`);

        const roles = new Set();
        const uniqueGeos = new Set();
        let flags = 0;
        root.traverse(part => {
          if (!part.isMesh) return;
          roles.add(part.userData.assetMaterial);
          uniqueGeos.add(part.geometry);
          if (part.userData.flag) flags++;
        });
        for (const role of spec.roles) {
          assert.ok(roles.has(role), `${detail} ${spec.key} includes ${role} surface`);
        }
        assert.equal(flags, 1, `${detail} ${spec.key} keeps one animated fluttering flag`);

        root.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(root);
        assert.ok(bounds.min.y <= -0.35, `${detail} ${spec.key} grounds its plinth below -0.35 (${bounds.min.y.toFixed(2)})`);
        assert.ok(bounds.max.z >= 3.8, `${detail} ${spec.key} extends its front entrance causeway along +Z (${bounds.max.z.toFixed(2)})`);
        assert.ok(bounds.max.x >= 3.6 && bounds.min.z <= -3.2, `${detail} ${spec.key} carries the projecting (+X, -Z) corner tower`);
        assert.ok(bounds.max.y >= 8.5, `${detail} ${spec.key} retains its elevated skyline and flagpole (${bounds.max.y.toFixed(2)})`);

        stats[detail][spec.faction] = {tris: meshTriangles(root), geoCount: uniqueGeos.size};
      }

      // Verify runtime packing stays 1 static opaque surface + 1 flag = 2 draws with zero generic ageFortification boxes
      for (const spec of KEEP_SPECS) {
        const {faction} = spec;
        const view = fixture(assets, faction, 2);
        const entity = {kind: 'building', type: 'keep', owner: 0, r: BUILDINGS.keep.r, x: 0, z: 0};
        const raw = buildingModel(view, entity);
        assert.equal(raw.userData.model3d?.authored, true, `${detail} ${faction} castle uses its authored Blender model`);
        assert.equal(raw.userData.model3d?.artRevision, spec.revision, `${detail} ${faction} castle preserves cultural artRevision`);
        let genericClippers = 0;
        raw.traverse(part => { if (part.userData.ageFortification) genericClippers++; });
        assert.equal(genericClippers, 0, `${detail} ${faction} castle adds no generic clipping corner boxes`);
        const packed = packBuildingModel(view, raw, entity);
        const meshes = [];
        packed.traverse(part => { if (part.isMesh) meshes.push(part); });
        assert.equal(meshes.filter(p => p.userData.structureSurface).length, 1, `${detail} ${faction} merges into 1 opaque static draw`);
        assert.equal(meshes.length, 2, `${detail} ${faction} renders in exactly 2 draw calls (static fortress + animated flag)`);
        const scaledBounds = new THREE.Box3().setFromObject(packed);
        const scaledSize = scaledBounds.getSize(new THREE.Vector3());
        assert.ok(scaledSize.x >= 10.0 && scaledBounds.max.y >= 13.5, `${detail} ${faction} Castle Age fortress has monumental scale (${scaledSize.x.toFixed(2)}m wide, ${scaledBounds.max.y.toFixed(2)}m high)`);
      }
    }

    for (const spec of KEEP_SPECS) {
      const low = stats.low[spec.faction];
      const med = stats.medium[spec.faction];
      const high = stats.high[spec.faction];
      assert.ok(low.tris <= spec.maxLowTris, `${spec.faction} Low castle stays ultra-lean for phones (${low.tris} tris)`);
      assert.ok(high.tris <= spec.maxHighTris, `${spec.faction} High castle stays within budget (${high.tris} tris)`);
      assert.ok(low.tris < high.tris * 0.82, `${spec.faction} Low (${low.tris}) is meaningfully lighter than High (${high.tris})`);
      assert.equal(med.tris, high.tris, `${spec.faction} Balanced receives the full High castle architecture`);
    }
    assert.equal(stats.low.alder.geoCount, 13, 'Alder keeps its 13 castle mesh datablocks on Low');
    assert.equal(stats.high.alder.geoCount, 13, 'Alder keeps its 13 castle mesh datablocks on High');
  } finally {
    clearAuthoredAssets();
  }
});


test('Jade Castle draws its static fortress and one animated team banner at every quality', async () => {
  const jade = await fs.readFile(new URL('../src/assets3d/frontier-jade-heroes.glb', import.meta.url));
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    .parseAsync(jade.buffer.slice(jade.byteOffset, jade.byteOffset + jade.byteLength), '');
  const artwork = registerJadeHeroesArtwork(gltf.scene);
  try {
    for (const detail of ['low', 'medium', 'high']) {
      const catalogue = await loadCatalogue(detail);
      const templates = new Map([...catalogue.templates, ...artwork.templates]);
      for (const age of [2, 3]) {
        const view = fixture({detail, templates}, 'jade', age);
        const entity = {id: 7, kind: 'building', type: 'keep', owner: 1, r: BUILDINGS.keep.r, x: 0, z: 0};
        const model = packBuildingModel(view, buildingModel(view, entity), entity);
        assert.equal(model.userData.model3d.detail, 'jade-heroes');
        const meshes = [];
        model.traverse(node => { if (node.isMesh) meshes.push(node); });
        assert.equal(meshes.length, 2, `${detail} age ${age}`);
        assert.equal(meshes.filter(mesh => mesh.userData.structureSurface).length, 1);
        const banner = meshes.find(mesh => mesh.userData.flag);
        assert.ok(banner);
        assert.equal(banner.material, view.teamMaterials[entity.owner]);
        assert.equal(Array.isArray(banner.material), false);
        view.clock = 1;
        animateSceneDecorations(view, model, entity);
        const yaw = banner.rotation.y;
        view.clock = 2;
        animateSceneDecorations(view, model, entity);
        assert.notEqual(banner.rotation.y, yaw);
      }
    }
  } finally {
    clearJadeHeroesArtwork();
    clearAuthoredAssets();
  }
});
