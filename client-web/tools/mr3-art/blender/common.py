"""Blender helpers for Map Room 3's Inferno art: a clean scene, materials, the game's isometric camera, light, render."""
import bpy, math, random, mathutils
from mathutils import Vector
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene
    sc.render.engine='CYCLES'; sc.cycles.device='CPU'
    sc.cycles.samples=96; sc.cycles.use_denoising=True
    try: sc.cycles.denoiser='OPENIMAGEDENOISE'
    except Exception: pass
    sc.render.film_transparent=True
    sc.render.image_settings.file_format='PNG'; sc.render.image_settings.color_mode='RGBA'
    sc.view_settings.view_transform='Standard'; sc.view_settings.look='None'
    sc.cycles.max_bounces=6; sc.cycles.transparent_max_bounces=8
    w=bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True
    bg=w.node_tree.nodes['Background']; bg.inputs[0].default_value=(0.26,0.16,0.12,1); bg.inputs[1].default_value=0.55
    return sc
def mat(name,color,rough=0.6,metal=0.0,emit=None,estr=0.0,sss=0.0,noise=None,bump=0.0,spec=0.5):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; p=nt.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value=(*color,1); p.inputs['Roughness'].default_value=rough; p.inputs['Metallic'].default_value=metal
    try: p.inputs['Specular IOR Level'].default_value=spec
    except Exception: pass
    if emit:
        p.inputs['Emission Color'].default_value=(*emit,1); p.inputs['Emission Strength'].default_value=estr
    if sss:
        p.inputs['Subsurface Weight'].default_value=sss; p.inputs['Subsurface Radius'].default_value=(0.3,0.12,0.06)
    if noise:
        # colour variation and bump from noise
        tc=nt.nodes.new('ShaderNodeTexCoord'); n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=noise[0]; n.inputs['Detail'].default_value=8
        ramp=nt.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].color=(*noise[1],1); ramp.color_ramp.elements[1].color=(*noise[2],1)
        nt.links.new(tc.outputs['Object'],n.inputs['Vector']); nt.links.new(n.outputs['Fac'],ramp.inputs['Fac']); nt.links.new(ramp.outputs['Color'],p.inputs['Base Color'])
        if bump:
            b=nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value=bump; b.inputs['Distance'].default_value=0.05
            n2=nt.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value=noise[0]*3; n2.inputs['Detail'].default_value=10
            nt.links.new(tc.outputs['Object'],n2.inputs['Vector']); nt.links.new(n2.outputs['Fac'],b.inputs['Height']); nt.links.new(b.outputs['Normal'],p.inputs['Normal'])
    return m
def emissive(name,color,strength):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree
    for n in list(nt.nodes):
        if n.type!='OUTPUT_MATERIAL': nt.nodes.remove(n)
    e=nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value=(*color,1); e.inputs[1].default_value=strength
    nt.links.new(e.outputs[0],nt.nodes['Material Output'].inputs[0]); return m
def assign(o,m):
    o.data.materials.clear(); o.data.materials.append(m)
def smooth(o,sub=2,auto=True):
    for p in o.data.polygons: p.use_smooth=True
    if sub:
        md=o.modifiers.new('sub','SUBSURF'); md.levels=sub; md.render_levels=sub
def curve_tube(name,pts,radius,mat_,taper=None,res=24):
    cu=bpy.data.curves.new(name,'CURVE'); cu.dimensions='3D'; cu.bevel_depth=radius; cu.bevel_resolution=6; cu.resolution_u=res
    sp=cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts)-1)
    for bp,p in zip(sp.bezier_points,pts):
        bp.co=Vector(p); bp.handle_left_type=bp.handle_right_type='AUTO'
    if taper:
        for bp,r in zip(sp.bezier_points,taper): bp.radius=r
    cu.use_fill_caps=True
    o=bpy.data.objects.new(name,cu); bpy.context.collection.objects.link(o); o.data.materials.append(mat_); return o
def shadow_catcher(size=8):
    bpy.ops.mesh.primitive_plane_add(size=size,location=(0,0,0)); p=bpy.context.object; p.is_shadow_catcher=True; return p
