"""Map Room 3's Inferno scenery, modelled and rendered (16 December, the user's: "make sure any new art made doesnt look
like a flat image"):
  ember     a lava patch under a cracked crust of basalt plates, glowing through the cracks and an open pool or two
  obsidian  a cluster of glossy black volcanic-glass shards jutting from rubble
  rocks     netherrack boulders, faceted, with faint ember cracks
  spires    the map edge's rock spires: tall ledged basalt columns over a rubble skirt, embers in their cracks
  lake      (16 December, the critics' and the user's "some lava pits might be cool") a lava lake: open lava with slow
            flow streaks below a raised, chipped basalt rim lit orange from inside, crust plates floating on it, clinker
            boulders on the rim. IDX 1-2 a pool, 3-4 a lake, 5-6 a long lake, 7-8 a big lake.
   python scenery.py -- KIND OUT IDX W H      (W x H: the picture's box, the render is 4x; finish_scenery.py fits it)"""
import sys, os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
import bmesh
args=sys.argv[sys.argv.index('--')+1:]
KIND,OUT,IDX,W,H=args[0],args[1],int(args[2]),int(args[3]),int(args[4])
sc=reset(); sc.cycles.samples=80
random.seed({'ember':100,'obsidian':400,'rocks':300,'spires':500,'lake':700}[KIND]+IDX*7)
def last(): return bpy.context.object
def ntex(name,kind,**kw):
    t=bpy.data.textures.new(name,kind)
    for k,v in kw.items(): setattr(t,k,v)
    return t
def displace(o,tex,strength,mid=0.5,group=None,coords='LOCAL'):
    d=o.modifiers.new('d','DISPLACE'); d.texture=tex; d.strength=strength; d.mid_level=mid; d.texture_coords=coords
    if group: d.vertex_group=group
    return d
def tex_ramp(t,stops):
    t.use_color_ramp=True; el=t.color_ramp.elements
    el[0].position,el[0].color=stops[0][0],(stops[0][1],)*3+(1,); el[1].position,el[1].color=stops[-1][0],(stops[-1][1],)*3+(1,)
    for p,v in stops[1:-1]:
        e=el.new(p); e.color=(v,v,v,1)
def nz(x,y,f=1.0,seed=0.0):
    return mathutils.noise.noise(Vector((x*f+seed,y*f-seed,seed*0.37)))
def rock_mat(name,lo,hi,crack_glow=0.0,glow_band=None,strata=False,crack_scale=6):
    """rock: mottled lo..hi, darker in its crevices, fine cracks (glowing where crack_glow; only below glow_band[1] in Z)"""
    m,nt,p,tc=shader_mat(name)
    p.inputs['Roughness'].default_value=0.88
    col=ramp(nt,noise(nt,tc,4,8),[(0.3,lo),(0.72,hi)])
    if strata:
        sx=node(nt,'ShaderNodeSeparateXYZ'); nt.links.new(tc,sx.inputs[0])
        wv=node(nt,'ShaderNodeTexWave',wave_type='BANDS',bands_direction='Z'); wv.inputs['Scale'].default_value=2.2; wv.inputs['Distortion'].default_value=3; wv.inputs['Detail'].default_value=4
        nt.links.new(tc,wv.inputs['Vector'])
        col=mixc(nt,col,(0.2,0.07,0.045),maprange(nt,wv.outputs['Fac'],0.6,0.9,0,0.3))
    cr=edges(nt,tc,crack_scale,0.014)
    col=mixc(nt,col,(0.012,0.008,0.007),math_(nt,'MULTIPLY',cr,0.85))
    col=ao_mul(nt,col,0.08,(0.1,0.06,0.045))
    nt.links.new(col,p.inputs['Base Color'])
    if crack_glow:
        mask=maprange(nt,noise(nt,tc,1.4,2),0.55,0.66)
        if glow_band:
            sx2=node(nt,'ShaderNodeSeparateXYZ'); nt.links.new(tc,sx2.inputs[0])
            mask=math_(nt,'MULTIPLY',mask,maprange(nt,sx2.outputs['Z'],glow_band[1],glow_band[0]))
        p.inputs['Emission Color'].default_value=(1.0,0.3,0.05,1)
        nt.links.new(math_(nt,'MULTIPLY',math_(nt,'MULTIPLY',cr,mask),crack_glow),p.inputs['Emission Strength'])
    h=math_(nt,'MULTIPLY_ADD',cr,-0.7)
    nt.links.new(noise(nt,tc,22,10),h.node.inputs[2])
    b=node(nt,'ShaderNodeBump'); b.inputs['Strength'].default_value=0.7; b.inputs['Distance'].default_value=0.04
    nt.links.new(h,b.inputs['Height']); nt.links.new(b.outputs['Normal'],p.inputs['Normal'])
    return m
