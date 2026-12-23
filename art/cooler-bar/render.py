# Builds the scene once and takes any number of pictures of it.
# python render.py --drink none|glass|can --shots shots.json --out DIR [--threads 4] [--set k=v]
# shots.json: [{"name":"rest","view":[l,t,r,b],"ppu":1000,"spp":256,"d":6.2,"x":0.25,"turn":0,"drink":true,"lamps":true}, ...]   view is in page coordinates, see barlib.py
import argparse, json, os; ap=argparse.ArgumentParser(); ap.add_argument('--drink',default='none'); ap.add_argument('--shots',required=True); ap.add_argument('--out',required=True); ap.add_argument('--threads',type=int,default=4); ap.add_argument('--set',nargs='*',default=[]); A=ap.parse_args()
import sys; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from barlib import *
import barlib, bar_set
for kv in A.set:
    k,v=kv.split('=')
    for md in (barlib,bar_set):
        if hasattr(md,k): setattr(md,k,float(v))
bpy.ops.wm.read_factory_settings(use_empty=True); sc=bpy.context.scene; vl=sc.view_layers[0]
for g in ('cool','rim','key','fill','ring'): vl.lightgroups.add(name=g)
for n_ in ('body','fluid'): a_=vl.aovs.add(); a_.name=n_; a_.type='VALUE'
drinks=bpy.data.collections.new('drinks'); sc.collection.children.link(drinks)
bar_set.build(sc); bar_set.light(drinks)
if A.drink!='none':
    mod=__import__({'glass':'bar_glass','can':'bar_can'}[A.drink]); root=bpy.data.objects.new('root',None); spin=bpy.data.objects.new('spin',None); [sc.collection.objects.link(o) for o in (root,spin)]; spin.parent=root; root.location=(X0,REST,0)
    for o in mod.make():
        o.parent=spin
        if o.name in sc.collection.objects: sc.collection.objects.unlink(o)
        drinks.objects.link(o)
    for o in getattr(mod,'lights',bar_set.drink_lights)(drinks): o.parent=root
wd=bpy.data.worlds.new('w'); sc.world=wd; wd.use_nodes=True; wd.node_tree.nodes['Background'].inputs[0].default_value=(.0030,.0026,.0028,1); wd.lightgroup='fill'
cam=bpy.data.cameras.new('c'); co=bpy.data.objects.new('c',cam); sc.collection.objects.link(co); sc.camera=co; cam.sensor_fit='HORIZONTAL'; cam.sensor_width=36; cam.clip_end=300; co.location=(0,0,HC); co.rotation_euler=(math.pi/2,0,0); cam.dof.use_dof=True; cam.dof.focus_distance=REST
R=sc.render; R.engine='CYCLES'; cy=sc.cycles; cy.device='CPU'; cy.use_adaptive_sampling=True; cy.adaptive_threshold=.010; cy.use_denoising=False; vl.cycles.denoising_store_passes=True
cy.max_bounces=16; cy.transmission_bounces=16; cy.glossy_bounces=6; cy.diffuse_bounces=3; cy.transparent_max_bounces=16; cy.caustics_refractive=False; cy.caustics_reflective=False; cy.sample_clamp_indirect=6; cy.blur_glossy=.4
R.threads_mode='FIXED'; R.threads=A.threads; R.resolution_percentage=100; R.use_persistent_data=True
R.image_settings.media_type='MULTI_LAYER_IMAGE'; R.image_settings.file_format='OPEN_EXR_MULTILAYER'; R.image_settings.color_depth='16'; R.image_settings.exr_codec='ZIP'
os.makedirs(A.out,exist_ok=True); globes=[o for o in sc.objects if o.name.startswith('globe')]
for q in json.load(open(A.shots)):
    l,t,r,b=q['view']; ppu=q['ppu']; W_,H_=round((r-l)*ppu),round((b-t)*ppu); r=l+W_/ppu; b=t+H_/ppu
    cam.lens=36/((r-l)*barlib.HC/REST); cam.shift_x=(l+r)/2/(r-l); cam.shift_y=-(t+b)/2/(r-l); cam.dof.aperture_fstop=cam.lens/(1000*barlib.APERTURE)
    cam.dof.focus_distance=q.get('focus',REST); drinks.hide_render=not q.get('drink',A.drink!='none')
    if A.drink!='none': root.location=(q.get('x',X0),q.get('d',REST),0); spin.rotation_euler=(0,0,math.radians(q.get('turn',0)))
    for o in globes: o.visible_camera=q.get('lamps',True)
    cy.samples=q.get('spp',64); R.resolution_x,R.resolution_y=W_,H_; R.filepath=os.path.join(A.out,q['name']+'.exr'); bpy.context.view_layer.update()
    bpy.ops.render.render(write_still=True); say(q['name'],W_,H_)
say('all done')
