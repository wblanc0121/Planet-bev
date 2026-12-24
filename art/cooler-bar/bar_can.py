# The second drink: the slim Winter Wonderland can, straight from the cooler. Origin at the middle of the foot, the front faces the visitor at turn = 0.
# The print is can-label.png from the folder of this file (label.py draws it). Angles: a = 0 is the front, positive = to the right.
from barlib import *
import os
HERE=os.path.dirname(os.path.abspath(__file__)); PI=math.pi
ZTOP=1.561                                   # height that the label picture covers
R0=.29
SEED=7
# outline of the can, from the middle of the dome under it, over foot, body, neck and seam to the middle of the lid
FOOT=[(0,.105),(.10,.098),(.168,.074),(.205,.040),(.2205,.013),(.2285,.0025),(.2355,0),(.2425,.0025),(.2478,.0095),(.2555,.022),(.2680,.0375),(.2790,.0545),(.2862,.074),(.2893,.093),(.2900,.112)]
NECK=[(.2900,1.436),(.2895,1.4465),(.2874,1.4575),(.2830,1.469),(.2766,1.480),(.2700,1.4895),(.2643,1.498),(.2604,1.5065),(.2588,1.514)]
SEAM=[(.2590,1.519),(.2622,1.5218),(.2680,1.5228),(.2703,1.5262),(.2707,1.533),(.2707,1.548),(.2699,1.5545),(.2672,1.5588),(.2632,1.5600),(.2592,1.5588),(.2568,1.555),(.2556,1.547),(.2532,1.528),(.2462,1.506),(.2410,1.4968),(.2352,1.4936),(.2300,1.4962),(.2280,1.505),(.2256,1.5140),(.2200,1.5168)]
def dense(P,step):
    """Smooth curve through the points, evenly fine."""
    p=np.array(P,float); d=np.r_[0,np.cumsum(np.sqrt((np.diff(p,axis=0)**2).sum(1))**.5)]; out=[]
    from scipy.interpolate import PchipInterpolator as I
    fr,fz=I(d,p[:,0]),I(d,p[:,1]); t=np.linspace(0,d[-1],2000); q=np.c_[fr(t),fz(t)]; s=np.r_[0,np.cumsum(np.hypot(*np.diff(q,axis=0).T))]; n=max(4,int(s[-1]/step)); u=np.linspace(0,s[-1],n+1); return np.c_[np.interp(u,s,q[:,0]),np.interp(u,s,q[:,1])]
def outline(): return np.vstack([dense(FOOT,.006),[(R0,z) for z in np.linspace(.13,1.42,12)],dense(NECK,.004),dense(SEAM,.0022),[(.12,1.5168),(0,1.5168)]])
class Skin:
    """The outer wall from the foot ring to the neck as one length s, so that drops can sit anywhere on it."""
    def __init__(k):
        q=np.vstack([dense(FOOT,.003)[-60:],[(R0,.13),(R0,1.42)],dense(NECK,.003)]); q=q[q[:,1].argmin():]; k.p=q; k.s=np.r_[0,np.cumsum(np.hypot(*np.diff(q,axis=0).T))]; g=np.gradient(q,k.s,axis=0); l=np.hypot(g[:,0],g[:,1]); k.n=np.c_[g[:,1]/l,-g[:,0]/l]
    def s_of(k,z): return np.interp(z,k.p[:,1],k.s)
    def at(k,a,s,h):
        """angle, length, height above the skin -> place"""
        r,z,nr,nz=(np.interp(s,k.s,v) for v in (k.p[:,0],k.p[:,1],k.n[:,0],k.n[:,1])); R=r+nr*h; return np.stack([R*np.sin(a),-R*np.cos(a),z+nz*h],-1),r
def solid(name,V,F,m,extra=None):
    """Mesh from arrays. F = list of index arrays with 3 or 4 columns."""
    me=bpy.data.meshes.new(name); me.vertices.add(len(V)); me.vertices.foreach_set('co',np.asarray(V,'float32').ravel()); idx=np.concatenate([f.ravel() for f in F]).astype('int32'); cnt=np.concatenate([np.full(len(f),f.shape[1],'int32') for f in F]); me.loops.add(len(idx)); me.loops.foreach_set('vertex_index',idx); me.polygons.add(len(cnt)); me.polygons.foreach_set('loop_start',np.r_[0,np.cumsum(cnt)[:-1]].astype('int32')); me.update(calc_edges=True); me.polygons.foreach_set('use_smooth',np.ones(len(cnt),bool))
    for n,v in (extra or {}).items(): a=me.attributes.new(n,'FLOAT_VECTOR','POINT'); a.data.foreach_set('vector',np.asarray(v,'float32').ravel())
    me.validate(); me.update(); return obj(name,me,m)
