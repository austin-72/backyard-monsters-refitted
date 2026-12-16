"""A bone field, modelled and rendered: a lumpy mound of grave dirt (faint ember cracks in it) with long bones (one
broken), rib cages, a backbone, ridged horns, a skull (horned on the bigger fields), a half-buried skull, a loose
jaw, dead thorn twigs and scattered bone chips. The bone has grime in its crevices and fine cracks.
   python bones.py -- OUT IDX W H     (IDX 1-5: bigger fields carry more)"""
import sys; import os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
args=sys.argv[sys.argv.index('--')+1:]
OUT=args[0]; IDX=int(args[1]); W=int(args[2]); H=int(args[3])
sc=reset(); random.seed(300+IDX)

# ---------- materials
def _n(nt,kind,**kw):
    n=nt.nodes.new(kind)
    for k,v in kw.items(): setattr(n,k,v)
    return n
def _mix(nt,a,b,fac,blend='MIX'):
    m=_n(nt,'ShaderNodeMix',data_type='RGBA',blend_type=blend)
    for i,v in ((6,a),(7,b)):
        if isinstance(v,tuple): m.inputs[i].default_value=(*v,1)
        else: nt.links.new(v,m.inputs[i])
    if isinstance(fac,float): m.inputs[0].default_value=fac
    else: nt.links.new(fac,m.inputs[0])
    return m.outputs[2]
def _ramp(nt,src,stops):
    r=_n(nt,'ShaderNodeValToRGB'); el=r.color_ramp.elements
    el[0].position,el[0].color=stops[0][0],(*stops[0][1],1); el[1].position,el[1].color=stops[-1][0],(*stops[-1][1],1)
    for p,c in stops[1:-1]:
        e=el.new(p); e.color=(*c,1)
    nt.links.new(src,r.inputs['Fac']); return r.outputs['Color']
def _cracks(nt,tc,scale,width):
    v=_n(nt,'ShaderNodeTexVoronoi',feature='DISTANCE_TO_EDGE'); v.inputs['Scale'].default_value=scale
    nt.links.new(tc,v.inputs['Vector'])
    mr=_n(nt,'ShaderNodeMapRange'); mr.inputs['From Min'].default_value=0; mr.inputs['From Max'].default_value=width; mr.inputs['To Min'].default_value=1; mr.inputs['To Max'].default_value=0
    nt.links.new(v.outputs['Distance'],mr.inputs['Value']); return mr.outputs['Result']