def boulder(x,y,r,mt,squash=0.62,facets=True,sink=0.28,cuts=None):
    """a rock: a ball cut by random planes into an angular chunk, roughened"""
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3,radius=r,location=(0,0,0)); o=last()
    if facets:
        bm=bmesh.new(); bm.from_mesh(o.data)
        for k in range(cuts or random.randint(6,10)):
            nrm=Vector((random.uniform(-1,1),random.uniform(-1,1),random.uniform(-0.6,1))).normalized()
            co=nrm*r*random.uniform(0.62,0.85)
            g=bm.verts[:]+bm.edges[:]+bm.faces[:]
            res=bmesh.ops.bisect_plane(bm,geom=g,plane_co=co,plane_no=nrm,clear_outer=True)
            edges_=[e for e in res['geom_cut'] if isinstance(e,bmesh.types.BMEdge)]
            if edges_: bmesh.ops.holes_fill(bm,edges=edges_,sides=0)
        bm.to_mesh(o.data); bm.free()
        bv=o.modifiers.new('bv','BEVEL'); bv.width=r*0.04; bv.segments=2; bv.limit_method='ANGLE'
        s_=o.modifiers.new('s','SUBSURF'); s_.levels=s_.render_levels=2; s_.subdivision_type='SIMPLE'
    t2=ntex('lump','CLOUDS',noise_scale=r*0.7,noise_depth=3); displace(o,t2,r*0.16)
    t3=ntex('chip','CLOUDS',noise_scale=r*0.2,noise_depth=2); displace(o,t3,r*0.05)
    for pl in o.data.polygons: pl.use_smooth=False
    o.scale=(1,random.uniform(0.75,1.0),squash); o.rotation_euler=(0,0,random.uniform(0,6.3))
    o.location=(x,y,r*squash*(1-sink*2))
    assign(o,mt); return o
objs=[]
shadow_catcher(14)

