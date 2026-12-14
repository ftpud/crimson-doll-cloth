# Crimson doll — Tripo3D + cloth simulation demo

A phone-friendly 3D WebGL page: an anime-style doll generated with **Tripo3D** from a single 2D character sheet, split into **58 separate textured meshes**, rigged to a **Mixamo-compatible skeleton**, and animated with a dance. The **coat tails and every hair lock are simulated cloth** that swings, collides with the body and with other locks. On top sits a switchable **anime (cel + ink) / paint (Kuwahara + paper) screen shader**.

**Live demo:** https://ftpud.github.io/crimson-doll-cloth/

![Anime, paint and take-apart views](docs/screens-anime-paint-apart.png)

Controls: drag to orbit, pinch to zoom. Buttons switch the screen style (Anime → Paint → off), the motion (Dance / Idle / your own Mixamo FBX), pause, slow-mo, physics on/off, jump, wind, take-apart view, and an Outfit panel to hide hair, coat, sleeves, bow or ornaments and set how loose the cloth is.

---

## Repository layout

```
index.html              the whole runtime (three.js r160 from jsDelivr, no build step)
assets/doll.glb         58 skinned parts sharing one 4K atlas (meshopt-compressed)
assets/dance01.glb      skeleton + Tripo "dance_01" clip (also the skeleton source)
assets/idle.glb         Tripo "idle" clip
tools/build2.mjs        rebuilds the parts from the textured rig (shared 4K atlas)
tools/*.mjs             inspection helpers (parts list, rig, animation)
tools/contact-sheet.html  renders every part on its own tile (for categorising)
docs/                   screenshots used here
```

---

## Pipeline

### 0. Input
One front-facing, full-body character sheet on a plain background (A-pose works best). Everything below was driven through the **Tripo3D MCP server** (personal Tripo Studio account) from a Claude session; the same operations exist in the Tripo Studio UI and API.

### 1. Upload the reference
`tripo_create_image_upload_grant(content_type="image/png", size_bytes=<exact>)` → signed S3 URL, then a plain HTTP `PUT` with the returned headers:

```bash
curl -X PUT --data-binary @ref.png \
  -H "Content-Length: <size>" -H "Content-Type: image/png" \
  -H "If-None-Match: *" -H "X-Amz-Meta-Owner-User-Id: <id from grant>" \
  "<upload_url>"
```
Network allowlist needed: `tripo-data.s3.us-west-2.amazonaws.com` (upload) and `*.tripo3d.com` (downloads).

### 2. Image → textured model
```
tripo_image_to_model(
  family="hd", model_version="v3.1-20260211",
  image_key=<object_key>, texture=true, pbr=true, delight=true,
  texture_quality="standard",   # 2K; plenty for phones
  face_limit=80000)             # ~80k tris keeps phones smooth
```
~80 s. Result: one textured mesh. Preview:

![Tripo preview](docs/tripo-preview.png)

### 2b. Re-texture at 4K with painted shading (fixes the "clay" look)
The first texture pass used `delight=true`, which strips the illustration's painted light and shadow, leaving flat white hair and skin that the renderer shades like plaster. Re-texture the **rigged** model from the same reference:
```
tripo_texture_model(source_model_id=<rigged model>, image_key=<reference>,
  texture_quality="detailed",          # 4K atlas
  delight=false,                       # keep the drawing's painted shading
  texture_alignment="original_image")  # align texels to the reference, not the geometry
tripo_export_model(source_model_id=<retextured>, format="glb", texture_size=4096)  → retex.glb
```
The geometry and skin are unchanged (same 51,780 vertices), only the atlas is new.

### 3. Rig for Mixamo animations
```
tripo_rig_model(source_model_id=<model>, topology="biped", spec="mixamo")
```
~20 s. Gives a 65-joint skeleton with `mixamorig:*` names, so Mixamo FBX animations map by bone name. Export it: `tripo_export_model(format="glb", texture_size=2048)` → `rigged.glb` (51.8k verts, 79k tris, one skinned mesh). The model faces **+X**, is **1.0 unit tall**, hips at `(0.119, 0.564, -0.018)`.

### 4. Split into parts (hair / body / outfit)
Generating hair, body and outfit as separate Tripo models from separate images does not line up (each generation has its own scale and pose). Segmenting the one model keeps every part in the same space:
```
tripo_segment_model(source_model_id=<textured model>, segmentation_granularity="detailed")
tripo_export_model(source_model_id=<segmented model>, format="glb", texture_size=2048)  → seg.glb
```
Result: **58 meshes**, each with its own base colour / roughness-metal / normal textures (64–512 px). Crucially, **segment vertices coincide exactly with the rigged mesh's vertices** (max nearest distance 0.0000), which makes weight transfer lossless.

