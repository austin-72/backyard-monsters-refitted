"""A bone field, modelled and rendered: a lumpy mound of grave dirt with long bones, a rib cage, horns and a skull."""
import sys; import os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from common import *
args=sys.argv[sys.argv.index('--')+1:]
OUT=args[0]; IDX=int(args[1]); W=int(args[2]); H=int(args[3])
sc=reset(); random.seed(300+IDX)
dirt=mat('dirt',(0.06,0.035,0.028),rough=0.95,noise=(5,(0.03,0.015,0.01),(0.14,0.075,0.05)),bump=1.6)
bone=mat('bone',(0.78,0.7,0.55),rough=0.62,sss=0.1,noise=(9,(0.45,0.37,0.26),(0.9,0.84,0.7)),bump=0.5)
oldbone=mat('oldbone',(0.72,0.64,0.5),rough=0.55,sss=0.1,noise=(16,(0.48,0.4,0.3),(0.86,0.8,0.66)),bump=0.3)
pebble=mat('pebble',(0.09,0.07,0.065),rough=0.8,noise=(20,(0.04,0.03,0.03),(0.18,0.14,0.12)),bump=0.6)
shadow_catcher(12)
RX,RY,RZ=1.0,0.72,0.34
def mound_z(x,y):
    q=1-(x/RX)**2-(y/RY)**2
    return RZ*math.sqrt(q) if q>0 else 0.0
bpy.ops.mesh.primitive_uv_sphere_add(segments=64,ring_count=32,radius=1,location=(0,0,0)); m=bpy.context.object; m.scale=(RX,RY,RZ); assign(m,dirt)
smooth(m,3)
dm=m.modifiers.new('dis','DISPLACE'); tx=bpy.data.textures.new('lumps','CLOUDS'); tx.noise_scale=0.4; tx.noise_depth=3; dm.texture=tx; dm.strength=0.16
dm2=m.modifiers.new('dis2','DISPLACE'); tx2=bpy.data.textures.new('grain','CLOUDS'); tx2.noise_scale=0.07; tx2.noise_depth=2; dm2.texture=tx2; dm2.strength=0.05
# clumps and pebbles on the mound
for k in range(45):
    a=random.uniform(0,2*math.pi); d=math.sqrt(random.uniform(0,0.92))
    x,y=math.cos(a)*RX*d,math.sin(a)*RY*d; z=mound_z(x,y)
    r=random.uniform(0.02,0.045)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2,radius=r,location=(x,y,z+r*0.2)); o=bpy.context.object
    o.scale=(1,random.uniform(0.7,1.2),random.uniform(0.5,0.8)); o.rotation_euler=(0,0,random.uniform(0,6.3))
    assign(o,pebble if random.random()<0.55 else dirt)
def long_bone(x,y,length,ang,r=0.045,mt=None):
    z=mound_z(x,y)+r*0.6
    dx,dy=math.cos(ang)*length/2,math.sin(ang)*length/2
    bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=r,depth=length*0.9,location=(x,y,z)); o=bpy.context.object
    o.rotation_euler=(0,math.pi/2,ang); assign(o,mt or bone); smooth(o,1)
    for s in (-1,1):
        ex,ey=x+s*dx,y+s*dy; ez=max(mound_z(ex,ey),0)+r*0.9
        for k in (-1,1):
            px,py=ex-math.sin(ang)*k*r*0.8,ey+math.cos(ang)*k*r*0.8
            bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=16,radius=r*1.45,location=(px,py,ez)); b=bpy.context.object; assign(b,mt or bone); smooth(b,1)
        # tilt the shaft to meet both ends
    ez0=max(mound_z(x-dx,y-dy),0); ez1=max(mound_z(x+dx,y+dy),0)
    o.location.z=(ez0+ez1)/2+r*0.9
    o.rotation_euler=(0,math.pi/2-math.atan2(ez1-ez0,length),ang)
def ribcage(x,y,ang,n=4,span=0.42,height=0.36):
    for k in range(n):
        off=(k-(n-1)/2)*0.11
        px,py=x+math.cos(ang)*off,y+math.sin(ang)*off
        nx,ny=-math.sin(ang),math.cos(ang)
        z0=mound_z(px,py)
        pts=[(px-nx*span*0.05,py-ny*span*0.05,z0),(px+nx*span*0.25,py+ny*span*0.25,z0+height),(px+nx*span*0.75,py+ny*span*0.75,z0+height*0.85),(px+nx*span,py+ny*span,max(mound_z(px+nx*span,py+ny*span),0))]
        curve_tube('rib',pts,0.03,bone,taper=[1.0,0.85,0.7,0.5])
    # the spine under them
    pts=[(x+math.cos(ang)*(-0.11*n/2-0.05),y+math.sin(ang)*(-0.11*n/2-0.05),mound_z(x,y)+0.02),(x+math.cos(ang)*(0.11*n/2+0.05),y+math.sin(ang)*(0.11*n/2+0.05),mound_z(x,y)+0.02)]
    curve_tube('spine',pts,0.04,oldbone)