# ================================================================ ember patch
if KIND=='ember':
    seed=IDX*3.1
    # (17 December, the user's "do not have to be circles/ovals but can be complex shapes": an outline of its own, Blob,
    # on the same unit as the old wobbled circle: bent, forked or a crescent)
    B=Blob(900+IDX*17, ('crescent','kidney','arm','fork','chain','crescent')[IDX-1], fat=1.45)
    def rr_(x,y): return B.r(x,y)
    def edge_r(a):
        # (for things put on the rim: the outline's distance along a ray, found by stepping out)
        d=0.05
        while d<1.2 and B.r(math.cos(a)*d,math.sin(a)*d)<1.0: d+=0.02
        return d
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=280,y_subdivisions=280,size=2.6); cr=last()
    bm=bmesh.new(); bm.from_mesh(cr.data)
    holes=[(random.uniform(-0.35,0.35),random.uniform(-0.35,0.35),random.uniform(0.1,0.17)) for _ in range(1+IDX//2)]
    dead=[]
    for v in bm.verts:
        x,y=v.co.x,v.co.y; r=rr_(x,y)
        if r>1.0 or any(math.hypot(x-hx,y-hy)<hr*(1+0.35*nz(x,y,6,seed+hr)) for hx,hy,hr in holes): dead.append(v)
    bmesh.ops.delete(bm,geom=dead,context='VERTS'); bm.to_mesh(cr.data); bm.free()
    vg=cr.vertex_groups.new(name='w')
    for v in cr.data.vertices:
        x,y=v.co.x,v.co.y; r=min(1.0,rr_(x,y))
        w=1.0 if r<0.62 else max(0.0,1-((r-0.62)/0.38)**1.4)
        vg.add([v.index],w,'REPLACE')
        v.co.z=0.03*(1-r*r)
    # (smaller plates than the round patches had: a shape of its own is narrower, and the picture is filled with it)
    t=ntex('plates','VORONOI',noise_scale=random.uniform(0.12,0.15),distance_metric='DISTANCE'); t.color_mode='INTENSITY'
    t.weight_1=-1.0; t.weight_2=1.0; t.noise_intensity=1.0
    tex_ramp(t,[(0.0,0.0),(0.05,0.55),(0.12,0.9),(1.0,1.0)])
    displace(cr,t,0.095,0.0,'w')
    displace(cr,ntex('grain','CLOUDS',noise_scale=0.08,noise_depth=2),0.025)
    displace(cr,ntex('warp','CLOUDS',noise_scale=0.5,noise_depth=2),0.05)
    so=cr.modifiers.new('so','SOLIDIFY'); so.thickness=0.04; so.offset=-1
    m,nt,p,tc=shader_mat('crust'); p.inputs['Roughness'].default_value=0.85
    sx=node(nt,'ShaderNodeSeparateXYZ'); nt.links.new(tc,sx.inputs[0])
    col=ramp(nt,noise(nt,tc,7,8),[(0.3,(0.02,0.016,0.015)),(0.6,(0.06,0.045,0.04)),(0.8,(0.15,0.12,0.11))])
    top=maprange(nt,sx.outputs['Z'],0.08,0.16,0,0.6)
    col=mixc(nt,col,(0.2,0.17,0.15),math_(nt,'MULTIPLY',top,maprange(nt,noise(nt,tc,14,4),0.5,0.7)))
    col=ao_mul(nt,col,0.05,(0.05,0.03,0.025))
    nt.links.new(col,p.inputs['Base Color'])
    heat=maprange(nt,sx.outputs['Z'],0.075,0.0,0,1)
    vl=node(nt,'ShaderNodeVectorMath',operation='LENGTH'); nt.links.new(tc,vl.inputs[0])
    heat=math_(nt,'MULTIPLY',heat,maprange(nt,vl.outputs['Value'],0.55,0.8,1,0))
    p.inputs['Emission Color'].default_value=(1.0,0.22,0.03,1)
    nt.links.new(math_(nt,'MULTIPLY',math_(nt,'POWER',heat,2.2),1.6),p.inputs['Emission Strength'])
    b=node(nt,'ShaderNodeBump'); b.inputs['Strength'].default_value=0.6; b.inputs['Distance'].default_value=0.03
    nt.links.new(noise(nt,tc,30,10),b.inputs['Height']); nt.links.new(b.outputs['Normal'],p.inputs['Normal'])
    assign(cr,m); objs.append(cr)
    # the lava under it
    # (the lava under the crust in the outline's shape, a little inside it: none showing past the crust's edge)
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=120,y_subdivisions=120,size=2.4,location=(0,0,0.06)); lv=last()
    bm=bmesh.new(); bm.from_mesh(lv.data)
    bmesh.ops.delete(bm,geom=[v for v in bm.verts if rr_(v.co.x,v.co.y)>0.8],context='VERTS'); bm.to_mesh(lv.data); bm.free()
    lm,nt,p,tc=shader_mat('lava'); p.inputs['Base Color'].default_value=(0.3,0.05,0.01,1); p.inputs['Roughness'].default_value=0.35
    n1=noise(nt,tc,5,8,0.6)
    p.inputs['Emission Strength'].default_value=1.7
    nt.links.new(ramp(nt,n1,[(0.35,(0.6,0.04,0.004)),(0.58,(1.0,0.2,0.015)),(0.8,(1.0,0.45,0.08))]),p.inputs['Emission Color'])
    b=node(nt,'ShaderNodeBump'); b.inputs['Strength'].default_value=0.4; nt.links.new(n1,b.inputs['Height']); nt.links.new(b.outputs['Normal'],p.inputs['Normal'])
    assign(lv,lm)
    L=bpy.data.lights.new('glow','POINT'); L.energy=6; L.color=(1.0,0.4,0.1); L.shadow_soft_size=0.6
    lo=bpy.data.objects.new('glow',L); bpy.context.collection.objects.link(lo); lo.location=(0,0,0.35)
    # a few loose clinkers on the rim
    rk=rock_mat('clinker',(0.02,0.016,0.015),(0.1,0.08,0.07))
    # (on the outline, wherever it runs: a point picked where the outline's measure is about 1)
    for k in range(4+IDX):
        for _ in range(400):
            x,y=random.uniform(-1.1,1.1),random.uniform(-1.1,1.1)
            if 0.92<rr_(x,y)<1.04: break
        objs.append(boulder(x,y,random.uniform(0.035,0.07),rk,0.6))
    lights(key=3.4,fill=0.5); SHADOW=0.05

# ================================================================ obsidian shards
elif KIND=='obsidian':
    gm=rock_mat('rubble',(0.02,0.016,0.016),(0.075,0.06,0.058),crack_glow=1.2,crack_scale=9)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=24,radius=1,location=(0,0,-0.03)); base=last()
    base.scale=(0.3,0.28,0.1); smooth(base,1)
    displace(base,ntex('lumps','CLOUDS',noise_scale=0.2,noise_depth=3),0.14); assign(base,gm); objs.append(base)
    for k in range(7+IDX):
        a=random.uniform(0,2*math.pi); d=random.uniform(0.2,0.36)
        objs.append(boulder(math.cos(a)*d,math.sin(a)*d*0.9,random.uniform(0.03,0.06),gm,0.65))
    glass,nt,p,tc=shader_mat('obsidian')
    p.inputs['Roughness'].default_value=0.12; p.inputs['Coat Weight'].default_value=0.3; p.inputs['Coat Roughness'].default_value=0.02
    try: p.inputs['Specular IOR Level'].default_value=0.35
    except Exception: pass
    lw=node(nt,'ShaderNodeLayerWeight'); lw.inputs['Blend'].default_value=0.35
    col=mixc(nt,(0.006,0.005,0.008),(0.07,0.012,0.09),lw.outputs['Facing'])
    col=mixc(nt,col,(0.02,0.018,0.022),maprange(nt,noise(nt,tc,6,6),0.45,0.7,0,0.8))
    nt.links.new(col,p.inputs['Base Color'])
    n_=2+IDX
    for k in range(n_):
        main=k==0
        a=random.uniform(0,2*math.pi); d=0 if main else random.uniform(0.1,0.34)
        x,y=math.cos(a)*d,math.sin(a)*d
        h=(random.uniform(0.85,1.0) if main else random.uniform(0.3,0.75))*(0.62+0.05*IDX)
        r=h*random.uniform(0.22,0.3)
        bpy.ops.mesh.primitive_cone_add(vertices=random.choice((4,5,5,6)),radius1=r,radius2=r*random.uniform(0.0,0.12),depth=h,location=(0,0,h/2)); o=last()
        for v in o.data.vertices: v.co.z+=h/2
        for v in o.data.vertices:
            if v.co.z>h/2: v.co.x+=random.uniform(-0.25,0.25)*r; v.co.y+=random.uniform(-0.25,0.25)*r; v.co.z+=random.uniform(-0.12,0.05)*h
            else: v.co.x*=random.uniform(0.8,1.2); v.co.y*=random.uniform(0.8,1.2); v.co.z-=0.08
        bv=o.modifiers.new('bv','BEVEL'); bv.width=0.012; bv.segments=2
        o.location=(x,y,-0.04)
        out=random.uniform(0.0,0.15) if main else random.uniform(0.3,0.7)
        o.rotation_euler=(-math.sin(a)*out,math.cos(a)*out,random.uniform(0,6.3))
        assign(o,glass); objs.append(o)
    for k in range(5+IDX):
        a=random.uniform(0,2*math.pi); d=random.uniform(0.2,0.36)
        r=random.uniform(0.02,0.04)
        bpy.ops.mesh.primitive_cone_add(vertices=5,radius1=r,radius2=0,depth=r*random.uniform(1.5,3),location=(math.cos(a)*d,math.sin(a)*d*0.85,r*0.5)); o=last()
        o.rotation_euler=(random.uniform(0.8,1.6),0,random.uniform(0,6.3)); assign(o,glass); objs.append(o)
    A=bpy.data.lights.new('rim','AREA'); A.energy=35; A.size=1.5; A.color=(1.0,0.45,0.15)
    ao_=bpy.data.objects.new('rim',A); bpy.context.collection.objects.link(ao_); ao_.location=(1.6,1.6,0.8)
    ao_.rotation_euler=(Vector((0,0,0.4))-ao_.location).to_track_quat('-Z','Y').to_euler()
    S=bpy.data.lights.new('sheen','AREA'); S.energy=12; S.size=2.5; S.color=(1.0,0.85,0.75)
    so_=bpy.data.objects.new('sheen',S); bpy.context.collection.objects.link(so_); so_.location=(-1.5,-0.3,2.2)
    so_.rotation_euler=(Vector((0,0,0.4))-so_.location).to_track_quat('-Z','Y').to_euler()
    lights(key=3.8,fill=0.5); SHADOW=0.22