def bone_mat(name,lo,hi,stain=(0.36,0.23,0.12),crack_scale=11):
    """bone: mottled ivory, brown stains, dark grime where it meets anything (AO), fine cracks, pitted surface"""
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; p=nt.nodes['Principled BSDF']
    p.inputs['Roughness'].default_value=0.6; p.inputs['Subsurface Weight'].default_value=0.08; p.inputs['Subsurface Radius'].default_value=(0.3,0.15,0.08)
    tc=_n(nt,'ShaderNodeTexCoord').outputs['Object']
    n1=_n(nt,'ShaderNodeTexNoise'); n1.inputs['Scale'].default_value=9; n1.inputs['Detail'].default_value=8; nt.links.new(tc,n1.inputs['Vector'])
    col=_ramp(nt,n1.outputs['Fac'],[(0.3,lo),(0.7,hi)])
    n2=_n(nt,'ShaderNodeTexNoise'); n2.inputs['Scale'].default_value=2.6; n2.inputs['Detail'].default_value=4; nt.links.new(tc,n2.inputs['Vector'])
    sf=_n(nt,'ShaderNodeMapRange'); sf.inputs['From Min'].default_value=0.5; sf.inputs['From Max'].default_value=0.72; sf.inputs['To Max'].default_value=0.75
    nt.links.new(n2.outputs['Fac'],sf.inputs['Value'])
    col=_mix(nt,col,stain,sf.outputs['Result'])
    cr=_cracks(nt,tc,crack_scale,0.035)
    crf=_n(nt,'ShaderNodeMath',operation='MULTIPLY'); crf.inputs[1].default_value=0.75; nt.links.new(cr,crf.inputs[0])
    col=_mix(nt,col,(0.12,0.07,0.04),crf.outputs[0])
    ao=_n(nt,'ShaderNodeAmbientOcclusion',samples=12); ao.inputs['Distance'].default_value=0.07
    aoc=_ramp(nt,ao.outputs['AO'],[(0.15,(0.13,0.075,0.04)),(0.85,(1,1,1))])
    col=_mix(nt,col,aoc,1.0,'MULTIPLY')
    nt.links.new(col,p.inputs['Base Color'])
    n3=_n(nt,'ShaderNodeTexNoise'); n3.inputs['Scale'].default_value=34; n3.inputs['Detail'].default_value=10; nt.links.new(tc,n3.inputs['Vector'])
    h=_n(nt,'ShaderNodeMath',operation='MULTIPLY_ADD'); nt.links.new(cr,h.inputs[0]); h.inputs[1].default_value=-0.9; nt.links.new(n3.outputs['Fac'],h.inputs[2])
    b=_n(nt,'ShaderNodeBump'); b.inputs['Strength'].default_value=0.55; b.inputs['Distance'].default_value=0.02
    nt.links.new(h.outputs[0],b.inputs['Height']); nt.links.new(b.outputs['Normal'],p.inputs['Normal'])
    return m
def horn_mat(name,z0,z1):
    """horn: dark keratin at the root, pale at the tip, streaked lengthwise"""
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; p=nt.nodes['Principled BSDF']
    p.inputs['Roughness'].default_value=0.42
    tc=_n(nt,'ShaderNodeTexCoord').outputs['Object']
    sx=_n(nt,'ShaderNodeSeparateXYZ'); nt.links.new(tc,sx.inputs[0])
    mr=_n(nt,'ShaderNodeMapRange'); mr.inputs['From Min'].default_value=z0; mr.inputs['From Max'].default_value=z1
    nt.links.new(sx.outputs['Z'],mr.inputs['Value'])
    col=_ramp(nt,mr.outputs['Result'],[(0.0,(0.07,0.04,0.03)),(0.45,(0.22,0.13,0.08)),(0.8,(0.62,0.52,0.38)),(1.0,(0.82,0.74,0.6))])
    wv=_n(nt,'ShaderNodeTexWave',wave_type='BANDS',bands_direction='Z'); wv.inputs['Scale'].default_value=3; wv.inputs['Distortion'].default_value=6; wv.inputs['Detail'].default_value=6
    nt.links.new(tc,wv.inputs['Vector'])
    st=_n(nt,'ShaderNodeMapRange'); st.inputs['To Min'].default_value=0.0; st.inputs['To Max'].default_value=0.18; nt.links.new(wv.outputs['Fac'],st.inputs['Value'])
    col=_mix(nt,col,(0.05,0.03,0.02),st.outputs['Result'])
    ao=_n(nt,'ShaderNodeAmbientOcclusion',samples=12); ao.inputs['Distance'].default_value=0.05
    aoc=_ramp(nt,ao.outputs['AO'],[(0.2,(0.2,0.12,0.08)),(0.9,(1,1,1))])
    col=_mix(nt,col,aoc,1.0,'MULTIPLY')
    nt.links.new(col,p.inputs['Base Color'])
    b=_n(nt,'ShaderNodeBump'); b.inputs['Strength'].default_value=0.3; b.inputs['Distance'].default_value=0.02
    nt.links.new(wv.outputs['Fac'],b.inputs['Height']); nt.links.new(b.outputs['Normal'],p.inputs['Normal'])
    return m
