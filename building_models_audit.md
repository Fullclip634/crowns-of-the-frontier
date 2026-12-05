# Crowns of the Frontier — Complete 3D Building Models Audit (All 5 Civilizations × All 4 Ages)

> [!IMPORTANT]
> **Audit Scope & Methodology**: Every playable civilization (**5 civs**: Alder Kingdom, Sunward Sultanate, Raven Clans, Ironhold Vanguard, Jade Empire) × every age (**4 ages**: Frontier, Feudal, Castle, Imperial) × every building class (the baseline counted **400 civ/age/building slots** and **173 distinct authored GLB templates**; automatic corner towers are a wall variant) was audited through three independent passes (baseline commit `411a83d`, line references updated to `e78f4f8`):
> 1. **Quantitative Mesh & Runtime Audit**: Decoded all 5 building GLB catalogues (`frontier-near/balanced/low/far.glb`, `frontier-early-ages.glb`, `frontier-ironhold.glb`, `frontier-jade-heroes.glb`, `frontier-tactical-depth.glb`) through the game's actual `authoredBuilding()` + `packBuildingModel()` pipeline to verify exact triangle counts, LOD tiers, heights, footprint-to-collision ratios, slope-grounding skirts, degenerate triangles, team-color surface area, and animated joints.
> 2. **Visual Studio Inspection (37 Rendered Plates)**: Rendered every civilization, age, building, cross-civ Castle/Wonder comparison, Town Center age progression, and Blue-vs-Red mirror team-color test using the game's real Three.js PBR shaders, AgX tone mapping, and PBR texture maps (`medieval_blocks_05`, `old_wood_floor`, `painted_plaster_wall`, `roof_slates_02`), and visually inspected all 37 plates.
> 3. **Blender Authoring & Runtime Code Review**: Inspected all building authoring scripts (`scripts/blender/author-*.py`, `refine-catalogue.py`, `build-*.mjs`, `rebuild-atlas.mjs`) and runtime transformers (`src/authored-assets.js`, `src/architecture-age.js`, `src/structure-palette.js`).
>
## Current fixes and verification

The scorecards, severity labels, counts, and roadmap below describe the original review. The quality scores are editorial judgments. The original 37 render plates are referenced by that review and are not checked into the repository.

Commit `7a96bd5` applied pale Imperial stone to Bombard towers and Sunward masonry. Commit `e78f4f8` refined Sunward roof finishes and siege projectiles.

| Area | Current result | Verification |
|---|---|---|
| Jade ownership | Owner-colored banners mark the Castle and Imperial buildings that lacked clear ownership cues. | Both owners and opposing facades checked on affected templates. |
| Alder and Raven monastery | The authored spire-to-tower joins keep their original roof pitch through the late ages. | Castle/Imperial route preserves the roof geometry instead of applying the common pitch transform. |
| Jade and Ironhold mills | Four aligned canvas sails, an axle, and a timber mount replace the original rotors. | Six faction/age combinations checked through 16 rotation positions apiece. |
| Jade dock | The shoreline building remains fixed and the independent jetty points toward open water. | Compared the jetty angle with the coast simulation's berth direction and checked clear spawns for four ship types. The historical report concerns the visible pier. |
| Ironhold mining camp | The Castle and Imperial ore cart has four wheels and rails. | Parts sit under the cart on its authored axis. |
| Plinths and chimneys | Jade's monastery and wonder and Ironhold's wonder retain their authored bases. Alder and Raven blacksmith smoke uses the existing chimney. | Checked foundation metadata and the retained chimney outlet. |
| Age finishes and proportions | Jade plaster and late Raven timber retain their material. Alder's late Town Center keeps its timber trim. Height correction is limited to the affected regional buildings. | Checked representative Feudal-to-Castle height transitions and the existing early-age and Imperial surface tests. |
| Cultures and landmarks | Raven gains round-shield accents, a Blender-authored Nordic granite & stave-hall ringfort Castle (`building:keep:raven:0`) with flared Borgund gables, dragon-prow finials, overhanging hoardings, and watchtower gallery, plus a distinctive stave Wonder. Sunward gains a Blender-authored Mamluk/Timurid desert citadel Castle (`building:keep:sun:0`) with a pointed-arch pishtaq gatehouse, 8-pointed gold medallion, octagonal crenellated bastions, rear watch-minaret cupola, and fluted golden ogee dome. | Verified all four LOD tiers (`High/Balanced/Low/Far`), 2 draw calls per castle, grounded plinths (`-0.82m`), cultural `artRevision` metadata, and age-accurate masonry transitions in `tests/castle-model.test.js`, `tests/authored-assets.test.js`, and `tests/sunward-and-collapse-polish.test.js`. |

`tests/sunward-and-collapse-polish.test.js` contains the regional model regression checks. The remaining roadmap includes wider redesigns and art-build tooling work.

**In-game WebGL captures, High quality**

| Jade ownership and mill | Raven and Sunward Imperial Castles |
|---|---|
| ![Blue and red Jade houses with a lattice-sail mill between them](artifacts/regional-building-jade.jpg) | ![Raven stave Castle beside a pale stone Sunward Castle with a gold dome](artifacts/regional-building-castles.jpg) |

---

## 1. Executive Scorecard & Headline Diagnosis

### Overall Building Art Rating: **7.6 / 10** *(Strong Foundation, Uneven Generational Quality)*

| Civilization | Age 0: Frontier | Age 1: Feudal | Age 2: Castle | Age 3: Imperial | **Civ Average** | Overall Standing |
|---|---:|---:|---:|---:|---:|---|
| **The Sunward Sultanate (`sun`)** | 8.4 | 8.6 | **8.4** *(9.3 on re-authored)* | **8.3** *(9.1 on re-authored)* | **8.4 / 10** | **#1 — Crown Jewel** (dragged down only by 5 legacy Western European holdovers) |
| **The Alder Kingdom (`alder`)** | 8.4 | **9.0** | 6.9 | 6.2 | **7.6 / 10** | **#2 — Best Feudal, Weakest Imperial Polish** (floating monastery spires, 4.5/10 wonder) |
| **The Ironhold Vanguard (`iron`)** | 8.3 | 7.3 | 7.4 | 7.0 | **7.5 / 10** | **#3 — Distinct Citadel Identity, Needs Craft Pass** (broken mill sails, floating mine cart, zero Age 2→3 geo change) |
| **The Jade Empire (`jade`)** | 8.3 | 7.4 | 7.3 | 6.8 | **7.4 / 10** | **#4 — Gorgeous Pagoda Vision, Critical Gameplay Bugs** (zero team color on 10/16 Castle/Imp buildings, mill clipping, 90° dock bug) |
| **The Raven Clans (`raven`)** | 8.4 | 8.6 | **5.5** | **5.0** | **6.9 / 10** | **#5 — Severe Mid/Late-Game Identity Collapse** (Viking Feudal vanishes into purple Alder clones at Castle+) |
| **Game-Wide Age Average** | **8.4** | **8.2** | **7.1** | **6.7** | **7.6 / 10** | **Inverted Quality Curve** (details below) |

> [!WARNING]
> **Headline Diagnosis — The Inverted Age Quality Curve**:
> Across the entire game, average visual quality **declines** as players progress from **Frontier (8.4)** → **Feudal (8.2)** → **Castle (7.1)** → **Imperial (6.7)**. This is the exact inverse of the emotional arc a premier RTS should deliver: the game's newest, cleanest Blender authoring passes live in Frontier/Feudal (`author-early-ages.py`) and Sunward Castle (`author-sunward.py`), while the climactic Castle and Imperial Ages suffer from legacy Alder/Raven cottages, broken procedural age transforms (`steepenRoof`), missing Age 2→3 geometry on Ironhold/Jade, zero team color on Jade, and ununified European walls/gates/bombard towers.

### Scoring Rubric (AAA RTS Standard: AoE2:DE / AoE4 Bar)
- **Silhouette & Scale Hierarchy (25%)**: Instant gameplay recognition at RTS zoom, proper monument hierarchy (`Wonder > Keep > Monastery/TC > Military > Civic`), healthy footprint fill (`0.95x–1.25x` collision diameter).
- **Civilization Identity & Authenticity (25%)**: Unmistakable cultural architecture without jarring cross-civ clones or European wall/keep clashes.
- **Age Progression Cohesion (15%)**: Satisfying upward visual, geometric, and material growth across all 4 ages (never shrinking or stalling).
- **Craft, Detail & Geometry Hygiene (20%)**: Zero floating/clipping/unrotated geometry, clean normals/tris, slope-grounding skirts, coherent poly density, working animations (flags, spinning rotors, rising gates, oriented dock piers).
- **Gameplay & Shader Readability (15%)**: Instant Blue-vs-Red team readability in mirror matches, crisp PBR material contrast, and Low/Far LOD coverage.

---

## 2. Visual Studio Inspection Summary (Key Plates)

| Studio Comparison Plate | Key Visual Finding Confirmed in Rendered Pixels |
|---|---|
| **5-Civ Castle (Keep) Comparison (Age 2)** | Alder, Sunward, and Raven share a **100% vertex-identical Western European Norman Keep clone** (only banners change color); Ironhold Keep is distinct but slightly low-poly; Jade Keep is massively oversized (`1.25x` boost on an already large mesh), towering out of frame. |
| **5-Civ Wonder Comparison (Age 3)** | Sunward Wonder (**9.6/10**) is a Timurid/Mamluk dome masterpiece standing right beside Alder & Raven's **4.5/10** grey cube + smooth olive-yellow egg dome; Ironhold (`13.6m`) is dwarfed by its own Keep; both Ironhold & Jade Wonders suffer protruding flat square `foundation()` cobblestone slabs beneath octagonal stepped bases. |
| **Mirror-Match Team Color Test (Blue vs Red)** | **Jade Blue vs Red House and Monastery are 100% pixel-identical** (unreadable in mirror matches); even Jade Blue vs Red Keep differ only by two tiny gate strips. Ironhold Blue vs Red read immediately via `teamRoof` + animated banners. |
| **Town Center Evolution (Alder & Sunward, Ages 0→3)** | Sunward TC progression (**9.3/10**) is the gold standard across all 4 ages; Alder TC Age 3 loses dark timber contrast when `ageSurface()` promotes `4,670` `darkwood` tris to bright silver stone. |
| **Town Center Evolution (Ironhold & Jade, Ages 1→3)** | Strong silhouette escalation on both civs, but Jade Age 3 white plaster walls unexpectedly convert to grey European cobblestone via `ageSurface()`. |
| **Alder & Raven Imperial Landmarks** | Twin Monastery turret roof cones visibly **levitate ~1.2m detached in mid-air** above the masonry shafts (`steepenRoof()` bug); Bombard Tower (`11.1m`) is much shorter than Imperial Watchtower (`16.7m`). |
| **Ironhold Castle Civic** | Mill sails render as **4 unrotated horizontal canvas rectangles** floating awkwardly across 45° diagonal arms; Castle Mine ore cart hovers `0.24m` off the ground with zero wheels. |
| **Jade Castle Civic & Military** | Mill blades visibly **impale the overhanging green pagoda roof eave** as a bare dark-wood `+` cross; Dock is rotated 90° sideways and tiny (`0.84x` fill); Keep dwarfs Town Center right next to it. |