def cloud(n,seed,f):
    """Soft noise on the unrolled can, no seam at the back. n = (rows, columns), f = size of the clouds in rows."""
    from scipy.ndimage import gaussian_filter as G
    r=np.random.default_rng(seed); a=0
    for i,s in enumerate((f,f/2.2,f/5)): b=G(r.standard_normal(n),(s,s),mode=('reflect','wrap')); a=a+b/b.std()*(.6**i)
    return a/a.std()
# ---- where the drops sit
def drops(seed=SEED):
    """Condensation as it grows: a few big drops first, small ones fill what is left. Some drops ran down, their tracks stay clear. Returns drops (a, s, radius, stretch, sag, kind) and tracks."""
    r=random.Random(seed); K=Skin(); S0,S1=K.s_of(.012),K.s_of(1.512); zs=lambda z:float(K.s_of(z)); D=[]; grid={}; CELL=.056; NA=int(2*PI*R0/CELL)
    def near(a,s):
        i,j=int((a%(2*PI))/(2*PI)*NA),int(s/CELL)
        for di in (-1,0,1):
            for dj in (-1,0,1): yield from grid.get(((i+di)%NA,j+dj),())
    def gap(a,s,q,k):
        for a2,s2,q2,t2 in near(a,s):
            da=(a-a2+PI)%(2*PI)-PI; dx,dy=da*R0,(s-s2)/(1+.5*(t2-1)); m=(q+q2)*k
            if dx*dx+dy*dy<m*m: return False
        return True
    def put(a,s,q,t,g,kind): D.append((a,s,q,t,g,kind)); grid.setdefault((int((a%(2*PI))/(2*PI)*NA),int(s/CELL)),[]).append((a,s,q,t))
    # tracks: angle in degrees, where it began, where the drop hangs now, half width
    T=[]
    for deg,z1,z0,w in ((-57,1.40,.60,.0125),(-41,1.12,.905,.0095),(-24,.60,.215,.0115),(9,.42,.150,.0095),(27,1.43,1.06,.0110),(46,.93,.335,.0130),(66,1.38,.83,.0110),(-78,.95,.30,.0110),(84,.80,.22,.0105),(100,1.35,.55,.0125),(122,1.10,.62,.0100),(150,1.40,.35,.0120),(178,1.2,.7,.0110),(205,1.38,.42,.0120),(232,1.0,.5,.0100),(255,1.36,.76,.0115)):
        n=max(8,int((z1-z0)/.012)); x=0; v=0; P=[]
        for i in range(n+1): v=v*.86+r.gauss(0,.0011); x+=v; P.append((math.radians(deg)+x/R0,zs(z1+(z0-z1)*i/n)))
        T.append((np.array(P),w)); a,s=P[-1]; put(a,s,w*1.45,1.42,.34,2)
        for j in range(int(n*.35)):                      # small beads that stay behind in the track
            a,s=P[r.randrange(2,n-2)]; q=w*r.uniform(.12,.30); a+=r.uniform(-.55,.55)*w/R0
            if gap(a,s,q,1.2): put(a,s,q,1.0,0,1)
    TA=[(P[:,1].min(),P[:,1].max(),P,w) for P,w in T]
    def intrack(a,s,q):
        for lo,hi,P,w in TA:
            if lo-.02<s<hi:
                c=np.interp(-s,-P[:,1],P[:,0]); d=abs((a-c+PI)%(2*PI)-PI)*R0
                if d<w*.92+q: return True
        return False
    def thick(z): return max(0,1-(z-.02)/.42)**1.4+max(0,1-(1.50-z)/.30)**1.3      # more water near the foot and the shoulders
    for lo,hi,n,k,tries in ((.0170,.0250,54,1.38,40),(.0110,.0170,230,1.24,40),(.0066,.0110,1150,1.16,30),(.0040,.0066,3600,1.13,16),(.0024,.0040,8600,1.12,9),(.0016,.0024,8000,1.10,6)):
        c=0
        for _ in range(n*tries):
            if c>=n: break
            a=r.uniform(-PI,PI); s=r.uniform(S0,S1); z=float(np.interp(s,K.s,K.p[:,1])); w=.42+.58*min(1,thick(z)*1.1)
            if lo>.006 and abs(a)<1.0 and .84<z<1.18: w*=.55                       # the name stays easy to read
            if r.random()>w: continue
            q=lo+(hi-lo)*r.random()**1.7
            if z<.10 or z>1.43: q*=.72
            if intrack(a,s,q) or not gap(a,s,q,k): continue
            put(a,s,q,1+(.30*r.random() if q>.011 else .10*r.random()),(.10+.24*r.random()) if q>.011 else .05*r.random(),0 if q<.011 else 1); c+=1
    def word(a,s,q):                                                                # big drops would bend the letters
        z=float(np.interp(s,K.s,K.p[:,1])); return q>.0046 and any(z0-q<z<z1+q and a0-q/R0<a<a1+q/R0 for a0,a1,z0,z1 in ((-.58,.76,1.250,1.352),(-.33,.50,.340,.436)))
    return K,[d for d in D if d[5]==2 or not word(*d[:3])],T