def horn(x,y,h,lean_dir):
    z0=mound_z(x,y)-0.02; lx,ly=lean_dir
    pts=[(x,y,z0),(x+lx*h*0.05,y+ly*h*0.05,z0+h*0.5),(x+lx*h*0.45,y+ly*h*0.45,z0+h*0.9),(x+lx*h*0.95,y+ly*h*0.95,z0+h*0.92)]
    curve_tube('horn',pts,0.07,bone,taper=[1.0,0.75,0.4,0.02])
def skull(x,y,s=1.0,face=(1,-1)):
    z=mound_z(x,y)
    fx,fy=Vector((face[0],face[1],0)).normalized()[:2]
    yaw=math.atan2(fy,fx)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32,ring_count=24,radius=1,location=(x,y,z+0.13*s)); cr=bpy.context.object
    cr.scale=(0.15*s,0.13*s,0.13*s); cr.rotation_euler=(0,0,yaw); assign(cr,bone)
    # eye sockets and the nose, cut out
    for side in (-1,1):
        ex=x+fx*0.12*s-fy*side*0.055*s; ey=y+fy*0.12*s+fx*side*0.055*s
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=12,radius=0.045*s,location=(ex,ey,z+0.13*s)); h=bpy.context.object; h.display_type='WIRE'; h.hide_render=True
        bo=cr.modifiers.new('eye','BOOLEAN'); bo.object=h; bo.operation='DIFFERENCE'
    bpy.ops.mesh.primitive_cone_add(vertices=12,radius1=0.022*s,depth=0.06*s,location=(x+fx*0.15*s,y+fy*0.15*s,z+0.085*s)); h=bpy.context.object; h.hide_render=True
    bo=cr.modifiers.new('nose','BOOLEAN'); bo.object=h; bo.operation='DIFFERENCE'
    smooth(cr,1)
    # the upper jaw and teeth
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=16,radius=1,location=(x+fx*0.08*s,y+fy*0.08*s,z+0.045*s)); j=bpy.context.object
    j.scale=(0.085*s,0.1*s,0.045*s); j.rotation_euler=(0,0,yaw); assign(j,bone); smooth(j,1)
    for k in range(6):
        t=(k-2.5)*0.026*s
        tx_,ty_=x+fx*0.155*s-fy*t,y+fy*0.155*s+fx*t
        bpy.ops.mesh.primitive_cube_add(size=0.022*s,location=(tx_,ty_,z+0.03*s)); tt=bpy.context.object; tt.scale=(0.8,0.9,1.3); tt.rotation_euler=(0,0,yaw); assign(tt,bone)
        bv=tt.modifiers.new('bv','BEVEL'); bv.width=0.004*s; bv.segments=2
    # dark inside the sockets
    for side in (-1,1):
        ex=x+fx*0.1*s-fy*side*0.055*s; ey=y+fy*0.1*s+fx*side*0.055*s
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.032*s,location=(ex,ey,z+0.13*s)); e=bpy.context.object; assign(e,mat('void',(0.01,0.005,0.004),rough=1.0))
# what lies on this field, by its size
plan={1:['bone','horn','skull'],2:['ribs','bone','bone'],3:['bone','ribs','skull','horn'],4:['horn','ribs','bone','skull','horn'],5:['ribs','bone','skull','horn','horn','bone']}[IDX]
FRONT=Vector((1,-1,0)).normalized(); RIGHT=Vector((1,1,0)).normalized()
def at(f,r): v=FRONT*f+RIGHT*r; return (v.x,v.y)
spots=[at(-0.3,-0.45),at(-0.35,0.4),at(0.05,0.55),at(0.05,-0.6),at(-0.2,0.0),at(0.3,0.3)]
random.shuffle(spots)
front=at(0.32,random.uniform(-0.15,0.15))
for kind in plan:
    if kind=='skull': skull(*front,1.35); continue
    x,y=spots.pop()
    if kind=='bone': long_bone(x,y,random.uniform(0.55,0.75),random.uniform(-0.6,0.6))
    elif kind=='ribs': ribcage(x,y,random.uniform(-0.4,0.4)-math.pi/4)
    elif kind=='horn': a_=random.uniform(0,2*math.pi); horn(x,y,random.uniform(0.6,0.85),(math.cos(a_)*0.8,math.sin(a_)*0.8))
lights(key=3.6,fill=0.6)
iso_camera(2.85,target=(0,0,0.2))
render(OUT,W*4,H*4)