def iso_camera(scale, target=(0,0,0.5)):
    cam=bpy.data.cameras.new('cam'); cam.type='ORTHO'; cam.ortho_scale=scale
    o=bpy.data.objects.new('cam',cam); bpy.context.collection.objects.link(o)
    el=math.radians(30); az=math.radians(45)
    d=20; o.location=(target[0]+d*math.cos(el)*math.sin(az)*1, target[1]-d*math.cos(el)*math.cos(az), target[2]+d*math.sin(el))
    dirv=Vector(target)-o.location; o.rotation_euler=dirv.to_track_quat('-Z','Y').to_euler()
    bpy.context.scene.camera=o; return o
def lights(key=3.2,fill=0.5):
    # the game's light: from the upper left of the picture
    s=bpy.data.lights.new('key','SUN'); s.energy=key; s.angle=math.radians(6); s.color=(1.0,0.93,0.85)
    o=bpy.data.objects.new('key',s); bpy.context.collection.objects.link(o); o.rotation_euler=(math.radians(50),0,math.radians(-80))
    f=bpy.data.lights.new('fill','SUN'); f.energy=fill; f.color=(1.0,0.55,0.35)
    o2=bpy.data.objects.new('fill',f); bpy.context.collection.objects.link(o2); o2.rotation_euler=(math.radians(70),0,math.radians(120))
def render(path,w,h):
    sc=bpy.context.scene; sc.render.resolution_x=w; sc.render.resolution_y=h; sc.render.resolution_percentage=100
    sc.render.filepath=path; bpy.ops.render.render(write_still=True)

# ---- node helpers and framing for the scenery (scenery.py)
def node(nt,kind,**kw):
    n=nt.nodes.new(kind)
    for k,v in kw.items(): setattr(n,k,v)
    return n
def mixc(nt,a,b,fac,blend='MIX'):
    """mixes two colours (an output socket or an (r,g,b) tuple) by fac (a socket or a float)"""
    m=node(nt,'ShaderNodeMix',data_type='RGBA',blend_type=blend)
    for i,v in ((6,a),(7,b)):
        if isinstance(v,tuple): m.inputs[i].default_value=(*v,1)
        else: nt.links.new(v,m.inputs[i])
    if isinstance(fac,(int,float)): m.inputs[0].default_value=fac
    else: nt.links.new(fac,m.inputs[0])
    return m.outputs[2]
def ramp(nt,src,stops):
    r=node(nt,'ShaderNodeValToRGB'); el=r.color_ramp.elements
    el[0].position,el[0].color=stops[0][0],(*stops[0][1],1); el[1].position,el[1].color=stops[-1][0],(*stops[-1][1],1)
    for p,c in stops[1:-1]:
        e=el.new(p); e.color=(*c,1)
    nt.links.new(src,r.inputs['Fac']); return r.outputs['Color']
def maprange(nt,src,a,b,c=0.0,d=1.0):
    mr=node(nt,'ShaderNodeMapRange'); mr.inputs['From Min'].default_value=a; mr.inputs['From Max'].default_value=b; mr.inputs['To Min'].default_value=c; mr.inputs['To Max'].default_value=d
    nt.links.new(src,mr.inputs['Value']); return mr.outputs['Result']
def math_(nt,op,a,b):
    m=node(nt,'ShaderNodeMath',operation=op)
    for i,v in ((0,a),(1,b)):
        if isinstance(v,(int,float)): m.inputs[i].default_value=v
        else: nt.links.new(v,m.inputs[i])
    return m.outputs[0]
def noise(nt,vec,scale,detail=6,rough=0.5):
    n=node(nt,'ShaderNodeTexNoise'); n.inputs['Scale'].default_value=scale; n.inputs['Detail'].default_value=detail; n.inputs['Roughness'].default_value=rough
    nt.links.new(vec,n.inputs['Vector']); return n.outputs['Fac']
def edges(nt,vec,scale,width):
    """1 on the edges of Voronoi cells (cracks), 0 inside"""
    v=node(nt,'ShaderNodeTexVoronoi',feature='DISTANCE_TO_EDGE'); v.inputs['Scale'].default_value=scale
    nt.links.new(vec,v.inputs['Vector']); return maprange(nt,v.outputs['Distance'],0,width,1,0)