def tails(K,T,m,seed=9):
    """A running drop pulls a thin tail of water behind it, narrower towards the top."""
    r=np.random.default_rng(seed); V=[];F=[];Q=[];TR=[]; base=0; nc=11; c=np.linspace(-1,1,nc)[None]
    for P,w in T:
        s1=P[-1,1]+w*1.45*.95; top=(P[0,1]-s1)*r.uniform(.50,.72); n=max(24,int(top/.006)); t=np.linspace(0,1,n)[:,None]; s=s1+(1-t)*top; a=np.interp(-s[:,0],-P[:,1],P[:,0])[:,None]
        wd=w*(.14+.92*t**1.5)*(1+.10*np.sin(t*r.uniform(9,16)+r.uniform(0,6))*(1-t)); h=.23*wd*(1-c**2); h[:,[0,-1]]=-.0003; rr=np.interp(s[:,0],K.s,K.p[:,0])[:,None]
        p,_=K.at(a+c*wd/rr,s+0*c,h); V.append(p.reshape(-1,3)); Q.append(np.stack([0*t+c,0*h,0*h+.0065],-1).reshape(-1,3)); A_=np.broadcast_to(a,h.shape); TR.append(np.stack([np.cos(A_),np.sin(A_),0*A_+1],-1).reshape(-1,3))
        i,j=np.meshgrid(np.arange(n-1),np.arange(nc-1),indexing='ij'); i,j=i.ravel(),j.ravel(); F.append(np.stack([i*nc+j,(i+1)*nc+j,(i+1)*nc+j+1,i*nc+j+1],1)+base); base+=n*nc
    return solid('tracks',np.concatenate(V),[np.concatenate(F)],m,dict(q=np.concatenate(Q),tr=np.concatenate(TR)))
