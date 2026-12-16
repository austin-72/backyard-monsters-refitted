"""The resource cell, modelled and rendered: a soul-pod well. A stone dais with a golden rune ring and an ember seam
(after the Soul Crucible), a golden cradle holding a glowing pod of lumps in a veined skin with a knotted stalk (after
the Resource Pod), two curved stone spikes behind."""
import sys; import os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
import bmesh
OUT=sys.argv[sys.argv.index('--')+1]
sc=reset(); random.seed(11)
stone=mat('stone',(0.05,0.04,0.04),rough=0.85,noise=(5,(0.025,0.02,0.02),(0.1,0.075,0.07)),bump=0.8)
stone_top=mat('stone_top',(0.07,0.055,0.05),rough=0.75,noise=(7,(0.04,0.03,0.028),(0.15,0.11,0.1)),bump=0.7)
gold=mat('gold',(1.0,0.66,0.22),rough=0.28,metal=1.0)
ember=emissive('ember',(1.0,0.3,0.04),3.0)
rune=emissive('rune',(1.0,0.45,0.08),3.5)
skin=mat('skin',(0.2,0.09,0.04),rough=0.55,sss=0.15,noise=(9,(0.12,0.05,0.02),(0.3,0.15,0.07)),bump=0.5)
lump=mat('lump',(0.95,0.32,0.03),rough=0.25,emit=(1.0,0.3,0.02),estr=0.55,sss=0.5)
lumphot=mat('lumphot',(1.0,0.48,0.06),rough=0.22,emit=(1.0,0.45,0.06),estr=1.1,sss=0.5)
spike=mat('spike',(0.2,0.19,0.21),rough=0.75,noise=(6,(0.08,0.075,0.085),(0.34,0.33,0.36)),bump=1.2)
stalk=mat('stalk',(0.35,0.2,0.1),rough=0.6,noise=(12,(0.22,0.12,0.06),(0.5,0.32,0.18)),bump=0.4)
shadow_catcher()
# dais: a bevelled stone drum with a groove holding the ember seam
bpy.ops.mesh.primitive_cylinder_add(vertices=72,radius=1.0,depth=0.26,location=(0,0,0.13)); d=bpy.context.object; assign(d,stone)
bv=d.modifiers.new('bv','BEVEL'); bv.width=0.04; bv.segments=3; smooth(d,0)
bpy.ops.mesh.primitive_cylinder_add(vertices=72,radius=0.93,depth=0.06,location=(0,0,0.29)); t=bpy.context.object; assign(t,stone_top)
bv=t.modifiers.new('bv','BEVEL'); bv.width=0.02; bv.segments=2
bpy.ops.mesh.primitive_torus_add(major_radius=1.0,minor_radius=0.018,major_segments=96,minor_segments=8,location=(0,0,0.2)); s=bpy.context.object; assign(s,ember)
# golden rune ring and its studs
bpy.ops.mesh.primitive_torus_add(major_radius=0.78,minor_radius=0.04,major_segments=96,minor_segments=16,location=(0,0,0.33)); r=bpy.context.object; assign(r,gold); smooth(r,1)
for k in range(16):
    a=2*math.pi*k/16
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.035,location=(math.cos(a)*0.78,math.sin(a)*0.78,0.375)); o=bpy.context.object; assign(o,rune); smooth(o,0)
# the pit's glow under the pod