def dirt_mat():
    """grave dirt: dark, mottled, with a few faint ember-lit cracks"""
    m=bpy.data.materials.new('dirt'); m.use_nodes=True; nt=m.node_tree; p=nt.nodes['Principled BSDF']
    p.inputs['Roughness'].default_value=0.95
    tc=_n(nt,'ShaderNodeTexCoord').outputs['Object']
    n1=_n(nt,'ShaderNodeTexNoise'); n1.inputs['Scale'].default_value=5; n1.inputs['Detail'].default_value=10; nt.links.new(tc,n1.inputs['Vector'])
    col=_ramp(nt,n1.outputs['Fac'],[(0.3,(0.025,0.013,0.01)),(0.55,(0.075,0.04,0.028)),(0.75,(0.15,0.085,0.055))])
    cr=_cracks(nt,tc,4.5,0.012)
    n2=_n(nt,'ShaderNodeTexNoise'); n2.inputs['Scale'].default_value=1.6; n2.inputs['Detail'].default_value=2; nt.links.new(tc,n2.inputs['Vector'])
    pm=_n(nt,'ShaderNodeMapRange'); pm.inputs['From Min'].default_value=0.6; pm.inputs['From Max'].default_value=0.68; nt.links.new(n2.outputs['Fac'],pm.inputs['Value'])
    glow=_n(nt,'ShaderNodeMath',operation='MULTIPLY'); nt.links.new(cr,glow.inputs[0]); nt.links.new(pm.outputs['Result'],glow.inputs[1])
    col=_mix(nt,col,(0.01,0.005,0.004),cr)
    nt.links.new(col,p.inputs['Base Color'])
    p.inputs['Emission Color'].default_value=(1.0,0.28,0.05,1)
    es=_n(nt,'ShaderNodeMath',operation='MULTIPLY'); es.inputs[1].default_value=1.6; nt.links.new(glow.outputs[0],es.inputs[0])
    nt.links.new(es.outputs[0],p.inputs['Emission Strength'])
    n3=_n(nt,'ShaderNodeTexNoise'); n3.inputs['Scale'].default_value=16; n3.inputs['Detail'].default_value=10; nt.links.new(tc,n3.inputs['Vector'])
    h=_n(nt,'ShaderNodeMath',operation='MULTIPLY_ADD'); nt.links.new(cr,h.inputs[0]); h.inputs[1].default_value=-0.8; nt.links.new(n3.outputs['Fac'],h.inputs[2])
    b=_n(nt,'ShaderNodeBump'); b.inputs['Strength'].default_value=1.0; b.inputs['Distance'].default_value=0.05
    nt.links.new(h.outputs[0],b.inputs['Height']); nt.links.new(b.outputs['Normal'],p.inputs['Normal'])
    return m
dirt=dirt_mat()
bone=bone_mat('bone',(0.5,0.42,0.3),(0.9,0.84,0.7))
oldbone=bone_mat('oldbone',(0.42,0.34,0.24),(0.78,0.7,0.55),stain=(0.3,0.18,0.09),crack_scale=15)
pebble=mat('pebble',(0.09,0.07,0.065),rough=0.8,noise=(20,(0.04,0.03,0.03),(0.18,0.14,0.12)),bump=0.6)
char=mat('char',(0.03,0.02,0.017),rough=0.85,noise=(30,(0.012,0.009,0.008),(0.07,0.045,0.035)),bump=0.8)
void=mat('void',(0.01,0.005,0.004),rough=1.0)
shadow_catcher(12)

# ---------- the mound
RX,RY,RZ=1.0,0.72,0.34
def mound_z(x,y):
    q=1-(x/RX)**2-(y/RY)**2
    return RZ*math.sqrt(q) if q>0 else 0.0
