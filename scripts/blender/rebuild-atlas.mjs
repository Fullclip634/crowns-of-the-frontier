/**
 * Rebuilds the complete shipped base 3D catalogue in the canonical safe order.
 *
 * `build.mjs` alone only produces the early base catalogue and invokes legacy
 * `build-siege.mjs`. Promoting a bare build — or running only the first four
 * figure patch stages — silently drops mounted horse forms, carvel naval &
 * siege remasters, the AoE2 Alder fortress, the Sunward Sultanate architecture
 * overhaul, bespoke Raven & Sunward regional castles, shared trees metadata,
 * and synchronized `frontier-far.glb` LODs.
 *
 * Before modifying `src/assets3d`, this script backs up the live base catalogue
 * files (and `.tools/art-refined/frontier-assets.blend` when present) under
 * `.tools/art-backup/pre-rebuild-<timestamp>/` and automatically restores them
 * if any stage or post-build validation fails. Supplementary standalone GLBs
 * (e.g. `frontier-early-ages.glb`, `frontier-ironhold.glb`,
 * `frontier-jade-heroes.glb`) are never overwritten by `promote()`.
 *
 *   node scripts/blender/rebuild-atlas.mjs
 *   node scripts/blender/rebuild-atlas.mjs --pack-only   # reuse raw base export
 *   node scripts/blender/rebuild-atlas.mjs --dry-run     # print canonical plan
 */
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {buildLod} from './build-lod.mjs';

export const BASE_CATALOGUE_FILES = Object.freeze([
  'catalogue.json',
  'lod.json',
  'frontier-near.glb',
  'frontier-low.glb',
  'frontier-balanced.glb',
  'frontier-far.glb',
  'frontier-trees.glb',
]);

export const PROMOTABLE_CATALOGUE_FILES = new Set(BASE_CATALOGUE_FILES);

export const UNIT_PATCH_STAGES = Object.freeze([
  'worker-tools',
  'figure-forms',
  'bows',
  'horse-legs',
  'mounted-forms',
]);

export const BLEND_PATCH_STAGES = Object.freeze([
  {id: 'siege-naval', script: 'scripts/blender/build-siege-naval.mjs', extraArgs: []},
  {id: 'castle', script: 'scripts/blender/build-castle.mjs', extraArgs: ['--no-promote-blend']},
  {id: 'sunward', script: 'scripts/blender/build-sunward.mjs', extraArgs: ['--no-promote-blend']},
  {id: 'regional-castles', script: 'scripts/blender/build-regional-castles.mjs', extraArgs: ['--no-promote-blend']},
  {id: 'regional-wonders', script: 'scripts/blender/build-regional-wonders.mjs', extraArgs: ['--no-promote-blend']},
]);

export const REQUIRED_CATALOGUE_REVISIONS = Object.freeze([
  'farmRevision',
  'gateRevision',
  'windmillRevision',
  'siegeRevision',
  'workerToolRevision',
  'figureRevision',
  'bowRevision',
  'horseLegRevision',
  'mountedFormRevision',
  'navalRevision',
  'castleRevision',
  'sunwardRevision',
  'regionalCastlesRevision',
  'regionalWondersRevision',
  'sharedTrees',
]);

export const REQUIRED_REGIONAL_CASTLE_KEYS = Object.freeze([
  'building:keep:sun:0',
  'building:keep:raven:0',
]);

export const REQUIRED_REGIONAL_WONDER_KEYS = Object.freeze([
  'building:wonder:alder:0',
  'building:wonder:sun:0',
  'building:wonder:raven:0',
]);

