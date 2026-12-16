# Map Room 3's Inferno art (16 December)

Makes everything under `server/public/assets/worldmap/inferno/` (Inferno-only Map Room 3):

| Script | Makes |
|---|---|
| `ground.py` | `background.jpg`: the seamless 1024 x 1024 ground (ash and cracked basalt, a few ember cracks) |
| `props.py` | `tiles/*.png`: the rest of the scenery by height (ember patches, netherrack boulders, obsidian shards, the edge's rock spires), textured with Map Room 2's hell tiles (`client-web/public/embed/_assets/hellmap`) |
| `icons.py` | `icons/*.png` and the stronghold's bookmark thumbnail: put together from the Inferno's own building art the way the yard places it (`INFERNOYARDPROPS` imageData): the Under Hall (a player's home), the Inferno Outpost (a stronghold) and each tribe's own Under Hall (its outposts) |
| `blender/` | the resource cell (`icons/resource_cell.png` and its bookmark thumbnail) and the bone fields (`tiles/bones*.png`), modelled and rendered in Blender (Cycles), then scaled down by `finish.py`: run `blender/render.sh` (see its top for the bpy setup). The resource cell is a soul-pod well after the Soul Crucible and the Resource Pod: a stone dais with an ember seam and a golden rune ring, a golden cradle holding a glowing pod of lumps in a veined skin, stone spikes. The bone fields are lumpy mounds of grave dirt with long bones, rib cages, horns and skulls. |
| `alert_tower.py` | the stronghold defenders (`icons/fortification_*_v2.png`): the original alert tower recoloured for the Inferno (molten band, darker iron, bone spikes), and the original relation lights |
| `ui.py` | `rollover/background.png`, `hud/buttons_background.png`: the card and the button bars' dark panels |

`compose.py` and `cands.py` are helpers. Needs Python 3 with Pillow, numpy, opencv-python and cairocffi.

    export MR3_ART_OUT=/tmp/mr3-art
    python3 ground.py && python3 props.py && python3 icons.py && python3 ui.py && python3 alert_tower.py
    BPY=/path/to/bpyenv/bin/python OUT=$MR3_ART_OUT sh blender/render.sh

then copy the contents of `MR3_ART_OUT` into `server/public/assets/worldmap/inferno/`. Seeds are fixed, so the
same pictures come out again.