bpy.ops.mesh.primitive_uv_sphere_add(segments=64,ring_count=32,radius=1,location=(0,0,0)); m=bpy.context.object; m.scale=(RX,RY,RZ); assign(m,dirt)
smooth(m,3)
dm=m.modifiers.new('dis','DISPLACE'); tx=bpy.data.textures.new('lumps','CLOUDS'); tx.noise_scale=0.4; tx.noise_depth=3; dm.texture=tx; dm.strength=0.16
dm2=m.modifiers.new('dis2','DISPLACE'); tx2=bpy.data.textures.new('grain','CLOUDS'); tx2.noise_scale=0.07; tx2.noise_depth=2; dm2.texture=tx2; dm2.strength=0.05
for k in range(55):
    a=random.uniform(0,2*math.pi); d=math.sqrt(random.uniform(0,0.95))
    x,y=math.cos(a)*RX*d,math.sin(a)*RY*d; z=mound_z(x,y)
    r=random.uniform(0.018,0.045)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,radius=r,location=(x,y,z+r*0.2)); o=bpy.context.object
    o.scale=(1,random.uniform(0.7,1.2),random.uniform(0.5,0.8)); o.rotation_euler=(0,0,random.uniform(0,6.3))
    assign(o,pebble if random.random()<0.55 else dirt)

# ---------- helpers
def group(x,y,z):
    e=bpy.data.objects.new('grp',None); bpy.context.collection.objects.link(e); e.location=(x,y,z); return e
def into(e,objs):
    bpy.context.view_layer.update()
    for o in objs:
        o.parent=e; o.matrix_parent_inverse=e.matrix_world.inverted()
def bez(P,t):
    a,b,c,d=[Vector(p) for p in P]; u=1-t
    return a*u*u*u+b*3*u*u*t+c*3*u*t*t+d*t*t*t
def bez_d(P,t):
    a,b,c,d=[Vector(p) for p in P]; u=1-t
    return (b-a)*3*u*u+(c-b)*6*u*t+(d-c)*3*t*t
def last(): return bpy.context.object

# ---------- the pieces
def long_bone(x,y,length,ang,r=0.045,mt=None,broken=False):
    mt=mt or bone
    dx,dy=math.cos(ang)*length/2,math.sin(ang)*length/2
    ez0=max(mound_z(x-dx,y-dy),0); ez1=max(mound_z(x+dx,y+dy),0)
    # the shaft, narrower in the middle (a broken one stops short, splintered)
    def pt(t):
        px,py=x+dx*t,y+dy*t; return (px,py,max(mound_z(px,py),0)+r*0.9)
    if broken:
        curve_tube('shaft',[pt(-0.9),pt(-0.4),pt(0.05),pt(0.3)],r,mt,taper=[1.0,0.8,0.76,0.8],res=12)
        e=Vector(pt(0.3)); d=Vector((dx,dy,0)).normalized()
        for k in range(4):
            a=k*math.pi/2+random.uniform(-0.4,0.4); off=Vector((-dy,dx,0)).normalized()*math.cos(a)*r*0.5+Vector((0,0,math.sin(a)*r*0.5))
            ln=random.uniform(0.03,0.08)
            bpy.ops.mesh.primitive_cone_add(vertices=6,radius1=r*0.35,radius2=0,depth=ln,location=tuple(e+off+d*ln*0.45)); o=last()
            o.rotation_euler=d.to_track_quat('Z','Y').to_euler(); assign(o,mt)
    else:
        curve_tube('shaft',[pt(-0.9),pt(-0.45),pt(0),pt(0.45),pt(0.9)],r,mt,taper=[1.0,0.82,0.76,0.82,1.0],res=12)
    for s in ((-1,) if broken else (-1,1)):
        ex,ey=x+s*dx,y+s*dy; ez=max(mound_z(ex,ey),0)+r*0.9
        for k in (-1,1):
            px,py=ex-math.sin(ang)*k*r*0.8,ey+math.cos(ang)*k*r*0.8
            bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=16,radius=r*1.45,location=(px,py,ez)); b=last(); assign(b,mt); smooth(b,1)
    if broken:
        # a splinter beside it
        sx,sy=x+dx*0.7+math.cos(ang+1.2)*0.06,y+dy*0.7+math.sin(ang+1.2)*0.06
        shard(sx,sy,0.12,ang+0.4,r*0.55)