export function rebuildAtlasPlan({packOnly = false} = {}) {
  const steps = [
    {
      id: 'base',
      kind: 'base',
      script: 'scripts/blender/build.mjs',
      args: ['--stage', ...(packOnly ? ['--pack-only'] : [])],
      promoteFrom: '.tools/art-candidate/full/optimized',
      outputBlend: '.tools/art-candidate/full/raw/frontier-assets.blend',
    },
    {
      id: 'shared-trees-seed',
      kind: 'derived',
      script: 'scripts/blender/build-shared-trees.mjs',
      args: ['--directory', 'src/assets3d'],
    },
  ];

  for (const stage of UNIT_PATCH_STAGES) {
    steps.push({
      id: stage,
      kind: 'unit-patch',
      script: `scripts/blender/build-${stage}.mjs`,
      args: [],
      promoteFrom: `.tools/art-candidate/${stage}/full`,
    });
  }

  let editableBlend = '.tools/art-candidate/full/raw/frontier-assets.blend';
  for (const stage of BLEND_PATCH_STAGES) {
    const nextBlend = `.tools/art-candidate/${stage.id}/raw/frontier-assets.blend`;
    steps.push({
      id: stage.id,
      kind: 'blend-patch',
      script: stage.script,
      args: ['--source', editableBlend, '--directory', 'src/assets3d', ...stage.extraArgs],
      sourceBlend: editableBlend,
      outputBlend: nextBlend,
    });
    editableBlend = nextBlend;
  }

  steps.push(
    {
      id: 'shared-trees',
      kind: 'derived',
      script: 'scripts/blender/build-shared-trees.mjs',
      args: ['--directory', 'src/assets3d'],
    },
    {
      id: 'balanced',
      kind: 'derived',
      script: 'scripts/blender/build-balanced.mjs',
      args: ['--directory', 'src/assets3d'],
    },
    {
      id: 'lod',
      kind: 'lod',
      script: 'scripts/blender/build-lod.mjs',
      args: [],
    },
  );

  return {
    packOnly,
    finalEditableBlend: editableBlend,
    requiredRevisions: REQUIRED_CATALOGUE_REVISIONS,
    requiredRegionalCastles: REQUIRED_REGIONAL_CASTLE_KEYS,
    steps,
  };
}

export function validateRebuiltCatalogue(directory) {
  const manifestPath = path.join(directory, 'catalogue.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const missing = REQUIRED_CATALOGUE_REVISIONS.filter(key => !manifest[key]);
  if (missing.length) {
    throw new Error(`catalogue is missing ${missing.join(', ')}; a canonical rebuild stage did not promote`);
  }
  if (manifest.completeCatalogue !== true) {
    throw new Error('catalogue.completeCatalogue must be true');
  }
  if (!Array.isArray(manifest.models) || manifest.models.length !== 126) {
    throw new Error(`expected 126 models, found ${manifest.models?.length}`);
  }
  for (const castleKey of REQUIRED_REGIONAL_CASTLE_KEYS) {
    if (!manifest.regionalCastlesRevision?.[castleKey]) {
      throw new Error(`catalogue.regionalCastlesRevision is missing ${castleKey}`);
    }
  }
  for (const wonderKey of REQUIRED_REGIONAL_WONDER_KEYS) {
    if (!manifest.regionalWondersRevision?.[wonderKey]) {
      throw new Error(`catalogue.regionalWondersRevision is missing ${wonderKey}`);
    }
  }
  const lowPath = path.join(directory, 'frontier-low.glb');
  const farPath = path.join(directory, 'frontier-far.glb');
  const lodPath = path.join(directory, 'lod.json');
  if (!fs.existsSync(farPath) || !fs.existsSync(lodPath)) {
    throw new Error('frontier-far.glb and lod.json must be rebuilt from the final frontier-low.glb');
  }
  const lod = JSON.parse(fs.readFileSync(lodPath, 'utf8'));
  const lowHash = createHash('sha256').update(fs.readFileSync(lowPath)).digest('hex');
  if (lod.sourceSHA256 !== lowHash) {
    throw new Error(`lod.json sourceSHA256 (${lod.sourceSHA256}) does not match frontier-low.glb (${lowHash})`);
  }
  return {
    models: manifest.models.length,
    sizes: manifest.sizes,
    lodBytes: lod.lodBytes,
    revisions: Object.fromEntries(
      REQUIRED_CATALOGUE_REVISIONS.map(key => [key, key === 'sharedTrees' ? manifest.sharedTrees.sha256 : manifest[key]]),
    ),
  };
}

function runNode(project, script, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(project, script), ...args], {
      cwd: project, stdio: 'inherit', windowsHide: true,
    });
    child.on('error', reject);
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(`${script} failed (${code})`)));
  });
}

