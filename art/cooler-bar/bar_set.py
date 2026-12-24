# The set: a long bar of dark oak with a brass lane, warm lamps above it, and the cooler glowing at the far end.
from barlib import *
LANE=.56      # two brass rails run from the far end into the ring and end there
RING=.80      # radius of the brass ring where a drink stops
def build(sc,wall=True,seed=7):
    rnd=random.Random(seed)
    # ---- oak under old varnish, with brass let into it
    m,nt,N,L=mat('oak'); g=pos(nt); x,y,z=sep(nt,g)
    pw=1.38; u=M(nt,'DIVIDE',M(nt,'ADD',x,20*pw-X0+pw/2),pw); cell=M(nt,'FLOOR',u); fr=M(nt,'FRACT',u)
    wn=N('ShaderNodeTexWhiteNoise'); wn.noise_dimensions='1D'; L(cell,wn.inputs['W']); rv=wn.outputs[0]
    off=N('ShaderNodeCombineXYZ'); L(M(nt,'MULTIPLY',rv,37.0),off.inputs[1]); L(M(nt,'MULTIPLY',rv,91.0),off.inputs[2]); add=N('ShaderNodeVectorMath'); L(g,add.inputs[0]); L(off.outputs[0],add.inputs[1]); q=add.outputs[0]
    warp=noise(nt,mapping(nt,q,(.9,.085,1)),1.0,3,.5); rings=M(nt,'ADD',M(nt,'MULTIPLY',x,9.0),M(nt,'MULTIPLY',warp,GRAIN)); band=M(nt,'FRACT',rings)
    tone=M(nt,'MULTIPLY',M(nt,'POWER',band,1.7),MR(nt,band,.90,1.0,1,0))
    fib=noise(nt,mapping(nt,q,(34,.75,1)),1.0,4,.62); pore=MR(nt,noise(nt,mapping(nt,q,(85,2.2,1)),1.0,2,.5),.60,.70,0,1)
    t=M(nt,'ADD',M(nt,'MULTIPLY',tone,.17),M(nt,'ADD',M(nt,'MULTIPLY',fib,.74),M(nt,'MULTIPLY',rv,.30)),clamp=True); t=M(nt,'SUBTRACT',t,M(nt,'MULTIPLY',pore,.26),clamp=True)
    base=ramp(nt,t,[(.0,(.0026,.0015,.0010)),(.28,(.012,.0062,.0034)),(.52,(.036,.0185,.0098)),(.76,(.092,.049,.026)),(1,(.185,.104,.056))])
    gap=M(nt,'MINIMUM',MR(nt,fr,0,.009,0,1),MR(nt,fr,.991,1,1,0)); wood=mixc(nt,1.0,base,ramp(nt,gap,[(0,(.05,.05,.05)),(1,(1,1,1))]),'MULTIPLY')
    smear=noise(nt,mapping(nt,g,(1.6,.5,1)),1.0,5,.6); scr=noise(nt,mapping(nt,g,(60,1.4,1)),1.0,3,.7)
    cr=M(nt,'ADD',MR(nt,smear,.3,.75,.045*GLOSS,.15*GLOSS),M(nt,'MULTIPLY',scr,.045))
    h1=bump(nt,M(nt,'ADD',M(nt,'MULTIPLY',t,.5),M(nt,'MULTIPLY',gap,1.0)),.35,.012)
    und=noise(nt,mapping(nt,g,(1.5,.55,1)),1.0,3,.55); h2=bump(nt,M(nt,'ADD',M(nt,'MULTIPLY',und,1.0),M(nt,'ADD',M(nt,'MULTIPLY',scr,.018),M(nt,'MULTIPLY',gap,.05))),WAVE,.045)
    oak=pbr(nt,Base_Color=wood,Roughness=.46,Normal=h1,Coat_Weight=1.0,Coat_Roughness=cr,Coat_IOR=1.52,Coat_Normal=h2,Specular_IOR_Level=.25)
    finish(m,nt,oak.outputs[0])
    box('bar',(-HALF,.5,-.6),(HALF,END,0),m,bevel=.10)
    m,nt,N,L=mat('brass'); g=pos(nt); scr=noise(nt,mapping(nt,g,(40,3,40)),1.0,3,.7); finish(m,nt,pbr(nt,Base_Color=(.95,.62,.26),Metallic=1.0,Roughness=MR(nt,scr,.3,.7,.17,.30),Normal=bump(nt,scr,.10,.01)).outputs[0]); brassm=m
    met=bpy.data.collections.new('metal'); arc=lambda c,w,n=8:[(c-w*math.cos(math.pi*i/n),.0006+.62*w*math.sin(math.pi*i/n)) for i in range(n+1)]
    B=[lathe('brass-ring',arc(RING,.038),brassm,320,(X0,REST,0)),lathe('brass-ring2',arc(RING*.86,.013,6),brassm,320,(X0,REST,0))]; ys=REST+math.sqrt(RING*RING-LANE*LANE)
    for sx in (-1,1):
        me=bpy.data.meshes.new('rail'); p=arc(0,.024); cut=[ys+math.exp(math.log(END-ys+1)*i/60)-1 for i in range(61)]; me.from_pydata([(X0+sx*LANE+px,yy,pz) for yy in cut for px,pz in p],[],[(i*9+j,i*9+j+1,i*9+j+10,i*9+j+9) for i in range(60) for j in range(8)]); smooth(me); B.append(obj('rail',me,brassm))
    for o in B: met.objects.link(o)
    # between the two rings lies a band of dark amber glass with a light under it
    m,nt,N,L=mat('ringlight'); p=pbr(nt,Base_Color=(.030,.012,.004),Roughness=.35,Coat_Weight=1.0,Coat_Roughness=.10,Emission_Color=(1,.50,.19)); p.inputs['Emission Strength'].default_value=RINGE; finish(m,nt,p.outputs[0])
    prof=[(RING*.86+.014,.0012),(RING*.86+.020,.0040),(RING-.044,.0040),(RING-.038,.0012)]; ro=lathe('ringlight',prof,m,320,(X0,REST,0)); ro.lightgroup='ring'
    m,nt,N,L=mat('dark'); finish(m,nt,pbr(nt,Base_Color=(.006,.006,.007),Roughness=.55).outputs[0]); darkm=m
    box('floor',(-60,-10,-10.6),(60,90,-10.5),darkm)
    # brass nosing along both edges of the bar
    for sx in (-1,1): box('nosing',(sx*HALF-.07,.5,-.20),(sx*HALF+.07,END,.035),brassm,bevel=.05)
    if wall: cooler(sc,rnd,darkm); backbar(sc,rnd)
