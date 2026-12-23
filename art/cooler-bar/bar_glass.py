# The first drink: a milky brown iced drink in a heavy, plain tumbler. Origin at the middle of the foot, 1 unit = 10 cm.
# make() returns the objects, lights(drinks) the lamps that travel with them. Needs numpy, scipy and scikit-image next to bpy.
# The parts share their borders: where drink or ice touch the glass there is no inner glass wall, so nothing is refracted twice.
from barlib import *
import os, hashlib, inspect
from scipy import ndimage as ndi, fft as ft
from skimage.measure import marching_cubes
HG=1.48        # height of the glass
LEVEL=.985     # height of the drink
FLOORZ=.180    # inner bottom of the glass
ICE_LO=.67     # deepest ice
SEED=6         # which heap: a peak on the left, a notch, a lower lump on the right, like the photo of the shop
PACK=.66       # how far pieces sink into each other: melted together, but still pieces
def RO(z): return .345+.026*np.clip(np.asarray(z,float)/HG,0,1)
def RI(z): return RO(z)-.036+.008*np.clip(np.asarray(z,float)/HG,0,1)
EPS=.004       # drink and ice reach this far into the wall
MILK=.8        # how milky the ice is
MIST=.035      # how white the finest drops are

# ---------------------------------------------------------------- small helpers
def mesh(name,v,f,m,n=None,uv=None,**at):
    """Mesh from arrays, with optional vertex normals and vertex values for the shader."""
    me=bpy.data.meshes.new(name); v=np.asarray(v,'float32'); f=np.asarray(f,'int32'); k=f.shape[1]
    me.vertices.add(len(v)); me.vertices.foreach_set('co',v.ravel()); me.loops.add(f.size); me.loops.foreach_set('vertex_index',f.ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start',np.arange(0,f.size,k,dtype='int32')); me.update(calc_edges=True); smooth(me)
    for a,x in at.items(): me.attributes.new(a,'FLOAT','POINT').data.foreach_set('value',np.asarray(x,'float32').ravel())
    if uv is not None: me.uv_layers.new(name='uv').data.foreach_set('uv',np.asarray(uv,'float32')[f.ravel()].ravel())
    if n is not None: me.attributes.new('custom_normal','FLOAT_VECTOR','POINT').data.foreach_set('vector',np.asarray(n,'float32').ravel())
    return obj(name,me,m)
def quads(nu,nv,wrap=True):
    """Faces of a grid with nv rows of nu points."""
    i=np.arange(nu if wrap else nu-1); j=np.arange(nv-1); I,J=np.meshgrid(i,j); I2=(I+1)%nu
    return np.stack([J*nu+I,J*nu+I2,(J+1)*nu+I2,(J+1)*nu+I],-1).reshape(-1,4)
def turned(name,prof,m,seg=240):
    """A turned shape. Its faces look to the right of the profile's direction, unlike lathe(), which guesses."""
    p=np.array(prof,float); t=np.linspace(0,2*math.pi,seg,endpoint=False); return mesh(name,np.stack([p[:,:1]*np.sin(t),-p[:,:1]*np.cos(t),np.repeat(p[:,1:],seg,1)],-1).reshape(-1,3),quads(seg,len(p)),m)
def attr(nt,name): a=nt.nodes.new('ShaderNodeAttribute'); a.attribute_name=name; return a.outputs['Fac']
def path(nt,what): return nt.nodes.new('ShaderNodeLightPath').outputs[what]
def mix(nt,f,a,b):
    n=nt.nodes.new('ShaderNodeMixShader')
    if hasattr(f,'node'): nt.links.new(f,n.inputs[0])
    else: n.inputs[0].default_value=f
    nt.links.new(a,n.inputs[1]); nt.links.new(b,n.inputs[2]); return n.outputs[0]
def node(nt,kind,**k):
    n=nt.nodes.new(kind)
    for a,v in k.items():
        s=n.inputs[a.replace('_',' ')]
        if hasattr(v,'node'): nt.links.new(v,s)
        else: s.default_value=(*v,1) if isinstance(v,tuple) and len(v)==3 and s.type=='RGBA' else v
    return n.outputs[0]
def kept(*uses):
    """Keeps the arrays a slow function returns in ./cache, so the next run starts at once. A change in the code or the sizes makes new ones."""
    def wrap(fn):
        def run(*a):
            key=''.join(inspect.getsource(f) for f in (fn,RO,RI,wn)+uses)+repr((a,HG,LEVEL,FLOORZ,ICE_LO,EPS,PACK)); here=os.path.join(os.path.dirname(os.path.abspath(__file__)),'cache'); f=os.path.join(here,fn.__name__+'-'+hashlib.md5(key.encode()).hexdigest()[:12]+'.npz')
            if os.path.exists(f): z=np.load(f); return [z[k] for k in z.files]
            out=[np.asarray(x) for x in fn(*a)]
            try: os.makedirs(here,exist_ok=True); np.savez(f,*out)
            except OSError: pass
            return out
        return run
    return wrap
def wn(r,shape,s,mode='nearest'): a=ndi.gaussian_filter(r.standard_normal(shape,dtype='float32'),s,mode=mode); return a/a.std()
def sstep(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)     # from 0 at a to 1 at b
def at(F,lo,h,p): return ndi.map_coordinates(F,((np.asarray(p)-lo)/h).T,order=1,mode='nearest')

def skin(F,lo,h):
    """The surface F = 0 with normals that look outward. F is negative inside."""
    v,f,n,_=marching_cubes(F,0.0,gradient_direction='descent'); n=-n if (n*np.stack([at(g,0,1,v) for g in np.gradient(F)],-1)).sum()<0 else n; a,b,c=v[f[:,0]],v[f[:,1]],v[f[:,2]]
    if (a*np.cross(b,c)).sum()<0: f=f[:,::-1]
    return v*h+lo,f,n
# ---------------------------------------------------------------- ice
class Box:
    """A block of space with grid step h."""
    def __init__(s,lo,hi,h):
        s.h=h; s.lo=np.array(lo,float); s.n=np.round((np.array(hi)-s.lo)/h).astype(int)+1; s.ax=[s.lo[i]+h*np.arange(s.n[i]) for i in range(3)]
        s.x=s.ax[0][:,None,None].astype('float32'); s.y=s.ax[1][None,:,None].astype('float32'); s.z=s.ax[2][None,None,:].astype('float32'); s.r=np.sqrt(s.x**2+s.y**2)
def heap(x,y):
    """How high the ice may lie: a peak left of the middle, a lower shoulder on the right."""
    return LEVEL+.19+.24*math.exp(-((x+.09)**2+(y+.03)**2)/.024)+.16*math.exp(-((x-.18)**2+(y+.05)**2)/.013)
def pack(r):
    """Drops pieces of many sizes into the glass, each comes to rest on the ones below. Many lean on the wall."""
    sizes=[r.uniform(.085,.112) for _ in range(20)]+[r.uniform(.050,.080) for _ in range(90)]+[r.uniform(.022,.044) for _ in range(190)]
    r.shuffle(sizes); P=[]; wall=float(RI(LEVEL))
    for s in sizes:
        best=None; edge=r.random()<.36
        for _ in range(60):
            a=r.uniform(0,2*math.pi); q=wall-s*r.uniform(.42,.66) if edge else (wall-s*.66)*math.sqrt(r.random()); x,y=q*math.cos(a),q*math.sin(a); z=ICE_LO+.07+.07*math.sin(7*x+1)*math.cos(6*y)+s*.6
            for x2,y2,z2,s2 in P:
                d2=(x-x2)**2+(y-y2)**2; R=(s+s2)*PACK
                if d2<R*R: z=max(z,z2+math.sqrt(R*R-d2))
            gap=z+s*.7-heap(x,y)
            if gap<0 and (best is None or gap<best[0]): best=(gap,x,y,z,s)
        if best: P.append(best[1:])
    return P
def ice_box(h=.0045): return Box((-.36,-.36,ICE_LO-.06),(.36,.36,HG+.02),h)
@kept(heap,pack,ice_box)
def ice_fields(seed=5,h=.0045):
    """Signed distance of the wet ice (F) and of its milky inside (C), on one grid."""
    r=random.Random(seed); q=np.random.default_rng(seed); G=ice_box(h); E=np.zeros(G.n,'float32'); C=np.zeros(G.n,'float32'); P=pack(r); k1,k2=.009,.009
    for x,y,z,s in P:
        m=s*1.22+.03; a=[slice(max(0,int((c-m-G.lo[i])/G.h)),min(G.n[i],int((c+m-G.lo[i])/G.h)+2)) for i,c in enumerate((x,y,z))]
        X=np.stack(np.broadcast_arrays(G.x[a[0]]-x,G.y[:,a[1]]-y,G.z[:,:,a[2]]-z),-1).reshape(-1,3)
        Q=np.linalg.qr(q.standard_normal((3,3)))[0]; sc=np.array([1,q.uniform(.78,.95),q.uniform(.58,.80)]); X=X@Q.T/sc
        n=q.standard_normal((9,3)); n/=np.linalg.norm(n,axis=1)[:,None]; d=s*q.uniform(.55,.95,9); k=s*.08; D=np.concatenate([X@n.T-d,np.linalg.norm(X,axis=1)[:,None]-s*1.18],1)/k; top=D.max(1); f=(top+np.log(np.exp(D-top[:,None]).sum(1)))*k*sc.min()
        f=f.reshape([w.stop-w.start for w in a]).astype('float32'); E[tuple(a)]+=np.exp(-np.clip(f/k1,-40,60)); off=.010+s*q.uniform(.06,.55) if s>.05 else s*q.uniform(.1,1.2); C[tuple(a)]+=np.exp(-np.clip((f+off)/k2,-40,60))
    F=-k1*np.log(E+1e-20); C=-k2*np.log(C+1e-20); F=np.clip(F,-.2,.06); C=np.clip(C,-.2,.06)
    a,b,c=wn(q,G.n,.030/G.h),wn(q,G.n,.012/G.h),wn(q,G.n,.0055/G.h); F=F+(.0085*a+.0042*b+.0007*c)*(1-sstep(.012,.030,F))+.034*sstep(LEVEL+.03,LEVEL-.27,G.z); C=C+.034*sstep(LEVEL+.03,LEVEL-.27,G.z)+(.010*b+.006*wn(q,G.n,.018/G.h)+.003*c)*(1-sstep(.012,.030,C))
    wall=G.r-(RI(G.ax[2])[None,None,:].astype('float32')+EPS*.5); return np.maximum(F,wall),np.maximum(C,wall+.012)

# ---------------------------------------------------------------- cream sinking through the drink
CELL=.0043     # grid of the flow simulation
@kept()
def cream(seed=7,nx=256,ny=32,nz=208,steps=105,first=70):
    """A small flow simulation of the layer behind the front wall: heavy cream on top, darker drink below. x runs along the wall, y into the drink, z up.
    Returns what the eye sees of the cream from outside at two moments. Takes about two minutes, once."""
    r=np.random.default_rng(seed); n=(nx,ny,nz); H=nz*CELL; kx,ky,kz=2*np.pi*ft.fftfreq(nx,CELL)[:,None,None],2*np.pi*ft.fftfreq(2*ny,CELL)[None,:,None],2*np.pi*ft.rfftfreq(nz,CELL)[None,None,:]
    K2=kx**2+ky**2+kz**2; K2[0,0,0]=1; damp=np.exp(-K2*2e-5); X=[a.astype('float32') for a in np.meshgrid(*[np.arange(m) for m in n],indexing='ij',sparse=True)]; z=(np.arange(nz)+.5)*CELL
    def rough(s,sh=n): a=ndi.gaussian_filter(r.standard_normal(sh,dtype='float32'),s,mode='wrap'); return a/a.std()
    edge=rough((5.5,5.5),(nx,ny))*.014+rough((13,12),(nx,ny))*.016+rough((34,30),(nx,ny))*.022; c=(1/(1+np.exp(-(z-(H-.115+edge[...,None]))/.008))*(1+.25*rough(5))).astype('float32')
    U=[(rough((10,8,10))*.05*(z>H-.25)).astype('float32') for _ in range(3)]; still=np.clip(np.minimum(z,H-z)/(4*CELL),0,1).astype('float32'); out=[]
    def eye(c): a=1-np.exp(-(16*c+7)*CELL); T=np.cumprod(np.concatenate([np.ones_like(a[:,:1]),1-a[:,:-1]],1),1)*a; return ((T*c).sum(1)/T.sum(1)).T
    for i in range(steps):
        dt=min(2.5*CELL/max(max(np.abs(u).max() for u in U),1e-6),.03); co=[X[0]-U[0]*dt/CELL,np.clip(X[1]-U[1]*dt/CELL,0,ny-1),np.clip(X[2]-U[2]*dt/CELL,0,nz-1)]
        U=[ndi.map_coordinates(u,co,order=1,mode='grid-wrap') for u in U]; c=np.clip(ndi.map_coordinates(c,co,order=3,mode='grid-wrap'),0,1.6); U[2]=U[2]-dt*9*c
        hat=[ft.rfftn(np.concatenate([u*still,(-1 if k==1 else 1)*(u*still)[:,::-1]],1),workers=2) for k,u in enumerate(U)]; push=(kx*hat[0]+ky*hat[1]+kz*hat[2])/K2     # mirrored at the wall, so nothing flows through it
        U=[ft.irfftn((h-k*push)*damp,s=(nx,2*ny,nz),workers=2)[:,:ny].astype('float32') for h,k in zip(hat,(kx,ky,kz))]
        if i+1 in(first,steps): out.append(eye(c))
    return out

# ---------------------------------------------------------------- drops on the outside
PX=.0008; ARC=math.radians(104)     # pixel of the drop pictures, and how far around they reach from the middle of the front
@kept()
def drops(seed=3):
    """Height of the water on the front half of the glass, as pictures: big drops, small beads, and the fine mist between them."""
    r=random.Random(seed); q=np.random.default_rng(seed); px=PX; A=ARC; wide=2*A*.36; W,H=int(wide/px),int(HG/px); big=np.zeros((H,W),'float32'); small=np.zeros((H,W),'float32'); grid={}; cell=.035
    zone=lambda z: float((.035+.965*sstep(.15,.30,z))*(1-sstep(.98,1.20,z)))     # only where the drink keeps the glass cold: beads above the ice look like crumbs
    def free(x,z,s,k=1.02):
        a,b=int(x/cell),int(z/cell)
        return all((x-x2)**2+(z-z2)**2>((s+s2)*k)**2 for i in range(a-2,a+3) for j in range(b-2,b+3) for x2,z2,s2 in grid.get((i,j),()))
    def put(M_,x,z,s,tall=1.0,lean=0.0,flat=.60):
        """One drop: a cap, longer and fuller below when it hangs."""
        i0,i1=max(0,int((x-s)/px)-1),min(W,int((x+s)/px)+2); j0,j1=max(0,int((z-s*tall*1.3)/px)-1),min(H,int((z+s*tall*1.3)/px)+2)
        if i1-i0<2 or j1-j0<2: return
        X=(np.arange(i0,i1)*px-x)[None]/s; Z=(np.arange(j0,j1)*px-z)[:,None]/(s*tall); Z=Z*(1+.22*lean*np.sign(Z)*np.abs(Z)); rr=X*X*(1+.30*lean*Z)+Z*Z
        ca=math.cos(math.atan(2*flat/(1-flat*flat))) if flat<1 else 0; R2=1/(1-ca*ca); h=np.where(rr<1,np.sqrt(np.maximum(R2-rr,0))-math.sqrt(R2)*ca,0)*s*(1-.30*lean*Z); M_[j0:j1,i0:i1]=np.maximum(M_[j0:j1,i0:i1],h); grid.setdefault((int(x/cell),int(z/cell)),[]).append((x,z,s*max(1,tall*.9)))
    tracks=[]; mist=np.ones((H,W),'float32')
    for deg,top,bot,w in ((-37,1.02,.33,.0085),(9,.90,.47,.0070),(49,1.12,.60,.0080)):
        x0=(math.radians(deg)+A)*.36; zz=np.arange(bot,top,px); wob=np.cumsum(q.standard_normal(len(zz)))*px**.5; wob=ndi.gaussian_filter1d(wob,40)*.05; wob-=wob[0]; tracks.append((x0,wob,zz,w)); put(big,x0,bot,w*2.3,1.35,.8,.62)
        for z,x in zip(zz,x0+wob): j=int(z/px); i=np.arange(max(0,int((x-w*1.6)/px)),min(W,int((x+w*1.6)/px))); mist[j,i]=np.minimum(mist[j,i],sstep(w*.75,w*1.3,np.abs(i*px-x)))
    on_track=lambda x,z,s: any(bot<z<zz[-1]+.02 and abs(x-(x0+wob[min(len(wob)-1,int((z-bot)/px))]))<w+s for x0,wob,zz,w in tracks for bot in (zz[0],))
    n=0
    for s0,s1,count in ((.012,.019,46),(.0075,.0115,420),(.0045,.0072,2600),(.0022,.0042,12000)):
        for _ in range(count):
            for _ in range(6):
                x=r.uniform(0,wide); z=r.uniform(.03,1.36); s=r.uniform(s0,s1)
                if r.random()<zone(z) and not on_track(x,z,s) and free(x,z,s): put(big if s0>.007 else small,x,z,s,r.uniform(1.0,1.14 if s<.012 else 1.3),.5 if s>.012 else 0,r.uniform(.42,.60)); n+=1; break
    small[:,:3]=small[:,-3:]=0; say('beads',n); return big,small,mist     # an empty edge: the picture is stretched around the back

# ---------------------------------------------------------------- the parts
def picture(name,*ch):
    im=bpy.data.images.new(name,ch[0].shape[1],ch[0].shape[0],alpha=False,float_buffer=True,is_data=True); p=np.ones(ch[0].shape+(4,),'float32')
    for i,a in enumerate(ch): p[...,i]=a
    im.pixels.foreach_set(p.ravel()); im.update(); return im
def through(nt):
    """1 where the eye finds drink or ice behind the glass. The extra pass 'fluid' would otherwise stop at the glass."""
    g=nt.nodes.new('ShaderNodeNewGeometry'); look=vec(nt,'SCALE',g.outputs['Incoming'],-1.0); p,d=g.outputs['Position'],vec(nt,'REFRACT',look,g.outputs['Normal'],1/1.5); seen=[]
    for inner in (False,True):     # first what lies at the wall, then what lies behind the inner wall
        r=nt.nodes.new('ShaderNodeRaycast'); nt.links.new(vec(nt,'ADD',p,vec(nt,'SCALE',d,.0015)),r.inputs['Position']); nt.links.new(d,r.inputs['Direction']); r.inputs['Length'].default_value=2.0
        t=nt.nodes.new('ShaderNodeVectorTransform'); t.vector_type='POINT'; t.convert_from='WORLD'; t.convert_to='OBJECT'; nt.links.new(r.outputs['Hit Position'],t.inputs[0]); x,y,z=sep(nt,t.outputs[0])
        ok=M(nt,'LESS_THAN',M(nt,'SQRT',M(nt,'ADD',M(nt,'MULTIPLY',x,x),M(nt,'MULTIPLY',y,y))),float(RI(LEVEL))-.014) if inner else M(nt,'LESS_THAN',z,LEVEL+.060)
        seen.append(M(nt,'MULTIPLY',M(nt,'MULTIPLY',r.outputs['Is Hit'],ok),M(nt,'GREATER_THAN',z,FLOORZ-.01))); p,d=r.outputs['Hit Position'],look
    return M(nt,'MAXIMUM',*seen)
def vec(nt,op,a,b=None,c=None):
    n=nt.nodes.new('ShaderNodeVectorMath'); n.operation=op; nt.links.new(a,n.inputs[0])
    if op=='SCALE': n.inputs['Scale'].default_value=b
    elif b is not None: nt.links.new(b,n.inputs[1])
    if c is not None: n.inputs['Scale'].default_value=c
    return n.outputs[0]
def glass(F,G):
    # second channel of the picture: a drop is darker towards the light and bright on the far side, as if it bent the light
    big,small,mist=drops(); m,nt,N,L=mat('tumbler'); fog=attr(nt,'fog'); im=N('ShaderNodeTexImage'); hz,hx=np.gradient(big+small,PX); lens=np.clip(1+.34*(.75*hz-.65*hx),.45,1.6); lens[:,:3]=lens[:,-3:]=1; im.image=picture('beads',small*100,lens); im.interpolation='Cubic'; im.extension='EXTEND'; uv=N('ShaderNodeUVMap'); uv.uv_map='uv'; L(uv.outputs[0],im.inputs[0])
    b=N('ShaderNodeBump'); b.inputs['Strength'].default_value=1; b.inputs['Distance'].default_value=.01; ch=N('ShaderNodeSeparateColor'); L(im.outputs[0],ch.inputs[0]); L(ch.outputs[0],b.inputs['Height']); g=node(nt,'ShaderNodeBsdfGlass',IOR=1.5,Roughness=0.0,Normal=b.outputs[0],Color=ch.outputs[1])
    g=mix(nt,M(nt,'MULTIPLY',M(nt,'MULTIPLY',fog,MIST),path(nt,'Is Camera Ray')),g,node(nt,'ShaderNodeBsdfDiffuse',Color=(.80,.86,.92))); finish(m,nt,g); aov(m,body=1.0); o=N('ShaderNodeOutputAOV'); o.aov_name='fluid'; L(through(nt),o.inputs['Value'])
    # outside: fine in front, coarse behind
    A=ARC; hf=.0024; nf=int(2*A*.36/hf); nb=int((2*math.pi-2*A)*.36/.010); th=np.concatenate([np.linspace(-A,A,nf,endpoint=False),np.linspace(A,2*math.pi-A,nb,endpoint=False)]); front=np.arange(len(th))<=nf
    zz=np.concatenate([np.arange(.034,HG-.016,hf),[HG-.016]]); T,Z=np.meshgrid(th,zz); u=(T+A)*.36/PX; v=Z/PX; inside=np.broadcast_to(front[None],T.shape)
    gz,gx=np.gradient(big,PX); pick=lambda a: np.where(inside,ndi.map_coordinates(a,[v,u],order=1,mode='nearest'),0); hh,dz,dx=pick(big),pick(gz),pick(gx); R=RO(Z)+hh; slope=float(RO(1.0)-RO(0.0))
    co=np.stack([R*np.sin(T),-R*np.cos(T),Z],-1).reshape(-1,3); no=np.stack([np.sin(T)-dx*np.cos(T),-np.cos(T)-dx*np.sin(T),-(dz+slope)],-1); no/=np.linalg.norm(no,axis=-1)[...,None]
    q=np.random.default_rng(8); lump=wn(q,T.shape,(.10/hf,.07/hf)); fogv=sstep(.12,.30,Z)*(1-sstep(.98,1.20,Z))*np.clip(.62+.30*lump,.12,1)*np.where(inside,ndi.map_coordinates(mist,[v,u],order=1,mode='nearest'),1)
    parts=[mesh('outside',co,quads(len(th),len(zz)),m,no.reshape(-1,3),np.stack([(T+A)/(2*A),Z/HG],-1).reshape(-1,2),fog=fogv)]
    # rim and inside, down to the drink
    m,nt,N,L=mat('tumbler2'); g=node(nt,'ShaderNodeBsdfGlass',IOR=MR(nt,attr(nt,'touch'),0,1,1.5,1.0),Roughness=0.0); g=mix(nt,attr(nt,'film'),g,node(nt,'ShaderNodeBsdfDiffuse',Color=(.62,.40,.23))); finish(m,nt,g); aov(m,body=1.0)
    rim=[(float(RO(HG-.016)),HG-.016)]+[(float(RO(HG))-.0145+.0145*math.cos(t),HG-.0145+.0145*math.sin(t)) for t in np.linspace(0,math.pi,14)]
    zi=np.concatenate([[HG-.03],np.arange(HG-.05,LEVEL+.16,-.012),np.arange(LEVEL+.155,LEVEL-.02,-.005)]); pr=np.array(rim+[(float(RI(z)),z) for z in zi]); nt_=460; t=np.linspace(-math.pi,math.pi,nt_,endpoint=False)
    co=np.stack([pr[:,:1]*np.sin(t),-pr[:,:1]*np.cos(t),np.repeat(pr[:,1:],nt_,1)],-1).reshape(-1,3); low=np.repeat(np.arange(len(pr))>=len(rim),nt_); touch=np.where(low,1-sstep(-.001,.004,at(F,G.lo,G.h,co)),0)
    a=wn(q,(len(pr),nt_),(5,3),('nearest','wrap')); b=wn(q,(len(pr),nt_),(22,2.2),('nearest','wrap')); h=(np.repeat(pr[:,1:],nt_,1)-LEVEL-.02)/.13; film=np.where(low.reshape(a.shape),np.clip(.55*np.exp(-np.maximum(h,0)*3.2)*sstep(-.2,1.6,.7*a+.7*b+.5-1.3*h),0,.5),0)     # what the drink left on the wall
    parts.append(mesh('inside',co,quads(nt_,len(pr)),m,touch=touch,film=film.ravel()*(1-touch)))
    foot=rounded([(0,.012),(.262,.012),(.294,.0),(float(RO(0)),.0),(float(RO(.036)),.036)],.022,8); foot[-1]=(float(RO(.034)),.034); m,nt,N,L=mat('tumbler3'); low=attr(nt,'low'); finish(m,nt,node(nt,'ShaderNodeBsdfGlass',IOR=1.5,Roughness=M(nt,'MULTIPLY',low,.20))); aov(m,body=1.0); o=turned('foot',foot,m); parts.append(o)     # a satin underside: lamps mirrored in the bar show as soft streaks
    z=np.array([v.co.z for v in o.data.vertices]); o.data.attributes.new('low','FLOAT','POINT').data.foreach_set('value',1-sstep(.012,.022,z).astype('float32')); return parts
def ice(G,F,C):
    q=np.random.default_rng(2); lump=wn(q,G.n,.05/G.h); cloud=wn(q,G.n,.014/G.h); high=lambda v: v[:,2]+.030*at(lump,G.lo,G.h,v)
    v,f,n=skin(F,G.lo,G.h); r=np.hypot(v[:,0],v[:,1]); stain=1-sstep(LEVEL+.01,LEVEL+.27,high(v)); touch=np.maximum(sstep(-.004,0,r-RI(v[:,2])),1-sstep(LEVEL-.012,LEVEL+.004,v[:,2]))
    m,nt,N,L=mat('ice'); st=attr(nt,'stain'); tint=ramp(nt,st,[(0,(.985,.985,.985)),(.40,(.97,.91,.80)),(.75,(.94,.76,.49)),(1,(.86,.62,.36))]); g=node(nt,'ShaderNodeBsdfGlass',IOR=MR(nt,attr(nt,'touch'),0,1,1.31,1.01),Roughness=0.0,Color=tint)
    pale=node(nt,'ShaderNodeRGB'); pale.node.outputs[0].default_value=(.60,.41,.245,1); g=mix(nt,M(nt,'MULTIPLY',attr(nt,'under'),.70),g,mix(nt,.35,node(nt,'ShaderNodeBsdfDiffuse',Color=pale),node(nt,'ShaderNodeBsdfTranslucent',Color=pale)))     # under the surface it has a milky skin, else a gap in the drink looks black
    finish(m,nt,g,node(nt,'ShaderNodeVolumeScatter',Color=(.97,.96,.94),Density=MILK,Anisotropy=.35)); aov(m,body=1.0,fluid=1.0); out=[mesh('ice',v,f,m,n,stain=stain,touch=touch,under=1-sstep(LEVEL+.012,LEVEL+.075,high(v)))]
    v,f,n=skin(C,G.lo,G.h); stain=1-sstep(LEVEL+.01,LEVEL+.25,high(v)); m,nt,N,L=mat('icecore'); st=attr(nt,'stain'); col=ramp(nt,st,[(0,(.93,.94,.95)),(.35,(.93,.86,.74)),(.7,(.84,.62,.36)),(1,(.62,.38,.19))])
    s=mix(nt,.55,node(nt,'ShaderNodeBsdfDiffuse',Color=col),node(nt,'ShaderNodeBsdfTranslucent',Color=col)); fr=N('ShaderNodeLayerWeight'); fr.inputs[0].default_value=.35
    s=mix(nt,M(nt,'MULTIPLY',MR(nt,fr.outputs['Facing'],.25,1.0,.72,.0,True),attr(nt,'cloud')),node(nt,'ShaderNodeBsdfTransparent',Color=(1,1,1)),s); finish(m,nt,s); aov(m,body=1.0,fluid=1.0)
    out.append(mesh('icecore',v,f,m,n,stain=stain,cloud=.35+.65*sstep(-.9,.7,at(cloud,G.lo,G.h,v)))); say('ice',[len(o.data.polygons) for o in out]); return out
def drink(G,F):
    B=Box((-.36,-.36,FLOORZ-.02),(.36,.36,LEVEL+.08),.005); r=B.r; ri=RI(B.ax[2])[None,None,:].astype('float32'); q=np.random.default_rng(12); P=np.stack(np.broadcast_arrays(B.x,B.y,B.z),-1).reshape(-1,3)
    lev=at(F,G.lo,G.h,np.stack(np.broadcast_arrays(B.x[...,0],B.y[...,0],np.float32(LEVEL+.008)),-1).reshape(-1,3)).reshape(B.n[0],B.n[1]); S=LEVEL+.003*wn(q,(B.n[0],B.n[1]),9)+.026*np.exp(-np.maximum(RI(LEVEL)-r[...,0],0)/.013)+.030*np.exp(-np.maximum(lev,0)/.015)     # it climbs the wall and the ice
    Fi=np.where(P[:,2]<G.lo[2],.06,at(F,G.lo,G.h,P)).reshape(B.n); side=r-(ri+EPS); bowl=np.minimum(np.maximum(0,side+.080),.0799); bot=FLOORZ-EPS+.080-np.sqrt(.080**2-bowl**2)-B.z
    R1=np.maximum(np.hypot(P[:,0],P[:,1]),1e-4); k=(RI(P[:,2])-.001)/R1; Fw=np.where(P[:,2]<G.lo[2],.06,at(F,G.lo,G.h,np.stack([P[:,0]*k,P[:,1]*k,P[:,2]],1))).reshape(B.n)
    carve=-(np.minimum(np.maximum(np.maximum(Fi,Fw),ri-.032-r),np.maximum(np.maximum(Fi,lev[...,None]),np.maximum(LEVEL-.012-B.z,r-ri+.022)))+EPS); V=np.maximum(np.maximum(side,B.z-S[...,None]),np.maximum(bot,carve)).astype('float32')     # ice that touches the wall or comes out on top takes the place of the drink, never hidden ice: a hollow under a thin skin renders black
    v,f,n=skin(np.pad(V,1,constant_values=.05),B.lo-B.h,B.h); rr=np.hypot(v[:,0],v[:,1]); th=np.arctan2(v[:,0],-v[:,1]); c1,c2=cream(1); nz,nx=c1.shape; zc=nz-(LEVEL+.03-v[:,2])/CELL
    look=lambda c,turn,s,flip=1: ndi.map_coordinates(ndi.gaussian_filter(c,s,mode='nearest'),[np.clip(zc,0,nz-1),np.clip(flip*(th+turn)*.335/CELL+nx/2,0,nx-1)],order=1)
    cr=.60*look(c1,.05,1.2)+.25*look(c2,-.25,6,-1)+.15*look(c2,.2,16); up=np.maximum(sstep(LEVEL-.004,LEVEL+.004,v[:,2]),((rr<RI(v[:,2])-.012)&(v[:,2]>.3)).astype(float)); film=np.exp(-np.maximum(at(F,G.lo,G.h,v),0)/.016)*(v[:,2]>G.lo[2]+.02)
    foam=np.exp(-np.maximum(RI(v[:,2])-rr,0)/.010)*sstep(LEVEL-.040,LEVEL+.006,v[:,2]+.011*at(wn(q,G.n,.022/G.h),G.lo,G.h,v)); m,nt,N,L=mat('drink')
    h=M(nt,'ADD',M(nt,'MULTIPLY',attr(nt,'cream'),.66),MR(nt,attr(nt,'high'),0,1,.04,.24)); h=M(nt,'ADD',h,M(nt,'MULTIPLY',attr(nt,'film'),.16))
    col=ramp(nt,h,[(0,(.120,.069,.044)),(.25,(.185,.108,.066)),(.5,(.285,.174,.104)),(.75,(.415,.268,.162)),(1,(.55,.375,.240))]); thin=M(nt,'MAXIMUM',attr(nt,'foam'),attr(nt,'open')); edge=nt.nodes.new('ShaderNodeMix'); edge.data_type='RGBA'; nt.links.new(M(nt,'MULTIPLY',thin,.9),edge.inputs[0]); nt.links.new(col,edge.inputs[6]); edge.inputs[7].default_value=(.33,.190,.100,1); col=edge.outputs[2]     # where the drink is only a film on the wall, light from behind would run straight through and burn it out to a white line
    s=pbr(nt,Base_Color=col,Roughness=.10,Subsurface_Weight=M(nt,'LESS_THAN',path(nt,'Diffuse Depth'),.5),Subsurface_Scale=MR(nt,thin,0,1,.16,.023),IOR=1.35,Specular_IOR_Level=M(nt,'MULTIPLY',attr(nt,'open'),.5)); s.inputs['Subsurface Radius'].default_value=(1,.70,.50)
    finish(m,nt,s.outputs[0]); aov(m,body=1.0,fluid=1.0); say('drink',len(f)); out=[mesh('drink',v,f,m,n,cream=cr,high=np.clip((v[:,2]-FLOORZ)/(LEVEL-FLOORZ),0,1),film=film,foam=foam,open=up)]
    # fine foam: along the wall, and where ice comes out of the drink
    N1,N2=2600,2200; t=q.uniform(-1.8,1.8,N1); lump=np.interp(t,np.linspace(-2,2,400),wn(q,400,9)); t=t[q.random(N1)<sstep(-.9,1.5,lump)]; s1=.0021*4.4**(q.random(len(t))**2.4); z=LEVEL+.020+np.abs(q.normal(0,.0085,len(t))); a=RI(z)-s1*(.75+1.6*q.random(len(t))); c1=np.stack([a*np.sin(t),-a*np.cos(t),z],1)
    top=np.flatnonzero((v[:,2]>LEVEL+.002)&(n[:,2]>.45)&(v[:,1]<.12)&(np.maximum(at(F,G.lo,G.h,v),0)<.020)); k=q.choice(top,min(N2,len(top)),replace=False); s2=.0021*4.0**(q.random(len(k))**2.4); c2=v[k]+n[k]*s2[:,None]*.5; s=np.concatenate([s1,s2]); c=np.concatenate([c1,c2])
    b=bmesh.new(); bmesh.ops.create_icosphere(b,subdivisions=2,radius=1); v0=np.array([x.co[:] for x in b.verts]); f0=np.array([[x.index for x in g.verts] for g in b.faces]); b.free(); co=(v0[None]*s[:,None,None]+c[:,None]).reshape(-1,3); fa=(f0[None]+len(v0)*np.arange(len(s))[:,None,None]).reshape(-1,3)
    m,nt,N,L=mat('foam'); fr=N('ShaderNodeLayerWeight'); fr.inputs[0].default_value=.5; e=M(nt,'POWER',fr.outputs['Facing'],2.0); g=mix(nt,M(nt,'ADD',M(nt,'MULTIPLY',e,.45),.12),node(nt,'ShaderNodeBsdfTransparent',Color=(1,1,1)),node(nt,'ShaderNodeBsdfDiffuse',Color=(.80,.62,.43)))
    fr=N('ShaderNodeFresnel'); fr.inputs[0].default_value=1.33; g=mix(nt,fr.outputs[0],g,node(nt,'ShaderNodeBsdfGlossy',Color=(1,1,1),Roughness=0.0)); finish(m,nt,g); aov(m,body=1.0,fluid=1.0); out.append(mesh('foam',co,fa,m,np.tile(v0,(len(s),1)))); return out
def puddle():
    """The wet foot: a thin ring of water that climbs the glass a little."""
    q=np.random.default_rng(6); nt_=300; t=np.linspace(-math.pi,math.pi,nt_,endpoint=False); wide=np.clip(.020+.009*wn(q,nt_,14,'wrap')+.004*wn(q,nt_,5,'wrap'),.007,.06); k=np.linspace(0,1,14)[:,None]; r=float(RO(0))-.003+k*(wide+.003); z=.0125*(1-k)**3+.0042*np.sqrt(np.maximum(1-k**2.4,0))+.0003
    m,nt,N,L=mat('water'); finish(m,nt,node(nt,'ShaderNodeBsdfGlass',IOR=1.33,Roughness=0.0)); aov(m,body=1.0); return [mesh('puddle',np.stack([r*np.sin(t),-r*np.cos(t),np.broadcast_to(z,r.shape)],-1).reshape(-1,3),quads(nt_,14)[:,::-1],m)]
def make():
    G=ice_box(); F,C=ice_fields(SEED); say('ice fields'); L=glass(F,G)+ice(G,F,C)+drink(G,F)+puddle()
    for o in L: o.visible_shadow=o.visible_diffuse=o.name=='drink'      # lamp light and scattered light pass glass and ice freely: cheap, and close to what clear things do
    bpy.context.scene.cycles.volume_bounces=1; return L
def soft_area(name,loc,target,w,h,energy,color,drinks,group,edge=.35):
    """A softbox: bright in the middle, fading to its edges, so its reflection never looks like a tile."""
    o=area(name,loc,target,w,energy,color,h,only=drinks,group=group); li=o.data; li.use_nodes=True; nt=li.node_tree; em=nt.nodes['Emission']; g=nt.nodes.new('ShaderNodeNewGeometry'); s=sep(nt,g.outputs['Parametric'])
    f=lambda x: MR(nt,M(nt,'ABSOLUTE',M(nt,'SUBTRACT',x,.5)),.5-edge*.5,.5,1,0,True); nt.links.new(M(nt,'MULTIPLY',f(s[0]),f(s[1])),em.inputs['Strength']); return o
def lights(drinks):
    COLD,SOFT,WARM=(.72,.87,1),(1,.95,.88),(1,.80,.55); A=lambda n,loc,to,w,h,e,c,g,edge=.35: soft_area(n,loc,to,w,h,e,c,drinks,g,edge)
    seen=[A('stripL',(-1.02,.86,.95),(0,0,.80),.20,1.85,4.2,COLD,'rim'),            # long clean edge on the left
          A('stripR',(1.06,.78,.95),(0,0,.80),.13,1.85,3.4,(.86,.93,1),'rim'),      # and on the right
          A('long',(-1.02,-.60,.93),(0,0,.80),.30,1.80,2.5,(.95,.97,1),'rim',1.0),  # a faint wide one on the front, so the wall is felt
          A('top',(-.5,1.5,2.6),(0,0,1.2),1.3,.9,5,SOFT,'key'), A('topR',(1.2,.9,2.7),(0,0,1.2),.9,.7,10,SOFT,'key'),     # from above and behind: glints in the ice
          A('face',(-1.9,-1.7,3.1),(0,0,.85),1.9,1.9,70,SOFT,'fill')]               # large and high: a glint on every drop, none on the smooth wall
    felt=[A('card',(0,1.15,.60),(0,0,.58),.60,.90,11,WARM,'key'),                   # behind the drink: it glows
          A('kickL',(-1.3,.55,.70),(0,0,.55),.6,1.1,4.5,WARM,'key'), A('kickR',(1.3,.55,.70),(0,0,.55),.6,1.1,7,WARM,'key'),
          A('under',(0,.05,.03),(0,0,1),.42,.42,.35,WARM,'key')]                    # what the thick foot of a glass collects
    for o in felt: o.visible_glossy=o.visible_transmission=False                    # these give light but are never seen in the glass
    wall=bpy.data.objects.get('coolwall')     # a lamp of the room: seen through clear glass it is a white sheet. Its light stays
    if wall: wall.visible_transmission=False
    return seen+felt