// Promote only canonical base catalogue files so supplementary packs and
// candidate logs/reports cannot be clobbered or leaked into `src/assets3d`.
function promote(project, sourceDir, liveDir) {
  const copied = [];
  for (const file of fs.readdirSync(sourceDir)) {
    if (!PROMOTABLE_CATALOGUE_FILES.has(file)) continue;
    fs.copyFileSync(path.join(sourceDir, file), path.join(liveDir, file));
    copied.push(file);
  }
  if (!copied.includes('catalogue.json')) {
    throw new Error(`${sourceDir} produced no catalogue.json`);
  }
  console.log(`promoted ${copied.length} base file(s) from ${path.relative(project, sourceDir)}`);
}

function createBackup(project, liveDir, refinedBlendPath) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupDir = path.join(project, '.tools', 'art-backup', `pre-rebuild-${stamp}`);
  fs.mkdirSync(backupDir, {recursive: true});
  const savedFiles = [];
  for (const file of BASE_CATALOGUE_FILES) {
    const src = path.join(liveDir, file);
    if (!fs.existsSync(src)) continue;
    fs.copyFileSync(src, path.join(backupDir, file));
    savedFiles.push(file);
  }
  let hadRefinedBlend = false;
  if (fs.existsSync(refinedBlendPath)) {
    fs.copyFileSync(refinedBlendPath, path.join(backupDir, 'frontier-assets.blend'));
    hadRefinedBlend = true;
  }
  return {backupDir, savedFiles, hadRefinedBlend};
}

function restoreBackup(backup, liveDir, refinedBlendPath) {
  for (const file of BASE_CATALOGUE_FILES) {
    const backed = path.join(backup.backupDir, file);
    const dst = path.join(liveDir, file);
    if (backup.savedFiles.includes(file) && fs.existsSync(backed)) {
      fs.copyFileSync(backed, dst);
    } else if (fs.existsSync(dst)) {
      fs.rmSync(dst, {force: true});
    }
  }
  if (backup.hadRefinedBlend) {
    fs.mkdirSync(path.dirname(refinedBlendPath), {recursive: true});
    fs.copyFileSync(path.join(backup.backupDir, 'frontier-assets.blend'), refinedBlendPath);
  }
}

export async function runRebuildAtlas(argv = process.argv.slice(2)) {
  const allowedFlags = new Set(['--pack-only', '--dry-run', '--plan']);
  for (const arg of argv) {
    if (!allowedFlags.has(arg)) {
      throw new Error(`Unknown option: ${arg}. Supported flags: --pack-only, --dry-run, --plan`);
    }
  }
  const packOnly = argv.includes('--pack-only');
  const dryRun = argv.includes('--dry-run') || argv.includes('--plan');
  const plan = rebuildAtlasPlan({packOnly});
  if (dryRun) {
    console.log(JSON.stringify(plan, null, 2));
    return plan;
  }

  const project = fileURLToPath(new URL('../../', import.meta.url));
  const liveDir = path.join(project, 'src', 'assets3d');
  const refinedBlendPath = path.join(project, '.tools', 'art-refined', 'frontier-assets.blend');
  const backup = createBackup(project, liveDir, refinedBlendPath);
  console.log(`backed up ${backup.savedFiles.length} live file(s) to ${path.relative(project, backup.backupDir)}`);

  try {
    const total = plan.steps.length;
    for (const [index, step] of plan.steps.entries()) {
      console.log(`${index + 1}/${total} running ${step.id}`);
      if (step.kind === 'lod') {
        buildLod({directory: liveDir});
        continue;
      }
      await runNode(project, step.script, step.args);
      if (step.promoteFrom) {
        promote(project, path.join(project, step.promoteFrom), liveDir);
      }
    }

    const finalBlend = path.join(project, plan.finalEditableBlend);
    if (!fs.existsSync(finalBlend)) {
      throw new Error(`expected final editable blend at ${plan.finalEditableBlend}`);
    }
    fs.mkdirSync(path.dirname(refinedBlendPath), {recursive: true});
    fs.copyFileSync(finalBlend, refinedBlendPath);

    const summary = validateRebuiltCatalogue(liveDir);
    console.log(JSON.stringify(summary, null, 2));
    return summary;
  } catch (error) {
    console.error(`[art:rebuild] failed (${error.message}); restoring ${path.relative(project, backup.backupDir)}`);
    restoreBackup(backup, liveDir, refinedBlendPath);
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  runRebuildAtlas().catch(error => {
    console.error(`[art:rebuild] ${error.message}`);
    process.exitCode = 1;
  });
}