def bottle(name,h,r,m):
    """A plain bottle standing on z = 0, all blurred in the picture: body, shoulder, neck."""
    me=bpy.data.meshes.new(name); b=bmesh.new(); prof=[(0,0),(r,0),(r,h*.58),(r*.86,h*.66),(r*.36,h*.76),(r*.34,h),(0,h)]; n=14; rings=[[b.verts.new((R*math.cos(2*math.pi*i/n),R*math.sin(2*math.pi*i/n),z)) for i in range(n)] for R,z in prof[1:-1]]
    for p,q in zip(rings,rings[1:]):
        for i in range(n): b.faces.new((p[i],p[(i+1)%n],q[(i+1)%n],q[i]))
    b.faces.new(rings[-1]); b.to_mesh(me); b.free(); smooth(me); me.materials.append(m); return me
def spark(m): me=bpy.data.meshes.new('spark'); b=bmesh.new(); bmesh.ops.create_icosphere(b,subdivisions=1,radius=1); b.to_mesh(me); b.free(); me.materials.append(m); return me
def cooler(sc,rnd,framem):
    YC=END+9; DW=DOOR; Z0,Z1=-10.2,P_TOP; nd=int(NDOOR); half=nd*DW/2; C=COOLX
    m,nt,N,L=mat('frame'); finish(m,nt,pbr(nt,Base_Color=(.012,.013,.015),Metallic=.6,Roughness=.35).outputs[0]); framem=m
    m,nt,N,L=mat('back'); em=N('ShaderNodeEmission'); gz=sep(nt,pos(nt))[2]; em.inputs[0].default_value=(.42,.72,1,1); L(MR(nt,gz,Z0,10,.10*BACK,.42*BACK),em.inputs[1]); finish(m,nt,em.outputs[0]); backm=m
    m,nt,N,L=mat('led'); em=N('ShaderNodeEmission'); em.inputs[0].default_value=(.66,.86,1,1); em.inputs[1].default_value=LED; finish(m,nt,em.outputs[0]); ledm=m
    m,nt,N,L=mat('goods'); oi=N('ShaderNodeObjectInfo'); em=N('ShaderNodeEmission'); L(oi.outputs['Color'],em.inputs[0]); em.inputs[1].default_value=GOODS; finish(m,nt,em.outputs[0]); goods=m
    m,nt,N,L=mat('glint'); oi=N('ShaderNodeObjectInfo'); em=N('ShaderNodeEmission'); L(oi.outputs['Color'],em.inputs[0]); L(M(nt,'MULTIPLY',oi.outputs['Alpha'],GLINT),em.inputs[1]); finish(m,nt,em.outputs[0]); sp=spark(m)
    m,nt,N,L=mat('shelf'); em=N('ShaderNodeEmission'); em.inputs[0].default_value=(.60,.82,1,1); em.inputs[1].default_value=.30; finish(m,nt,em.outputs[0]); shelfm=m
    box('back',(C-half,YC+3.2,Z0),(C+half,YC+3.3,Z1),backm,group='cool')
    for k in range(nd+1): xk=C-half+k*DW; box('post',(xk-.30,YC-.3,Z0),(xk+.30,YC+.4,Z1),framem)
    box('top',(C-half-.3,YC-.5,Z1),(C+half+.3,YC+3.5,Z1+14),framem)
    can=bottle('can',1,.34,goods); can2=bpy.data.meshes.new('tin'); b=bmesh.new(); bmesh.ops.create_cone(b,cap_ends=True,segments=14,radius1=.36,radius2=.36,depth=1); bmesh.ops.translate(b,verts=b.verts,vec=(0,0,.5)); b.to_mesh(can2); b.free(); can2.materials.append(goods)
    # what stands in a beer cooler: brown and green glass, silver, a few loud cans
    pal=[((.50,.17,.03),1),((.42,.13,.02),1),((.05,.26,.09),1),((.62,.72,.80),0),((.70,.80,.88),0),((.55,.36,.08),0),((.55,.05,.05),0),((.05,.20,.55),0),((.66,.70,.72),1)]
    for k in range(nd):
        xl=C-half+k*DW+.42; xr=xl+DW-.84
        for xs in (xl,xr): box('led',(xs-.07,YC+.45,Z0+.3),(xs+.07,YC+.6,Z1-.3),ledm,group='cool')
        for s_ in range(7):
            zs=Z0+1.0+s_*3.15
            if zs>Z1-1: break
            box('shelf',(xl,YC+.5,zs-.10),(xr,YC+.56,zs),shelfm,group='cool'); xc=xl+.6; left=0
            while xc<xr-.4:
                if left==0: (hue,kind)=rnd.choice(pal); hh=rnd.uniform(2.1,2.6) if kind else rnd.uniform(1.3,1.8); left=rnd.randint(2,5)
                o=obj('can',can if kind else can2,loc=(xc,YC+1.0,zs),group='cool'); o.scale=(1,1,hh); f=rnd.uniform(.55,1.25); o.color=(*(c*f for c in hue),1)
                g=obj('glint',sp,loc=(xc-.12,YC+.55,zs+hh*rnd.uniform(.35,.6)),group='cool'); g.scale=(.085,.03,.16); w=.35+.65*rnd.random(); g.color=(*(c*(1-w)*1.6+w*t for c,t in zip(hue,(.72,.88,1))),min(1,.05+rnd.random()**6)); g.visible_diffuse=False; g.visible_glossy=False
                xc+=.80; left-=1