def water_mesh(K,D,m,seed=3):
    """All drops as one mesh of small lenses. Each point knows its place inside its drop (q) and where right is (tr)."""
    r=np.random.default_rng(seed); V=[];F3=[];F4=[];Q=[];TR=[]; base=0
    for lo,hi,ring,seg in ((0,.0026,2,8),(.0026,.0050,3,12),(.0050,.0100,5,20),(.0100,1,9,36)):
        d=np.array([x for x in D if lo<=x[2]<hi],float)
        if not len(d): continue
        n=len(d); a,s,q,t,g=(d[:,i][:,None,None] for i in range(5)); rho=(np.linspace(0,1,ring+1)[1:]**.86)[None,:,None]; ph=(np.arange(seg)/seg*2*PI)[None,None,:]
        w=1; k=np.clip((q-.004)/.012,0,1)                    # bigger drops lose the perfect circle
        for f,amp in ((2,.050),(3,.036),(5,.018)): w=w+k*amp*r.standard_normal((n,1,1))*np.cos(f*ph+r.uniform(0,2*PI,(n,1,1)))
        flat=np.clip(r.normal(.60,.06,(n,1,1))-.10*k,.38,.75); x=rho*np.cos(ph)*w; y=rho*np.sin(ph)*w; Rs=(1+flat**2)/(2*flat); h=(np.sqrt(np.maximum(Rs*Rs-rho*rho,0))-(Rs-flat)); h=np.broadcast_to(h,x.shape).copy()
        y=y*t-g*(1-rho**2)*1.0; h=h*(1-.42*g*np.sin(ph)*rho*2)       # the belly hangs low
        h[:,-1,:]=-.10
        X=np.concatenate([np.zeros((n,1)),x.reshape(n,-1)],1); Y=np.concatenate([-g[:,0,:],y.reshape(n,-1)],1); H=np.concatenate([flat[:,0,:],h.reshape(n,-1)],1); q1=q[:,0,:]; rr=np.interp(s[:,0,0],K.s,K.p[:,0])[:,None]
        P,_=K.at(a[:,0,:]+X*q1/rr,s[:,0,:]+Y*q1,H*q1); nv=1+ring*seg; V.append(P.reshape(-1,3)); Q.append(np.stack([X,Y/np.maximum(t[:,0,:],1),np.broadcast_to(q1,X.shape)],-1).reshape(-1,3)); A_=np.broadcast_to(a[:,0,:],X.shape); TR.append(np.stack([np.cos(A_),np.sin(A_),0*A_+t[:,0,:]],-1).reshape(-1,3))
        i=np.arange(seg); j=(i+1)%seg; f3=np.stack([0*i,1+i,1+j],1); f4=np.concatenate([np.stack([1+c*seg+i,1+(c+1)*seg+i,1+(c+1)*seg+j,1+c*seg+j],1) for c in range(ring-1)]); o=(base+np.arange(n)*nv)[:,None,None]; F3.append((f3[None]+o).reshape(-1,3)); F4.append((f4[None]+o).reshape(-1,4)); base+=n*nv
    return solid('drops',np.concatenate(V),[np.concatenate(F3),np.concatenate(F4)],m,dict(q=np.concatenate(Q),tr=np.concatenate(TR)))
def mist_map(K,D,T,rows=1028,cols=1200,seed=5):
    """Fine breath of frost between the drops, 0..1. Rows run from z = 0 up. Drops have drunk it around themselves, tracks are clear."""
    from scipy.ndimage import gaussian_filter as G
    z=(np.arange(rows)+.5)/rows*ZTOP; px=ZTOP/rows; pa=2*PI*R0/cols; lowf=cloud((rows,cols),seed,rows*.075); fine=cloud((rows,cols),seed+1,rows*.010)
    foot=np.clip(1-(z-.05)/.34,0,1)**1.5; top=np.clip(1-(1.47-z)/.24,0,1)**1.5; metal=np.maximum(np.clip((z-1.452)/.010,0,1),np.clip((.172-z)/.010,0,1)); base=((.055+.60*foot+.46*top)*(1-.62*metal))[:,None]; m=np.clip(base*(1+.36*lowf+.14*fine),0,1); clear=np.ones((rows,cols),'float32')
    def wipe(a,zc,rx,rz,edge=.35):
        ci=int(((a+PI)%(2*PI))/(2*PI)*cols); ri=zc/ZTOP*rows; wx,wz=int(rx/pa)+2,int(rz/px)+2; i=np.arange(max(0,int(ri)-wz),min(rows,int(ri)+wz+1)); j=np.arange(ci-wx,ci+wx+1)
        if not len(i): return
        d=np.sqrt((((j-ci)*pa/rx)**2)[None]+(((i+.5-ri)*px/rz)**2)[:,None]); jj=j%cols; c=np.clip((d-(1-edge))/edge,0,1); clear[np.ix_(i,jj)]=np.minimum(clear[np.ix_(i,jj)],c)
    zz=lambda s:np.interp(s,K.s,K.p[:,1])
    for a,s,q,t,g,k in D:
        if q>.0050: wipe(a,float(zz(s)),q*1.22,q*1.22*t)
    for P,w in T:
        for a,s in zip(np.interp(np.linspace(0,1,len(P)*4),np.linspace(0,1,len(P)),P[:,0]),np.interp(np.linspace(0,1,len(P)*4),np.linspace(0,1,len(P)),P[:,1])): wipe(a,float(zz(s)),w*1.12,w*1.12,.30)
    m=G(m*clear,.8,mode=('nearest','wrap')); return np.clip(m,0,1).astype('float32')
