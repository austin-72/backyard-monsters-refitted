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