def ribcage(x,y,ang,n=4,span=0.42,height=0.36):
    nx,ny=-math.sin(ang),math.cos(ang)
    for k in range(n):
        off=(k-(n-1)/2)*0.11
        px,py=x+math.cos(ang)*off,y+math.sin(ang)*off
        z0=mound_z(px,py)
        hk=height*(1-0.12*abs(k-(n-1)/2))*random.uniform(0.9,1.05)
        pts=[(px-nx*span*0.05,py-ny*span*0.05,z0),(px+nx*span*0.25,py+ny*span*0.25,z0+hk),(px+nx*span*0.75,py+ny*span*0.75,z0+hk*0.85),(px+nx*span,py+ny*span,max(mound_z(px+nx*span,py+ny*span),0))]
        if k==n-1 and n>3: pts=pts[:3]   # one snapped short
        curve_tube('rib',pts,0.028,bone,taper=[1.0,0.85,0.7,0.5][:len(pts)])
    # the backbone under them: knobbly vertebrae
    vertebrae(x-math.cos(ang)*(0.11*n/2+0.06),y-math.sin(ang)*(0.11*n/2+0.06),ang,n*2+1,step=0.06,size=1.15,wiggle=0.01)
def vertebrae(x,y,ang,n,step=0.07,size=1.0,wiggle=0.035):
    for k in range(n):
        s=size*(1-0.35*k/max(n-1,1))
        a=ang+math.sin(k*0.6)*0.25
        px=x+math.cos(ang)*k*step-math.sin(ang)*math.sin(k*0.7)*wiggle; py=y+math.sin(ang)*k*step+math.cos(ang)*math.sin(k*0.7)*wiggle
        z=mound_z(px,py)+0.018*s
        g=group(px,py,z); parts=[]
        bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=0.026*s,depth=0.038*s,location=(px,py,z)); b=last(); b.rotation_euler=(0,math.pi/2,0); parts.append(b)
        bv=b.modifiers.new('bv','BEVEL'); bv.width=0.008*s; bv.segments=3
        bpy.ops.mesh.primitive_cone_add(vertices=10,radius1=0.012*s,radius2=0.003*s,depth=0.05*s,location=(px,py,z+0.035*s)); c=last(); c.rotation_euler=(0,-0.35,0); parts.append(c)
        bpy.ops.mesh.primitive_cylinder_add(vertices=10,radius=0.007*s,depth=0.1*s,location=(px,py,z+0.008*s)); t=last(); t.rotation_euler=(math.pi/2,0,0); parts.append(t)
        for p_ in parts: assign(p_,oldbone); smooth(p_,1)
        into(g,parts); g.rotation_euler=(random.uniform(-0.15,0.15),random.uniform(-0.1,0.1),a)
def ridged_horn(x,y,h,lean,r=0.07,ridges=True,z0=None,up=1.0):
    z0=mound_z(x,y)-0.02 if z0 is None else z0
    lx,ly=lean
    P=[(x,y,z0),(x+lx*h*0.05,y+ly*h*0.05,z0+h*0.5*up),(x+lx*h*0.45,y+ly*h*0.45,z0+h*0.9*up),(x+lx*h*0.95,y+ly*h*0.95,z0+h*0.92*up)]
    hm=horn_mat('horn',z0,z0+h*0.92*up)
    N=12; pts=[tuple(bez(P,i/(N-1))) for i in range(N)]
    tap=[max(0.02,(1-i/(N-1))**0.85) for i in range(N)]
    curve_tube('horn',pts,r,hm,taper=tap,res=8)
    if ridges:
        t=0.06
        while t<0.72:
            c=bez(P,t); d=bez_d(P,t).normalized(); rr=r*max(0.02,(1-t)**0.85)
            bpy.ops.mesh.primitive_torus_add(major_radius=rr*0.98,minor_radius=rr*0.085,major_segments=28,minor_segments=8,location=tuple(c)); o=last()
            o.rotation_euler=d.to_track_quat('Z','Y').to_euler(); assign(o,hm)
            t+=0.075+0.04*t