def picture(name,a):
    im=bpy.data.images.new(name,a.shape[1],a.shape[0],alpha=False,float_buffer=True); im.colorspace_settings.name='Non-Color'; q=np.ones((*a.shape,4),'float32'); q[...,:3]=a[...,None]; im.pixels.foreach_set(q.ravel()); im.update(); im.pack(); return im
# ---- materials
def water():
    """Clear water. On the print under a drop the light gathers on the side away from the lamp, the rest is a little darker, and a small shadow lies outside.
    Real caustics would need far too many samples, so the shadow ray works it out: it knows where on the print it started, counted from the middle of the drop."""
    m,nt,N,L=mat('water'); g=N('ShaderNodeBsdfGlass'); g.inputs['IOR'].default_value=1.333; g.inputs['Roughness'].default_value=0; mul=lambda a,b:M(nt,'MULTIPLY',a,b); add=lambda a,b:M(nt,'ADD',a,b); sub=lambda a,b:M(nt,'SUBTRACT',a,b); sq=lambda a:mul(a,a)
    geo=N('ShaderNodeNewGeometry'); lp=N('ShaderNodeLightPath'); tf=N('ShaderNodeVectorTransform'); tf.vector_type='VECTOR'; tf.convert_from='WORLD'; tf.convert_to='OBJECT'; L(geo.outputs['Incoming'],tf.inputs[0]); wx,wy,iy=sep(nt,tf.outputs[0])
    q=N('ShaderNodeAttribute'); q.attribute_name='q'; tr=N('ShaderNodeAttribute'); tr.attribute_name='tr'; qx,qy,size=sep(nt,q.outputs['Vector']); tx,ty,tall=sep(nt,tr.outputs['Vector'])
    ix=add(mul(wx,tx),mul(wy,ty)); steep=sub(mul(wy,tx),mul(wx,ty)); way=M(nt,'DIVIDE',lp.outputs['Ray Length'],M(nt,'MAXIMUM',size,.0004)); x0=add(qx,mul(ix,way)); y0=add(qy,M(nt,'DIVIDE',mul(iy,way),M(nt,'MAXIMUM',tall,1.0)))
    d2=add(sq(sub(x0,mul(ix,.72))),sq(sub(y0,mul(iy,.72)))); lobe=M(nt,'EXPONENT',mul(d2,-5.2)); r0=M(nt,'SQRT',add(sq(x0),sq(y0))); big=MR(nt,size,.0030,.0130,.20,1.0,smooth=True)
    inside=mul(add(1.0,mul(big,add(-.40,mul(lobe,1.75)))),MR(nt,steep,.02,.60,1.9,1.0,smooth=True)); outside=sub(1.0,mul(big,MR(nt,r0,1.0,2.3,.42,0,smooth=True))); f=N('ShaderNodeMix'); f.data_type='FLOAT'; L(M(nt,'LESS_THAN',r0,1.0),f.inputs[0]); L(outside,f.inputs[2]); L(inside,f.inputs[3]); h=N('ShaderNodeMix'); h.data_type='FLOAT'; L(geo.outputs['Backfacing'],h.inputs[0]); h.inputs[2].default_value=1.0; L(f.outputs[0],h.inputs[3])
    cc=N('ShaderNodeCombineColor'); [L(h.outputs[0],cc.inputs[i]) for i in range(3)]; tp=N('ShaderNodeBsdfTransparent'); L(cc.outputs[0],tp.inputs[0]); mx=N('ShaderNodeMixShader'); L(lp.outputs['Is Shadow Ray'],mx.inputs[0]); L(g.outputs[0],mx.inputs[1]); L(tp.outputs[0],mx.inputs[2]); finish(m,nt,mx.outputs[0]); aov(m,body=1.0); return m