def ao_mul(nt,col,dist=0.06,dark=(0.15,0.09,0.06)):
    ao=node(nt,'ShaderNodeAmbientOcclusion',samples=12); ao.inputs['Distance'].default_value=dist
    return mixc(nt,col,ramp(nt,ao.outputs['AO'],[(0.15,dark),(0.9,(1,1,1))]),1.0,'MULTIPLY')
def shader_mat(name):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree
    return m,nt,nt.nodes['Principled BSDF'],node(nt,'ShaderNodeTexCoord').outputs['Object']
def frame_camera(cam,objs,w,h,margin=1.06,shadow=0.0):
    """points the iso camera at the objects and sets its ortho scale so they fill a w x h picture (shadow: room to
    the lower right for the shadow, as a share of the size)"""
    dg=bpy.context.evaluated_depsgraph_get(); bpy.context.view_layer.update()
    inv=cam.matrix_world.inverted(); xs=[]; ys=[]
    for o in objs:
        e=o.evaluated_get(dg)
        for c in e.bound_box:
            p=inv@(e.matrix_world@Vector(c)); xs.append(p.x); ys.append(p.y)
    x0,x1,y0,y1=min(xs),max(xs),min(ys),max(ys)
    import os as _o
    if _o.environ.get('FRAME_DEBUG'):
        for o in objs:
            e=o.evaluated_get(dg); q=[inv@(e.matrix_world@Vector(c)) for c in e.bound_box]; print('FRAME',o.name,round(min(v.x for v in q),2),round(max(v.x for v in q),2),round(min(v.y for v in q),2),round(max(v.y for v in q),2))
    x1+=(x1-x0)*shadow; y0-=(y1-y0)*shadow*0.5
    cx,cy=(x0+x1)/2,(y0+y1)/2
    cam.location=cam.matrix_world@Vector((cx,cy,0))
    asp=w/h; cam.data.ortho_scale=max(x1-x0,(y1-y0)*asp)*margin if asp>=1 else max((x1-x0)/asp,(y1-y0))*margin