def skull(x,y,s=1.0,face=(1,-1),horned=False,sink=0.0,tilt=(0.0,0.0)):
    z=mound_z(x,y)-sink*s
    fx,fy=Vector((face[0],face[1],0)).normalized()[:2]
    yaw=math.atan2(fy,fx); px_,py_=-fy,fx   # sideways
    parts=[]; g=group(x,y,z)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=40,ring_count=28,radius=1,location=(x-fx*0.01*s,y-fy*0.01*s,z+0.13*s)); cr=last()
    cr.scale=(0.155*s,0.13*s,0.135*s); cr.rotation_euler=(0,0,yaw); assign(cr,bone); parts.append(cr)
    for side in (-1,1):
        ex=x+fx*0.12*s+px_*side*0.055*s; ey=y+fy*0.12*s+py_*side*0.055*s
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=12,radius=0.045*s,location=(ex,ey,z+0.125*s)); h=last(); h.hide_render=True; h.display_type='WIRE'
        bo=cr.modifiers.new('eye','BOOLEAN'); bo.object=h; bo.operation='DIFFERENCE'
    bpy.ops.mesh.primitive_cone_add(vertices=12,radius1=0.022*s,depth=0.06*s,location=(x+fx*0.15*s,y+fy*0.15*s,z+0.085*s)); h=last(); h.hide_render=True
    bo=cr.modifiers.new('nose','BOOLEAN'); bo.object=h; bo.operation='DIFFERENCE'
    smooth(cr,1)
    # the brow ridge over the eyes, the cheekbones under them, the temples
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=12,radius=1,location=(x+fx*0.125*s,y+fy*0.125*s,z+0.172*s)); b=last()
    b.scale=(0.03*s,0.11*s,0.022*s); b.rotation_euler=(0,0.25,yaw); assign(b,bone); smooth(b,1); parts.append(b)
    for side in (-1,1):
        cx,cy=x+fx*0.1*s+px_*side*0.098*s,y+fy*0.1*s+py_*side*0.098*s
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=10,radius=1,location=(cx,cy,z+0.085*s)); c=last()
        c.scale=(0.06*s,0.022*s,0.02*s); c.rotation_euler=(0,0,yaw); assign(c,bone); smooth(c,1); parts.append(c)
    # the upper jaw and teeth
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=16,radius=1,location=(x+fx*0.08*s,y+fy*0.08*s,z+0.045*s)); j=last()
    j.scale=(0.085*s,0.1*s,0.045*s); j.rotation_euler=(0,0,yaw); assign(j,bone); smooth(j,1); parts.append(j)
    for k in range(6):
        t=(k-2.5)*0.026*s
        tx_,ty_=x+fx*0.155*s+px_*t,y+fy*0.155*s+py_*t
        bpy.ops.mesh.primitive_cube_add(size=0.022*s,location=(tx_,ty_,z+0.03*s-(0.004*s if k in (0,5) else 0))); tt=last(); tt.scale=(0.8,0.9,1.3+(0.4 if k in (1,4) else 0)); tt.rotation_euler=(0,0,yaw); assign(tt,bone)
        bv=tt.modifiers.new('bv','BEVEL'); bv.width=0.004*s; bv.segments=2; parts.append(tt)
    for side in (-1,1):
        ex=x+fx*0.1*s+px_*side*0.055*s; ey=y+fy*0.1*s+py_*side*0.055*s
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.032*s,location=(ex,ey,z+0.125*s)); e=last(); assign(e,void); parts.append(e)
    into(g,parts)
    if horned:
        # two ridged horns from the temples, curling back and up
        for side in (-1,1):
            hx,hy=x-fx*0.0*s+px_*side*0.105*s,y-fy*0.0*s+py_*side*0.105*s
            lean=(-fx*0.55+px_*side*0.75,-fy*0.55+py_*side*0.75)
            ridged_horn(hx,hy,0.32*s,lean,r=0.034*s,z0=z+0.16*s,up=0.9)
    g.rotation_euler=(tilt[0],tilt[1],0)