def print_skin(mist):
    """Ink on aluminium: white with a little metal in it, coloured bands that are pure metal, bare metal at the foot. Frost lies on top as fine matte breath."""
    m,nt,N,L=mat('print'); uv=N('ShaderNodeUVMap'); uv.uv_map='UVMap'; t=N('ShaderNodeTexImage'); t.image=bpy.data.images.load(os.path.join(HERE,'can-label.png')); t.extension='EXTEND'; t.interpolation='Cubic'; L(uv.outputs[0],t.inputs[0]); f=N('ShaderNodeTexImage'); f.image=picture('mist',mist); f.image.colorspace_settings.name='Non-Color'; L(uv.outputs[0],f.inputs[0]); fr=sep(nt,f.outputs[0])[0]
    g=pos(nt,'Object'); z=sep(nt,g)[2]; band=M(nt,'MAXIMUM',MR(nt,z,1.4583,1.4592,0,1),MR(nt,z,.1650,.1659,1,0)); bare=M(nt,'MAXIMUM',MR(nt,z,1.5175,1.5185,0,1),MR(nt,z,.0620,.0632,1,0))
    turned=noise(nt,mapping(nt,g,(1.2,1.2,150)),1.0,2,.6); col=mixc(nt,bare,t.outputs[0],(.84,.85,.86)); col=mixc(nt,M(nt,'MULTIPLY',fr,.42),col,(.80,.88,.96))
    metal=M(nt,'ADD',WHITEM,M(nt,'ADD',M(nt,'MULTIPLY',band,BANDM-WHITEM),M(nt,'MULTIPLY',bare,1.0-BANDM)),clamp=True); metal=M(nt,'MULTIPLY',metal,M(nt,'SUBTRACT',1.0,M(nt,'MULTIPLY',fr,.62)))
    rough=M(nt,'ADD',M(nt,'ADD',.31,M(nt,'MULTIPLY',band,-.07)),M(nt,'MULTIPLY',bare,-.03)); rough=M(nt,'ADD',rough,M(nt,'MULTIPLY',M(nt,'SUBTRACT',turned,.5),.10)); rough=M(nt,'ADD',rough,M(nt,'MULTIPLY',fr,.26),clamp=True)
    coat=M(nt,'MULTIPLY',M(nt,'SUBTRACT',1.0,bare),M(nt,'SUBTRACT',1.0,M(nt,'MULTIPLY',fr,.85))); wave=bump(nt,noise(nt,mapping(nt,g,(5,5,1.6)),1.0,2,.5),.10,.010)
    p=pbr(nt,Base_Color=col,Metallic=metal,Roughness=rough,Coat_Weight=M(nt,'MULTIPLY',coat,.45),Coat_Roughness=.13,Coat_IOR=1.5,Coat_Normal=wave,Sheen_Weight=M(nt,'MULTIPLY',fr,.30),Sheen_Roughness=.45,Sheen_Tint=(.80,.90,1.0)); finish(m,nt,p.outputs[0]); aov(m,body=1.0); return m
def can_body(m,seg=320):
    q=outline(); n=len(q); a=np.arange(seg+1)/seg*2*PI-PI; V=np.stack([q[:,0][:,None]*np.sin(a)[None],-q[:,0][:,None]*np.cos(a)[None],np.broadcast_to(q[:,1][:,None],(n,seg+1))],-1); i,j=np.meshgrid(np.arange(n-1),np.arange(seg),indexing='ij'); w=seg+1; F=np.stack([i*w+j,i*w+j+1,(i+1)*w+j+1,(i+1)*w+j],-1).reshape(-1,4)
    o=solid('can',V.reshape(-1,3),[F],m); me=o.data; u=np.broadcast_to((a+PI)/(2*PI),(n,seg+1)).ravel(); v=np.broadcast_to((q[:,1]/ZTOP)[:,None],(n,seg+1)).ravel(); li=np.empty(len(me.loops),'int32'); me.loops.foreach_get('vertex_index',li); uv=me.uv_layers.new(name='UVMap'); uv.data.foreach_set('uv',np.stack([u[li],v[li]],-1).astype('float32').ravel())
    # one closed skin: the two edges at the back share their direction
    no=np.empty(len(me.vertices)*3,'float32'); me.vertices.foreach_get('normal',no); no=no.reshape(n,w,3); s=no[:,0]+no[:,-1]; s/=np.maximum(np.linalg.norm(s,axis=1,keepdims=True),1e-6); no[:,0]=no[:,-1]=s; me.normals_split_custom_set_from_vertices([tuple(x) for x in no.reshape(-1,3)]); return o