---

## 3. Critical Defects Registry (P0–P2)

### P0 — Broken Geometry, Visual Glitches & Gameplay-Breaking Defects

| ID | Defect | Affected Scope | Root Cause & Exact Code Link |
|---|---|---|---|
| **P0-1** | **Floating Detached Monastery Spire Roofs (~1.2m levitation)** | Alder & Raven Monastery (slight gap Age 2, severe floating cones Age 3) | `steepenRoof()` computes ONE lowest `eave` across all roof meshes (low nave at `y≈4.1m`) and scales turret cones at `y≈7.3m` by `pitch=1.38`, launching them +1.22m into mid-air. [src/architecture-age.js](src/architecture-age.js#L53-L78) |
| **P0-2** | **100% Invisible Team Color on 10/16 Jade Castle & Imperial Buildings** | Jade House, Mill, Camp, Mine, Workshop, Blacksmith, Tower, Monastery, Wonder, Dock (plus near-invisible on TC/Keep) | Jade Castle/Imp switches from Feudal `teamRoof` to fixed emerald `jadeRoof` (`0x427564`) and omits `team` accents on 10 buildings (`0` team tris). Blue vs Red mirror matches are visually indistinguishable. [scripts/blender/author-jade-heroes.py](scripts/blender/author-jade-heroes.py#L774-L930) |
| **P0-3** | **Unrotated Floating Windmill Canvas Rectangles** | Ironhold Mill (Ages 1, 2, 3) | `rb.box("canvas", ..., rot_z=0.0)` places unrotated horizontal slabs onto 45° diagonal spars instead of aligning sails to `ang`. Feudal hub cylinder is also vertical instead of horizontal. [scripts/blender/author-ironhold.py](scripts/blender/author-ironhold.py#L1007-L1032), [L1342-L1348](scripts/blender/author-ironhold.py#L1342-L1348) |
| **P0-4** | **Mill Blades Impale Pagoda Roof & Lack Sails** | Jade Mill (Ages 1, 2, 3) | `WindmillHub` sits at `y=-1.55` (Age 1) / `y=-1.72` (Age 2), *behind* the overhanging flared roof eave (`y≈-2.36`), causing top blades to slice through the roof; rotor is a bare dark-wood `+` cross with no canvas/lattice. [scripts/blender/author-jade-heroes.py](scripts/blender/author-jade-heroes.py#L594-L604), [L778-L788](scripts/blender/author-jade-heroes.py#L778-L788) |
| **P0-5** | **Jade Dock Oriented 90° Sideways + Shallow Pilings + Undersized** | Jade Dock (Ages 1, 2, 3) | Entire dock is wrapped in `dockPier=True` with pier running along `-Y` (`+Z` Three.js) instead of `+X` like all other civs, so `orientDockPier()` aligns it parallel to shore; pilings end at `z=-1.0` (vs `-2.0/-2.2`), and footprint fill is `0.84x` (vs `1.62x`). [scripts/blender/author-jade-heroes.py](scripts/blender/author-jade-heroes.py#L627-L642), [L912-L930](scripts/blender/author-jade-heroes.py#L912-L930), [src/authored-assets.js](src/authored-assets.js#L214-L220) |
| **P0-6** | **Wheel-Less Floating Ore Cart on Castle Ironhold Mine** | Ironhold Mine (Ages 2, 3) | `build_castle_iron_mine` puts cart body at `z=0.24` (`box_z(..., 0.24, 0.92, ...)`) but forgot the 4 iron wheels present in Feudal `mine:iron:1`, leaving it floating above ground. [scripts/blender/author-ironhold.py](scripts/blender/author-ironhold.py#L1378-L1381) |

### P1 — Major Architectural Identity, Scale & Shader Regressions

| ID | Issue | Affected Scope | Root Cause & Exact Code Link |
|---|---|---|---|
| **P1-1** | **Feudal (Age 1) → Castle (Age 2) Building Shrinking Bug** | **Jade (9/11 shrink)**, **Ironhold (9/12 shrink)**, **Sunward (4 shrink)** | `earlyAgeBuildingScale(type, 1)` scales Feudal models by `1.18x–1.40x`, whereas Ironhold/Jade Castle models remain `1.0x` and skip `applyArchitectureAge`. Example: Jade House drops `5.9m → 5.0m`, Ironhold Range `7.5m → 6.5m`. [src/ironhold-art.js](src/ironhold-art.js#L79-L80), [src/jade-heroes-art.js](src/jade-heroes-art.js#L85-L86), [src/authored-assets.js](src/authored-assets.js#L352-L411) |
| **P1-2** | **Zero Castle → Imperial Geometric Progression (15/18 Buildings)** | Ironhold & Jade (all buildings except TC, Wall, Gate) | Neither `applyArchitectureAge` nor `strengthenArchitecture` runs for Ironhold or Jade at Ages 2–3, leaving 15 of 18 buildings 100% geometrically identical between Castle and Imperial Ages. [src/authored-assets.js](src/authored-assets.js#L367-L411) |
| **P1-3** | **Jade Imperial Plaster Converted to Grey European Cobblestone** | Jade TC, Keep, Wonder, Monastery, Tower, Blacksmith (Age 3) | `preserveSurface` in `packBuildingModel()` whitelists `isSultanate` (`aoe-sultanate-v1`) but NOT Jade! Thus `ageSurface()` converts Jade's white plaster on non-`FRAMED_BUILDINGS` into `silverStone` cobblestone, clashing directly with white-plaster `workshop`/`barracks` next door. [src/structure-palette.js](src/structure-palette.js#L409-L413), [L482-L499](src/structure-palette.js#L482-L499) |
| **P1-4** | **Raven Clans Loses 100% of Nordic Identity at Castle/Imperial** | Raven Castle & Imperial (all 18–20 buildings) | Raven Castle/Imp buildings are Alder legacy beige cottages tinted purple with tiny buried ridge sticks; `camp`, `mine`, `tower`, `keep`, `wall`, `gate`, `wonder` are 100% geometric Alder clones. |
| **P1-5** | **Cross-Civ European Clones on Castles, Walls, Gates & Bombard** | Sunward Keep/Camp/Mine/Wall/Gate; Ironhold & Jade Wall/Gate; All 5 civs Bombard | Sunward uses an exact Western European Norman Castle (`keep:sun:0` = `keep:alder:0`) and European stone walls/gates; Ironhold & Jade fall back to `wall:alder:0` / `gate:alder:0`; `bombard` returns early before civ styling, making `crownBombardTower()` dead code and leaving it shorter (`11.1m`) than Imperial Watchtowers (`11.9m–16.7m`). [src/authored-assets.js](src/authored-assets.js#L304-L340), [L351-L452](src/authored-assets.js#L351-L452) |
| **P1-6** | **Inverted Landmark Scale Hierarchy** | All 5 civs at Castle/Imperial | Blind `keep` `1.25x/1.28x` scale boost inflates Jade Keep (`17.6m`, `1.36x` collision) above Jade Wonder (`15.9m`) & TC (`11.1m`), and Ironhold Keep (`16.9m`) far above Ironhold Wonder (`13.6m`). On Alder/Raven Imperial, `1.38x` height + `1.38x` roof pitch makes Houses (`10.3–11.2m`), Barracks (`10.3–11.3m`), Blacksmith (`10.6–11.4m`), and Workshop (`11.3–12.3m`) **taller than the Town Center (`11.1m`)**, while Monastery (`18.5m`) & Keep (`18.1m`) tower over Wonder (`17.3m`). [src/authored-assets.js](src/authored-assets.js#L369), [L404](src/authored-assets.js#L404), [src/architecture-age.js](src/architecture-age.js#L22-L23) |
| **P1-7** | **Protruding Square Foundation Slabs Under Octagonal Wonders** | Ironhold Wonder, Jade Wonder, Jade Monastery | `foundation()` stamps a flat rectangular `stoneDark` box `1.12x` wider than the full bounding box (including flared pagoda eaves!), sticking out past sculpted octagonal stone terraces. [src/authored-assets.js](src/authored-assets.js#L517-L550) |

### P2 — Polish, Animation, Performance & Pipeline Governance Issues

| ID | Issue | Scope | Exact File & Line |
|---|---|---|---|
| **P2-1** | **Zero Animated Flags Across Entire Jade Empire** | Jade (all 29 models) | Unlike Alder, Sunward, Raven, and Ironhold, `author-jade-heroes.py` sets `flag=True` on zero meshes, making Jade cities feel static in wind. [scripts/blender/author-jade-heroes.py](scripts/blender/author-jade-heroes.py) |
| **P2-2** | **Duplicate Blacksmith Chimney & Cluttered Procedural Props** | Alder & Raven Castle/Imp Blacksmith | `strengthenArchitecture()` appends a procedural stone chimney stack even on buildings that already have an authored Blender forge chimney. [src/architecture-age.js](src/architecture-age.js#L261-L268) |
| **P2-3** | **Alder/Raven Imperial TC Washes Out Timber Framing** | Alder & Raven TC Age 3 | At `wallAge >= 3`, `structure-palette.js` converts `4,670` `darkwood` tris on TC Age 3 into bright silver-grey stone, erasing the crisp dark-oak architectural contrast that makes TC Age 2 read cleanly. [src/structure-palette.js](src/structure-palette.js#L368), [L410](src/structure-palette.js#L410) |
| **P2-4** | **Degenerate Triangles & Oversized Footprints** | Legacy `barracks:{alder,raven}:0` (26 degen), `stable:{alder,raven}:0` (8 degen); Imperial `camp`/`mine` (`1.45x–1.47x` fill); Docks (`1.62x–1.65x`) | Overgrown Castle/Imp `camp`/`mine` exceed collision radius (`width: 1.15` × `foundation` `1.12x`), risking adjacent-building overlap on dense resource lines. |
| **P2-5** | **No Low/Far LODs on 4 Supplementary GLBs + 69,368 Dead Triangles** | `frontier-early-ages.glb` (65.6k tris), `frontier-ironhold.glb` (30.6k), `frontier-jade-heroes.glb` (50.0k), `frontier-tactical-depth.glb` (2.0k) lack Low/Far LODs; base GLBs carry 6 unused Age 0/1 TCs (`69,368` dead tris) | `build-lod.mjs` only processes the base catalogue. Meanwhile `frontier-near/low/far.glb` still pack `towncenter:{alder,sun,raven}:{0,1}` which `early-ages` always shadows. |
| **P2-6** | **Broken `rebuild-atlas.mjs` & Unhardened `build-jade-heroes.mjs`** | Art build pipeline | Running `npm run art:rebuild` only runs 4 early unit stages (`worker-tools`, `figure-forms`, `bows`, `horse-legs`), **silently wiping out** `castle`, `sunward`, `lod`, and ignoring `early-ages`/`ironhold`/`jade-heroes`/`tactical-depth`! Also `build-jade-heroes.mjs` writes directly to live `src/assets3d/` without `--apply` staging, decode checks, or `-vn 16 -vc 8` precision flags. [scripts/blender/rebuild-atlas.mjs](scripts/blender/rebuild-atlas.mjs#L29-L68), [scripts/blender/build-jade-heroes.mjs](scripts/blender/build-jade-heroes.mjs#L8-L27) |
| **P2-7** | **Visual Material Polish Details** | Age 0/1 moss cones (`leaf`/`leafDark`), Ironhold `iron` trim, Alder/Raven Tower `_SlateTiles`, Farms (`6,642` tris!) | Age 0/1 buildings use faceted bright-green moss prisms (`b.moss`) that read slightly toy-like; Ironhold's `iron` trim renders as pale matte plastic-grey instead of forged gunmetal; `tower:{alder,raven}:0` has jagged protruding `_SlateTiles` on its cone; `farm` costs a massive **6,642–7,026 tris** per plot (more than a Barracks!) yet looks sparse and is shared across Alder/Iron/Jade. |

---

## 4. Complete Per-Civilization, Per-Age, Per-Building Audit & Ratings

> [!NOTE]
> **Slope Grounding Win**: **100% of non-farm/dock buildings across all 5 civilizations and all 4 ages** pass `staticMinY <= -0.30m` (typically `-0.46m` to `-0.82m`), meaning `groundBuildingFoundation()` seats them cleanly into sloped hills without floating corners. That is a major engineering strength worth preserving in every future model update.

---

### 4.1 Shared Frontier Age (Age 0 — All 5 Civilizations) — **8.4 / 10**

All five civilizations currently share 9 unified `frontier-early-ages.glb` models + a civ-tinted legacy Farm (`iron`/`jade` fall back to `farm:alder:0`). Visually, this is one of the strongest cohesive sets in the game—evoking an authentic AoE2:DE Dark Age canvas-and-driftwood settlement—held back mainly by being identical across all 5 civs, boxy bright-green moss blocks, and zero Low/Far LODs.

| Building | Asset Key | Tris (Hi) | LOD | Height | Fill | Team Tris | Rating | Audit Notes |
|---|---|---:|:---:|---:|---:|---:|---:|---|
| **Town Center** | `towncenter:frontier` | 3,016 | No | 6.3m | 0.98x | 576 | **9.0** | Standout Dark Age centerpiece: timber watch-deck, dual canvas wings, hearth campfire, crisp team trim. |
| **House** | `house:frontier` | 1,596 | No | 4.0m | 1.25x | 484 | **8.4** | Cozy rustic canvas-and-pole hut with clear team color; slightly bright-green moss cones at corners. |
| **Farm** | `farm:{alder,sun,raven}:0` | 6,642–7,026 | Yes | 1.4m | 0.99x | 12 | **7.2** | Clean tilled furrow grid, but wildly over-budget (`6.6k–7k` tris per farm!), visually uniform/sparse, and Alder/Iron/Jade are identical. |
| **Mill** | `mill:frontier` | 972 | No | 4.5m | 1.15x | 184 | **8.3** | Authentic hand-quern canvas pavilion with grain sacks; clearly reads as pre-windmill Age 0 food drop-off. |
| **Lumber Camp** | `camp:frontier` | 816 | No | 5.0m | 1.16x | 24 | **8.7** | Great frontier logging rack, stacked logs, lean-to tarp; very low team-color footprint (`24` tris). |
| **Mining Camp** | `mine:frontier` | 800 | No | 4.1m | 1.19x | 184 | **8.5** | Clear timber sluice & ore basket silhouette with strong canvas awning team readability. |
| **Barracks** | `barracks:frontier` | 4,024 | No | 5.4m | 1.09x | 288 | **9.1** | Best Age 0 military building: palisade training yard, weapon racks, 4 animated pennant flags. |
| **Palisade Wall** | `wall:palisade` | 516 | No | 3.9m | 0.98x | 0 | **8.6** | Crisp sharpened log stakes with cross-bindings; automatic `wallcorner:palisade` (`1,320` tris) adds real fort character. |
| **Palisade Gate** | `gate:palisade` | 2,824 | No | 7.4m | 1.36x | 72 | **8.8** | Impressive twin timber watch-posts, animated rising gate leaf + 2 flags; slight `1.36x` footprint overshoot. |
| **Dock** | `dock:frontier` | 1,876 | No | 7.8m | 1.20x | 268 | **8.6** | Properly oriented `+X` pier with deep `-2.2m` pilings, canvas boat-shed, animated flag. |

*Note: `iron` and `jade` score `8.3` (vs `8.4`) in Age 0 solely because their Farm falls back to `farm:alder:0`.*

---

### 4.2 The Sunward Sultanate (`sun`) — Overall **8.4 / 10** *(Best Civilization in Game)*

Sunward's re-authored Blender pass (`author-sunward.py` + `author-early-ages.py`) is the **visual north star of the entire game**: sculpted pointed arches, ablaq sandstone/red-brick banding, fluted domes, wind-catchers, mudbrick vigas, and a jaw-dropping **9.6/10 Imperial Wonder**. Its only flaw is that **5 buildings were never converted** (`keep`, `camp`, `mine`, `wall`, `gate`, plus generic `bombard`) and clash starkly as Western European medieval stone beside Islamic desert architecture.

#### Sunward — Age 1 (Feudal Age): **8.6 / 10**
| Building | Asset Key | Tris | LOD | Height | Fill | Team | Rating | Audit Notes |
|---|---|---:|:---:|---:|---:|---:|---:|---|
| **Town Center** | `towncenter:sun:1` | 1,384 | No | 9.1m | 0.99x | 192 | **8.9** | Iconic stepped adobe citadel with wooden vigas, side cloth awnings, animated banner. |
| **House** | `house:sun:1` | 924 | No | 5.4m | 1.10x | 100 | **8.6** | Authentic flat-roofed mudbrick courtyard dwelling with parapet beams. |
| **Farm** | `farm:sun:0` | 6,642 | Yes | 1.4m | 0.99x | 12 | **7.2** | Same over-budget 6.6k-tri generic plot; needs irrigation channels/palm border to fit desert theme. |
| **Mill** | `mill:sun:1` | 1,040 | No | 8.7m | 1.07x | 156 | **8.8** | Crisp tapered adobe windmill tower with lattice-framed rotating canvas sails! |
| **Lumber Camp** | `camp:sun:1` | 1,100 | No | 5.2m | 1.24x | 72 | **8.5** | Warm sandstone + timber awning; actually looks *more* Sultanate than Castle Age `camp:sun:0`! |
| **Mining Camp** | `mine:sun:1` | 436 | No | 3.5m | 1.19x | 48 | **8.2** | Clean desert ore shelter; modest poly count (`436`), slightly compact height (`3.5m`). |
| **Barracks** | `barracks:sun:1` | 1,032 | No | 6.7m | 0.94x | 120 | **8.8** | Crisp fortified adobe barracks with stepped battlements and animated flag. |
| **Archery Range** | `range:sun:1` | 1,000 | No | 6.0m | 0.97x | 108 | **8.7** | Great shaded shooting gallery + targets; note it **shrinks** (`6.0m→5.4m`) upon reaching Castle Age! |
| **Stable** | `stable:sun:1` | 984 | No | 5.2m | 1.03x | 72 | **8.6** | Distinct adobe corral with striped shade canopy and water trough. |
| **Blacksmith** | `blacksmith:sun:1` | 740 | No | 6.7m | 1.06x | 72 | **8.5** | Mudbrick kiln-forge silhouette; shrinks slightly (`6.7m→6.3m`) in Castle Age. |
| **Market** | `market:sun:1` | 964 | No | 6.0m | 1.01x | 156 | **8.9** | Vibrant stepped desert bazaar stalls with awnings and spice crates. |
| **Watchtower** | `tower:sun:1` | 844 | No | 9.3m | 1.08x | 168 | **8.9** | Tall battered mudbrick desert watchtower with clear team banners. |
| **Palisade Wall** | `wall:palisade` | 516 | No | 3.9m | 0.98x | 0 | **8.6** | Shared palisade wall + corner tower; reads acceptably in Feudal. |
| **Palisade Gate** | `gate:palisade` | 2,824 | No | 7.4m | 1.36x | 72 | **8.8** | Shared palisade gate with animated leaf & flags. |
| **Dock** | `dock:sun:1` | 2,040 | No | 7.8m | 1.22x | 132 | **8.8** | Authentic desert harbor with adobe warehouse, cloth shade, oriented `+X` pier. |

#### Sunward — Age 2 (Castle Age): **8.4 / 10** *(9.3 / 10 across its 13 re-authored Sultanate buildings!)*
| Building | Asset Key | Tris | LOD | Height | Fill | Team | Rating | Audit Notes |
|---|---|---:|:---:|---:|---:|---:|---:|---|
| **Town Center** | `towncenter:sun:2` | 7,204 | Yes | 9.7m | 1.27x | 1,748 | **9.4** | AAA Sultanate palace: pointed iwan arches, silver central dome, 4 corner minarets, crisp ablaq trim. |
| **House** | `house:sun:0` | 1,612 | Yes | 6.0m | 1.22x | 96 | **9.1** | Gorgeous domed sandstone courtyard residence; lean 1.6k tris with high visual punch. |
| **Farm** | `farm:sun:0` | 6,642 | Yes | 1.4m | 0.99x | 12 | **7.2** | Unchanged from Age 0. |
| **Mill** | `mill:sun:0` | 2,356 | Yes | 9.4m | 1.06x | 12 | **7.9** | Handsome sandstone domed mill tower, but rotor blades are skinny dark sticks & team tris drop to `12`. |
| **Lumber Camp** | `camp:sun:0` | 1,138 | Yes | 5.3m | 1.35x | 32 | **6.4** | **Legacy outlier**: grey pitched European gazebo clashes with Sultanate sandstone town. |
| **Mining Camp** | `mine:sun:0` | 3,782 | Yes | 4.3m | 1.36x | 0 | **5.8** | **Legacy Alder clone (`0` team tris)**: generic European mine shaft, clashes badly & `1.36x` oversize. |
| **Barracks** | `barracks:sun:0` | 1,728 | Yes | 8.6m | 1.23x | 184 | **9.3** | Monumental crenellated desert garrison with twin corner towers & arched portal. |
| **Archery Range** | `range:sun:0` | 1,448 | Yes | 5.4m | 1.06x | 120 | **8.8** | Crisp Sultanate shooting court with shade arches; loses `-0.6m` height vs Feudal (`6.0m→5.4m`). |
| **Stable** | `stable:sun:0` | 1,372 | Yes | 6.0m | 1.10x | 72 | **9.1** | Authentic arched caravanserai horse-yard; unmistakable silhouette. |
| **Siege Workshop** | `workshop:sun:0` | 1,440 | Yes | 6.8m | 1.13x | 60 | **9.1** | Strong domed sandstone siege foundry with broad arched bay. |
| **Blacksmith** | `blacksmith:sun:0` | 1,004 | Yes | 6.3m | 1.13x | 48 | **9.0** | Clean vaulted desert forge + twin chimneys; slight `-0.4m` height dip vs Feudal. |
| **Market** | `market:sun:0` | 1,692 | Yes | 5.9m | 1.09x | 228 | **9.4** | Stunning domed caravanserai grand bazaar with colorful awnings. |
| **Watchtower** | `tower:sun:0` | 784 | Yes | 13.4m | 0.88x | 80 | **9.2** | Elegant slender minaret watchtower at just 784 tris! |
| **Castle (Keep)** | `keep:sun:0` | 7,396 | Yes | 15.4m | 1.11x | 348 | **5.5** | **Major civ-identity break**: 100% geometric clone of Alder's Western European Norman Keep! (Model craft itself is 9.4, penalized heavily for cultural mismatch). |
| **Stone Wall** | `wall:sun:0` | 436 | Yes | 5.2m | 1.00x | 0 | **6.8** | Generic European grey stone wall + `wallcorner:stone`; needs sandstone/crenellated desert parapet. |
| **Stone Gate** | `gate:sun:0` | 3,960 | Yes | 8.4m | 1.32x | 244 | **7.0** | Generic European stone gatehouse; clashes next to sandstone barracks/TC. |
| **Monastery** | `monastery:sun:0` | 3,278 | Yes | 11.2m | 1.15x | 1,198 | **9.5** | **Best Monastery in the game**: luminous Grand Mosque with twin minarets, fluted central dome, and rich team-colored dome accents. |
| **Dock** | `dock:sun:0` | 2,960 | Yes | 7.3m | 1.61x | 164 | **8.8** | Gorgeous domed Arab dhow harbor; slightly shorter than Feudal (`7.8m→7.3m`) & wide `1.61x` footprint. |

#### Sunward — Age 3 (Imperial Age): **8.3 / 10**
| Building | Asset Key | Tris | LOD | Height | Fill | Team | Rating | Audit Notes |
|---|---|---:|:---:|---:|---:|---:|---:|---|
| **Town Center** | `towncenter:sun:3` | 7,420 | Yes | 10.4m | 1.27x | 452 | **9.5** | **Best Imperial TC in the game**: warm sandstone upgrades to a radiant gilded dome + 3 animated banners + crescent finials. |
| **Wonder** | `wonder:sun:0` | 5,402 | Yes | 18.1m | 1.19x | 284 | **9.6** | **Best Building in the Entire Game**: monumental Timurid/Mamluk domed mausoleum with ablaq brick banding, 4 minarets, crescent spire, and proper height leadership (`18.1m`). |
| **Bombard Tower** | `bombard` | 2,016 | No | 11.1m | 1.25x | 52 | **5.8** | Generic European tower; **4.6m shorter** than Sunward's own Imperial Watchtower (`15.7m`) and lacks Sultanate architecture. |
| **Monastery** | `monastery:sun:0` | 3,278 | Yes | 13.1m | 1.24x | 1,198 | **9.4** | Scales majestically with gilded dome tint (`sultanateRoof: 0xb8a36e`); preserves desert plaster cleanly! |
| **Castle (Keep)** | `keep:sun:0` | 7,396 | Yes | 18.1m | 1.20x | 348 | **5.2** | Western European Norman Keep silhouette still clashes starkly with Sunward's Timurid/Mamluk Wonder & TC. |
| **Fortified Wall & Gate** | `wall/gate:sun:0` | 520 / 4,248 | Yes | 6.2m / 9.6m | 1.06x / 1.37x | 0 / 244 | **6.4** | Turns cool silver European fortified stone, visually disconnected from warm Imperial Sultanate buildings. |
| **Town/Mil Set (House, Barracks, Range, Stable, Workshop, Blacksmith, Market, Tower)** | `*:sun:0` | 784–1,728 | Yes | 6.3–15.7m | 0.94–1.32x | 48–228 | **8.8** | Warm gold tint + glazed tile finish + height boost (`+16%`) preserve desert beauty cleanly; docked slightly because zero new Imperial architectural ornaments are added beyond scaling. |
| **Legacy Holdovers (Camp, Mine, Mill, Farm, Dock)** | `*:sun:0` | 1,186–6,642 | Yes | 1.4–9.4m | 0.99–1.61x | 0–164 | **6.6** | `camp` (`1.45x`) & `mine` (`1.47x`) remain European holdovers & overshoot footprints; `mill`/`dock`/`farm` stay unchanged from Age 2. |

---

### 4.3 The Alder Kingdom (`alder`) — Overall **7.6 / 10** *(Tale of Two Art Generations)*

Alder exhibits the sharpest internal generation gap in the repository: its **Age 1 Feudal set (`9.0/10`)** and **Age 2 Castle Keep (`9.4/10`)** are genuinely AAA-grade, while its legacy Castle/Imperial town buildings suffer from "beige cookie-cutter cottage" repetition, broken `steepenRoof()` floating spires on the Monastery, an embarrassing `4.5/10` egg-dome Wonder, and runaway Imperial roof heights taller than the Town Center.

#### Alder — Age 1 (Feudal Age): **9.0 / 10** *(Highest-Rated Single Civ/Age Set in the Game!)*
| Building | Asset Key | Tris | LOD | Height | Fill | Team | Rating | Audit Notes |
|---|---|---:|:---:|---:|---:|---:|---:|---|
| **Town Center** | `towncenter:alder:1` | 2,180 | No | 9.1m | 1.05x | 92 | **9.1** | Iconic English/French Feudal hall: shaggy thatch, dark oak X-bracing, stone hearth base; minor nitpick on front roof flag placement & moss cones. |
| **House** | `house:alder:1` | 1,544 | No | 5.7m | 1.24x | 28 | **9.0** | Charming half-timber thatch cottage with cobblestone foundation; low team-color area (`28` tris). |
| **Farm** | `farm:alder:0` | 6,642 | Yes | 1.4m | 0.99x | 12 | **7.2** | High poly cost (`6,642` tris) for sparse visual richness. |
| **Mill** | `mill:alder:1` | 1,296 | No | 8.7m | 1.08x | 36 | **9.4** | **Best Mill in the entire game**: authentic timber post-mill with crisp rotating lattice-canvas sails! |
| **Lumber Camp** | `camp:alder:1` | 1,356 | No | 5.2m | 1.27x | 44 | **9.1** | Lived-in woodcutter cabin + timber stack; far superior to its own Castle Age successor! |
| **Mining Camp** | `mine:alder:1` | 684 | No | 4.3m | 1.23x | 12 | **8.8** | Crisp timber-framed ore shed & wheelbarrow detail. |
| **Barracks** | `barracks:alder:1` | 1,632 | No | 7.3m | 1.09x | 100 | **9.2** | Strong fortified Feudal timber-and-stone garrison with spear racks & animated flag. |
| **Archery Range** | `range:alder:1` | 1,292 | No | 6.2m | 1.04x | 80 | **9.2** | Instantly readable covered shooting gallery with painted bullseye targets. |
| **Stable** | `stable:alder:1` | 1,256 | No | 6.1m | 1.09x | 32 | **9.1** | Classic half-timber barn with hayloft, fenced paddock & water trough. |
| **Blacksmith** | `blacksmith:alder:1` | 972 | No | 6.7m | 1.14x | 44 | **9.1** | Glowing open hearth forge, stone chimney, anvil yard — instant readability. |
| **Market** | `market:alder:1` | 1,752 | No | 6.3m | 1.10x | 56 | **9.2** | Bustling medieval market hall with striped awnings, carts & trade stalls. |
| **Watchtower** | `tower:alder:1` | 708 | No | 9.2m | 1.12x | 28 | **8.7** | Solid cobblestone-and-timber watchtower; slightly toy-like green moss cones at base. |
| **Palisade Wall & Gate** | `wall/gate:palisade` | 516 / 2,824 | No | 3.9m / 7.4m | 0.98x / 1.36x | 0 / 72 | **8.7** | Fits Alder Feudal aesthetic seamlessly. |
| **Dock** | `dock:alder:1` | 2,336 | No | 7.8m | 1.22x | 104 | **9.1** | Rich thatch boat-house, crane arm, barrels, deep `-2.2m` pilings, animated flag. |

#### Alder — Age 2 (Castle Age): **6.9 / 10**
| Building | Asset Key | Tris | LOD | Height | Fill | Team | Rating | Audit Notes |
|---|---|---:|:---:|---:|---:|---:|---:|---|
| **Town Center** | `towncenter:alder:2` | 17,332 | Yes | 11.1m | 1.35x | 2,198 | **8.2** | Impressive tri-turret blue-slate medieval manor with rich team color, though bloated at `17.3k` tris (more than 2× a Castle!). |
| **Castle (Keep)** | `keep:alder:0` | 7,396 | Yes | 15.4m | 1.11x | 348 | **9.4** | **Best European Keep in the game**: hand-sculpted Norman fortress, cylindrical corner tower, recessed drawbridge, vertical heraldic chevron banners. |
| **Stone Wall & Gate** | `wall/gate:alder:0` | 436 / 3,960 | Yes | 5.2m / 8.4m | 1.00x / 1.32x | 0 / 244 | **8.6** | Crisp procedural crenellations + `wallcorner:stone` + functional rising portcullis gatehouse. |
| **House** | `house:alder:0` | 3,856 | Yes | 8.5m | 1.27x | 800 | **6.4** | Legacy beige plaster cottage; too tall (`8.5m`), repetitive boxy silhouette, bloated `3.8k` tris. |
| **Mill** | `mill:alder:0` | 5,818 | Yes | 9.5m | 1.12x | 788 | **6.2** | **Visual regression from Feudal**: skinny tall tower with thin bare-stick rotor blades (Feudal Mill's lattice sails looked way better!) despite costing 4.5× more tris. |
| **Lumber Camp** | `camp:alder:0` | 1,642 | Yes | 5.5m | 1.35x | 536 | **6.0** | **Visual regression from Feudal**: bare 4-post tarp shed; overshoots footprint (`1.35x`). |
| **Mining Camp** | `mine:alder:0` | 3,782 | Yes | 4.3m | 1.36x | 0 | **6.2** | Decent mine portal but **zero team color (`0` tris)** and oversized (`1.36x`). |
| **Barracks** | `barracks:alder:0` | 5,490 | Yes | 8.5m | 1.25x | 1,450 | **6.8** | Cookie-cutter legacy cottage silhouette similar to House/Range/Workshop; contains **26 degenerate triangles**. |
| **Archery Range** | `range:alder:0` | 4,752 | Yes | 6.9m | 1.14x | 992 | **6.8** | Readable targets, but main hall blends into legacy cottage sameness. |
| **Stable** | `stable:alder:0` | 7,692 | Yes | 7.9m | 1.14x | 956 | **6.9** | Good courtyard roof massing, bloated `7.7k` tris, contains **8 degenerate triangles**. |
| **Siege Workshop** | `workshop:alder:0` | 6,838 | Yes | 9.3m | 1.21x | 1,472 | **6.8** | Taller than Barracks/Market (`9.3m`), feels like an oversized house rather than an open siege yard. |
| **Blacksmith** | `blacksmith:alder:0` | 4,272 | Yes | 8.2m | 1.18x | 704 | **6.6** | `strengthenArchitecture()` adds a redundant second chimney beside the authored forge chimney. |
| **Market** | `market:alder:0` | 6,846 | Yes | 7.2m | 1.14x | 944 | **7.2** | Better prop clutter than other legacy buildings, though heavy at `6.8k` tris. |
| **Watchtower** | `tower:alder:0` | 1,996 | Yes | 13.7m | 1.05x | 640 | **6.7** | Tall clear silhouette, marred by spiky protruding `_SlateTiles` geometry sticking off the conical roof. |
| **Monastery** | `monastery:alder:0` | 7,550 | Yes | 14.9m | 1.18x | 1,360 | **5.8** | Handsome gothic cathedral base already developing a slight roof-cone detachment gap from `steepenRoof(1.24)`; towers too high over TC (`14.9m vs 11.1m`). |
| **Dock / Farm** | `dock/farm:alder:0` | 6,400 / 6,642 | Yes | 7.0m / 1.4m | 1.62x / 0.99x | 848 / 12 | **7.4** | Dock (`7.6`) is spacious & well-oriented (`+X`), though wide `1.62x` fill & `6.4k` tris; Farm (`7.2`) unchanged. |

#### Alder — Age 3 (Imperial Age): **6.2 / 10**
| Building | Asset Key | Tris | LOD | Height | Fill | Team | Rating | Audit Notes |
|---|---|---:|:---:|---:|---:|---:|---:|---|
| **Town Center** | `towncenter:alder:3` | 18,126 | Yes | 11.1m | 1.35x | 2,682 | **7.6** | Adds 3 flags + gold trim, but `ageSurface()` promotes `4,670` darkwood tris to pale silver stone, washing out timber contrast, AND height (`11.1m`) is now **shorter than Workshop (`11.3m`)** and barely above House (`10.3m`)! |
| **Wonder** | `wonder:alder:0` | 2,962 | Yes | 17.3m | 1.22x | 238 | **4.5** | **Worst Landmark in the Game**: plain grey cube box + 4 bare portico columns + smooth untextured olive-yellow egg dome; shorter than Keep (`18.1m`) and Monastery (`18.5m`)! |
| **Monastery** | `monastery:alder:0` | 7,670 | Yes | 18.5m | 1.27x | 1,360 | **3.5** | **Critical P0-1 Defect**: twin turret roof cones visibly **float ~1.2m detached in mid-air** above the masonry towers! |
| **Castle (Keep)** | `keep:alder:0` | 7,396 | Yes | 18.1m | 1.20x | 348 | **9.3** | Cool silver Imperial masonry looks awesome on the sculpted Norman Keep (just needs Wonder to be taller than it!). |
| **Fortified Wall & Gate** | `wall/gate:alder:0` | 520 / 4,248 | Yes | 6.2m / 9.6m | 1.06x / 1.37x | 0 / 244 | **8.8** | Double-crenellated silver fortified wall + `wallcorner:fortified` (`964` tris) + raised fortified gate look genuinely badass. |
| **Bombard Tower** | `bombard` | 2,016 | No | 11.1m | 1.25x | 52 | **5.9** | **5.6m shorter** than Alder's own Imperial Watchtower (`16.7m`); lacks civ-specific silhouette & LOD tiers. |
| **Town & Military (House, Barracks, Range, Stable, Workshop, Blacksmith, Market, Tower)** | `*:alder:0` | 2,036–7,812 | Yes | 8.4–16.7m | 1.13–1.36x | 640–1,472 | **6.1** | `height:1.38` + `pitch:1.38` over-stretches roofs into cartoonishly tall spires; House (`10.3m`), Blacksmith (`10.6m`, double chimney), Workshop (`11.3m`) rival or exceed the Town Center! |
| **Drop-offs (Camp, Mine, Mill, Farm, Dock)** | `*:alder:0` | 1,690–6,642 | Yes | 1.4–9.5m | 0.99–1.62x | 0–848 | **6.0** | `camp` (`1.45x`) & `mine` (`1.47x`, 0 team) severely overshoot footprints; `mill`/`dock`/`farm` frozen at Age 2. |

---

### 4.4 The Raven Clans (`raven`) — Overall **6.9 / 10** *(Lowest Rated — Severe Civ-Identity Collapse)*

Raven Clans starts with a fantastic, atmospheric **Age 1 Viking/Nordic timber longhouse set (`8.6/10`)**—notched dark logs, steep dragon-horn gable finials, and painted round Norse shields—then **suffers a catastrophic identity collapse in Castle (`5.5/10`) and Imperial (`5.0/10`) Ages**, turning into a purple-tinted copy of Alder's legacy Western European cottages, castles, monasteries, and egg-dome wonder.

#### Raven — Age 1 (Feudal Age): **8.6 / 10**
| Building | Asset Key | Tris | LOD | Height | Fill | Team | Rating | Audit Notes |
|---|---|---:|:---:|---:|---:|---:|---:|---|
| **Town Center** | `towncenter:raven:1` | 1,888 | No | 9.2m | 1.05x | 92 | **8.9** | Atmospheric Nordic great hall with dark notched logs, crossed horn finials, steep thatch; shares Alder TC footprint skeleton. |
| **House** | `house:raven:1` | 1,324 | No | 6.4m | 1.26x | 40 | **8.7** | Steep pitched Viking timber cabin with dragon-head ridge horns. |
| **Farm** | `farm:raven:0` | 7,026 | Yes | 1.4m | 0.99x | 12 | **7.2** | Highest poly count of any Farm (`7,026` tris!), visually identical feel to Alder farm. |
| **Mill** | `mill:raven:1` | 1,048 | No | 8.7m | 1.08x | 36 | **8.9** | Great dark-timber Nordic windmill with lattice canvas sails. |
| **Lumber Camp** | `camp:raven:1` | 1,340 | No | 5.2m | 1.31x | 56 | **8.7** | Rustic dark-log logging shed; strong Viking woodcraft feel. |
| **Mining Camp** | `mine:raven:1` | 684 | No | 4.4m | 1.22x | 12 | **8.5** | Clean dark-timber mining hut; low team color (`12` tris). |
| **Barracks** | `barracks:raven:1` | 1,640 | No | 7.6m | 1.09x | 112 | **8.9** | Distinct Norse shield-hall barracks with round shields & animated flag. |
| **Archery Range** | `range:raven:1` | 1,252 | No | 6.8m | 1.04x | 92 | **8.7** | Dark-timber bowyer hall with targets & crossed ridge finials. |
| **Stable** | `stable:raven:1` | 1,652 | No | 7.0m | 1.08x | 56 | **8.7** | Distinct steep-roofed timber stable with horn gables. |
| **Blacksmith** | `blacksmith:raven:1` | 1,004 | No | 6.7m | 1.14x | 56 | **8.7** | Moody Norse timber-and-stone smithy with glowing forge hearth. |
| **Market** | `market:raven:1` | 1,712 | No | 6.8m | 1.09x | 68 | **8.7** | Viking trading post with timber booths and horned roof peaks. |
| **Watchtower** | `tower:raven:1` | 804 | No | 10.5m | 1.17x | 156 | **9.1** | **Standout Raven Feudal piece**: tall Norse timber watchtower ringed with painted Viking round shields! |
| **Palisade Wall & Gate** | `wall/gate:palisade` | 516 / 2,824 | No | 3.9m / 7.4m | 0.98x / 1.36x | 0 / 72 | **8.8** | Rough log palisades match Raven Clans better than any other civ. |
| **Dock** | `dock:raven:1` | 2,296 | No | 8.2m | 1.22x | 116 | **8.9** | Steep horned boathouse pier; great Viking longship harbor feel. |

#### Raven — Age 2 (Castle Age): **5.5 / 10** *(Biggest Drop-off in Game: −3.1 points!)*
| Building Group | Asset Keys | Tris | LOD | Height | Fill | Team | Rating | Audit Notes |
|---|---|---:|:---:|---:|---:|---:|---:|---|
| **Town Center** | `towncenter:raven:2` | 17,740 | Yes | 11.1m | 1.35x | 2,198 | **6.2** | `99%` identical to Alder's French/English tri-turret stone manor (+408 tris of barely visible darkwood sticks); zero Viking stave/longhouse identity. |
| **Exact Alder Clones (Keep, Tower, Camp, Mine, Wall, Gate)** | `*:raven:0` | 436–7,396 | Yes | 4.3–15.4m | 1.00–1.36x | 0–640 | **5.4** | **100% vertex-for-vertex Alder clones**: Norman Keep (`5.5`), spiked-tile Tower (`5.5`), tarp Camp (`5.2`), zero-team Mine (`5.2`), generic European Wall/Gate (`6.0`). |
| **Near-Clones (+140-tri ridge sticks: House, Mill, Barracks, Range, Stable, Workshop, Blacksmith, Market, Dock)** | `*:raven:0` | 3,994–7,830 | Yes | 7.3–10.5m | 1.14–1.65x | 704–1,472 | **5.6** | Identical legacy Alder beige cottages with tiny darkwood gable tips that `steepenRoof` half-buries; inherits `barracks` (26) & `stable` (8) degenerate tris and double Blacksmith chimney. |
| **Monastery** | `monastery:raven:0` | 7,690 | Yes | 14.9m | 1.23x | 1,360 | **5.0** | Generic Gothic cathedral (not a Nordic stave church!), already developing turret spire separation. |
| **Farm** | `farm:raven:0` | 7,026 | Yes | 1.4m | 0.99x | 12 | **7.0** | Unchanged 7k-tri plot. |

#### Raven — Age 3 (Imperial Age): **5.0 / 10** *(Lowest-Rated Civ/Age in the Game)*
| Building Group | Asset Keys | Tris | LOD | Height | Fill | Team | Rating | Audit Notes |
|---|---|---:|:---:|---:|---:|---:|---:|---|
| **Monastery** | `monastery:raven:0` | 7,810 | Yes | 18.5m | 1.32x | 1,360 | **3.2** | **P0-1 Floating Spires** + zero Nordic stave-church identity. |
| **Wonder** | `wonder:raven:0` | 2,962 | Yes | 17.3m | 1.22x | 238 | **4.0** | **100% clone of Alder's 4.5/10 olive-egg box** — zero Raven/Nordic monumentality (should be a towering Borgund-style Grand Stave Cathedral or Runestone Great Hall!). |
| **Town Center** | `towncenter:raven:3` | 18,534 | Yes | 11.1m | 1.35x | 2,682 | **5.8** | Washed-out silver Alder clone **shorter than Raven Imperial House (`11.2m`), Barracks (`11.3m`), Blacksmith (`11.4m`), and Workshop (`12.3m`)**! |
| **Keep, Wall, Gate, Bombard** | `keep/wall/gate/bombard` | 520–7,396 | Yes/No | 6.2–18.1m | 1.06–1.37x | 0–348 | **5.6** | Silver Norman fortress clone + generic Bombard Tower (`11.1m` vs `16.7m` Watchtower). |
| **All Other Town/Mil/Econ Buildings** | `*:raven:0` | 1,690–7,950 | Yes | 1.4–16.7m | 0.99–1.65x | 0–1,472 | **5.1** | Over-stretched `1.38x` purple Alder cottages taller than the TC; `camp` (`1.45x`) & `mine` (`1.47x`) overflow footprints. |

---

### 4.5 The Ironhold Vanguard (`iron`) — Overall **7.5 / 10** *(Strong Citadel Theme, Needs Polish & Progression)*

Ironhold delivers an unmistakable Teutonic/Dwarven mountain-citadel aesthetic—crow-stepped masonry gables, twin-turret keeps, brazier-lit battlements, and strong Blue-vs-Red readability via `teamRoof` + animated flags. However, it suffers from **low-poly austerity** (averaging just `1,486` tris/building in Castle Age vs `5,706` on Alder), **broken unrotated Mill sails (P0-3)**, **wheel-less floating Castle Mine cart (P0-6)**, **flat pale-blue-grey `iron` material**, **9/12 buildings shrinking Age 1→2**, **zero geometric progression Age 2→3 on 15/18 buildings**, **Keep dwarfing Wonder**, and **zero Low/Far LODs**.

#### Ironhold — Age 1 (Feudal Age): **7.3 / 10**
| Building | Asset Key | Tris | LOD | Height | Fill | Team | Rating | Audit Notes |
|---|---|---:|:---:|---:|---:|---:|---:|---|
| **Town Center** | `towncenter:iron:1` | 1,416 | No | 9.7m | 0.88x | 84 | **8.1** | Distinct crow-step stone gable + single corner turret + flag; already reads a bit "Castle Age" compared to thatch Feudal civs. |
| **House** | `house:iron:1` | 832 | No | 6.6m | 1.05x | 8 | **7.7** | Crisp crow-stepped stone dwelling; shrinks (`6.6m→6.4m`) in Castle Age! |
| **Farm** | `farm:alder:0` | 6,642 | Yes | 1.4m | 0.99x | 12 | **7.0** | Falls back directly to `farm:alder:0`. |
| **Mill** | `mill:iron:1` | 504 | No | 8.0m | 1.04x | 64 | **4.6** | **P0-3 Broken Rotor**: 4 unrotated horizontal canvas rectangles float across 45° diagonal arms + vertical hub cylinder. |
| **Lumber Camp** | `camp:iron:1` | 300 | No | 4.9m | 0.98x | 8 | **6.4** | Sparse `300`-tri stone shed with pale grey iron frame; shrinks Age 1→2. |
| **Mining Camp** | `mine:iron:1` | 300 | No | 5.4m | 0.99x | 0 | **6.6** | Cute wheeled ore cart + mine frame, but ultra-low-poly (`300` tris), `0` team color, shrinks Age 1→2. |
| **Barracks** | `barracks:iron:1` | 1,240 | No | 7.4m | 0.98x | 76 | **8.0** | Solid bastion garrison with animated flag & shields; shrinks (`7.4m→7.1m`) Age 1→2! |
| **Archery Range** | `range:iron:1` | 964 | No | 7.5m | 0.95x | 80 | **7.8** | Readable targets + flag; shrinks a full `-1.0m` (`7.5m→6.5m`) Age 1→2! |
| **Stable** | `stable:iron:1` | 1,084 | No | 7.3m | 0.96x | 32 | **7.7** | Distinct stone stable + flag; shrinks (`7.3m→6.9m`) Age 1→2. |
| **Blacksmith** | `blacksmith:iron:1` | 904 | No | 7.4m | 1.06x | 20 | **7.9** | Nice forge glow & chimney; shrinks (`7.4m→7.1m`) Age 1→2. |
| **Market** | `market:iron:1` | 912 | No | 6.6m | 0.96x | 24 | **7.6** | Clean fortified trade hall, slightly austere for a market; shrinks Age 1→2. |
| **Watchtower** | `tower:iron:1` | 548 | No | 10.3m | 0.89x | 64 | **8.0** | Crisp round stone turret + pointed roof + animated flag (`10.3m` tall!). |
| **Palisade Wall & Gate** | `wall/gate:palisade` | 516 / 2,824 | No | 3.9m / 7.4m | 0.98x / 1.36x | 0 / 72 | **8.2** | Shared palisade wall & gate; slight contrast with Ironhold's full-stone Feudal town. |
| **Dock** | `dock:iron:1` | 1,460 | No | 8.0m | 1.21x | 56 | **8.1** | Properly oriented `+X` pier, deep `-2.2m` pilings, stone boat-house & flag; shrinks (`8.0m→7.6m`) Age 1→2. |

#### Ironhold — Age 2 (Castle Age): **7.4 / 10**
| Building | Asset Key | Tris | LOD | Height | Fill | Team | Rating | Audit Notes |
|---|---|---:|:---:|---:|---:|---:|---:|---|
| **Town Center** | `towncenter:iron:2` | 2,324 | No | 10.0m | 1.28x | 148 | **8.5** | Great twin-turret mountain citadel with central cupola, braziers, clear team roof & flag! |
| **Castle (Keep)** | `keep:iron:0` | 2,480 | No | 16.9m | 1.17x | 156 | **8.8** | Iconic distinct twin-turret bastion silhouette & awesome Blue/Red readability; slightly low-poly battlements & pale grey `iron` ribs. |
| **Siege Workshop** | `workshop:iron:0` | 1,092 | No | 8.2m | 1.09x | 32 | **8.4** | Strong industrial mountain-forge aesthetic with tall smoke chimney & armored bay. |
| **Monastery** | `monastery:iron:0` | 1,148 | No | 12.6m | 1.13x | 60 | **8.1** | Striking fortified Teutonic abbey spire with glowing lancet windows & animated flag. |
| **Watchtower** | `tower:iron:0` | 584 | No | 11.9m | 0.90x | 76 | **8.2** | Clean tall armored watchtower with iron shields & flag; lean `584` tris. |
| **House, Barracks, Range, Stable, Blacksmith, Market, Dock** | `*:iron:0` | 800–1,376 | No | 6.3–7.6m | 1.06–1.14x | 8–80 | **7.4** | Cohesive crow-step stone look & working flags, **penalized because 7 of these 7 actually SHRINK in height & triangle count vs Feudal Age 1!** |
| **Mill** | `mill:iron:0` | 440 | No | 8.3m | 1.03x | 64 | **4.5** | **P0-3 Broken Rotor**: unrotated flat rectangular canvas slabs floating horizontally across 45° diagonal spars (only `440` tris!). |
| **Lumber Camp** | `camp:iron:0` | 388 | No | 4.8m | 1.03x | 8 | **6.4** | Bare-bones `388`-tri stone box + 3 grey bars + 1 log; feels unfinished. |
| **Mining Camp** | `mine:iron:0` | 272 | No | 4.9m | 0.98x | 0 | **5.2** | **P0-6 Floating Cart**: `272` tris, zero team color, wheel-less ore box hovering `0.24m` above ground (regressively fewer parts than Feudal `mine:iron:1`!). |
| **Stone Wall, Gate & Farm** | `*:alder:0` | 436–6,642 | Yes | 1.4–8.4m | 0.99–1.32x | 0–244 | **7.5** | Alder European stone walls/gates fit Ironhold better than Sunward/Jade, though bespoke iron-banded walls would elevate identity. |

#### Ironhold — Age 3 (Imperial Age): **7.0 / 10**
| Building | Asset Key | Tris | LOD | Height | Fill | Team | Rating | Audit Notes |
|---|---|---:|:---:|---:|---:|---:|---:|---|
| **Town Center** | `towncenter:iron:3` | 2,376 | No | 12.1m | 1.28x | 148 | **8.7** | Cool silver stone suits Ironhold wonderfully + tall pointed gilded central spire (`+2.1m` growth over Age 2). |
| **Wonder** | `wonder:iron:0` | 2,252 | No | 13.6m | 1.11x | 52 | **6.6** | Neat octagonal citadel rotunda with 4 corner braziers, **BUT dwarfed by Ironhold's own Keep (`16.9m vs 13.6m`)**, reads like a medium tower rather than a Grand Wonder, and suffers **P1-7 protruding square cobblestone `foundation()` slab**. |
| **Bombard Tower** | `bombard` | 2,016 | No | 11.1m | 1.25x | 52 | **5.9** | Shorter than Ironhold's own Watchtower (`11.9m`) and lacks Ironhold crow-step/iron turret detailing. |
| **15 Static Castle-Reuse Buildings** | `*:iron:0` | 272–2,480 | No | 4.8–16.9m | 0.90–1.17x | 0–156 | **6.8** | Cool `silverStone` shader tint looks nice, **but 15/18 buildings have 0% geometric/scale growth from Castle to Imperial** (and Mill/Mine bugs persist). |
| **Fortified Wall & Gate** | `wall/gate:alder:0` | 520 / 4,248 | Yes | 6.2m / 9.6m | 1.06x / 1.37x | 0 / 244 | **8.4** | Silver fortified masonry actually pairs smoothly with Ironhold Imperial stone. |

---

### 4.6 The Jade Empire (`jade`) — Overall **7.4 / 10** *(High Artistic Ceiling, Undercut by Fixable Bugs)*

The Jade Empire has **enormous artistic charm**—curved upturned pagoda eaves, lacquered colonnades, warm hanging paper lanterns, and an awesome Feudal (grey-slate) → Castle (emerald-glazed tile) → Imperial (3-tier palace) Town Center visual arc. Yet it is simultaneously the **most bug-ridden civ in gameplay QA**: **10 of 16 Castle/Imperial buildings have ZERO team color (unplayable in mirror matches)**, **zero animated flags**, **Mill blades clip straight through the roof**, **Dock is oriented 90° wrong & tiny**, **9/11 buildings shrink Age 1→2**, **Jade Keep is comically oversized**, and **Imperial Age `ageSurface` turns white plaster landmarks into grey European cobblestone**.

#### Jade — Age 1 (Feudal Age): **7.4 / 10**
| Building | Asset Key | Tris | LOD | Height | Fill | Team | Rating | Audit Notes |
|---|---|---:|:---:|---:|---:|---:|---:|---|
| **Town Center** | `towncenter:jade:1` | 2,912 | No | 8.0m | 1.06x | 288 | **8.5** | Handsome East Asian timber-and-plaster magistrate hall with modest grey-slate swept eaves (`teamRoof` works here!). |
| **House** | `house:jade:1` | 1,056 | No | 5.9m | 1.32x | 92 | **7.8** | Crisp grey-eave pavilion house; slightly oversized (`1.32x`) so it **shrinks** (`5.9m→5.0m`) in Castle Age! |
| **Farm** | `farm:alder:0` | 6,642 | Yes | 1.4m | 0.99x | 12 | **6.8** | Generic European wheat plot (a flooded terraced rice paddy would be iconic!). |
| **Mill** | `mill:jade:1` | 1,036 | No | 6.4m | 1.34x | 92 | **4.8** | **P0-4 Roof-Clipping Cross**: bare dark-wood `+` cross sits behind the overhanging roof eave and slices right through the roof! |
| **Lumber Camp** | `camp:jade:1` | 500 | No | 4.8m | 1.18x | 92 | **7.2** | Clean open pavilion with stacked logs; modest detail, shrinks Age 1→2. |
| **Mining Camp** | `mine:jade:1` | 404 | No | 5.0m | 1.25x | 92 | **7.1** | Simple tapered stone shaft + swept roof; sparse props, shrinks Age 1→2. |
| **Barracks** | `barracks:jade:1` | 1,336 | No | 6.4m | 1.15x | 116 | **8.1** | Nice timber training hall + weapon racks; no animated flag. |
| **Archery Range** | `range:jade:1` | 1,344 | No | 6.0m | 1.11x | 200 | **8.0** | Clear circular Asian archery targets + covered hall; shrinks (`6.0m→5.0m`) Age 1→2. |
| **Stable** | `stable:jade:1` | 1,124 | No | 5.8m | 1.15x | 92 | **7.8** | Clean swept-roof stable, looks somewhat similar to House/Range; shrinks Age 1→2. |
| **Blacksmith** | `blacksmith:jade:1` | 1,152 | No | 6.8m | 1.29x | 92 | **8.0** | Good forge chimney + anvil porch; shrinks Age 1→2. |
| **Market** | `market:jade:1` | 964 | No | 5.1m | 1.09x | 184 | **8.0** | Cute twin-pavilion bazaar with cloth stalls; shrinks Age 1→2. |
| **Watchtower** | `tower:jade:1` | 864 | No | 7.9m | 1.12x | 104 | **8.3** | Authentic battered-stone base + timber lookout pagoda + hanging team banner. |
| **Palisade Wall & Gate** | `wall/gate:palisade` | 516 / 2,824 | No | 3.9m / 7.4m | 0.98x / 1.36x | 0 / 72 | **8.1** | Shared palisades fit Feudal East Asia acceptably. |
| **Dock** | `dock:jade:1` | 1,128 | No | 6.0m | 0.94x | 92 | **4.5** | **P0-5 Oriented 90° Sideways**: pier runs along `-Y` instead of `+X`, pilings stop at `z=-1.0`, undersized (`0.94x`), shrinks further in Castle Age! |

#### Jade — Age 2 (Castle Age): **7.3 / 10** *(8.4/10 purely on aesthetics; penalized heavily for zero team color, mill/dock bugs, shrinking & giant Keep)*
| Building | Asset Key | Tris | LOD | Height | Fill | Team | Rating | Audit Notes |
|---|---|---:|:---:|---:|---:|---:|---:|---|
| **Town Center** | `towncenter:jade:2` | 4,840 | No | 8.8m | 1.05x | **12** | **8.4** | Gorgeous 2-tier emerald-glazed pagoda hall with red lacquer pillars & lanterns, **but only `12` team tris** (tiny hidden banner) and dwarfed by Jade Keep (`17.6m`). |
| **Castle (Keep)** | `keep:jade:0` | 5,188 | No | **17.6m** | **1.36x** | **24** | **7.5** | Spectacular 3-tier Japanese/Chinese fortress castle architecture (craft = 9.0!), **penalized for blind `1.25x` scale boost making it comically huge (`17.6m`, `1.36x` collision)** and almost zero team color (`24` tris only visible straight-on). |
| **Barracks** | `barracks:jade:0` | 2,464 | No | 7.1m | 1.13x | 24 | **8.2** | Striking 2-tier jade-roofed military pavilion; needs prominent team banners & animated flag. |
| **Monastery** | `monastery:jade:0` | 1,172 | No | 8.4m | 1.14x | **0** | **7.6** | Lovely octagonal two-tier temple pavilion (craft = 8.6), **but `0` team tris** (Blue & Red are 100% identical!) and protruding square `foundation()` box. |
| **Watchtower** | `tower:jade:0` | 1,808 | No | 9.5m | 1.08x | **0** | **7.8** | Gorgeous 2-tier pagoda watchtower with lantern, **but `0` team tris** (ironically lost the banner Feudal `tower:jade:1` had!). |
| **House, Range, Stable, Workshop, Blacksmith, Market** | `*:jade:0` | 1,240–1,512 | No | 4.5–6.8m | 1.06–1.24x | **0–108** | **7.3** | Crisp emerald roof + white plaster + red lacquer aesthetic (`market` twin-arch & `workshop` chimney stand out), **hurt by `0` team tris on House/Workshop/Blacksmith and 5 of 6 shrinking from Feudal Age 1!** |
| **Lumber Camp & Mining Camp** | `camp/mine:jade:0` | 576 / 464 | No | 4.3m / 4.4m | 1.13x / 1.20x | **0** | **6.6** | Clean lacquer/jade trim, but sparse (`464–576` tris), `0` team color, and both shrank from Age 1. |
| **Mill** | `mill:jade:0` | 1,192 | No | 5.6m | 1.09x | **0** | **4.4** | **P0-4 Roof-Clipping Cross** + `0` team color + shrank from Feudal (`6.4m→5.6m`). |
| **Dock** | `dock:jade:0` | 1,360 | No | 5.5m | **0.84x** | **0** | **4.2** | **P0-5 Sideways 90° Pier** + shallow `-1.0m` pilings + tiny `0.84x` footprint (shrank from `6.0m→5.5m`) + `0` team color! |
| **Stone Wall, Gate & Farm** | `*:alder:0` | 436–6,642 | Yes | 1.4–8.4m | 0.99–1.32x | 0–244 | **5.8** | Western European medieval walls/gates look completely foreign wrapping an East Asian emerald-pagoda city! |

#### Jade — Age 3 (Imperial Age): **6.8 / 10**
| Building | Asset Key | Tris | LOD | Height | Fill | Team | Rating | Audit Notes |
|---|---|---:|:---:|---:|---:|---:|---:|---|
| **Town Center** | `towncenter:jade:3` | 5,692 | No | 11.1m | 1.05x | **12** | **8.0** | Awesome 3-tier Imperial Pagoda silhouette (craft = 9.0), **marred by P1-3 (`ageSurface` turns white plaster walls into grey European cobblestone)** and only `12` team tris. |
| **Wonder** | `wonder:jade:0` | 3,416 | No | 15.9m | 1.18x | **0** | **7.7** | Beautiful 5-tier octagonal Heavenly Jade Pagoda with golden lotus spire (concept = 9.0), **held back by: `0` team tris, grey cobblestone plaster bug (P1-3), protruding square foundation slab (P1-7), and being 1.7m SHORTER than Jade Keep (`17.6m`)!** |
| **Bombard Tower** | `bombard` | 2,016 | No | 11.1m | 1.25x | 52 | **5.4** | Generic Western European tower standing right next to emerald-and-lacquer pagodas — extreme visual clash. |
| **Keep, Monastery, Tower, Blacksmith** | `*:jade:0` | 1,172–5,188 | No | 6.3–17.6m | 1.08–1.36x | **0–24** | **6.6** | **P1-3 Inconsistency**: all four lose their crisp white plaster to grey European cobblestone in Age 3 while `workshop`/`barracks`/`house` next to them stay white plaster! Zero Age 2→3 geometric growth. |
| **Framed Town/Mil Set (House, Barracks, Range, Stable, Workshop, Market, Camp, Mine, Mill, Dock)** | `*:jade:0` | 464–2,464 | No | 4.3–7.1m | 0.84–1.24x | **0–108** | **6.6** | Zero Age 2→3 geometric or scale change; Mill, Dock, and zero-team-color defects remain unresolved. |
| **Fortified Wall & Gate** | `wall/gate:alder:0` | 520 / 4,248 | Yes | 6.2m / 9.6m | 1.06x / 1.37x | 0 / 244 | **5.6** | Silver Western European battlements clash heavily with East Asian glazed roofs (jade-capped battered curtain walls would transform Imperial Jade!). |

---

## 5. Technical, Material & Pipeline Assessment

### 5.1 GLB Catalogue Budget & LOD Coverage

| Catalogue | Disk Size | Building Models | Building Tris | Avg Tris / Bldg | Has Low & Far LOD? | Key Finding |
|---|---:|---:|---:|---:|:---:|---|
| `frontier-near.glb` | 10.90 MiB | 66 | 376,850 | 5,710 | Yes (`low`: 4.32 MiB / 150k; `far`: 2.56 MiB / 114k) | Contains **69,368 dead tris** from 6 shadowed Age 0/1 TCs (`towncenter:{alder,sun,raven}:{0,1}`). |
| `frontier-early-ages.glb` | 1.70 MiB | 48 | 65,584 | 1,366 | **No** | Clean poly efficiency; needs Low/Far LOD generation. |
| `frontier-ironhold.glb` | 0.95 MiB | 29 | 30,624 | 1,056 | **No** | Under-detailed on Camp/Mine/Mill (`260–428` tris); lacks Low/Far LODs. |
| `frontier-jade-heroes.glb` | 1.72 MiB | 29 | 49,968 | 1,723 | **No** | Good triangle efficiency; lacks staging/precision flags & Low/Far LODs. |
| `frontier-tactical-depth.glb` | 0.17 MiB | 1 | 2,016 | 2,016 | **No** | Single generic `building:bombard`; lacks civ variants & LOD tiers. |

### 5.2 What Already Works Exceptionally Well (Keep & Build On!)
1. **Single-Draw-Call Structure Packing (`packBuildingModel`)**: Merging all static building parts into one draw call with baked vertex AO, triplanar/UV PBR textures, wetness, snow accumulation, and night window glow is rock-solid engineering.
2. **100% Slope Grounding Compliance**: Every single non-farm/dock building extends `-0.46m` to `-0.82m` below `y=0`, preventing floating corners on hills across all 5 civs.
3. **Sunward Sultanate Art Direction (`author-sunward.py`) & Frontier/Feudal Pass (`author-early-ages.py`)**: Proves the exact poly sweet spot (`1,200–3,500` tris for town/mil buildings, `5,000–7,500` tris for TCs/Keeps/Wonders) where models stay blazing-fast on 4 GB RAM hardware while looking genuinely AAA.

---

## 6. Prioritized Recommendations & AAA Upgrade Roadmap

To elevate **every civilization and every age to 9.0+ / 10 ultra-premium quality** without blowing RAM or poly budgets, execute in three clear phases:

### Phase 1 — High-Impact Bugfixes & Quick Wins *(Lifts Game Average from **7.6 → ~8.4** in days)*

1. **Fix `steepenRoof()` Per-Sub-Roof Eave Pivoting ([src/architecture-age.js](src/architecture-age.js#L53-L78))**:
   - Compute each roof mesh's *own* local `min.y` eave (or group contiguous roof clusters by `min.y` within `0.4m`) instead of one global lowest `eave`. Immediately eliminates the floating detached Monastery spires on Alder & Raven!
   - Also cap Imperial `STYLES[3]` from `{height: 1.38, width: 1.15, pitch: 1.38}` to **`{height: 1.24, width: 1.09, pitch: 1.18}`** (and Castle `STYLES[2]` to `{height: 1.12, width: 1.05, pitch: 1.12}`) so Houses/Workshops stop towering above the Town Center and `camp`/`mine` stop exceeding `1.45x` footprint collision.
2. **Fix Jade Team Color Readability & Imperial Plaster Preservation**:
   - In [scripts/blender/author-jade-heroes.py](scripts/blender/author-jade-heroes.py), add **bold vertical team-colored silk banners, roof-ridge dragon-silk pennants, awning trim, AND animated `flag=True` war-standards** across ALL 16 Castle/Imperial Jade buildings (targeting ≥120–300 visible `team` tris per building from 360° angles—or blend `jadeRoof` lightly with a subtle team-colored ridge trim/crest!).
   - In [src/structure-palette.js](src/structure-palette.js#L490-L500), preserve Jade's crisp white imperial plaster (`isJade` alongside `isSultanate`, or restrict `ageSurface` plaster→stone promotion to legacy Alder/Raven) so Jade Imperial TC, Wonder, Monastery, Tower, Keep, and Blacksmith keep their gleaming white-plaster + red-lacquer + emerald-jade contrast, upgrading trim/plinths with golden accents instead of grey cobblestone!
   - Also keep `darkwood` as dark architectural timber at Age 3 on Alder/Raven Town Centers (`wallAge < 3` → always preserve `darkwood` contrast on framed/TC trims!).
3. **Fix Broken Mill Rotors, Floating Mine Cart & 90° Jade Dock**:
   - **Ironhold Mill** ([scripts/blender/author-ironhold.py](scripts/blender/author-ironhold.py#L1007-L1032), [L1342-L1348](scripts/blender/author-ironhold.py#L1342-L1348)): Rotate each sail canvas + wooden lattice frame around the rotor's `-Y` axle by `ang` (matching the 45° diagonal spars!), orient the Feudal axle cylinder horizontally along `-Y`, and give both mills crisp lattice sails like `mill:alder:1`.
   - **Ironhold Castle Mine** ([scripts/blender/author-ironhold.py](scripts/blender/author-ironhold.py#L1378-L1381)): Restore the 4 iron wheels under the ore cart + iron track rails and double prop density on Ironhold Camp/Mine (`300 → ~900` tris).
   - **Jade Mill** ([scripts/blender/author-jade-heroes.py](scripts/blender/author-jade-heroes.py#L594-L604), [L778-L788](scripts/blender/author-jade-heroes.py#L778-L788)): Project a proper timber rotor housing/shaft forward past the flared pagoda eave (`y = -2.45` Age 1 / `-2.68` Age 2) and author 4 proper bamboo-and-canvas lattice sails (or traditional Chinese vertical-slat/cloth windmill vanes) with zero roof clipping!
   - **Jade Dock** ([scripts/blender/author-jade-heroes.py](scripts/blender/author-jade-heroes.py#L627-L642), [L912-L930](scripts/blender/author-jade-heroes.py#L912-L930)): Keep the shore boathouse static on `root` and align the `DockPier` deck outward along **`+X`** (matching Alder/Sun/Raven/Iron), deepen pilings to `z = -2.2`, widen footprint to match `1.25x–1.40x` fill, and add a dock banner flag + lantern bollards.
4. **Fix Landmark Scale Hierarchy & Octagonal Foundations**:
   - Remove the blind `1.25x / 1.28x` boost on `jade keep` ([src/authored-assets.js](src/authored-assets.js#L369)) (change to `~1.04x` so Jade Keep lands around `14.3m`, cleanly below Jade Wonder at `15.9m–18.0m`).
   - Scale `iron wonder` up (`~1.22x` height + taller gilded grand spire → `~18.5m`) so it towers proudly over `iron keep` (`16.9m`).
   - Exclude octagonal/pre-terraced landmarks (`wonder`, `monastery` when civ is `iron`/`jade`) from rectangular `foundation()` in [src/authored-assets.js](src/authored-assets.js#L524), OR generate an octagonal stepped plinth matching the building's base radius rather than roof-eave AABB!
   - Fix the **Age 1 → Age 2 shrinking bug**: rebalance `earlyAgeBuildingScale(type, 1)` for `iron`/`jade` (or scale Castle `iron`/`jade` buildings `+12%` to `+15%` and Imperial `+20%` with added Imperial finials/banners) so every single building grows monotonically `Age 0 < Age 1 < Age 2 < Age 3`.
5. **Fix `bombard` Height/Civ Variants + Duplicate Blacksmith Chimney**:
   - Boost `building:bombard` scale to `~13.8m–14.5m` (so Bombard always commands over Watchtowers) and wire civ-specific crowns (sandstone dome for Sunward, jade pagoda cannon-cap for Jade, iron-banded bastion for Ironhold).
   - Skip procedural chimney injection in [src/architecture-age.js](src/architecture-age.js#L262) when `root.userData.chimneyOutlet` or an authored chimney mesh already exists.

---

### Phase 2 — Material & Visual Cohesion Upgrades *(Lifts Game Average from **8.4 → ~8.9**)*

1. **Refine Ironhold's `iron` Material**: Give `materials.iron` darker forged gunmetal albedo (`#48505a`), higher metalness (`0.55–0.65`), and tighter roughness (`0.42`) so Ironhold's iron trims, brackets, and battlements look like riveted Dwarven steel instead of pale matte grey plastic.
2. **Author Civ-Matched Walls & Gates (At Least 3 Cultural Sets)**:
   - Keep Western European fortified stone for **Alder / Ironhold** (optionally with Ironhold iron-banded merlons).
   - Add **Sunward Desert Sandstone Walls & Pointed-Arch Gate** (warm sandstone + stepped desert merlons + gilded Imperial finials).
   - Add **Jade Imperial Battered Walls & Pagoda Gatehouse** (battered grey-stone curtain wall topped with emerald-jade tile coping + lacquered pagoda gate roof!).
   - *(Bonus)* Add timber-reinforced **Raven Stone-and-Stave Walls & Horned Gatehouse**.
3. **Complete the Sunward Sultanate Set (Just 3 Buildings Left!)**:
   - Re-author `keep:sun:0` (a **Mamluk/Saladin Desert Citadel** with stepped sandstone battlements, domed keep tower, twin round flank towers, and ablaq banded gatehouse!), `camp:sun:0` (sandstone timber-yard with striped awning), and `mine:sun:0` (arched desert quarry portal with team banner) in `author-sunward.py`. Fixing those 3 buildings instantly makes Sunward a **9.3 / 10 AAA masterpiece** across every age!
4. **Upgrade Age 0/1 Moss & Optimize Farms**:
   - Replace blocky bright-green moss prisms (`b.moss`) with low, subtle desaturated olive-moss vertex shading or flatter irregular tufts.
   - Rebuild `farm` at **`~1,200–1,600` tris** (75% triangle savings!) with richer visual detail: wooden corner fences, irrigation ditch/scarecrow/water-jar variations per civ (e.g., flooded jade rice terraces for Jade, date-palm irrigated plots for Sunward, Nordic fenced barley plots for Raven).

---

### Phase 3 — Crown-Jewel Art Overhauls & Pipeline Governance *(Pushes All 5 Civs to **9.0–9.5 / 10**)*

1. **Overhaul Alder & Raven Wonders (`4.5 → 9.5/10`)**:
   - Replace the shared olive-egg placeholder box with two bespoke masterpieces:
     - **Alder Wonder**: A soaring **Gothic High Cathedral** (flying buttresses, rose window with warm night glow, twin bell towers, central copper/gold spire reaching `~20m`).
     - **Raven Wonder**: A monumental **Grand Nordic Stave Hall / Borgund-style Multi-Tier Dragon Cathedral** (tiered dark-shingle pitched roofs, carved dragon prows, glowing runestone courtyard, `~19.5m`).
2. **Re-Author Raven Clans Castle & Imperial Architecture (`5.0 → 9.0/10`)**:
   - Mirror `author-sunward.py`'s lean `1,500–3,500`-tri craft to give Raven Clans true Castle/Imperial **Nordic/Varangian architecture**: stone-plinth heavy timber longhalls, dark wood-shingle roofs, carved wolf/raven ridge prows, round shield balustrades, a stone-and-timber **Varangian Jarl's Fortress Keep**, and a true **Stave Church Monastery**.
3. **Modernize Legacy Alder Castle/Imperial Town Buildings (`6.5 → 9.0/10`)**:
   - Re-author legacy Alder `house`, `mill` (bringing back proper wide canvas lattice sails!), `camp`, `mine`, `barracks`, `range`, `stable`, `workshop`, `blacksmith`, `tower` (removing spiky `_SlateTiles` & 34 degenerate tris) to match `keep:alder:0` and `alder:1` Feudal quality—cutting average Castle tris from `5,706 → ~2,600` while doubling visual crispness!
4. **Add Real Castle → Imperial Visual Upgrades for Ironhold & Jade**:
   - Add lightweight Imperial architectural crowns (gilded ridge dragons/corner bells/extra banners on Jade; forged gold-trimmed bastion crowns/braziers/spires on Ironhold) inside `strengthenArchitecture()` or dedicated Imperial GLB variants so advancing to Age 3 feels dramatic across all 18 buildings, not just the Town Center.
5. **Fix Pipeline Governance & Generate Full LODs**:
   - Update [scripts/blender/rebuild-atlas.mjs](scripts/blender/rebuild-atlas.mjs) so `npm run art:rebuild` runs the **complete, canonical stage sequence** (`base` → `worker-tools` → `figure-forms` → `bows` → `horse-legs` → `castle` → `sunward` → `mounted-forms` → `siege-naval` → `shared-trees` → `lod`) plus verifies all supplementary GLBs (`early-ages`, `ironhold`, `jade-heroes`, `tactical-depth`), preventing accidental regressions.
   - Harden [scripts/blender/build-jade-heroes.mjs](scripts/blender/build-jade-heroes.mjs) with `--apply` staging, `-vn 16 -vc 8` precision flags, and decode validation matching `build-ironhold.mjs`.
   - Strip the **69,368 dead triangles** (6 shadowed Age 0/1 TCs) from `frontier-near/balanced/low/far.glb` and extend `build-lod.mjs` to generate `low`/`far` LOD tiers for `early-ages`, `ironhold`, `jade-heroes`, and `tactical-depth`.
   - Add an automated **CI Visual & Geometry QA Gate** (reusing the checks from this audit: zero degenerate tris, monotonic height `Age 0 ≤ Age 1 ≤ Age 2 ≤ Age 3`, `Wonder > Keep > TC`, `teamTris >= 80` on all non-wall/farm buildings, `staticMinY <= -0.3`, `footprintFill <= 1.35x`, zero floating roof gaps).