# ================================================================ boulders
elif KIND=='rocks':
    mt=rock_mat('netherrack',(0.02,0.007,0.005),(0.09,0.03,0.018),crack_glow=2.6,crack_scale=9)
    n_=2+(IDX+1)//2
    spots=[]
    for k in range(n_):
        for _ in range(200):
            a=random.uniform(0,2*math.pi); d=0 if k==0 else random.uniform(0.25,0.55)
            x,y=math.cos(a)*d,math.sin(a)*d
            if all(math.dist((x,y),q)>0.32 for q in spots): break
        spots.append((x,y))
        r=(0.36 if k==0 else random.uniform(0.17,0.28))*(0.85+0.05*IDX)
        objs.append(boulder(x,y,r,mt,random.uniform(0.6,0.85)))
    for k in range(6+2*IDX):
        a=random.uniform(0,2*math.pi); d=random.uniform(0.3,0.8)
        objs.append(boulder(math.cos(a)*d,math.sin(a)*d*0.8,random.uniform(0.03,0.07),mt,0.6))
    lights(key=3.6,fill=0.6); SHADOW=0.12

# ================================================================ spires
elif KIND=='spires':
    mt=rock_mat('basalt',(0.016,0.012,0.011),(0.075,0.058,0.052),crack_glow=3.0,glow_band=(0.0,0.5),strata=True,crack_scale=8)
    plan={1:[1.25,0.8,0.55],2:[1.4,0.95,0.75,0.5],3:[1.1,0.9,0.6],4:[1.3,1.05,0.7,0.55,0.4],5:[0.75,0.6,0.5,0.4]}[IDX]
    spots=[]
    for k,hgt in enumerate(plan):
        for _ in range(300):
            a=random.uniform(0,2*math.pi); d=0 if k==0 else random.uniform(0.22,0.5 if IDX!=5 else 0.62)
            x,y=math.cos(a)*d,math.sin(a)*d
            if all(math.dist((x,y),q)>0.24 for q in spots): break
        spots.append((x,y))
        r0=hgt*random.uniform(0.13,0.17)+0.05
        lx,ly=random.uniform(-0.12,0.12),random.uniform(-0.12,0.12)
        K,M=30,16; ph=random.uniform(0,1); steps=random.uniform(3,5)
        bm=bmesh.new(); rings=[]
        for i in range(K):
            t=i/(K-1); z=t*hgt
            rr=r0*(1-0.72*t**1.25)*(1.0+0.08*math.sin(t*11+ph*6))*(0.35+0.65*min(1,(1-t)*6))
            if ((t*steps+ph)%1.0)<0.18: rr*=1.03
            ring=[]
            for j in range(M):
                a2=2*math.pi*j/M; jit=1+0.3*mathutils.noise.noise(Vector((math.cos(a2)*1.7,math.sin(a2)*1.7,z*3+k*5)))
                ring.append(bm.verts.new((x+lx*t**1.5*hgt+math.cos(a2)*rr*jit,y+ly*t**1.5*hgt+math.sin(a2)*rr*jit,z-0.05)))
            rings.append(ring)
        tip=bm.verts.new((x+lx*hgt,y+ly*hgt,hgt+0.02))
        for i in range(K-1):
            for j in range(M):
                bm.faces.new((rings[i][j],rings[i][(j+1)%M],rings[i+1][(j+1)%M],rings[i+1][j]))
        for j in range(M): bm.faces.new((rings[-1][j],rings[-1][(j+1)%M],tip))
        me=bpy.data.meshes.new('spire'); bm.to_mesh(me); bm.free()
        o=bpy.data.objects.new('spire',me); bpy.context.collection.objects.link(o)
        for pl in me.polygons: pl.use_smooth=False
        s=o.modifiers.new('s','SUBSURF'); s.levels=s.render_levels=1
        displace(o,ntex('chunks','VORONOI',noise_scale=0.12,distance_metric='DISTANCE'),0.1)
        displace(o,ntex('rough','CLOUDS',noise_scale=0.12,noise_depth=3),0.035)
        assign(o,mt); objs.append(o)
    # the rubble skirt
    for k in range(10+2*len(plan)):
        a=random.uniform(0,2*math.pi); d=random.uniform(0.2,0.75)
        objs.append(boulder(math.cos(a)*d,math.sin(a)*d*0.85,random.uniform(0.05,0.13),mt,0.6))
    lights(key=3.8,fill=0.6); SHADOW=0.32

