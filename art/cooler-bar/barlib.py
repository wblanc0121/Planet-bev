# Shared tools for the bar scene. 1 unit = 10 cm. The camera looks straight down the bar without tilt.
# Page coordinates ("s"): the origin is the vanishing point, y runs down, 1 = from the vanishing point to the foot of a drink at rest.
import sys, math, time, random, numpy as np
import bpy, bmesh
from mathutils import Vector, Matrix
HC=1.60      # height of the eye above the bar
REST=6.2     # distance at which a drink stops
X0=.25       # the lane lies a little right of the eye
APERTURE=.10 # diameter of the lens opening
t0=time.time()
def say(*a): print(f'{time.time()-t0:5.1f}s',*a,flush=True)
def foot(d,x): return (x/HC*REST/d, REST/d)
def mat(name): m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear(); return m,nt,nt.nodes.new,nt.links.new
def M(nt,op,a,b=None,c=None,clamp=False):
    n=nt.nodes.new('ShaderNodeMath'); n.operation=op; n.use_clamp=clamp
    for i,v in enumerate((a,b,c)):
        if v is None: continue
        if isinstance(v,(int,float)): n.inputs[i].default_value=v
        else: nt.links.new(v,n.inputs[i])
    return n.outputs[0]
def MR(nt,v,a,b,c,d,smooth=False):
    """Map a..b to c..d, clamped."""
    n=nt.nodes.new('ShaderNodeMapRange'); nt.links.new(v,n.inputs[0])
    if smooth: n.interpolation_type='SMOOTHSTEP'
    for i,x in enumerate((a,b,c,d)): n.inputs[i+1].default_value=x
    return n.outputs[0]
def ramp(nt,v,stops,mode='LINEAR'):
    r=nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(v,r.inputs[0]); c=r.color_ramp; c.interpolation=mode
    c.elements[0].position,c.elements[0].color=stops[0][0],(*stops[0][1],1); c.elements[1].position,c.elements[1].color=stops[-1][0],(*stops[-1][1],1)
    for p,q in stops[1:-1]: e=c.elements.new(p); e.color=(*q,1)
    return r.outputs[0]
def mixc(nt,f,a,b,mode='MIX'):
    n=nt.nodes.new('ShaderNodeMix'); n.data_type='RGBA'; n.blend_type=mode
    for s,v in ((n.inputs['Factor'],f),(n.inputs['A'],a),(n.inputs['B'],b)):
        if hasattr(v,'node'): nt.links.new(v,s)
        else: s.default_value=(*v,1) if isinstance(v,tuple) and len(v)==3 else v
    return n.outputs['Result']
def noise(nt,vec,scale,detail=2,rough=.5,dist=0.0):
    n=nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value=scale; n.inputs['Detail'].default_value=detail; n.inputs['Roughness'].default_value=rough; n.inputs['Distortion'].default_value=dist; nt.links.new(vec,n.inputs['Vector']); return n.outputs[0]
def mapping(nt,vec,scale=(1,1,1),loc=(0,0,0)):
    n=nt.nodes.new('ShaderNodeMapping'); n.inputs['Scale'].default_value=scale; n.inputs['Location'].default_value=loc; nt.links.new(vec,n.inputs[0]); return n.outputs[0]
def pos(nt,which='Position'):
    if which=='Object': return nt.nodes.new('ShaderNodeTexCoord').outputs['Object']
    return nt.nodes.new('ShaderNodeNewGeometry').outputs['Position']
def bump(nt,h,strength,dist,normal=None):
    b=nt.nodes.new('ShaderNodeBump'); b.inputs['Strength'].default_value=strength; b.inputs['Distance'].default_value=dist; nt.links.new(h,b.inputs['Height'])
    if normal: nt.links.new(normal,b.inputs['Normal'])
    return b.outputs[0]