def jaw(x,y,s,ang):
    """a loose lower jaw lying on its side"""
    z=mound_z(x,y)+0.012*s; fx,fy=math.cos(ang),math.sin(ang); px_,py_=-fy,fx
    pts=[]
    for k in range(9):
        a=math.pi*(k/8)-math.pi/2
        pts.append((x+fx*math.cos(a)*0.09*s+px_*math.sin(a)*0.085*s,y+fy*math.cos(a)*0.09*s+py_*math.sin(a)*0.085*s,z+(0.03*s if k in (0,8) else 0)))
    curve_tube('jaw',pts,0.018*s,bone,taper=[1.25,1.1,1,1,1,1,1,1.1,1.25])
    for k in range(2,7):
        a=math.pi*(k/8)-math.pi/2
        tx_,ty_=x+fx*math.cos(a)*0.09*s+px_*math.sin(a)*0.085*s,y+fy*math.cos(a)*0.09*s+py_*math.sin(a)*0.085*s
        bpy.ops.mesh.primitive_cube_add(size=0.018*s,location=(tx_,ty_,z+0.02*s)); t=last(); t.scale=(0.8,0.8,1.2); t.rotation_euler=(0,0,ang+a); assign(t,bone)
        bv=t.modifiers.new('bv','BEVEL'); bv.width=0.003*s; bv.segments=2
def shard(x,y,length,ang,r):
    z=max(mound_z(x,y),0)+r*0.5
    bpy.ops.mesh.primitive_cone_add(vertices=8,radius1=r,radius2=r*random.uniform(0.15,0.5),depth=length,location=(x,y,z)); o=last()
    for v in o.data.vertices: v.co.x+=random.uniform(-0.2,0.2)*r; v.co.y+=random.uniform(-0.2,0.2)*r
    o.rotation_euler=(random.uniform(-0.15,0.15),math.pi/2+random.uniform(-0.2,0.2),ang); assign(o,random.choice((bone,oldbone))); smooth(o,1)
def knuckle(x,y,s):
    z=max(mound_z(x,y),0)+0.012*s
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12,ring_count=8,radius=0.018*s,location=(x,y,z)); o=last()
    o.scale=(1.7,0.9,0.75); o.rotation_euler=(0,0,random.uniform(0,6.3)); assign(o,oldbone); smooth(o,1)
def twig(x,y,h,ang):
    """a dead thorn twig, charred"""
    z0=mound_z(x,y)-0.01; dx,dy=math.cos(ang),math.sin(ang)
    P=[(x,y,z0),(x+dx*h*0.1,y+dy*h*0.1,z0+h*0.45),(x+dx*h*0.35,y+dy*h*0.35,z0+h*0.8),(x+dx*h*0.6,y+dy*h*0.6,z0+h*0.95)]
    curve_tube('twig',[tuple(bez(P,i/7)) for i in range(8)],0.014,char,taper=[max(0.15,1-i/7) for i in range(8)],res=6)
    for t,side in ((0.35,1),(0.55,-1),(0.75,1)):
        c=bez(P,t); d=bez_d(P,t).normalized(); sd=Vector((-dy*side,dx*side,0.35)).normalized()
        e=c+(d*0.4+sd).normalized()*h*0.28
        curve_tube('twig',[tuple(c),tuple((c+e)/2+Vector((0,0,0.02))),tuple(e)],0.008,char,taper=[1,0.6,0.1],res=6)
    for k in range(7):
        t=random.uniform(0.15,0.9); c=bez(P,t); d=bez_d(P,t).normalized()
        a=random.uniform(0,6.3); out=Vector((math.cos(a),math.sin(a),random.uniform(-0.3,0.6))).normalized()
        out=(out-d*out.dot(d)).normalized()
        bpy.ops.mesh.primitive_cone_add(vertices=6,radius1=0.006,radius2=0,depth=0.035,location=tuple(c+out*0.017)); o=last()
        o.rotation_euler=out.to_track_quat('Z','Y').to_euler(); assign(o,char)

