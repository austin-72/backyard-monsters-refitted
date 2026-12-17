# Map Room 3's Inferno art (16 December)

Makes everything under `server/public/assets/worldmap/inferno/` (Inferno-only Map Room 3):

| Script | Makes |
|---|---|
| `ground.py` | `background.jpg`: the seamless 1024 x 1024 ground, Map Room 2's Inferno ground laid out the original Map Room 3's way (16 December, the user's "similar to the inferno MR2 background but in original MR3 style"): red netherrack (MR2's land tiles: a fine rough grain, dark pits, round knobs) mottled light and dark like the original's meadow, with soft-edged bone-gravel clearings (MR2's sand) for its dirt patches, lit from the upper left; (16 December night, "too uniformly red") broad soft fields of dark basalt with thin glowing cracks (MR2's black rock) and more bone gravel, the red duller and wandering between crimson and rust; (16 December night, later, "blend over a further distance") wide, frayed edges between the three, over a cell or two. Also `minimap_ground.png`, 250 x 250, the same three grounds in broad fields for the minimap and the low-detail map |
| `center_icons.py` | (16 December night, "resource outposts are misplaced (not center), same for wild tribes, same for main yard") the places' own pictures (home, resource cell, stronghold, tribe halls) moved so the building (not its soft shadow) is in the middle: the game puts a picture's middle on its hex's. Run after `icons.py`; run again it changes nothing |
| `blender/scenery.py` | the rest of the scenery, modelled and rendered in Blender, fitted into `tiles/*.png` by `blender/finish_scenery.py` (each inside the box the old flat picture filled, so the tiles sit where they did): ember patches (a cracked crust of basalt plates over lava, glowing through), obsidian shards (glossy black glass from rubble), netherrack boulders (angular, faint ember cracks) the edge's rock spires (ledged basalt columns over a rubble skirt), and the lava lakes (`tiles/lava01-08.png`: open lava with slow flow and a cracked cooling skin, below a raised chipped basalt rim lit orange from inside, crust plates floating on it; a pool, a lake, a long lake and a big lake, two of each, over a soft glow; the server puts them where nothing stands, generateCells phase 3.5). Run `blender/scenery.sh`. |
| `icons.py` | `icons/*.png` and the stronghold's bookmark thumbnail: a player's home is the very picture Map Room 2 shows for a player's yard (`mr2_underhall.png`); the rest put together from the Inferno's own building art the way the yard places it (`INFERNOYARDPROPS` imageData): the Inferno Outpost (a stronghold) and each tribe's own Under Hall (its outposts) |
| `blender/` | the resource cell (`icons/resource_cell.png` and its bookmark thumbnail) and the bone fields (`tiles/bones*.png`), modelled and rendered in Blender (Cycles), then scaled down by `finish.py`: run `blender/render.sh` (see its top for the bpy setup). The resource cell is a soul-pod well after the Soul Crucible and the Resource Pod: a stone dais with an ember seam and a golden rune ring, a golden cradle holding a glowing pod of lumps in a veined skin, stone spikes. The bone fields are lumpy mounds of grave dirt with long bones, rib cages, horns and skulls. |
| `alert_tower.py` | the stronghold defenders (`icons/fortification_*_v2.png`): the original alert tower recoloured for the Inferno (molten band, darker iron, bone spikes), and the original relation lights |
| `ui.py` | `rollover/background.png`, `hud/buttons_background.png`: the card and the button bars' dark panels |

`compose.py` and `cands.py` are helpers. Needs Python 3 with Pillow, numpy, opencv-python and cairocffi.

    export MR3_ART_OUT=/tmp/mr3-art
    python3 ground.py && python3 icons.py && python3 center_icons.py && python3 ui.py && python3 alert_tower.py
    BPY=/path/to/bpyenv/bin/python OUT=$MR3_ART_OUT sh blender/render.sh
    BPY=/path/to/bpyenv/bin/python OUT=$MR3_ART_OUT sh blender/scenery.sh

then copy the contents of `MR3_ART_OUT` into `server/public/assets/worldmap/inferno/`. Seeds are fixed, so the
same pictures come out again.
