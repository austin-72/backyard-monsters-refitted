"""Map Room 3's large lava pools' surface (17 December, the user's: "make larger pools of lava ... The large clusters of lava
and walls should feel natural"): the lava lakes' own lava (scenery.py, KIND 'lake': open lava with slow flow, a cracked
cooling skin of dark crust plates glowing in the cracks, the bump lit from the upper left) as a picture that tiles, seen
as the map is (from 30 degrees up, so the ground's depth is half its width). The game fills each large pool's smooth
outline with it (IoMr3Lava) under a basalt rim and glow of its own, with the spires and boulders of the scenery set
along the shore.

Every texture is the torus's own (4D noise and Voronoi on two circles), so the picture repeats with no seam, and the
crust is only bump and colour (no geometry), so nothing is cut at the picture's edges.
   python lava_tile.py -- OUT W         (OUT: W x W/2 render at 2x is made W*2 x W)"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
args = sys.argv[sys.argv.index('--') + 1:]
OUT, W = args[0], int(args[1])
sc = reset(); sc.cycles.samples = int(os.environ.get('SAMPLES', '48'))
sc.render.film_transparent = False
sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.0

# the ground: a big flat plane, its texture repeating every 1 x 1 (the camera frames exactly one of those)
bpy.ops.mesh.primitive_plane_add(size=6, location=(0.5, 0.5, 0)); pl = bpy.context.object
m = bpy.data.materials.new('lava'); m.use_nodes = True; nt = m.node_tree; p = nt.nodes['Principled BSDF']
p.inputs['Roughness'].default_value = 0.45
tc = node(nt, 'ShaderNodeTexCoord').outputs['Object']
sep = node(nt, 'ShaderNodeSeparateXYZ'); nt.links.new(tc, sep.inputs[0])
# object coords: the plane's centre is (0.5, 0.5) in the world, so world x = obj x + 0.5; the period is 1 either way
TAU = 2 * math.pi
a = math_(nt, 'MULTIPLY', sep.outputs['X'], TAU)
b = math_(nt, 'MULTIPLY', sep.outputs['Y'], TAU)


def torus(R):
    """(vector, w) on the torus of radius R: the 4D point for (x, y)"""
    cx = math_(nt, 'MULTIPLY', math_(nt, 'COSINE', a, 0), R)
    sx = math_(nt, 'MULTIPLY', math_(nt, 'SINE', a, 0), R)
    cy = math_(nt, 'MULTIPLY', math_(nt, 'COSINE', b, 0), R)
    sy = math_(nt, 'MULTIPLY', math_(nt, 'SINE', b, 0), R)
    cmb = node(nt, 'ShaderNodeCombineXYZ')
    nt.links.new(cx, cmb.inputs[0]); nt.links.new(sx, cmb.inputs[1]); nt.links.new(cy, cmb.inputs[2])
    return cmb.outputs[0], sy


def noise4(R, scale, detail=6, rough=0.5, warp=None):
    v, w = torus(R)
    if warp is not None:
        vv = node(nt, 'ShaderNodeVectorMath', operation='ADD'); nt.links.new(v, vv.inputs[0]); nt.links.new(warp[0], vv.inputs[1]); v = vv.outputs[0]
        w = math_(nt, 'ADD', w, warp[1])
    n = node(nt, 'ShaderNodeTexNoise', noise_dimensions='4D'); n.inputs['Scale'].default_value = scale
    n.inputs['Detail'].default_value = detail; n.inputs['Roughness'].default_value = rough
    nt.links.new(v, n.inputs['Vector']); nt.links.new(w, n.inputs['W'])
    return n


def edges4(R, scale, width, warp=None):
    v, w = torus(R)
    if warp is not None:
        vv = node(nt, 'ShaderNodeVectorMath', operation='ADD'); nt.links.new(v, vv.inputs[0]); nt.links.new(warp[0], vv.inputs[1]); v = vv.outputs[0]
        w = math_(nt, 'ADD', w, warp[1])
    vo = node(nt, 'ShaderNodeTexVoronoi', voronoi_dimensions='4D', feature='DISTANCE_TO_EDGE'); vo.inputs['Scale'].default_value = scale
    nt.links.new(v, vo.inputs['Vector']); nt.links.new(w, vo.inputs['W'])
    return maprange(nt, vo.outputs['Distance'], 0, width, 1, 0), vo.outputs['Distance']


R = 1.0 / TAU  # a torus of circumference 1: Scale counts features across the picture's width
# (17 December, the user's "make the lava pools look better like how they look good in MR2, but not the exact same": as
# Map Room 2's lava (its hellmap water tiles): a fine, fiery molten surface, yellow through orange to deep red, with
# rafts of rough, porous black crust floating on it, a glow round their edges and a few thin glowing veins in them)
warpn = noise4(R, 3.0, 3, 0.5)
wv = node(nt, 'ShaderNodeVectorMath', operation='SCALE'); nt.links.new(warpn.outputs['Color'], wv.inputs[0]); wv.inputs['Scale'].default_value = 0.08
warp = (wv.outputs[0], math_(nt, 'MULTIPLY', warpn.outputs['Fac'], 0.08))
# the molten surface: fine turbulent flames over broad hot and cooler swirls
fire = noise4(R, 26.0, 12, 0.72, warp).outputs['Fac']
swirl = noise4(R, 5.0, 4, 0.5, warp).outputs['Fac']
heat = math_(nt, 'ADD', math_(nt, 'MULTIPLY', fire, 0.55), math_(nt, 'MULTIPLY', swirl, 0.45))
hot = ramp(nt, heat, [(0.34, (0.32, 0.015, 0.002)), (0.44, (0.75, 0.07, 0.004)), (0.53, (1.0, 0.22, 0.015)), (0.62, (1.0, 0.45, 0.05)), (0.72, (1.0, 0.75, 0.28))])
# the crust rafts: rough-edged blobs (a detailed noise over a level), about two fifths of the surface
rn = noise4(R, 8.5, 7, 0.62, warp).outputs['Fac']
# (17 December, the user's "The lava should be a pool of lava - not sparse lava in a shallow pool": mostly open
# molten lava, the crust a few small rafts drifting on it)
skin = maprange(nt, rn, 0.6, 0.625)
# their edge: the lava glowing up round them, and a soft scorch just inside
edge = math_(nt, 'MULTIPLY', maprange(nt, rn, 0.57, 0.6), math_(nt, 'SUBTRACT', 1.0, skin))
# the crust: porous charcoal, pitted, flecked a little lighter
pits = noise4(R, 70.0, 5, 0.7).outputs['Fac']
fleck = maprange(nt, noise4(R, 110.0, 2, 0.5).outputs['Fac'], 0.62, 0.72)
crustc = mixc(nt, mixc(nt, (0.018, 0.013, 0.011), (0.06, 0.045, 0.04), pits), (0.13, 0.1, 0.09), fleck)
# a few thin veins glowing in the crust
cr, crd = edges4(R, 5.0, 0.012, warp)
veinmask = maprange(nt, noise4(R, 3.0, 2, 0.5).outputs['Fac'], 0.5, 0.6)
vein = math_(nt, 'MULTIPLY', cr, veinmask)
ecol = mixc(nt, hot, (1.0, 0.32, 0.03), skin)
estr = math_(nt, 'ADD', math_(nt, 'ADD', math_(nt, 'MULTIPLY', math_(nt, 'SUBTRACT', 1.0, skin), 0.85), math_(nt, 'MULTIPLY', edge, 1.2)), math_(nt, 'MULTIPLY', math_(nt, 'MULTIPLY', skin, vein), 2.6))
nt.links.new(ecol, p.inputs['Emission Color']); nt.links.new(estr, p.inputs['Emission Strength'])
nt.links.new(mixc(nt, (0.25, 0.04, 0.01), crustc, skin), p.inputs['Base Color'])
p.inputs['Roughness'].default_value = 0.8
# the rafts stand up off the lava, their tops pitted: bump, lit from the upper left
bm_ = node(nt, 'ShaderNodeBump'); bm_.inputs['Strength'].default_value = 1.0; bm_.inputs['Distance'].default_value = 0.01
nt.links.new(math_(nt, 'ADD', math_(nt, 'MULTIPLY', maprange(nt, rn, 0.6, 0.66), 0.8), math_(nt, 'MULTIPLY', math_(nt, 'MULTIPLY', pits, skin), 0.25)), bm_.inputs['Height'])
nt.links.new(bm_.outputs['Normal'], p.inputs['Normal'])
assign(pl, m)

# the camera: the game's 30 degrees up, looking straight along the ground's y (so the picture's sides are the texture's
# period); one period across (ortho scale 1), its depth half as tall
cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = 1.0
co = bpy.data.objects.new('cam', cam); bpy.context.collection.objects.link(co)
el = math.radians(30); d = 20
co.location = (0.5, 0.5 - d * math.cos(el), d * math.sin(el))
co.rotation_euler = (Vector((0.5, 0.5, 0)) - co.location).to_track_quat('-Z', 'Y').to_euler()
sc.camera = co
# the game's light (common.lights) turned with the camera: it looks along y here, the game's camera along the diagonal
s = bpy.data.lights.new('key', 'SUN'); s.energy = 3.2; s.angle = math.radians(6); s.color = (1.0, 0.93, 0.85)
o = bpy.data.objects.new('key', s); bpy.context.collection.objects.link(o); o.rotation_euler = (math.radians(50), 0, math.radians(-80 - 45))
f = bpy.data.lights.new('fill', 'SUN'); f.energy = 0.45; f.color = (1.0, 0.55, 0.35)
o2 = bpy.data.objects.new('fill', f); bpy.context.collection.objects.link(o2); o2.rotation_euler = (math.radians(70), 0, math.radians(120 - 45))
render(OUT, W * 2, W)