# ---------- what lies on this field, by its size
FRONT=Vector((1,-1,0)).normalized(); RIGHT=Vector((1,1,0)).normalized()
def at(f,r): v=FRONT*f+RIGHT*r; return (v.x,v.y)
def fwd(p): return Vector((p[0],p[1],0)).dot(FRONT)
plan={1:['bone','horn','verts','jaw','skull'],
      2:['ribs','bone','broken','buried','verts'],
      3:['bone','ribs','horn','jaw','verts','skull'],
      4:['horn','ribs','bone','horn','buried','verts','jaw','skull'],
      5:['ribs','broken','horn','horn','bone','buried','verts','jaw','skull']}[IDX]
front=at(0.34,random.uniform(-0.12,0.12))
# spots spread over the mound, away from the skull at the front
spots=[]
for _ in range(600):
    a=random.uniform(0,2*math.pi); d=math.sqrt(random.uniform(0.04,0.62))
    p=(math.cos(a)*RX*d,math.sin(a)*RY*d)
    if math.dist(p,front)<0.36 or any(math.dist(p,q)<0.3 for q in spots): continue
    spots.append(p)
    if len(spots)>=len(plan)+2: break
def take(back=False):
    spots.sort(key=fwd)
    return spots.pop(0) if back else spots.pop(random.randrange(len(spots)))
for kind in plan:
    if kind=='skull': skull(*front,1.35,horned=IDX in (3,5)); continue
    if kind=='buried' and 'skull' not in plan: x,y=front
    elif kind in ('horn','ribs'): x,y=take(True)
    else: x,y=take()
    if kind=='bone': long_bone(x,y,random.uniform(0.55,0.72),random.uniform(-0.6,0.6))
    elif kind=='broken': long_bone(x,y,random.uniform(0.6,0.72),random.uniform(-0.6,0.6),broken=True,mt=oldbone)
    elif kind=='ribs': ribcage(x,y,random.uniform(-0.4,0.4)-math.pi/4)
    elif kind=='horn': a_=random.uniform(0,2*math.pi); ridged_horn(x,y,random.uniform(0.6,0.82),(math.cos(a_)*0.8,math.sin(a_)*0.8))
    elif kind=='verts': vertebrae(x,y,random.uniform(0,2*math.pi),5+IDX//2)
    elif kind=='jaw': jaw(x,y,1.1,random.uniform(0,2*math.pi))
    elif kind=='buried':
        skull(x,y,0.95,face=(1,random.uniform(-1.6,-0.6)),sink=0.06,tilt=(random.uniform(-0.3,0.3),random.uniform(-0.25,-0.1)))
# twigs at the back, bone chips everywhere
for k in range(1+IDX//2):
    p=at(random.uniform(-0.55,-0.2),random.uniform(-0.6,0.6)); twig(*p,random.uniform(0.3,0.42),random.uniform(0,2*math.pi))
for k in range(6+3*IDX):
    a=random.uniform(0,2*math.pi); d=math.sqrt(random.uniform(0.05,0.98))
    p=(math.cos(a)*RX*d,math.sin(a)*RY*d)
    if math.dist(p,front)<0.2: continue
    if random.random()<0.6: shard(*p,random.uniform(0.05,0.12),random.uniform(0,6.3),random.uniform(0.01,0.018))
    else: knuckle(*p,random.uniform(0.8,1.2))
lights(key=3.6,fill=0.6)
iso_camera(2.85,target=(0,0,0.2))
render(OUT,W*4,H*4)