class Blob:
    """(17 December, the user's: "the art that is on the map (lava pools and alike) do not have to be circles/ovals but
    can be complex shapes") an outline of its own, in a unit box (x, y in -1..1): a few soft strokes along bent paths
    (a crescent, a fork, a kidney, a chain of pools) summed as a field, warped by noise, and kept inside the unit
    ellipse (so a lake stays inside the footprint the server keeps clear for it: generateCells phase 3.5).
    `r(x, y)`: below 1 inside, 1 on the edge, more outside, about like a distance scaled to the shape's size (rims and
    shores are drawn between two values of it, as with the ellipses before). Seeded: the same shape for the same seed."""
    def __init__(self, seed, kind=None, lobes=None, fat=1.0):
        rnd = random.Random(seed)
        self.seed = seed * 1.7 + 3.1
        self.kind = kind or rnd.choice(('crescent', 'fork', 'kidney', 'chain', 'arm'))
        self.strokes = []  # (x, y, radius)
        def path(pts, r0, r1, n):
            for i in range(n + 1):
                t = i / n
                # a quadratic through the points
                (ax, ay), (bx, by), (cx, cy) = pts
                x = (1 - t) ** 2 * ax + 2 * (1 - t) * t * bx + t * t * cx
                y = (1 - t) ** 2 * ay + 2 * (1 - t) * t * by + t * t * cy
                self.strokes.append((x, y, r0 + (r1 - r0) * t))
        k = self.kind
        if k == 'crescent':
            a0 = rnd.uniform(0, 6.3); sweep = rnd.uniform(2.2, 3.4); R = rnd.uniform(0.45, 0.6)
            for i in range(19):
                t = i / 18; a = a0 + sweep * t
                self.strokes.append((math.cos(a) * R, math.sin(a) * R * 0.85, 0.08 + 0.15 * math.sin(math.pi * t)))
        elif k == 'fork':
            c = (rnd.uniform(-0.15, 0.15), rnd.uniform(-0.15, 0.15))
            base = rnd.uniform(0, 6.3)
            for j in range(3):
                a = base + j * 2.1 + rnd.uniform(-0.4, 0.4); L = rnd.uniform(0.5, 0.78)
                mid = (c[0] + math.cos(a + 0.5) * L * 0.5, c[1] + math.sin(a + 0.5) * L * 0.5)
                path([c, mid, (c[0] + math.cos(a) * L, c[1] + math.sin(a) * L)], 0.2, 0.07, 12)
        elif k == 'kidney':
            a = rnd.uniform(0, 6.3)
            for j, (d, r) in enumerate(((0.0, 0.34), (0.42, 0.26), (-0.4, 0.22))):
                b = a + j * 1.9 + rnd.uniform(-0.3, 0.3)
                self.strokes.append((math.cos(b) * d, math.sin(b) * d, r))
            # a bay bitten out of one side
            self.bite = (math.cos(a + 1.0) * 0.55, math.sin(a + 1.0) * 0.55, 0.28)
        elif k == 'chain':
            a = rnd.uniform(0, 6.3); n = rnd.choice((3, 4))
            for j in range(n):
                t = j / (n - 1) - 0.5
                x = math.cos(a) * t * 1.25 + math.cos(a + 1.57) * rnd.uniform(-0.18, 0.18)
                y = math.sin(a) * t * 1.25 + math.sin(a + 1.57) * rnd.uniform(-0.18, 0.18)
                self.strokes.append((x, y, rnd.uniform(0.15, 0.24)))
                if j:
                    px, py, _ = self.strokes[-2]
                    for s in (0.33, 0.66):
                        self.strokes.append((px + (x - px) * s, py + (y - py) * s, 0.06))
        else:  # arm: a body with one long arm off it
            a = rnd.uniform(0, 6.3); c = (math.cos(a) * 0.3, math.sin(a) * 0.3)
            self.strokes.append((c[0], c[1], 0.34))
            b = a + math.pi + rnd.uniform(-0.6, 0.6)
            path([c, (c[0] + math.cos(b + 0.6) * 0.5, c[1] + math.sin(b + 0.6) * 0.5), (c[0] + math.cos(b) * 1.05, c[1] + math.sin(b) * 1.05)], 0.16, 0.06, 14)
        self.bite = getattr(self, 'bite', None)
        # (fat: every stroke that much wider: a patch broad as the old ones, a lake's arms as they are)
        if fat != 1.0:
            self.strokes = [(x, y, r * fat) for x, y, r in self.strokes]
        # the field's level that is the edge, and its scale
        self.T = 1.0

    def field(self, x, y):
        # warped by noise, so the strokes don't show as round
        wx = x + 0.12 * nz_(x, y, 1.7, self.seed) + 0.04 * nz_(x, y, 5.0, self.seed + 2)
        wy = y + 0.12 * nz_(x, y, 1.7, self.seed + 7) + 0.04 * nz_(x, y, 5.0, self.seed + 9)
        f = 0.0
        for sx, sy, r in self.strokes:
            d2 = ((wx - sx) ** 2 + (wy - sy) ** 2) / (r * r)
            if d2 < 9: f += math.exp(-d2)
        if self.bite:
            bx, by, br = self.bite
            f -= 1.6 * math.exp(-((wx - bx) ** 2 + (wy - by) ** 2) / (br * br))
        # kept inside the unit ellipse: fades to nothing at its edge
        e = x * x + y * y
        if e > 0.72: f *= max(0.0, (1.0 - e) / 0.28)
        return f

    def r(self, x, y):
        f = self.field(x, y)
        if f <= 1e-4: return 4.0
        # (exp(-d2) at the edge: r = sqrt(d2 at the edge + log(T/f)) / sqrt(d2 at the edge): about a distance)
        return max(0.0, math.sqrt(max(0.0, 1.0 + math.log(0.37 / f) / 1.0)))


def nz_(x, y, f=1.0, seed=0.0):
    return mathutils.noise.noise(Vector((x * f + seed, y * f - seed, seed * 0.37)))