def tab():
    """The ring on the lid. Its far end stands up a little, so the low eye sees it over the rim."""
    m,nt,N,L=mat('tab'); finish(m,nt,pbr(nt,Base_Color=(.86,.87,.88),Metallic=1.0,Roughness=.34).outputs[0]); aov(m,body=1.0); n=72; t=np.arange(n)/n*2*PI; ex=lambda c,p:np.sign(c)*np.abs(c)**p; ox=.078*ex(np.cos(t),.80); oy=.118*ex(np.sin(t),.86)+.012; V=[];F=[]
    def tilt(x,y,z): b=math.radians(11.5); yy=y+.10; return np.stack([x,-.10+yy*math.cos(b)-z*math.sin(b),1.5245+yy*math.sin(b)+z*math.cos(b)],-1)
    c=8; ph=np.arange(c)/c*2*PI; nx,ny=np.gradient(oy),-np.gradient(ox); l=np.hypot(nx,ny); nx,ny=nx/l,ny/l; V.append(tilt(ox[:,None]+nx[:,None]*.0085*np.cos(ph)[None],oy[:,None]+ny[:,None]*.0085*np.cos(ph)[None],.0066*np.sin(ph)[None]*np.ones((n,1))).reshape(-1,3)); i,j=np.meshgrid(np.arange(n),np.arange(c),indexing='ij'); F.append(np.stack([i*c+j,((i+1)%n)*c+j,((i+1)%n)*c+(j+1)%c,i*c+(j+1)%c],-1).reshape(-1,4))
    # the plate inside with the finger hole towards the raised end
    hx=.046*np.cos(t); hy=.040*np.sin(t)+.058; b0=n*c; V.append(tilt(ox*.97,(oy-.012)*.97+.012,0*t+.001)); V.append(tilt(hx,hy,0*t+.001)); V.append(tilt(hx*1.05,(hy-.058)*1.05+.058,0*t-.006)); k=np.arange(n); k1=(k+1)%n; F.append(np.stack([b0+k,b0+k1,b0+n+k1,b0+n+k],-1)); F.append(np.stack([b0+n+k,b0+n+k1,b0+2*n+k1,b0+2*n+k],-1)); o=solid('tab',np.concatenate(V),F,m); me=o.data; o.rotation_euler=(0,0,math.radians(-16)); return o
def wet_foot(m,seed=11):
    """A thin ring of melt water round the foot and a few round drops beside it."""
    r=np.random.default_rng(seed); n=200; t=np.arange(n)/n*2*PI; w=np.zeros(n)
    for f,a in ((1,.012),(2,.013),(3,.011),(5,.006),(7,.003)): w+=a*r.standard_normal()*np.cos(f*t+r.uniform(0,6.28))
    ro=np.clip(.279+w,.250,.325); ri=.2300; k=16; u=np.linspace(0,1,k)[:,None]; rad=ri+(ro-ri)[None]*u; h=.0052*np.clip(1-u**4,0,1)**.55*np.ones((1,n)); h=h+.011*np.exp(-np.abs(rad-.2415)/.0055)*(1-u); h[-1]=-.0004; V=[np.stack([rad*np.sin(t)[None],-rad*np.cos(t)[None],h],-1).reshape(-1,3)]; i,j=np.meshgrid(np.arange(k-1),np.arange(n),indexing='ij'); j1=(j+1)%n; F=[np.stack([i*n+j,i*n+j1,(i+1)*n+j1,(i+1)*n+j],-1).reshape(-1,4)]; base=k*n; F3=[]; Q=[np.zeros((base,3))]
    for a,d,q in ((-58,.345,.0150),(-44,.385,.0080),(33,.350,.0135),(66,.360,.0100),(118,.36,.012),(-120,.37,.010)):
        a=math.radians(a); sg,rg=32,8; rho=np.linspace(0,1,rg+1)[1:][:,None]; ph=(np.arange(sg)/sg*2*PI)[None]; e=1+.045*r.standard_normal()*np.cos(2*ph+r.uniform(0,6))+.03*r.standard_normal()*np.cos(3*ph); x=np.r_[0,(rho*np.cos(ph)*e).ravel()]; y=np.r_[0,(rho*np.sin(ph)*e).ravel()]; hh=np.r_[1,np.repeat(np.sqrt(np.clip(1.25-rho[:,0]**2,0,2))-.5,sg)/.618]*.40; hh[-sg:]=-.03; V.append(np.stack([d*math.sin(a)+x*q,-d*math.cos(a)+y*q,hh*q],-1)); Q.append(np.stack([x,y,0*x+q],-1)); i=np.arange(sg); j=(i+1)%sg; F3.append(np.stack([0*i,1+i,1+j],1)+base); F+=[np.stack([1+c*sg+i,1+(c+1)*sg+i,1+(c+1)*sg+j,1+c*sg+j],1)+base for c in range(rg-1)]; base+=1+rg*sg
    V=np.concatenate(V); return solid('wet',V,[np.concatenate(F3)]+F,m,dict(q=np.concatenate(Q),tr=np.tile([1.,0,1],(len(V),1))))