(`tripo_split_image` was also tried; it only removes the background and does not separate garments, so it isn't used.)

### 5. Categorise the parts
`tools/contact-sheet.html` renders each part framed on its own tile:

![Parts](docs/parts-contact-sheet.png)

| Category | Part ids | Runtime treatment |
|---|---|---|
| hair (locks, ponytail, curls) | 0 1 3 8 18 19 20 22 24 25 34 35 36 37 38 42 48 49 50 53 54 55 | **cloth** + lock-vs-lock collision |
| coat tails | 2 5 6 13 15 56 | **cloth** |
| jacket (sleeves, shoulders, collar) | 4 9 14 26 33 39 41 44 57 | skinned |
| headband & bow | 17 | rigid on one bone |
| belts & ornaments | 23 30 32 40 43 45 51 52 | rigid on one bone |
| body (face, bodysuit, legs, gloved arms) | 31 7 10 16 27 28 | skinned |
| boots | 11 12 21 29 46 47 | skinned |

The table lives in `tools/build2.mjs` (`CAT`) and is written into each node's glTF `extras` as `{cat, pid}`.

### 6. Animations
Tripo presets retargeted onto the rigged model (each returns a skeleton-only GLB clip):
```
tripo_retarget_model(source_model_id=<rigged>, motion_source="preset", motion_id="preset:biped:dance_01")
tripo_retarget_model(..., motion_id="preset:biped:idle")
```
`dance01.glb` doubles as the **skeleton source** at runtime (65 joints, inverse bind matrices).

### 7. Rebuild the parts from the textured rig (`tools/build2.mjs`)
```bash
cd tools && npm install && npm i sharp
# work/: retex.glb (step 2b), seg.glb (step 4), dance01.glb (step 6)
node build2.mjs ../work/retex.glb ../work/seg.glb ../work/dance01.glb ../assets/doll.glb
```
Segmentation gives every part its own tiny texture (64–512 px), which blurs the face and hair. Instead the parts are **rebuilt from the textured rig, triangle by triangle**:
1. Merge rigged vertices sharing a position (UV seams) into position ids; map each segment vertex to the nearest rigged vertex's id.
2. A segment triangle = the rigged triangle with the same three position ids (79,408 / 79,408 matched). Each part becomes a new primitive with the rig's exact positions, normals, UVs, skin joints (remapped to `dance01.glb`'s joint order by name) and weights, all sharing **one material with the 4K atlas**.
3. **Face clean-up (always on).** Segmentation put pieces of the face skin, and bang triangles carrying a baked eye texture, into hair locks; as cloth they swung away from the head and showed a second face. Hair triangles inside the face ellipse that lie within 7 mm of the skin, or hang in front of the eyes, are moved into the face part (rigid with the head).
4. *(Optional, off by default: `FACEFIX=1`)* **Face projection experiment.** The script can also add `TEXCOORD_1` that projects an upscaled crop of the reference (`tripo_upscale_image`) onto the face from the front. It matches the drawing exactly head-on, but in motion and at 3/4 angles it gave doubled eyes and jagged bangs, so the shipped model uses Tripo's own 4K face texture. Details of the experiment:
   - **Depth map used by step 3:** a depth map of the face skin (part 31) over the front plane is built; hair triangles inside the face ellipse lying within 7 mm of the skin are moved into the face part (455 tris), and hair triangles hanging in front of the eyes, which carried a baked eye texture, are removed (157 tris).
   - **Projection UVs:** every front-facing vertex (normal·front > 0.2) of the face, bodysuit, collar and bow that projects inside the face crop gets `TEXCOORD_1` = its position in the reference's front view. The model's front view lines up with the drawing almost exactly (model faces +X, 1.0 tall, 846 px per unit, centred at z = 0.00059, y = 0.5006). Hair is excluded so 3D bangs keep their own texture.
5. `prune({keepAttributes:true}) → dedup → textureCompress` (base colour 4096² JPEG q90, other maps 2048²) `→ meshopt` → `doll.glb` (≈3.3 MB).

`tools/eyeprobe2.mjs` lists which parts/vertices sit over each eye, useful when tuning step 3.

### 8. Runtime (`index.html`)
**Hair underlay.** Every hair lock is also drawn as a rigid skinned copy pushed 8 mm inward along its normals, an inner layer of hair that follows the body but not the physics, so gaps between swinging locks (scalp or back) show hair rather than see-through holes.

**Cache busting.** Assets are loaded as `assets/*.glb?v=N`; bump `N` whenever a model file changes so phones don't mix a new page with old cached models.

**Shading.** The atlas carries the drawing's painted light, so lighting is kept soft: the base colour is also fed in as emissive (0.42), roughness 1, low environment and sun intensities.