pl=bpy.data.lights.new('podlight','POINT'); pl.energy=35; pl.color=(1.0,0.5,0.15); pl.shadow_soft_size=0.4
o=bpy.data.objects.new('podlight',pl); sc.collection.objects.link(o); o.location=(0.15,-0.35,0.9)
# the pod: an egg of skin, studded with glowing lumps half sunk into it
PZ,PRX,PRZ=1.02,0.42,0.6
bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=32,radius=1,location=(0,0,PZ)); pod=bpy.context.object; pod.scale=(PRX,PRX,PRZ); assign(pod,skin); smooth(pod,1)
dm=pod.modifiers.new('dis','DISPLACE'); tx=bpy.data.textures.new('lumpy','CLOUDS'); tx.noise_scale=0.35; dm.texture=tx; dm.strength=0.08
placed=[]
for k in range(3000):
    if len(placed)>=80: break
    u=random.uniform(0,2*math.pi); v=random.uniform(-0.95,0.92)
    rr=math.sqrt(1-v*v); n=Vector((math.cos(u)*rr,math.sin(u)*rr,v))
    p=Vector((n.x*PRX,n.y*PRX,PZ+n.z*PRZ))
    size=random.uniform(0.1,0.16)*(1.08 if v<0.2 else 0.88)
    if any((p-q).length<(size+s2)*0.8 for q,s2 in placed): continue
    placed.append((p,size))
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=16,radius=size,location=p); o=bpy.context.object
    nn=Vector((n.x/PRX,n.y/PRX,n.z/PRZ)).normalized()
    o.rotation_euler=nn.to_track_quat('Z','Y').to_euler(); o.scale=(1.0,random.uniform(0.85,1.15),0.6)
    o.location=p+nn*size*0.05
    assign(o,lumphot if random.random()<0.3 else lump); smooth(o,1)
# veins over the skin
for k in range(10):
    u=random.uniform(0,2*math.pi); pts=[]
    v=random.uniform(-0.6,0.6)
    for j in range(4):
        rr=math.sqrt(max(0,1-v*v)); pts.append((math.cos(u)*rr*PRX*1.02,math.sin(u)*rr*PRX*1.02,PZ+v*PRZ*1.02)); u+=random.uniform(-0.35,0.35); v+=random.uniform(-0.25,0.25)
    curve_tube('vein%d'%k,pts,0.012,skin)
# the knotted stalk on top
curve_tube('stalk',[(0,0,PZ+PRZ*0.92),(0.06,0.02,PZ+PRZ+0.12),(0.17,0.0,PZ+PRZ+0.16),(0.2,-0.04,PZ+PRZ+0.3)],0.055,stalk,taper=[1.0,0.9,0.8,0.7])
bpy.ops.mesh.primitive_uv_sphere_add(radius=0.065,location=(0.2,-0.04,PZ+PRZ+0.33)); o=bpy.context.object; assign(o,stalk); smooth(o,1)
# the golden cradle: ribs from the ring up the pod's sides to a crown ring, and a band
for k in range(6):
    a=2*math.pi*k/6+0.26
    c,s_=math.cos(a),math.sin(a)
    pts=[(c*0.74,s_*0.74,0.34),(c*0.6,s_*0.6,0.62),(c*(PRX+0.06),s_*(PRX+0.06),PZ-0.05),(c*(PRX*0.7+0.05),s_*(PRX*0.7+0.05),PZ+PRZ*0.62),(c*0.12,s_*0.12,PZ+PRZ*0.95)]
    curve_tube('rib%d'%k,pts,0.026,gold)
bpy.ops.mesh.primitive_torus_add(major_radius=PRX+0.05,minor_radius=0.03,major_segments=72,minor_segments=12,location=(0,0,PZ-0.12)); o=bpy.context.object; assign(o,gold); smooth(o,1)
bpy.ops.mesh.primitive_torus_add(major_radius=0.14,minor_radius=0.03,major_segments=48,minor_segments=12,location=(0,0,PZ+PRZ*0.95)); o=bpy.context.object; assign(o,gold); smooth(o,1)
# two stone spikes behind, curving outward
BACK=Vector((-1,1,0)).normalized(); RIGHT=Vector((1,1,0)).normalized()
for sx in (-1,1):
    base=BACK*0.5+RIGHT*sx*0.6+Vector((0,0,0.3))
    bpy.ops.mesh.primitive_cone_add(vertices=32,radius1=0.17,radius2=0.0,depth=1.25,location=base+Vector((0,0,0.6))); o=bpy.context.object; assign(o,spike)
    # leaning out, away from the pod
    out=(RIGHT*sx).normalized()
    o.rotation_euler=(Vector((0,0,1))+out*0.35+BACK*0.1).normalized().to_track_quat('Z','Y').to_euler()
    dm=o.modifiers.new('dis','DISPLACE'); t2=bpy.data.textures.new('rock%d'%sx,'CLOUDS'); t2.noise_scale=0.15; dm.texture=t2; dm.strength=0.06
    smooth(o,1)
lights(key=3.6,fill=0.6)
iso_camera(3.3,target=(0,0,0.85))
render(OUT,368,384)
