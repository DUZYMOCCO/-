# Credits & Licenses — 僕、アルバイトォォ！3D (`konbini-3d`)

## Poly Haven Assets (CC0 1.0 Public Domain)
License: https://polyhaven.com/license

### Textures (converted to 512×512 WebP, quality 82)
- **Asphalt 04** (`asphalt_04`): https://polyhaven.com/a/asphalt_04 — parking lot & road PBR (`diff`, `nor`, `arm`) [from local studio archive]
- **Cracked Concrete** (`cracked_concrete`): https://polyhaven.com/a/cracked_concrete — sidewalk & wheel stops PBR (`diff`, `nor`, `arm`) [from local studio archive]
- **Terrazzo Tiles** (`terrazzo_tiles`) by Amal Kumar: https://polyhaven.com/a/terrazzo_tiles — interior convenience store floor PBR (`diff`, `nor`, `arm`)
- **Rectangular Facade Tiles 02** (`rectangular_facade_tiles_02`) by Charlotte Baglioni: https://polyhaven.com/a/rectangular_facade_tiles_02 — exterior convenience store wall tile cladding PBR (`diff`, `nor`, `arm`)

### 3D Models (glTF 1K, embedded/referenced textures resized to 512px WebP)
- **Wet Floor Sign 01** (`WetFloorSign_01`) by Fran Calvente: https://polyhaven.com/a/WetFloorSign_01 (228 tris) — entrance interior caution sign
- **Wall Clock** (`wall_clock`) by PierreB3D: https://polyhaven.com/a/wall_clock (3,658 tris) — back wall clock
- **Utility Box 01** (`utility_box_01`) by James Ray Cock: https://polyhaven.com/a/utility_box_01 (4,404 tris) — exterior side electrical utility box
- **Security Light** (`security_light`) by Maximilian Schuster: https://polyhaven.com/a/security_light (4,668 tris) — exterior facade floodlights
- **Trashbag** (`trashbag`) by Benny Weimer: https://polyhaven.com/a/trashbag (4,482 tris) — exterior recycling station trash bag

## MatSynth Procedural PBR Textures (MPL-2.0)
Pre-baked offline at 512×512 WebP (`albedo`, `normal`, `rough`) from the local MatSynth WGSL shader (`solid.wgsl` / `tools.wgsl`, SPDX-License-Identifier: MPL-2.0):
- `ms_drywall` (`SOLID_DRYWALL`) — interior plaster walls & acoustic ceiling
- `ms_oak` (`SOLID_OAK`) — checkout counter wood-grain body
- `ms_quartz` (`SOLID_QUARTZ`) — checkout countertop
- `ms_brushed_steel` (`SOLID_BRUSHED_STEEL`) — bento chiller, coffee machine, hot-snack warmer trim
- `ms_aluminium` (`SOLID_ALUMINIUM`) — storefront glass mullions, door frames, canopy soffit
- `ms_mill_steel` (`SOLID_MILL_STEEL`) — backroom door, cooler interior, magazine rack frame, vending chassis
- `ms_concrete` (`SOLID_CONCRETE`) — utility poles & surrounding suburban buildings

## Other CC0 Models
- **`sedan_cc0.glb`**: CC0 parked sedan vehicle model reused from the studio's `muscle-detective/assets/models/vehicles/` archive.

## Libraries
- **Three.js r170** (`vendor/three.module.min.js`, `GLTFLoader.js`, `BufferGeometryUtils.js`): MIT License (`vendor/three-LICENSE.txt`).