def backbar(sc,rnd):
    """The bartender's side on the right: three shelves of whiskey, lit from below, out of focus."""
    X=HALF+SIDE; D0,D1=22.0,END+4
    m,nt,N,L=mat('amber'); oi=N('ShaderNodeObjectInfo'); oz=sep(nt,pos(nt,'Object'))[2]; em=N('ShaderNodeEmission'); L(oi.outputs['Color'],em.inputs[0]); L(M(nt,'MULTIPLY',M(nt,'MULTIPLY',ramp(nt,MR(nt,oz,0,3.0,0,1),[(0,(1,1,1)),(.25,(.42,.42,.42)),(.62,(.10,.10,.10)),(1,(.03,.03,.03))]),oi.outputs['Alpha']),AMBER),em.inputs[1]); finish(m,nt,em.outputs[0]); amber=m
    m,nt,N,L=mat('strip'); em=N('ShaderNodeEmission'); em.inputs[0].default_value=(1,.50,.18,1); em.inputs[1].default_value=STRIP; finish(m,nt,em.outputs[0]); strip=m
    m,nt,N,L=mat('glintw'); oi=N('ShaderNodeObjectInfo'); em=N('ShaderNodeEmission'); em.inputs[0].default_value=(1,.62,.30,1); L(M(nt,'MULTIPLY',oi.outputs['Alpha'],GLINTW),em.inputs[1]); finish(m,nt,em.outputs[0]); sp=spark(m)
    m,nt,N,L=mat('shelfwood'); finish(m,nt,pbr(nt,Base_Color=(.05,.022,.010),Roughness=.4).outputs[0]); wood=m
    kinds=[bottle('b%d'%i,h,r,amber) for i,(h,r) in enumerate(((3.0,.40),(2.6,.46),(3.2,.34),(2.8,.42)))]
    box('wallwood',(X+2.4,D0,-10),(X+2.6,D1,16),wood)
    for zs in (-1.2,2.7,6.6):
        box('shelfwood',(X-.2,D0,zs-.22),(X+2.3,D1,zs),wood); box('strip',(X+.02,D0,zs+.02),(X+.10,D1,zs+.06),strip,group='key'); d=D0+.5
        while d<D1-1:
            for row in (0,1):
                hue=rnd.choice([(1,.40,.09),(1,.33,.06),(1,.47,.14),(.95,.26,.04),(1,.60,.28),(.55,.42,.16)]); o=obj('bottle',rnd.choice(kinds),loc=(X+.75+row*.95+rnd.uniform(-.06,.06),d+row*.5+rnd.uniform(-.08,.08),zs),group='key'); o.color=(*hue,rnd.uniform(.25,1.0)*(1 if row==0 else .7)); o.visible_diffuse=False
            if rnd.random()<.55: g=obj('glint',sp,loc=(X+.3,d,zs+rnd.uniform(.5,2.1)),group='key'); g.scale=(.05,.05,.12); g.color=(1,1,1,rnd.random()**3); g.visible_diffuse=False; g.visible_glossy=False
            d+=1.06