**Skinning.** Each part becomes a `THREE.SkinnedMesh` bound (`bindMode="detached"`) to one shared `Skeleton` built from `dance01.glb`'s joints. The whole rig is rotated −90° (faces +Z), scaled ×1.65 (≈1.65 m) and offset so the hips sit over the origin. Accessories and the bow get all their weight moved onto their single most-weighted bone, so ornaments stay rigid.

**Cloth (mesh-derived particle lattice).** For each cloth part:
1. Voxel-cluster its vertices (4–4.5 cm cells) into particles; each particle takes the skin weights of the vertex nearest its centroid.
2. Distance constraints between particles of the same part closer than 1.9 cells.
3. Every vertex binds to its 3 nearest particles (inverse-distance weights) with a rest offset.
4. Per tick (120 Hz fixed step): CPU-skin each particle to get its **animated target** `T` and 3×3 skin rotation `R` → Verlet integrate (gravity, damping 0.985, wind) → 3 constraint iterations with capsule collisions → pull toward `T` by a per-particle stiffness → final collision pass.
   - Coat: pinned within 5 cm of the part's top (waistband), stiffness decays exponentially down the tail.
   - Hair: pinned within 15 cm of the head centre, stiffness decays with distance from the scalp.
5. Each frame vertices are rebuilt as `Σ wₖ (xₖ + Rₖ·offsetₖ)` and normals as `R·n_rest`, so cloth follows body rotation without shearing.

**Hair self-collision.** Two layers:
- *Layering constraints:* particle pairs from **different locks** that are within 1.6 cells at rest get a unilateral constraint: never closer than 0.8× rest distance, pulled back (70% per iteration) if farther than 1.35× rest + 4 mm. This keeps the front-to-back order of locks and gives the hair volume.
- *Dynamic repulsion:* a spatial hash (2.2 cm cells) pushes apart any particles of different locks closer than 2.2 cm, once per tick.

**Body colliders** are capsules rebuilt every tick from bone positions: pelvis, spine, chest, neck, head, thighs, shins, feet, upper arms, forearms (radii 3.6–9.5 cm). Coat collides with the legs, pelvis and forearms; hair with the head, neck, torso, pelvis and arms.

**Screen shader.** The scene renders into a 4× MSAA half-float target with a depth texture (≤1.5× device pixel ratio), then one full-screen pass does ACES + sRGB and:
- **Anime:** saturation boost, 4-band luminance posterisation (60% blend), ink outlines from depth Laplacian + alpha silhouette + colour Sobel.
- **Paint:** 4-sector Kuwahara (7×7 taps), warm tint, paper grain and fibres, soft outlines.

**Chest spring.** The front-most bodysuit points left and right of the upper spine are found at load; each side gets a damped spring (k≈300, damping 5.5/s, clamped to 2.2 cm) anchored to the `Spine2` bone and stepped at 120 Hz. Every non-hair vertex gets a `jigW` weight per side (smooth falloff 3–10 cm from the centre, front half only), and the shared material's vertex shader adds `jigW.x·dL + jigW.y·dR` in world space after skinning, so the bodysuit, jacket and ornaments move together. Toggle: Outfit → Chest physics.

**Jump.** A crouch → parabolic hop (≈34 cm) → landing squash is added to the `Hips` bone on top of the current animation, so skinned parts, cloth, hair and springs all react to take-off and landing.

**Camera follow.** The dance travels, so the orbit target eases after the hips (XZ only).

**Your own animation.** *Outfit → Load Mixamo .fbx* parses the file with `FBXLoader` in the browser and retargets by bone name: `q = q_restTarget · q_restSource⁻¹ · q_source`, hips translation scaled by the hips-height ratio.

### 9. Hosting
Static files only. GitHub Pages serves `.glb` with the right MIME type; `.nojekyll` disables Jekyll processing.

---

## Run locally
```bash
python3 -m http.server 8000   # then open http://localhost:8000
```
(Opening `index.html` from disk won't work: browsers block `fetch` from `file://`.)

## Tuning knobs
- Cloth looseness: Outfit slider (scales every particle's stiffness ×0.08–×12, log scale).
- Particle cell size: `new ClothSet('coat', 0.045, …)` / `('hair', 0.04, …)`.
- Pin zones and stiffness decay: `ClothSet.finalize()`.
- Collider radii: `CAPS` table.
- Shader: band count `floor(L*4.)`, Kuwahara step `px*1.05`, edge thresholds in the `smoothstep` calls.

## Known limits
- Collision is particle-vs-capsule and particle-vs-particle, not per triangle; very fast spins can still clip a little.
- Parts hidden under clothing in the source model were not regenerated (`tripo_complete_model` could fill them), so taking the doll apart shows some open backs.
- Paint mode is the most expensive setting on older phones (49 texture taps per pixel).

## Credits
3D model, textures, segmentation, rig and preset motions generated with [Tripo3D](https://www.tripo3d.ai). Rendering with [three.js](https://threejs.org). Character design from the author's own reference sheet.
