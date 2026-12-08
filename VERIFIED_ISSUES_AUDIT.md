# Crowns of the Frontier — Verified QA Audit & Backlog

> **Audit Baseline:** Commit `0b6a6e2` (`main`, `v2.6.1`, Three.js `0.186.1`)  
> **Audit Date:** 2026-12-08  
> **Verification Method:** Every entry below was empirically verified directly against `HEAD` (`0b6a6e2`) via live Node.js `Simulation` runs, decoded GLB inspection (including live `buildingModel()` / `unitModel()` measurements), and direct source-code reads.

---

## Executive Summary

| Category | Count | Type |
|---|---:|---|
| **Already Fixed in `0b6a6e2` & Wonder Overhaul** | **7** | Resolved P0s & landmark overhaul (excluded from open backlog) |
| **A. Live Gameplay, Map & Fairness Bugs** | **17** | Open defects affecting live matches |
| **B. Live Terrain, Water, Shader & WebGPU Parity Bugs** | **13** | Open rendering / shader / UI defects |
| **C. Live 3D Asset, Scale & Animation Bugs** | **12** | Open model, scale & animation defects (`#31`, `#32` resolved) |
| **D. Raw Blender `.py` / `.glb` Source Defects** | **8** | Broken source assets currently masked by runtime patches (Jade Wonder resolved inside `#46`, `#47`) |
| **E. Pipeline, Performance, Dead Data & Doc Issues** | **11** | Build hygiene, bundle bloat & outdated documentation |
| **F. Missing World-Class AAA Features** | **12** | Enhancement roadmap (not broken code) |
| **Total Open Items** | **73** | **61 defects / cleanup + 12 AAA features** |

---

## Already Fixed & Pushed in `0b6a6e2`

These critical issues were already resolved, tested, committed, and pushed to `main` prior to this list:

