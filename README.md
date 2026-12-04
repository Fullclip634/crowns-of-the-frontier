# Crowns of the Frontier

A 3D browser real-time strategy game built with Three.js. Build a settlement across four Ages, command five civilizations, play a 20-chapter campaign, skirmish and wave-defense modes, custom battles for up to 8 kingdoms, and online or local Wi-Fi Nearby multiplayer on mouse and touch.

## Play

```powershell
npm install
npm run build
npm start
```

Open **http://localhost:4173** on your computer. On a phone connected to the same Wi-Fi, open **http://YOUR_LAPTOP_WIFI_IP:4173** (landscape recommended). For development, `npm run dev` serves on port 5173; use `npm start` for local WebSocket multiplayer rooms.

For free single-service hosting with multiplayer, see [DEPLOYMENT.md](DEPLOYMENT.md).

### Multiplayer (Online & Nearby)

- **Online rooms:** Open **Multiplayer**, enter a commander name, and create or join a room using its six-character room code. Supports 1v1 modes (Skirmish, Regicide, Dominion, King of the Hill, Imperial Deathmatch, Castle Siege, Monument Race, Naval Conquest) and up to 8-kingdom Custom Battles mixing human players and AI. Disconnected players have a two-minute grace window to rejoin.
- **Nearby (local Wi-Fi / QR):** No internet or server required. Choose **Multiplayer → Nearby** on the same Wi-Fi network or hotspot; one device hosts and friends pair by scanning QR codes. See [NEARBY_MULTIPLAYER.md](NEARBY_MULTIPLAYER.md).
- **In-match chat:** Open **Chat** to message **All** players or only your **Team** (Enter opens and sends on desktop; Escape closes). Chat messages stay in room memory for the active match.

### Custom battles

Choose **Custom Battle** to configure 2 to 8 kingdoms with teams, presets (2v2, 3v3, 4v4, 1v3, 4-way and 8-way FFA), individual AI difficulties, AI health handicaps, AI personalities, starting Age, starting resources, population limits (40–160), shared vision, spectator mode, and six victory rules (Destroy all buildings, Capital conquest, Total conquest, Regicide, Sacred Relic victory, and Ancient Shrines).

Battlefield sizes range from **Spacious** (`240 × 240`) and **Large** (`320 × 320`, skirmish default) through **Huge** (`400 × 400`), **Vast** (`480 × 480`, custom default), and **Epic** (`560 × 560`).

## Included gameplay

- **13 game modes:** Tutorial (*First light*), Conquest Skirmish (*Clash of crowns*), Regicide (*Crownfall*), 10-Wave Survival (*The last bastion*), Endless Defense (*Citadel siege*), Dominion (*The sacred valley*), Monument Race (*An empire eternal*), Peaceful Sandbox (*A quiet kingdom*), Naval Conquest (*Masters of the tide*), King of the Hill (*Crown of the hill*), Imperial Deathmatch, Castle Siege (*Bastion under siege*), and Custom Battle (*War of the kingdoms*).
- **20 campaign chapters across five acts:** Staged objectives, side quests, commander journals, bonus crowns, campaign relics, and automatic checkpoints.
- **5 civilizations:** Alder Kingdom, Sunward Sultanate, Raven Clans, Ironhold Vanguard, and Jade Empire — each with civilization bonuses, unique troops, unique technologies, a Hero General with active/auto-cast skills, and an Imperial Grand Monument power.
- **29 selectable maps (30 including the Chapter XX Limestone Vale map):** Seeded terrain elevation, bridges, shallow fords, cliffs, waterfalls, forests, coastlines, and biomes.
- **20 buildings, 28 trainable units (30 total including Sovereign and Supply caravan), and 27 technologies** across four Ages (Frontier, Feudal, Castle, Imperial), including wooden palisades that upgrade to stone walls in the Castle Age, unit-line promotions (Pikeman/Halberdier, Longswordsman/Champion, Crossbowman/Arbalester, Cavalier/Paladin), Sacred Relics, trade routes, garrisoning, and naval landings.
- **3D rendering & audio:** 17 Blender GLB model packs with age-based architecture, CC0 PBR surfaces from [Poly Haven](https://polyhaven.com/license), dynamic weather and day/night lighting, WebGPU on supported desktop browsers with WebGL 2 default on mobile and automatic fallback (`?renderer=webgl`), plus CC0 recorded sound effects, commander voice cues, and ambient music.

## Controls

Default bindings can be remapped in **Settings → Controls** (`Escape`, `Tab`, `Shift`, `CapsLock`, `F1–F12`, and `1–9` remain reserved).

| Action | Desktop | Phone / tablet |
|---|---|---|
| Select | Left-click; Shift adds; drag box; double-click same type | Tap; double-tap same type; long-press to inspect |
| Command | Right-click; Shift queues | Tap ground, enemies, or resources |
| Pan | Mouse edge scroll, WASD / Arrows, or middle-drag | Drag the battlefield |
| Zoom | Mouse wheel | Two-finger pinch |
| Rotate | Q / E or rotate buttons | Rotate buttons (under `⋯`) |
| Camera angle | V or camera view button | Camera view button (under `⋯`) |
| Inspect selected | I or selection portrait | Tap selection portrait |
| Hide / show panels | Panels button (`columns`) | Panels button (under `⋯`) |
| Center town / Army / Idle | H / M / `.` | Town / Army / Idle buttons |
| Build / Attack move / Stop | B / F / X | Build / Attack / Stop buttons |
| Patrol / Guard / Alert jump | R / G / Backspace | Selection Tactics / Alert banner |
| Production / Tech tree | P / U | Queues / Tech top-bar buttons |
| Control groups / Focus | Ctrl + 1–9 / 1–9 / Space | Type badges / Minimap |
| Ally orders / Pause | Alt + 1–4 / Esc | Comms panel / Menu button |

**Walls & gates:** Choose **Build → Defense → Wall** (palisades in Frontier/Feudal Age, stone from Castle Age), then select a start and end or drag a line, review the preview and cost, and choose **Build wall**. Gates snap onto existing walls or can be converted from three wall sections.

**Graphics presets:** **Performance** uses lighter models and soft ground shadows; **Balanced** uses detailed buildings/resources with 1024×1024 shadows refreshed at 20 Hz; **High** enables the full detailed roster and 2048×2048 shadows at 30 Hz. Automatic quality adjusts to frame pressure; manual presets stay fixed.

## Build, offline play, and verification

```powershell
npm run check
npm run lint
npm test
npm run build
npm run preview
```

Production output is built into `dist/`. See [WEBGPU_MIGRATION.md](WEBGPU_MIGRATION.md), [WEBGPU_RECOVERY_DESIGN.md](WEBGPU_RECOVERY_DESIGN.md), [PROJECTILE_COMBAT_DESIGN.md](PROJECTILE_COMBAT_DESIGN.md), [ART_PIPELINE.md](ART_PIPELINE.md), and [RELEASE_CHECKS.md](RELEASE_CHECKS.md) for architecture and verification details.

## Credits & scope

This is an original playable RTS with procedural and Blender-authored art, fictional civilizations, and its own balance. It contains no Age of Empires assets or branding. Icon, font, texture, and audio attributions are documented in `public/ICON_LICENSES.txt`, `public/AUDIO_LICENSES.txt`, and `src/assets3d/textures/LICENSE.md`.