def soft(o,ex=2.0,ey=5.0,lo=0.0):
    """Turns an area light into a real softbox: bright in the middle, falling off towards the frame."""
    li=o.data; li.use_nodes=True; nt=li.node_tree; e=next(n for n in nt.nodes if n.type=='EMISSION'); g=nt.nodes.new('ShaderNodeNewGeometry'); s=sep(nt,g.outputs['Parametric']); u=s[1]; v=M(nt,'SUBTRACT',M(nt,'SUBTRACT',1.0,s[0]),s[1])
    side=lambda q,p: M(nt,'SUBTRACT',1.0,M(nt,'POWER',M(nt,'ABSOLUTE',M(nt,'SUBTRACT',M(nt,'MULTIPLY',q,2.0),1.0)),p),clamp=True)
    nt.links.new(M(nt,'ADD',lo,M(nt,'MULTIPLY',M(nt,'MULTIPLY',side(u,ex),side(v,ey)),1.6)),e.inputs['Strength']); return o
def lights(drinks):
    """Beverage light: two long cold softboxes behind the can draw its edges, a broad warm one from the left front fills the print, a weak cold one opens the right side."""
    c=(0,0,.80); cold=(.66,.84,1); warm=(1,.88,.74); L=[]
    L.append(soft(area('stripL',(-3.9,1.7,1.4),c,.95,180,cold,4.8,only=drinks,group='rim'),2.0,6))
    L.append(soft(area('edgeL',(-2.3,3.8,1.4),c,.50,85,cold,4.8,only=drinks,group='rim'),2.0,6))
    L.append(soft(area('stripR',(3.9,2.3,1.4),c,.70,260,cold,4.8,only=drinks,group='rim'),2.0,6))
    L.append(soft(area('front',(-3.7,-2.7,2.6),c,2.4,440,warm,3.4,only=drinks,group='fill'),2.0,3))
    L.append(soft(area('open',(2.2,-4.4,1.9),c,2.4,85,(.92,.95,1),3.0,only=drinks,glossy=False,group='fill'),2.0,3))
    L.append(soft(area('spark',(-4.3,-2.5,2.3),c,.17,42,(.90,.95,1),2.8,only=drinks,group='rim'),2.0,4))     # a narrow one: the clear line of light in every drop
    L.append(soft(area('spark2',(3.7,-2.9,2.0),c,.14,24,(.95,.97,1),2.4,only=drinks,group='rim'),2.0,4))
    L.append(soft(area('lid',(.3,5.2,3.45),(0,0,1.5),2.6,70,cold,1.2,only=drinks,group='rim'),2.0,2))     # low behind the can: turns the tab and the rim silver
    return L
WHITEM=.16; BANDM=.86
FOCUS=6.0        # the lens looks at the print, not at the middle of the can: .2 nearer than the resting place
def lens(sc,*_):
    """Before each picture. A focus given in the picture list counts. Without one, only the close-up of the can at rest gets its own, so the wood and the ring in all other pictures match the empty bar."""
    import barlib; c=sc.camera
    if not c: return
    wide=36/(c.data.lens*barlib.HC/REST); root=bpy.data.objects.get('root'); near=root and abs(root.location.y-REST)<.01 and wide<.9
    f=c.data.dof
    if near and abs(f.focus_distance-REST)<1e-4: f.focus_distance=FOCUS
    sc.cycles.adaptive_threshold=.018
def make():
    if not any(getattr(f,'__name__','')=='lens' for f in bpy.app.handlers.render_pre): bpy.app.handlers.render_pre.append(lens)
    K,D,T=drops(); say('drops',len(D)); w=water(); body=can_body(print_skin(mist_map(K,D,T))); return [body,tab(),water_mesh(K,D,w),tails(K,T,w),wet_foot(w)]