- [x] **Timber bridge siege blockage** — Widened `spanRoadHalfWidth` (`3.6 → 4.8 m`) and `spanOuterHalfWidth` (`4.8 → 6.0 m`) in [src/bridge-layout.js](src/bridge-layout.js#L33-L36) so rams, catapults, and trebuchets cross cleanly on the 2 m nav grid.
- [x] **Custom Battle 2-team water bank splits & `coast` dock overlaps** — Added opposite-bank placement and dock spacing in [src/custom-battle.js](src/custom-battle.js#L99-L202) and [src/custom-battle.js](src/custom-battle.js#L259-L266). Re-verified on `4v4 coast large` (seed `2026`): Team 1 = 4 West, Team 2 = 4 East, 8 docks, `27.8 m` minimum clearance.
- [x] **Duplicate 6th starting deposit when a vein is trapped** — Unfortified custom matches now relocate trapped starting deposits instead of appending extras ([src/battlefield-start.js](src/battlefield-start.js#L166-L197)).
- [x] **Crushed-black `volcanic` / `emberroad` lighting** — Lifted charcoal basalt palettes/tints with WebGL2/WebGPU parity in [src/terrain-biomes.js](src/terrain-biomes.js#L23), [src/terrain-biomes.js](src/terrain-biomes.js#L36), [src/terrain-surface.js](src/terrain-surface.js), [src/render-nodes.js](src/render-nodes.js#L238), and [src/render-nodes.js](src/render-nodes.js#L296).
- [x] **Destructive `npm run art:rebuild`** — Rebuilt as an atomic 14-stage canonical pipeline with manifest/revision validation, `--dry-run`, and automatic backup/restore on failure ([scripts/blender/rebuild-atlas.mjs](scripts/blender/rebuild-atlas.mjs)).

---

## A. Live Gameplay, Map & Fairness Bugs (17)

- [ ] **1. Phantom high-ground combat bonus on flat starting bases**  
  [src/terrain-elevation.js](src/terrain-elevation.js#L43) reads raw unflattened `broadRelief()`, ignoring settlement flattening (`y = 0.65` in [src/landscape.js](src/landscape.js#L31-L38)). Within `18 m` of P0's visually flat Town Center (seed `2026`), units trigger full **`1.25×` / `0.85×` (+25% / −15%)** damage swings on `highland` (`Δ10.38`), `ironpass` (`Δ9.12`), and `volcanic` (`Δ8.45`), and partial swings on `waterfallgorge` (`1.179× / 0.872×`), `arid` (`1.135× / 0.903×`), and `highlands` (`1.131× / 0.907×`).
- [ ] **2. Elevation vision bonus compares against map origin `(0, 0)`**  
  [src/simulation.js](src/simulation.js#L958-L959) grants `+2` vision relative to `tacticalHeight(..., 0, 0)`, making bonuses depend on random center elevation instead of local surroundings.
- [ ] **3. 1v1 Skirmish P0 always gets more starting stone/food than P1**  
  P1's shifted buildings collide with mirrored resource drops ([src/simulation.js](src/simulation.js#L279-L286)). On seed `2026` (`large`), **P0 > P1 on all 29 / 29 public maps** (`18,000 vs 10,800` on 27 maps, `−40%`; `35,600 vs 28,400` on 2 maps) and **more food on 28 / 29 maps**. Across seeds `2020–2029` on `highlands`: P0 wins **6/10** (worst: seed `2024`, `18,000 vs 7,200`, `−60%`), 4 ties, P1 wins **0/10**.
- [ ] **4. Unmirrored local gold/stone in Custom 4v4**  
  On `highlands` `spacious` `4v4` (seed `2026`, `< 45 m` from start), gold ranges **`22,000–53,600`** (`2.4×` spread) and stone ranges **`22,000–44,400`** (`2.0×` spread).
- [ ] **5. Biome resource scarcity is dead code (deserts/volcanoes have more trees than meadows)**  
  [src/simulation.js](src/simulation.js#L298-L299) produces negative `extra` when `factor < 1`, so `for (i = 0; i < extra; i++)` never removes trees. On seed `2026` (`large`): `arid` (**582** trees), `volcanic` (**582**), `emberroad` (**579**), and `tundra` (**620**) all spawn *more* trees than `highlands` (**530**).
- [ ] **6. `canyon` mines spawn with zero collision checks**  
  [src/simulation.js](src/simulation.js#L291) places 18 mines unconditionally (`addNaturalResource` delegates straight to `addResource` at [src/simulation.js](src/simulation.js#L354)). Seed `2026` yields **`27` overlapping pairs (`< 2.2 m`)** map-wide on `large`/`spacious` (`7` in the central corridor `|x| < 35, |z| < 85`; `21` central / `26` total at `160 m`).
- [ ] **7. Endless Siege on `coast` spawns a stray enemy dock & fleet**  
  [src/frontiers.js](src/frontiers.js#L55) omits `'endless'` from its owner-1 skip guard, spawning `building:dock`, `fishingboat`, `galley`, and `transport` for owner `1`.
- [ ] **8. Double-dipped starting minerals on `timbervale` & `bastion`**  
  Within `42 m` of P0's TC (seed `2026`): `highlands` has `18,000` gold / `18,000` stone, while `timbervale` has **`35,600` / `35,600`** and `bastion` has **`31,200` / `35,600`**.
- [ ] **9. Off-center timber bridges**  
  All three `z = 46` timber spans sit shifted west of the river curve: `waterfallgorge` overhangs **`9.36 m` W vs `1.44 m` E**, `templelagoon` **`8.28 m` W vs `3.32 m` E**, and `frostfallsiege` **`6.58 m` W vs `3.82 m` E**.
- [ ] **10. Zero fish on 3 water maps & 2 naval campaign missions**  
  `valley`, `frostfallsiege`, and `ironfall` always spawn **`0` fish**; `campaign14` (`rivers`) and `campaign16` (`waterfallgorge`) also have **`0` fish**.
- [ ] **11. Unharvestable fish in Chapter XX (`limestonevale-ridge`)**  
  Spawns **`12` fish shoals**, even though docks are disabled on Limestone Vale ([src/frontiers.js](src/frontiers.js#L99)).
- [ ] **12. Bridges block ships without multi-basin waterway checks**  
  [src/simulation.js](src/simulation.js#L500) returns `isWater = false` under bridges (splitting rivers into disconnected segments for ships), yet the `waterwayRegion()` fishing check only runs on `archipelago` ([src/frontiers.js](src/frontiers.js#L119)).
- [ ] **13. Decorative landmarks & props are non-solid ghosts**  
  Waterfalls, rapid rocks, ice floes, stepped jungle temples ([src/frontier-features.js](src/frontier-features.js#L196-L310)), and `sim.battlefieldProps` (stakes, tents, campfires, braziers) do not block unit pathing or building placement.
- [ ] **14. Skirmish misses deer herds that spawn in Custom Battle**  
  On seed `2026` (`large`), `tundra`, `highland`, `archipelago`, `ironpass`, `coast`, and `canyon` spawn **`0` deer** in Skirmish vs **`20–25` deer** in Custom `2v2`.
- [ ] **15. Wild boar stops hurting villagers once they drop to `≤ 10` HP**  
  Both combat branches guard with `if (hunter.hp > 10)` ([src/wildlife.js](src/wildlife.js#L290), [src/wildlife.js](src/wildlife.js#L337)), so a boar can never kill a villager (review whether intentional safety cap or balance defect).
- [ ] **16. Quick Multiplayer omits `mapSize`**  
  [src/main.js](src/main.js#L1322-L1323) creates quick rooms with `{mode, map, seed}` only (no map-size selector), falling back to the legacy `160 m` default.
- [ ] **17. Overworld Chapter XX pin floats in open ocean**  
  `campaign20` sits at `{x: 830, y: 100}` ([src/campaign-map-data.js](src/campaign-map-data.js#L124)), ~80 px outside the NE `mainCoast` shoreline curve in [src/campaign-map-ui.js](src/campaign-map-ui.js#L21); `ATLAS_LANDMARKS` ([src/campaign-map-data.js](src/campaign-map-data.js#L130-L138)) lists only 7 older regions (omitting Acts IV–V).

---

## B. Live Terrain, Water, Shader & WebGPU Parity Bugs (13)

- [ ] **18. Broken triplanar cliff normal basis + stretched top-down `rockArm`**  
  Both WebGL2 ([src/terrain-surface.js](src/terrain-surface.js#L327-L339), [src/terrain-surface.js](src/terrain-surface.js#L355)) and WebGPU ([src/render-nodes.js](src/render-nodes.js#L329-L338)) blend X/Z rock normal samples using the horizontal plane tangent basis without axis swizzle, skewing vertical cliff lighting, and sample `rockArm` planar top-down.
- [ ] **19. Late-streamed PBR texture overwrites `arid` cliff caps to pale green**  
  [src/surface-assets.js](src/surface-assets.js#L176) overwrites `arid`'s sandy `0xf0ba6e` tint ([src/terrain-details.js](src/terrain-details.js#L337)) with `0xdbe6cc`.
- [ ] **20. Late-streamed PBR skips `ridgeCapMesh` & cloned landmark materials**  
  [src/surface-assets.js](src/surface-assets.js#L155-L179) only reads `cliffCapMesh?.material` (so if there are no isolated standalone cliffs, `ridgeCapMesh` stays untextured), and never updates cloned `rock` materials created in `makeLandmarkMesh()` for `waystone`, `ruin`, and `spire` ([src/terrain-details.js](src/terrain-details.js#L474)).
- [ ] **21. Timber bridges render as squashed stone bridges**  
  [src/bridge-art.js](src/bridge-art.js#L111-L152) clones stone `frontier-bridge.glb` unconditionally. The authored **`bridge:timber` (`2,824` tris)** inside `frontier-epic-props.glb` has **0 runtime references** in `src/`.
- [ ] **22. Jungle trees get double fog & skip wind, tint, and `:far` LOD**  
  [src/models-3d.js](src/models-3d.js#L526-L545) calls `shadeBattlefieldFog()` on `jungleLeaf`/`jungleTrunk`, and [src/realm-3d.js](src/realm-3d.js#L124) wraps cloned materials in `shadeBattlefieldFog()` a second time. `tree:jungle:0..3` in `frontier-epic-props.glb` also lack `:far` variants.
- [ ] **23. Missing `WATER_PALETTES` for `valley` and legacy `limestonevale`**  
  Both are omitted from [src/water-surface.js](src/water-surface.js#L6-L24), falling back to muddy grey-green `river` (`0x838268` / `0x344f3f`), while dry maps (`volcanic`, `sunderedpass`, `deepwoodravine`) have unused entries.
- [ ] **24. Biome-art cross-wiring**
  - `mountain:arid` **does not exist** in `frontier-biome-art.glb`; `arid` falls back to `mountain:meadow` ([src/biome-art.js](src/biome-art.js#L139), [src/biome-art.js](src/biome-art.js#L149)).
  - `isAridBiome()` returns `true` for `volcanic` and `emberroad`, spawning `bush:arid` on ash maps ([src/biome-art.js](src/biome-art.js#L156)).
  - Legacy `desert` (*"Sunlit meadows"*, green `#6a8e4e` in [src/terrain-biomes.js](src/terrain-biomes.js#L14)) receives `'arid'` cliffs/bushes/props ([src/biome-art.js](src/biome-art.js#L97), [L103](src/biome-art.js#L103), [L132](src/biome-art.js#L132), [L156](src/biome-art.js#L156)).
  - `templelagoon` is omitted from coastal checks in [src/terrain-layout.js](src/terrain-layout.js#L206) and [src/terrain-details.js](src/terrain-details.js#L116).
- [ ] **25. Multi-bridge pier wakes ignored**  
  [src/landscape.js](src/landscape.js#L134) uses `.find(s => s.center === channel.center)`, skipping off-center and secondary bridges.
- [ ] **26. Drifting ice floes run framerate-dependent (`0.016`)**  
  [src/frontier-features.js](src/frontier-features.js#L491) advances `item.z += item.speed * .016` and `rotation.y += 0.0015` instead of using `dt`, so high-refresh monitors drift faster.
- [ ] **27. Cape wind reads nonexistent `weatherState.intensity`**  
  [src/world-polish.js](src/world-polish.js#L91) reads `view.weatherState?.intensity`, but `weatherAt()` ([src/weather.js](src/weather.js#L109)) returns `.amount`, so storms never affect cape sway.
- [ ] **28. `TerrainDetails` has no `dispose()` method**  
  Confirmed across all 762 lines of [src/terrain-details.js](src/terrain-details.js#L730-L762) (only disposes empty geometries during initialization).
- [ ] **29. WebGL2 vs. WebGPU TSL terrain shader drift**  
  In [src/render-nodes.js](src/render-nodes.js):
  - Drops the 3rd macro grass albedo octave ([L199](src/render-nodes.js#L199) vs WebGL2 [src/terrain-surface.js](src/terrain-surface.js#L185-L188)).
  - Drops the 2nd normal-map octave for grass & soil ([L327-L328](src/render-nodes.js#L327-L328) vs [src/terrain-surface.js](src/terrain-surface.js#L317-L322)).
  - Drops plaza cobblestone `dFdx/dFdy` bump ([L333](src/render-nodes.js#L333) vs [src/terrain-surface.js](src/terrain-surface.js#L337-L338)).
  - Uses a simpler 1-harmonic volcanic fissure warp `* 0.42` ([L285](src/render-nodes.js#L285) vs 2-harmonic `* 0.58` at [src/terrain-surface.js](src/terrain-surface.js#L250-L254)).
  - Samples all layers unconditionally instead of weight-branching (`> 0.005`).
  - Gates rain wetness roughness inside `if (u.grassArm.value)` ([L335-L346](src/render-nodes.js#L335-L346)), disabling wet roughness on Medium/Low.
  - Computes wind wave displacement in `positionLocal` ([L79-L84](src/render-nodes.js#L79-L84)) without instance-rotation correction.
- [ ] **30. Minimap & preview omissions**  
  [src/minimap.js](src/minimap.js#L25-L28) never paints roads or Chapter XX's custom `VALE_ART` cliffs (only `sim.barriers`) and draws a clamped rectangle instead of a camera trapezoid ([L241-L252](src/minimap.js#L241-L252)). Live map preview omits berries, wildlife, fish, shrines, relics, and walls ([src/sim-worker-protocol.js](src/sim-worker-protocol.js#L587) filters only `['wood','gold','stone']`). Thumbnail previews hardcode `wSize = 160` ([src/map-preview.js](src/map-preview.js#L388)).

---

## C. Live 3D Asset, Scale & Animation Bugs (12 open, 2 resolved)

- [x] **31. Keeps are taller than Wonders on all 5 civilizations** *(Resolved via Blender 4.5 LTS 5-Wonder overhaul)*  
  All 5 Wonders now tower **`+4.42` to `+6.34 m` above their own Imperial Keeps** (within a `0.50 m` cross-civ spread, without shrinking Keeps) with BVH Vertex AO, `0` degenerate tris, native 360° `team` color, `1` animated fluttering `flag` mesh, and `2` packed draw calls each (`tests/wonder-models.test.js`):
  - **Alder (*Cathedral of the Dawn*, `aoe-cathedral-v1`):** `22.25 m` vs Keep `16.60 m` (**`+5.65 m`**, `5,564` hi / `2,688` lo raw tris, `5,576` live)
  - **Sunward (*Golden Sun Spire*, `aoe-sultanate-v1`):** `22.42 m` vs Keep `18.00 m` (**`+4.42 m`**, `6,300` hi / `2,532` lo raw tris, `6,312` live)
  - **Raven (*Obsidian War Obelisk*, `raven-stave-landmarks`):** `22.25 m` vs Keep `17.52 m` (**`+4.73 m`**, `5,332` hi / `1,836` lo raw tris, `5,344` live)
  - **Ironhold (*Colossus of the Forge*, `aoe-ironhold-wonder-v1`):** `22.15 m` vs Keep `15.81 m` (**`+6.34 m`**, `5,292` raw/live tris)
  - **Jade (*Heavenly Dragon Pagoda*, `aoe-jade-wonder-v1`):** `22.65 m` vs Keep `17.02 m` (**`+5.63 m`**, `13,688` raw / `13,832` live tris)
  *(Note: secondary House/Workshop vs TC heights on Alder/Raven remain part of general scale polish.)*
- [x] **32. Raven Wonder is ~20 primitive Three.js blocks** *(Resolved via Blender 4.5 LTS `regional-wonders` pipeline)*  
  [src/authored-assets.js](src/authored-assets.js#L352) now loads the bespoke Blender `building:wonder:raven:0` (*Obsidian War Obelisk*, `5,332` Near / `1,836` Low tris) authored in [scripts/blender/author-regional-wonders.py](scripts/blender/author-regional-wonders.py) and built by `npm run art:wonders` / `rebuild-atlas.mjs`. *(Dead `sun`/`raven` branches inside `makeRegionalLandmark()` in [src/regional-building-details.js](src/regional-building-details.js#L189-L278) remain unused fallback code.)*
- [ ] **33. Feudal → Castle (`Age 1 → Age 2`) buildings shrink slightly in height**  
  Live `buildingModel()` shrinks on `dock:alder` (`5.18 → 5.00 m`), `mine:alder` (`3.77 → 3.59 m`), `camp:sun` (`4.63 → 4.60 m`), `dock:raven` (`5.55 → 5.27 m`), `mine:raven` (`3.87 → 3.59 m`), `mill:iron` (`8.14 → 7.74 m`), and `dock:jade` (`4.85 → 4.47 m`). *(Also `monastery:jade` `10.70 → 7.85 m`, `workshop:jade` `6.76 → 6.16 m`, and `wonder:raven` `11.76 → 10.53 m` if evaluated at Age 1.)*
- [ ] **34. Zero Castle → Imperial geometric growth on 15 Ironhold & 15 Jade buildings**  
  Only `towncenter` has separate `:2` and `:3` GLB models; the other 15 bespoke buildings share one `:0` model and return early before `applyArchitectureAge()` / `strengthenArchitecture()` ([src/authored-assets.js](src/authored-assets.js#L359-L430)).
- [ ] **35. `crownBombardTower()` and `skirmisher` buckler are dead code**  
  Early returns for `frontier-tactical-depth.glb` templates at [src/authored-assets.js](src/authored-assets.js#L282-L287) and [L341-L346](src/authored-assets.js#L341-L346) prevent `skirmisher` buckler attachment (`L292-L306`) and all 3 `crownBombardTower()` call sites (`L362`, `L397`, `L476`) from executing when that GLB is loaded.
- [ ] **36. Mounted rider head animated by `Horse_Head` + missing mounted units**  
  [src/skeletal-skinning.js](src/skeletal-skinning.js#L17) maps `case 'head'` to `Horse_Head` for riders, and [L14](src/skeletal-skinning.js#L14) omits `firelancer`, `paladin`, and `hero_{alder,sun,raven,jade}` from its mounted check.
- [ ] **37. Unused skeletal rig clips, dropped `die` translation, unmapped bones & discarded skins**  
  `extractClipBank()` ([src/skeletal-skinning.js](src/skeletal-skinning.js#L67-L118)) discards the two `SkinnedMesh` capsule proxies (`1,728` tris) and skips non-quaternion tracks ([L86](src/skeletal-skinning.js#L86), dropping `die` root `.translation`). `resolveUnitClip()` ([L161-L174](src/skeletal-skinning.js#L161-L174)) **never samples `attack` or `gather`** (2 of 8 clips), and **10 / 27 bones** (`Pelvis`, `Spine`, `Neck`, `Horse_Pelvis`, `Horse_Chest`, `Horse_Neck`, `Horse_*_Lower`) are unmapped.
- [ ] **38. Imperial Paladin & Fire Lancer are `0.62 m` shorter than Castle Knight**  
  Only `unit:knight` receives `fitWarhorse()` ([src/character-dress.js](src/character-dress.js#L73-L74)). Raw/live heights: `knight` **`4.33 m`**, vs `paladin` **`3.71 m`** and `firelancer` **`3.71 m`**. (Mounted heroes measure `4.52 m` but also lack `fitWarhorse()`.)
- [ ] **39. Weaker live Trebuchet replaces higher-detail shadowed model**  
  Live `unit:trebuchet` (`frontier-jade-heroes.glb`) is **`1,488` tris (`12` team tris)**, while a **`4,508`-tri (`72` team tris)** solid-timber trebuchet sits shadowed under `unit:catapult` inside `frontier-near.glb`.
- [ ] **40. Castle Age unit upgrades have zero visual change**  
  `pikeman`, `longswordsman`, `crossbowman`, and `cavalier` all set `visualKey: null` in `UNIT_UPGRADE_LINES` ([src/unit-upgrades.js](src/unit-upgrades.js#L19-L34)).
- [ ] **41. `GARMENT_TINT` & `HORSE_COAT` omit all supplementary units**  
  [src/unit-palette.js](src/unit-palette.js#L8-L34) only defines tints for the 12 base units and 3 base mounts (`knight`, `scout`, `outrider`).
- [ ] **42. `fishingboat` has minimal team readability & `tradecog` reuses `transport`**  
  `unit:fishingboat` (`1,748` tris) has **`0` `team` tris** and only **`8` `teamRoof` tris**; `tradecog` sets `model: 'transport'` in [src/data.js](src/data.js).
- [ ] **43. Degenerate (zero-area, `< 1e-8`) triangles baked into buildings & units**
  - **Buildings:** `barracks:{alder,raven}:0` (**26** each), `stable:{alder,raven}:0` (**8** each).
  - **Units (23 models):** `villager` (`26–28`), `scout`/`outrider` (`50`), `swordsman` (`40`), `king`/`sentinel` (`38`), `knight` (`36`), `marksman` (`12`), `archer`/`monk` (`10`), `chukonu`/`arbalester`/`skirmisher` (`28`), and **72 each** on `firelancer`, `paladin`, and `hero_{alder,sun,raven,jade}`.
- [ ] **44. Bloated farm geometry & pale matte `iron` material**  
  `building:farm:{alder,sun}:0` = **`6,642` tris** each, `farm:raven:0` = **`7,026` tris** (more than a Barracks). Global `iron` material is pale blue-grey `0x8a9ba0` (`metalness: 0.45`, [src/world.js](src/world.js#L95)).

---

## D. Raw Blender `.py` / `.glb` Source Defects Currently Masked at Runtime (8)

*Players currently see runtime patches in [src/regional-building-details.js](src/regional-building-details.js) or bypass flags instead of clean exported GLBs.*

- [ ] **45. `steepenRoof()` global-lowest-eave latent trap**  
  [src/architecture-age.js](src/architecture-age.js#L53-L78) scales all roof vertices around one lowest `eave`, lifting a `+3.2 m` upper roof by `+1.216 m`. Bypassed on `monastery:{alder,raven}:0` ([src/authored-assets.js](src/authored-assets.js#L470)) and `keep:{raven,sun}:0` / `monastery:sun:0`; legacy `tower:{alder,raven}:0` still shifts `0.092 m`.
- [ ] **46. Jade GLB has `0` team tris on 9 / 16 Castle/Imperial buildings** *(was 10/16; `wonder:jade:0` fixed with `400` native 360° `team` tris)*  
  `house`, `workshop`, `blacksmith`, `monastery`, `mill`, `camp`, `mine`, `tower`, and `dock` in [scripts/blender/author-jade-heroes.py](scripts/blender/author-jade-heroes.py#L774-L930) / `frontier-jade-heroes.glb`. Masked only on `±Z` faces by static box banners (`addRegionalBanners`, [src/regional-building-details.js](src/regional-building-details.js#L137-L155)); `±X` flanks stay un-bannered.
- [ ] **47. Jade has `0` animated flags in GLB (27 / 29 live models)** *(was 28/29; `wonder:jade:0` now exports 1 native animated `flag` mesh)*  
  Only `keep:jade:0` (runtime `cloth3d` banner in [src/regional-building-details.js](src/regional-building-details.js#L84-L93)) and `wonder:jade:0` (native GLB flag) animate flags.
- [ ] **48. Ironhold Mill GLB sails are unrotated**  
  Both `mill:iron:1` and `mill:iron:0` in [scripts/blender/author-ironhold.py](scripts/blender/author-ironhold.py#L1007-L1032) have axis-aligned rotor canvas normals; replaced at runtime by primitive box/cylinder sails in `rebuildRegionalMill()` ([src/regional-building-details.js](src/regional-building-details.js#L40-L64)).
- [ ] **49. Jade Mill GLB cross clips into its own roof**  
  `mill:jade:1` (`1.42 m` clip) and `mill:jade:0` (`1.45 m` clip) in [scripts/blender/author-jade-heroes.py](scripts/blender/author-jade-heroes.py#L594-L604); replaced at runtime by generic European 4-arm sails.
- [ ] **50. Jade Dock GLB is built 90° sideways with shallow `-1.0 m` pilings**  
  [scripts/blender/author-jade-heroes.py](scripts/blender/author-jade-heroes.py#L627-L642). `addJadeDockPier()` ([src/regional-building-details.js](src/regional-building-details.js#L66-L82)) leaves the sideways wharf and `-1.0 m` pilings baked in and bolts on a primitive `+X` box jetty.
- [ ] **51. Ironhold Castle Mine GLB ore cart floats without wheels**  
  [scripts/blender/author-ironhold.py](scripts/blender/author-ironhold.py#L1378-L1381) (`y = [0.240, 0.920 m]`, `260` tris); patched underneath by `supportIronholdOreCart()` ([src/regional-building-details.js](src/regional-building-details.js#L95-L101)).
- [ ] **52. No `.blend` source files tracked for buildings, ships, siege, or terrain**  
  Only 5 `.blend` files exist in git (all under `art/figures/`; **`character-lineup.blend`** and **`knight.blend`** have **0 code/test references**). The master `.tools/art-refined/frontier-assets.blend` is gitignored ([.gitignore](.gitignore#L2)). Also `author-early-ages.py` emits `27` boxy `.moss()` calls.

---

## E. Pipeline, Performance, Dead Data & Documentation Issues (11)

- [ ] **53. 22.3%–28.2% dead / shadowed triangles shipped in all 4 base GLBs**  
  6 shadowed Age 0/1 TCs + 24 overridden trees (`frontier-trees.glb`) + shadowed `unit:catapult` + bare `unit:villager` *(note: `wonder:raven:0` is no longer shadowed as of the Wonder overhaul)*:
  - `frontier-near.glb`: **`115,340` / `517,438` (`22.3%`)**
  - `frontier-balanced.glb`: **`110,634` / `477,026` (`23.2%`)**
  - `frontier-low.glb`: **`64,412` / `244,376` (`26.4%`)**
  - `frontier-far.glb`: **`46,234` / `163,991` (`28.2%`)**
- [ ] **54. Unused `frontier-foliage.glb` (`433.3 KiB`, `25,112` tris)**  
  **0 runtime references** in `src/` (only 3 legacy tests: `balanced-foliage`, `mesh-precision`, `quality-catalogue`).
- [ ] **55. 10 active supplementary GLBs ship zero Low/Far LODs**  
  `early-ages`, `ironhold`, `jade-heroes`, `tactical-depth`, `imperial-wildlife`, `highlands-rock`, `epic-props`, `bridge`, `limestone-vale`, and non-tree props in `biome-art` (plus `hasDistinctFarUnit()` disables `:far` switching for supplementary units at [src/authored-assets.js](src/authored-assets.js#L242-L249)).
- [ ] **56. 3 GLBs lack Meshopt compression**  
  `limestone-vale.glb` (`2,099.1 KiB` / `2.05 MiB`), `frontier-skeletal-rigs.glb` (`143.0 KiB`), and `frontier-highlands-rock.glb` (`7.0 KiB`).
- [ ] **57. All 11 normal maps stay uncompressed 1K JPEGs**  
  `ktx2/` contains **`22` UASTC maps** (`color` + `arm`), **`0` normal maps** ([src/surface-assets.js](src/surface-assets.js#L24-L36), [src/assets3d/textures/ktx2/manifest.json](src/assets3d/textures/ktx2/manifest.json)).
- [ ] **58. 7 supplementary GLBs load unconditionally on startup**  
  While `bridge` and `ironhold` are match-gated, `biome`, `early-ages`, `jade-heroes`, `epic-props`, `tactical-depth`, `imperial-wildlife`, and `skeletal-rigs` always download at startup ([src/main.js](src/main.js#L232-L242)).
- [ ] **59. Unstaged builders & mismatched Blender env var**  
  Only 5 `build-*.mjs` scripts (`biome-trees`, `early-ages`, `epic-props`, `ironhold`, `meadow-trees`) support `--apply` staging; the rest overwrite directly, and many omit `-vn 16` normal quantization. `build-limestone-vale.mjs` and `build-skinned-rigs.mjs` read **`BLENDER_EXE`** instead of **`BLENDER_BIN`**.
- [ ] **60. Legacy `build.mjs` still invokes superseded `build-siege.mjs`**  
  ([scripts/blender/build.mjs](scripts/blender/build.mjs#L64); overridden later only when running `rebuild-atlas.mjs`).
- [ ] **61. Unused `buildEnvironmentTexture()` (`scene.environment = null`)**  
  [src/sky-atmosphere.js](src/sky-atmosphere.js#L45) and [L82](src/sky-atmosphere.js#L82) clear `scene.environment`, leaving water and metals without real IBL cubemap reflections.
- [ ] **62. `npm test` dirties 3 tracked JSON artifacts**  
  Running `npm test` modifies `artifacts/balanced-foliage-batching.json`, `artifacts/balanced-foliage-geometry.json`, and `artifacts/shared-trees-precision.json`.
- [ ] **63. Stale documentation, comments & broken link**
  - [building_models_audit.md](building_models_audit.md#L32) embeds stale pre-`4503e3f` [artifacts/regional-building-castles.jpg](artifacts/regional-building-castles.jpg).
  - [CHARACTER_SURFACES.md](CHARACTER_SURFACES.md#L15) links to missing `QUALITY_TARGETS.md`.
  - [BRIDGE_ART.md](BRIDGE_ART.md#L5) reports `9,728` tris (actual `frontier-bridge.glb`: **`6,764` tris**).
  - [ROADMAP.md](ROADMAP.md#L11) lists outdated totals (`14` maps, `10` chapters, `3` civs).
  - [AI_AND_MAP_DESIGN.md](AI_AND_MAP_DESIGN.md#L17) claims *"no new high-ground combat bonus"* despite `highGroundMultiplier()`.
  - [ART_PIPELINE.md](ART_PIPELINE.md#L3), [L17](ART_PIPELINE.md#L17), and [SIEGE_ART_DESIGN.md](SIEGE_ART_DESIGN.md#L7) reference outdated byte counts, 14 KTX2 maps, and `author-siege.py`.
  - [src/authored-assets.js](src/authored-assets.js#L34) comment says `39% fewer` triangles (actual [src/assets3d/lod.json](src/assets3d/lod.json): **`32.17%`**).
  - [scripts/blender/author-early-ages.py](scripts/blender/author-early-ages.py#L5) docstring says `47` assets (actual: **`48`**).
  - [scripts/blender/author-skinned-rigs.py](scripts/blender/author-skinned-rigs.py#L4) docstring says `6` clips (actual: **`8`**).

---

## F. Missing World-Class AAA Features to Implement (12)

*Architectural & content enhancements (not broken code) required to move visuals and maps from indie/early-AA (~6.0/10) toward AAA RTS standards (*AoE2:DE / AoE4 / Anno 1800*).*

- [ ] **64. Adaptive terrain, mask & grass scaling on large maps (`480–560 m`)**  
  Fixed `160×160` (`112²` Low) terrain grid ([src/landscape.js](src/landscape.js#L353)), `1536²` (`768²` Low) macro `groundMap` ([L166](src/landscape.js#L166)), `768²` (`512²` Low) `roadMask` ([src/terrain-surface.js](src/terrain-surface.js#L9)), and **`4,800`-tuft hard cap** with wildflowers disabled (`this.accents = null`, [src/ground-cover.js](src/ground-cover.js#L246), [L260](src/ground-cover.js#L260)).
- [ ] **65. Cascaded Shadow Maps (CSM) + SSAO/GTAO + real water reflections**  
  Currently a single `2048²` (`1024²` Med, off Low) shadow map ([src/world.js](src/world.js#L94)), no ambient occlusion pass, and no planar/SSR/cubemap water reflections.
- [ ] **66. Biome PBR variety & 2K textures**  
  **24 / 31** map IDs share the same `1024×1024` `leafy_grass` set (`4` snow, `2` volcanic, `1` sand; [src/surface-assets.js](src/surface-assets.js#L48-L55)). `limestone-vale.glb` embeds only 1 albedo atlas (no normal/ARM map).
- [ ] **67. Distinct per-biome cliff/prop silhouettes & textured resources**  
  In `frontier-biome-art.glb` (0 embedded textures), `cliffwall`, `cliffcap`, `mountain`, `bush`, `ruin`, `waystone`, and `fallenlog` share **identical triangle counts/topologies** across biomes — only `spire` (`288–336` tris) differs. Stone/gold ore models remain smooth blobs vs [art/terrain-concepts/01-meadow-rivers.jpg](art/terrain-concepts/01-meadow-rivers.jpg).
- [ ] **68. Alpha-card foliage with GPU wind**  
  Trees are solid low-poly vertex-colored shells swayed via CPU matrix updates instead of alpha-card leaves + subsurface scattering + GPU vertex wind.
- [ ] **69. Automatic dynamic town roads & persistent battle decals**  
  Only starting plazas get cobblestone; player-built expansions spawn no dirt roads/yards, and battle craters use tiny `64×64` transient textures ([src/battle-effects.js](src/battle-effects.js#L881)).
- [ ] **70. True regional architecture & clone cleanup**  
  `wall` (`352` tris), `gate` (`3,960` tris), and `mine` (`3,610` tris) are **identical triangle/vertex clones** across `alder`/`raven`/`sun`; Raven's `camp`/`tower` are exact Alder clones (`wonder:raven:0` is now bespoke *Obsidian War Obelisk*) and its other non-keep buildings are Alder meshes plus ~130–400 tris of bolted-on trim. `building:bombard` (`2,016` tris) is shared European across all 5 civs.
- [ ] **71. True continuous skinned meshes, regional units & leg-animated wildlife**  
  All human/mounted units are detached rigid parts ([art/figures/character-lineup.png](art/figures/character-lineup.png)); shared units and mounts have no civ silhouettes (no camels/elephants); only 4 land wildlife models (`sheep`, `boar`, `deer`, `doe`) with **0 leg animation joints** (`motions: []`), and no wolves/predators/3D birds.
- [ ] **72. Expanded siege & naval roster**  
  Only 3 siege units (`ram`, `catapult`, `trebuchet`; no bombard cannon) and 4 European ship hulls (no Fire Ship, Demolition Ship, Cannon Galleon, or civ-specific sails/hulls).
- [ ] **73. True 2D water & unique biome barrier generators**  
  All 10 public water maps (+ 2 internal vale IDs) use 1D vertical N–S sinusoidal strips ([src/map-water.js](src/map-water.js#L6-L19)). **8 maps** (`highlands`, `valley`, `desert`, `winter`, `rivers`, `riverland`, `archipelago`, `coast`) have `0` barriers; `arid`/`volcanic`/`tundra`/`highland` share one `else if` generator ([src/terrain-barriers.js](src/terrain-barriers.js#L1165-L1170)) producing two identical 107-barrier pairs (`arid === volcanic`, `tundra === highland`).
- [ ] **74. Bespoke campaign maps & missing `arid` chapter**  
  **19 / 20** campaign missions reuse skirmish heightfields (4 of the first 5 use default `highlands`; Ch. XI–XII both use `ironpass`; Ch. I–XIV have **`0` props, `0` wildlife, and `0` relics**). There are **`0` `arid` missions**, and the sole bespoke map (`limestonevale-ridge`, Ch. XX) is hidden from Skirmish/Custom.
- [ ] **75. Custom Battle QoL & Map / Scenario Editor**  
  [src/custom-battle-ui.js](src/custom-battle-ui.js#L18) lacks a **`1v1` preset button**, **Randomize Seed** button (defaults to `2026` at [src/main.js](src/main.js#L108)), **Random Map / MegaRandom**, Nomad start, Team Bank toggle, drag-to-swap spawns, and any map/scenario editor.

---

## Earlier Audit Claims Corrected by Direct Re-Verification

| Item | Earlier Audit Note | Exact Verified Value on `0b6a6e2` |
|---|---|---|
| 1v1 P0 > P1 stone skew (seed `2026`) | "16+ maps" | **29 / 29** public maps (27 at `18k vs 10.8k`, 2 at `35.6k vs 28.4k`) |
| `arid` / `volcanic` tree counts | `569` / `568` | **`582` / `582`** (`emberroad`: `579`, `tundra`: `620`, vs `highlands`: `530`) |
| `canyon` `< 2.2 m` mine overlaps | "27 central pairs" | **`27` map-wide** (`7` central on `large`/`spacious`; `21` central / `26` total at `160 m`) |
| Shared 107-barrier layouts | "All 4 exact same" | Same generator; two exact pairs: **`arid === volcanic`** & **`tundra === highland`** |
| Keep > Wonder civ count | "4 of 5 civs" | **5 / 5** live `buildingModel()` (`alder` `16.60 > 16.56 m` is near-tied; other 4 stark) |
| Feudal → Castle `dock` shrink | "Jade/Iron/Sun" | Shrinks on **`alder`, `raven`, `jade`** (not `sun` or `iron`), plus `mine:{alder,raven}`, `camp:sun`, `mill:iron` |
| Mounted heights vs Knight (`4.33 m`) | Grouped heroes w/ short paladin | **`paladin` & `firelancer` = `3.71 m`** (`−0.62 m`); `hero_*` = **`4.52 m`** (still lack `fitWarhorse()`) |
| `fishingboat` team tris | "8 team tris" | **`0` `team` + `8` `teamRoof`** tris (`1,748` total) |
| Single-LOD supplementary GLBs | "11" | **10** active GLBs (`frontier-foliage.glb` is unused; `frontier-trees.glb` has `:far`) |
| Startup GLB fetches | "Unconditional" | **`bridge` & `ironhold` are gated**; the other **7** load unconditionally |
