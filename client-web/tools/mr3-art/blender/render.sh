#!/bin/sh
# Renders the resource cell and the bone fields with Blender (the bpy module: Blender 4.5 for Python 3.11, e.g.
#   python3.11 -m venv bpyenv && bpyenv/bin/pip install bpy==4.5.0 numpy pillow
# ), then scales them down into OUT. Cycles on the CPU: about a minute and a half in all.
#   BPY=bpyenv/bin/python OUT=/tmp/mr3-art sh render.sh
set -e
cd "$(dirname "$0")"
R=${RENDERS:-/tmp/mr3-renders}; mkdir -p "$R"
$BPY resource_cell.py -- "$R/resource_cell_raw.png"
$BPY bones.py -- "$R/bones01_raw.png" 1 86 62
$BPY bones.py -- "$R/bones02_raw.png" 2 96 70
$BPY bones.py -- "$R/bones03_raw.png" 3 106 78
$BPY bones.py -- "$R/bones04_raw.png" 4 112 84
$BPY bones.py -- "$R/bones05_raw.png" 5 120 92
python3 finish.py "$R" "${OUT:-/tmp/mr3-art}"