def pbr(nt,**k):
    p=nt.nodes.new('ShaderNodeBsdfPrincipled')
    for n,v in k.items():
        s=p.inputs[n.replace('_',' ')]
        if hasattr(v,'node'): nt.links.new(v,s)
        else: s.default_value=(*v,1) if isinstance(v,tuple) and len(v)==3 and s.type=='RGBA' else v
    return p
def finish(m,nt,shader,vol=None):
    o=nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(shader,o.inputs[0])
    if vol: nt.links.new(vol,o.inputs['Volume'])
    return m
def sep(nt,v): s=nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(v,s.inputs[0]); return s.outputs
def aov(mt,**vals):
    """Marks a material in the extra passes: body=1 for everything that belongs to a drink, fluid=1 for what sloshes."""
    for n_,v_ in vals.items():
        o_=mt.node_tree.nodes.new('ShaderNodeOutputAOV'); o_.aov_name=n_; o_.inputs['Value'].default_value=v_
def obj(name,me,m=None,loc=(0,0,0),group=None):
    o=bpy.data.objects.new(name,me); o.location=loc; bpy.context.scene.collection.objects.link(o)
    if m: me.materials.append(m)
    if group: o.lightgroup=group
    return o
def smooth(me): me.polygons.foreach_set('use_smooth',np.ones(len(me.polygons),bool)); me.update()
def box(name,lo,hi,m,bevel=0,group=None):
    me=bpy.data.meshes.new(name); b=bmesh.new(); bmesh.ops.create_cube(b,size=1)
    for v in b.verts: v.co=Vector([(lo[i]+hi[i])/2+v.co[i]*(hi[i]-lo[i]) for i in range(3)])
    if bevel: bmesh.ops.bevel(b,geom=b.edges[:],offset=bevel,segments=4,profile=.6,affect='EDGES')
    b.to_mesh(me); b.free()
    if bevel: smooth(me)
    return obj(name,me,m,group=group)
def lathe(name,prof,m,seg=160,loc=(0,0,0)):
    me=bpy.data.meshes.new(name); n=len(prof); vs=[]; fs=[]
    for r,z in prof:
        for k in range(seg): a=2*math.pi*k/seg; vs.append((r*math.cos(a),r*math.sin(a),z))
    for i in range(n-1):
        for k in range(seg): k2=(k+1)%seg; fs.append((i*seg+k,i*seg+k2,(i+1)*seg+k2,(i+1)*seg+k))
    me.from_pydata(vs,[],fs); b=bmesh.new(); b.from_mesh(me); bmesh.ops.remove_doubles(b,verts=b.verts,dist=1e-5); bmesh.ops.recalc_face_normals(b,faces=b.faces); b.to_mesh(me); b.free(); smooth(me); return obj(name,me,m,loc)
def rounded(pts,rad=.03,n=5):
    """Round the corners of a profile."""
    out=[pts[0]]
    for a,b,c in zip(pts,pts[1:],pts[2:]):
        a,b,c=map(np.array,(a,b,c)); u=a-b; v=c-b; lu,lv=np.linalg.norm(u),np.linalg.norm(v); r=min(rad,lu*.45,lv*.45); p,q=b+u/lu*r,b+v/lv*r
        for t in np.linspace(0,1,n): out.append(tuple((1-t)**2*p+2*t*(1-t)*b+t*t*q))
    return out+[pts[-1]]
def area(name,loc,target,size,energy,color,size_y=None,only=None,glossy=True,group=None,shape=None):
    li=bpy.data.lights.new(name,'AREA'); li.energy=energy; li.color=color; li.size=size
    if size_y: li.shape='RECTANGLE'; li.size_y=size_y
    if shape: li.shape=shape
    o=bpy.data.objects.new(name,li); o.location=loc; o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); bpy.context.scene.collection.objects.link(o); o.visible_camera=False; o.visible_glossy=glossy
    if only: o.light_linking.receiver_collection=only
    if group: o.lightgroup=group
    return o
