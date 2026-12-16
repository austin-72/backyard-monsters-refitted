#!/bin/sh
# Renders Map Room 3's scenery with Blender (see render.sh for the bpy setup), then fits it into the tiles.
#   BPY=bpyenv/bin/python OUT=/tmp/mr3-art sh scenery.sh        (Cycles on the CPU: about three quarters of an hour)
set -e
cd "$(dirname "$0")"
R=${RENDERS:-/tmp/mr3-renders}; mkdir -p "$R"
r() { $BPY scenery.py -- $1 "$R/$1$(printf %02d $2)_raw.png" $2 $3 $4 > "$R/log.txt" 2>&1 || { tail -20 "$R/log.txt"; exit 1; }; }
r ember 1 78 38; r ember 2 84 45; r ember 3 97 51; r ember 4 108 52; r ember 5 111 56; r ember 6 121 55
r obsidian 1 50 33; r obsidian 2 58 41; r obsidian 3 68 54; r obsidian 4 78 64; r obsidian 5 89 69; r obsidian 6 102 91; r obsidian 7 100 99
r rocks 1 70 42; r rocks 2 70 45; r rocks 3 102 48; r rocks 4 108 63; r rocks 5 115 61
# the lava lakes (tiles lava01-08: a pool, a lake, a long lake, a big lake, two of each; rendered at twice their size)
rl() { $BPY scenery.py -- lake "$R/lava$(printf %02d $1)_raw.png" $1 $2 $3 > "$R/log.txt" 2>&1 || { tail -20 "$R/log.txt"; exit 1; }; }
rl 1 75 46; rl 2 75 46; rl 3 140 75; rl 4 140 75; rl 5 215 65; rl 6 215 65; rl 7 210 115; rl 8 210 115
r spires 1 120 127; r spires 2 146 147; r spires 3 122 133; r spires 4 146 147; r spires 5 122 96
python3 finish_scenery.py "$R" "${OUT:-/tmp/mr3-art}"