# ================================================================ lava lake
elif KIND=='lake':
    seed=IDX*5.3
    # the lake's outline: an ellipse by its kind, wobbled
    # (the half-axes across the picture and into it: the camera looks down at 30 degrees, so into it counts half)
    AX,AY={1:(0.85,0.95),2:(0.9,0.95),3:(1.4,1.4),4:(1.45,1.35),5:(2.5,1.4),6:(2.6,1.45),7:(2.3,2.3),8:(2.4,2.2)}[IDX]
    RA=(AX+AY)/2; IN=1-0.13/RA; RO=1+min(0.5/RA,0.4)
    # (loop 4: lobed, with bays and a point or two, not a stamped ellipse)
    # (17 December, the user's "do not have to be circles/ovals but can be complex shapes": an outline of its own, Blob:
    # a crescent, a fork, a chain of pools, an arm; inside the same ellipse, so inside the cells the server keeps clear;
    # a little smaller than that ellipse so the rim fits in it too)
    B=Blob(700+IDX*29, {1:'kidney',2:'crescent',3:'arm',4:'fork',5:'chain',6:'crescent',7:'fork',8:'kidney'}[IDX])
    SH=1.0/(RO+0.04)
    def rnorm(x,y): return B.r(x/AX/SH,y/AY/SH)
    def edge_r(a):
        d=0.05
        while d<1.3 and rnorm(math.cos(a)*d*AX,math.sin(a)*d*AY)<1.0: d+=0.02
        return d
    # the lava: a sheet a little below the rim's foot, open, with slow streaks
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=int(90*AX),y_subdivisions=int(90*AY),size=2.0); lv=last(); lv.scale=(AX*1.05,AY*1.05,1)
    bpy.ops.object.transform_apply(scale=True)
    bm=bmesh.new(); bm.from_mesh(lv.data)
    dead=[v for v in bm.verts if rnorm(v.co.x,v.co.y)>0.97]
    bmesh.ops.delete(bm,geom=dead,context='VERTS'); bm.to_mesh(lv.data); bm.free()
    for v in lv.data.vertices: v.co.z=0.015+0.01*nz(v.co.x,v.co.y,3,seed)
    lm,nt,p,tc=shader_mat('lava'); p.inputs['Roughness'].default_value=0.45
    # slow flow: noise warped along the lake's length, a few soft streaks
    wv=node(nt,'ShaderNodeTexWave',wave_type='BANDS',bands_direction='X'); wv.inputs['Scale'].default_value=1.6; wv.inputs['Distortion'].default_value=14; wv.inputs['Detail'].default_value=8; wv.inputs['Detail Scale'].default_value=2
    nt.links.new(tc,wv.inputs['Vector'])
    n1=noise(nt,tc,2.6,8,0.62)
    flow=math_(nt,'ADD',math_(nt,'MULTIPLY',wv.outputs['Fac'],0.3),math_(nt,'MULTIPLY',n1,0.7))
    # a cooling skin over part of it: dark crust islands, cracked, glowing in the cracks
    # (loop 4: cooler towards the shore, a crust thickening there; the middle the brightest)
    sc_=node(nt,'ShaderNodeVectorMath',operation='MULTIPLY'); nt.links.new(tc,sc_.inputs[0]); sc_.inputs[1].default_value=(1/AX,1/AY,0)
    ln_=node(nt,'ShaderNodeVectorMath',operation='LENGTH'); nt.links.new(sc_.outputs['Vector'],ln_.inputs[0])
    edge=maprange(nt,ln_.outputs['Value'],0.45,0.95)
    skin=maprange(nt,math_(nt,'ADD',noise(nt,tc,1.8,4,0.5),math_(nt,'MULTIPLY',edge,0.22)),0.47,0.56)
    wn=node(nt,'ShaderNodeTexNoise'); wn.inputs['Scale'].default_value=2.0; wn.inputs['Detail'].default_value=3; nt.links.new(tc,wn.inputs['Vector'])
    wv2=node(nt,'ShaderNodeVectorMath',operation='MULTIPLY_ADD'); nt.links.new(wn.outputs['Color'],wv2.inputs[0]); wv2.inputs[1].default_value=(0.35,0.35,0.35); nt.links.new(tc,wv2.inputs[2])
    cr=edges(nt,wv2.outputs['Vector'],4.5,0.07)
    hot=ramp(nt,flow,[(0.3,(0.55,0.035,0.004)),(0.55,(1.0,0.18,0.012)),(0.75,(1.0,0.38,0.05)),(0.92,(1.0,0.62,0.18))])
    ecol=mixc(nt,hot,(1.0,0.25,0.03),skin)
    estr=math_(nt,'ADD',math_(nt,'MULTIPLY',math_(nt,'MULTIPLY',math_(nt,'SUBTRACT',1.0,skin),1.5),math_(nt,'SUBTRACT',1.35,math_(nt,'MULTIPLY',edge,0.6))),math_(nt,'MULTIPLY',math_(nt,'MULTIPLY',skin,cr),2.2))
    nt.links.new(ecol,p.inputs['Emission Color']); nt.links.new(estr,p.inputs['Emission Strength'])
    nt.links.new(mixc(nt,(0.25,0.04,0.01),(0.035,0.025,0.022),skin),p.inputs['Base Color'])
    b=node(nt,'ShaderNodeBump'); b.inputs['Strength'].default_value=0.5
    nt.links.new(math_(nt,'ADD',math_(nt,'MULTIPLY',skin,0.6),math_(nt,'MULTIPLY',cr,-0.3)),b.inputs['Height']); nt.links.new(b.outputs['Normal'],p.inputs['Normal'])
    assign(lv,lm); objs.append(lv)
    # the rim: a ring of basalt round the lava, its height varying, chipped, lit from inside by the lava
    # (17 December: finer, so a bent outline's rim has no steps)
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=int(170*AX),y_subdivisions=int(170*AY),size=2.0); rim=last(); rim.scale=(AX*(RO+0.05),AY*(RO+0.05),1)
    bpy.ops.object.transform_apply(scale=True)
    bm=bmesh.new(); bm.from_mesh(rim.data)
    dead=[v for v in bm.verts if not (IN-0.01<rnorm(v.co.x,v.co.y)<RO)]
    bmesh.ops.delete(bm,geom=dead,context='VERTS'); bm.to_mesh(rim.data); bm.free()
    for v in rim.data.vertices:
        r=rnorm(v.co.x,v.co.y)
        # a steep inner wall (IN-1), a crest, a longer outer slope down to the ground (1-RO)
        prof=(max(0,r-IN)/(1-IN))**0.6 if r<1.0 else max(0,1-(r-1.0)/(RO-1))**1.5
        hgt=0.13+0.06*nz(v.co.x,v.co.y,2.2,seed+9)
        v.co.z=0.005+prof*hgt
    displace(rim,ntex('rimchips','VORONOI',noise_scale=0.09,distance_metric='DISTANCE'),0.024)
    displace(rim,ntex('rimgrain','CLOUDS',noise_scale=0.05,noise_depth=2),0.015)
    so=rim.modifiers.new('so','SOLIDIFY'); so.thickness=0.03; so.offset=-1
    rimm=rock_mat('rimrock',(0.012,0.009,0.008),(0.055,0.042,0.038),crack_glow=1.6,crack_scale=8)
    assign(rim,rimm); objs.append(rim)
    # crust plates floating on the lava: chunky, dark, their edges glowing
    pm=rock_mat('plate',(0.02,0.015,0.013),(0.07,0.05,0.045),crack_glow=2.4,crack_scale=10)
    nplates={1:3,2:4,3:6,4:7,5:9,6:10,7:13,8:14}[IDX]
    spots=[]
    for k in range(nplates):
        found=False
        for _ in range(1500):
            x,y=random.uniform(-AX,AX),random.uniform(-AY,AY)
            if rnorm(x,y)<0.8 and all(math.dist((x,y),q)>0.34 for q in spots): found=True; break
        # (none if there's no room on the lava: a plate on dry ground looked dropped there)
        if not found: continue
        spots.append((x,y))
        objs.append(boulder(x,y,random.uniform(0.1,0.2),pm,random.uniform(0.22,0.32),sink=0.36))
    # clinker boulders on the rim
    rk=rock_mat('clinker',(0.02,0.016,0.015),(0.1,0.08,0.07),crack_glow=0.8)
    def on_rim(lo,hi):
        # (none if the band isn't found: a stray boulder off in the open looked dropped)
        for _ in range(3000):
            x,y=random.uniform(-AX*1.1,AX*1.1),random.uniform(-AY*1.1,AY*1.1)
            if lo<rnorm(x,y)<hi: return x,y
        return None
    for k in range(6+IDX):
        p_=on_rim(1.02,1.2)
        if p_: objs.append(boulder(p_[0],p_[1],random.uniform(0.04,0.09),rk,0.6))
    # (loop 4) a few tall basalt spikes on the rim, so the outline isn't a smooth ring
    for k in range(2+IDX//3):
        p_=on_rim(1.02,1.12)
        if not p_: continue
        x,y=p_
        # (smaller on the pools: they were as tall as the pool was wide)
        hgt=random.uniform(0.22,0.38)*(0.55 if IDX<=2 else 1.0); r0=hgt*random.uniform(0.28,0.36)
        bpy.ops.mesh.primitive_cone_add(vertices=random.choice((5,6,7)),radius1=r0,radius2=r0*0.08,depth=hgt,location=(x,y,hgt/2)); o=last()
        for v in o.data.vertices:
            if v.co.z>0: v.co.x+=random.uniform(-0.3,0.3)*r0; v.co.y+=random.uniform(-0.3,0.3)*r0
        o.rotation_euler=(random.uniform(-0.2,0.2),random.uniform(-0.2,0.2),random.uniform(0,6.3))
        displace(o,ntex('spk%d'%k,'CLOUDS',noise_scale=0.06,noise_depth=2),0.02)
        assign(o,rimm); objs.append(o)
    # the lava lights the rim's inner wall: low orange lights over it
    glows=[]
    # (over the lava wherever it is in its outline)
    spots_l=[]
    for _ in range(3):
        for _t in range(600):
            x,y=random.uniform(-AX,AX),random.uniform(-AY,AY)
            if rnorm(x,y)<0.6: break
        spots_l.append((x,y))
    for k,(lx,ly) in enumerate(spots_l):
        L=bpy.data.lights.new('glow%d'%k,'POINT'); L.energy=9+3*AX; L.color=(1.0,0.38,0.08); L.shadow_soft_size=0.8
        lo=bpy.data.objects.new('glow%d'%k,L); bpy.context.collection.objects.link(lo); lo.location=(lx,ly,0.16); glows.append(lo)
    # turn it all so the lake's length runs across the picture (the camera looks along the diagonal)
    pivot=bpy.data.objects.new('pivot',None); bpy.context.collection.objects.link(pivot)
    for o in objs+glows: o.parent=pivot
    pivot.rotation_euler=(0,0,math.radians(45))
    lights(key=3.2,fill=0.45); SHADOW=0.06

cam=iso_camera(3,target=(0,0,0))
frame_camera(cam,objs,W,H,1.04,SHADOW)
import os as _os
if not _os.environ.get("NORENDER"): render(OUT,W*4,H*4)