def light(drinks):
    """Light groups: cool = the cooler, key = warm lamps, rim = cold edges on the drink, fill = soft light from the visitor's side."""
    area('coolwall',(0,END+6,1),(0,20,0),50,COOLE,(.55,.80,1),12,glossy=False,group='cool')
    m,nt,N,L=mat('sheen'); em=N('ShaderNodeEmission'); em.inputs[0].default_value=(.33,.58,.95,1); gz=sep(nt,pos(nt))[2]; L(M(nt,'MULTIPLY',MR(nt,gz,P_TOP,34,SHEEN,0),MR(nt,M(nt,'ABSOLUTE',sep(nt,pos(nt))[0]),14,95,1,0,smooth=True)),em.inputs[1]); finish(m,nt,em.outputs[0]); o=box('sheen',(-100,END+4,P_TOP),(100,END+4.1,34),m,group='cool'); o.visible_camera=False; o.visible_diffuse=False; o.visible_transmission=False; o.visible_shadow=False
    met=bpy.data.collections['metal']; everything=bpy.data.collections.new('notmetal'); [everything.objects.link(q) for q in bpy.context.scene.collection.objects if q.name not in met.objects and q.type=='MESH' and q.name!='sheen']; o.light_linking.receiver_collection=everything
    area('gold',(0,END+3,20),(0,REST,20),110,GOLD,(1,.60,.28),40,only=met,group='key')     # a lamp, not a panel: it must not stand in the way of the sheen
    # warm globes in a row above the lane. They hang above the picture, the varnish shows them.
    m,nt,N,L=mat('globe'); em=N('ShaderNodeEmission'); em.inputs[0].default_value=(1,.56,.24,1); em.inputs[1].default_value=GLOBE; finish(m,nt,em.outputs[0])
    gl=bpy.data.meshes.new('globe'); b=bmesh.new(); bmesh.ops.create_uvsphere(b,u_segments=32,v_segments=16,radius=LAMPR); b.to_mesh(gl); b.free(); smooth(gl); gl.materials.append(m)
    for i,d in enumerate((REST+1.2,14,20,28.5,40,57,80)):
        o=obj('globe',gl,loc=(X0+(1.1 if i==0 else 0),d,LAMPZ),group='key'); o.visible_diffuse=False; o.visible_camera=bool(LAMPSEEN)
        li=bpy.data.lights.new('lamp','SPOT'); li.energy=(HERO if i==0 else POOL*(1,.85,.5,.3,.2,.15,.15)[i]); li.color=(1,.67,.39); li.spot_size=math.radians(62); li.spot_blend=1.0; li.shadow_soft_size=.5; li.use_custom_distance=False
        o=bpy.data.objects.new('lamp',li); o.location=(X0+(1.1 if i==0 else 0),d,LAMPZ-.7); o.rotation_euler=(Vector((X0,d-(.9 if i==0 else 0),0))-o.location).to_track_quat('-Z','Y').to_euler(); bpy.context.scene.collection.objects.link(o); o.lightgroup='key'; o.visible_camera=False; o.visible_glossy=False
    area('back',(-5.5,17,9),(0,8,0),2.6,300,(1,.55,.26),glossy=False,group='key')
    area('front',(-2.5,-1.5,4.5),(X0,REST,.6),3.0,26,(1,.80,.62),group='fill')
def drink_lights(drinks):
    """Lights that travel with the drink and touch nothing but the drink. Places are counted from its foot. A drink file may bring its own lights(drinks) instead."""
    return [area(nm,(xl,3.4,2.0),(0,0,.8),.55,e,(.68,.86,1),3.6,only=drinks,group='rim') for nm,xl,e in (('rimL',-3.6,95),('rimR',4.4,130))]+[area('face',(-2.2,-4.6,3.4),(0,0,.8),2.4,60,(1,.86,.70),only=drinks,group='fill')]
P_TOP=6.0; END=104.0; DOOR=9.0; NDOOR=6; LED=1.2; BACK=.28; GOODS=.34; GLINT=95.0; SIDE=9.5; AMBER=.85; STRIP=3.6; GLINTW=40.0; WAVE=.10; GLOSS=1.6; LAMPR=.36; HERO=1500.0; POOL=2300.0; GRAIN=9.0; GOLD=7000.0; SHEEN=.19; COOLX=-3.0; HALF=4.6; GLOBE=7.0; LAMPZ=6.6; COOLE=26000.0; RINGE=3.4; LAMPSEEN=1.0
