# python export.py RENDERS OUT [glass] [can] [none]     turns the renders into the files of the page and writes OUT/bar.json with all their numbers
import sys, json, os; sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from develop import load, tone, np, Image
from scipy.ndimage import gaussian_filter as G, maximum_filter, median_filter, map_coordinates
import shots as SH
SRC,OUT=sys.argv[1],sys.argv[2]; os.makedirs(OUT,exist_ok=True)
GR=('cool','rim','key','fill','ring')
LOOK=dict(glass=dict(cool=1.0,rim=1.0,key=1.0,fill=1.0,ring=0.0),can=dict(cool=1.6,rim=1.1,key=.78,fill=1.0,ring=0.0)); BASE=np.array([.0022,.0016,.0014],'float32'); SAT=1.05; THR,AMT=1.0,.12
COOL2=1.25; WARM2=.92     # how the page itself mixes the two plate pictures for the second drink (display values)
def read(name):
    q=load(f'{SRC}/{name}.exr'); h,w=q['key'].shape[:2]; extra={k.split('.')[-1]:next(iter(v.values())) for k,v in q['raw'].items() if k.split('.')[-1] in('body','fluid')}
    return {k:q.get(k,np.zeros((h,w,3),'float32')) for k in GR},extra
def mix(p,g): return sum(p[k]*g[k] for k in GR)
def glow(h,ppu): return AMT*sum(w*np.dstack([G(h[...,i],s*ppu,mode='constant') for i in range(3)]) for s,w in ((.015,1.0),(.048,1.4),(.144,1.8)))
hot=lambda im: np.maximum(im-THR,0)
show=lambda im: tone(im+BASE,SAT)
def grid(view,ppu):
    w,h=round((view[2]-view[0])*ppu),round((view[3]-view[1])*ppu); return np.meshgrid(view[0]+(np.arange(w)+.5)/ppu,view[1]+(np.arange(h)+.5)/ppu)
def sample(im,view,ppu,X,Y,order=1): c=[(Y-view[1])*ppu-.5,(X-view[0])*ppu-.5]; return np.dstack([map_coordinates(im[...,i],c,order=order,mode='nearest') for i in range(im.shape[2])]).astype('float32')
def u8(a): return (np.clip(a,0,1)*255+.5).astype('uint8')
sizes={}
HEAL=dict(tall=[(-.76,.165,-.64,.245)])
def save(a,name,q=82,aq=80,sharp=False):
    im=Image.fromarray(u8(a)); im.save(f'{OUT}/{name}',quality=q,alpha_quality=aq,method=6,use_sharp_yuv=sharp); sizes[name]=os.path.getsize(f'{OUT}/{name}'); return np.asarray(Image.open(f'{OUT}/{name}').convert('RGBA' if a.shape[2]==4 else 'RGB'),'float32')/255
def flag(a,view,ppu,top=135):
    """Three bottle lights stand exactly where a drink sets off and would lie on it like whipped cream. There, and only there, they are dimmed."""
    X,Y=grid(view,ppu); r=np.hypot((X-.045)/.125,(Y-.016)/.055); m=np.clip((1.3-r)/.5,0,1); m=(m*m*(3-2*m))[...,None]; a=a*255
    hi=a.max(2,keepdims=True); low=top*.75; dim=a*np.where(hi>low,(low+(hi-low)*.25*top/(255-low))/np.maximum(hi,1)*np.array([.93,1.0,1.10]),1); return ((a*(1-m)+dim*m)/255).astype('float32')
J={'hc':SH.HC,'rest':SH.REST,'x0':SH.X0,'plates':{}}
plates={q['name']:q for q in json.load(open('plate.json'))}; P={}
for n,q in plates.items():
    p,_=read(n); ppu=q['ppu']
    for l,t,r,b in HEAL.get(n,()):       # a few bright grains that the denoiser took for detail
        x0,y0,x1,y1=[round(v) for v in ((l-q['view'][0])*ppu,(t-q['view'][1])*ppu,(r-q['view'][0])*ppu,(b-q['view'][1])*ppu)]; ww,hh=x1-x0,y1-y0
        soft=np.clip(np.minimum(np.minimum(np.arange(ww),np.arange(ww)[::-1])[None],np.minimum(np.arange(hh),np.arange(hh)[::-1])[:,None])/8,0,1)[...,None]
        for g_ in GR: a_=p[g_][y0:y1,x0:x1]; p[g_][y0:y1,x0:x1]=a_*(1-soft)+soft*np.dstack([G(median_filter(a_[...,i],21),2) for i in range(3)])
    full=mix(p,LOOK['glass']); warm=full-p['cool']; bl=glow(hot(full),ppu); a=show(warm+glow(hot(warm),ppu)); b=show(full+bl); add=np.maximum(b-a,0)
    a_=save(a,f'cooler-bar-{n}.webp',84); c_=save(flag(add.reshape(add.shape[0]//2,2,add.shape[1]//2,2,3).mean((1,3)),q['view'],ppu/2),f'cooler-cold-{n}.webp',88)      # soft light, half the size is enough
    P[n]=dict(view=q['view'],ppu=ppu,lin=p,warm=a_,cold=c_,cppu=ppu/2); J['plates'][n]=dict(view=q['view'],px=[a.shape[1],a.shape[0]])
main=P['tall']
def under(view,ppu,g,k):
    """The empty bar under a sprite: linear light, its bloom, and the exact page pixels."""
    X,Y=grid(view,ppu); second=g is LOOK['can']; parts=[]
    for pl in (P['tall'],P['wide']):
        key=(id(pl),second)
        if key not in cache: cache[key]=glow(hot(mix(pl['lin'],g)),pl['ppu'])
        warm=sample(pl['warm'],pl['view'],pl['ppu'],X,Y); cold=sample(pl['cold'],pl['view'],pl['cppu'],X,Y)
        parts.append((mix({n:sample(pl['lin'][n],pl['view'],pl['ppu'],X,Y) for n in GR},g),sample(cache[key],pl['view'],pl['ppu'],X,Y),np.clip(warm*(WARM2 if second else 1)+cold*(COOL2 if second else 1),0,1)))
    # The tall picture reaches further down, the wide one further to the right.
    t=np.clip((main['view'][2]-.03-X)/.06,0,1)[...,None]
    return tuple(a_*t+b_*(1-t) for a_,b_ in zip(*parts))
cache={}
RUN=450      # pixels per unit of the moving frames in their file: they are seen for a blink, in motion
def smooth(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def cut(drink,q,tight):
    p,x=read(q['name']); g=LOOK[drink]; ppu=q['ppu']; lin=mix(p,g); bl,bb,B=under(q['view'],ppu,g,q['k']); alone=f"{SRC}/{q['name'].replace(drink,'empty')}.exr"; run='-r' in q['name']
    if run and os.path.exists(alone): bl=mix(read(q['name'].replace(drink,'empty'))[0],g)      # the empty bar in the same focus
    bloom_=np.maximum(bb+glow(hot(lin),ppu)-glow(hot(bl),ppu),0); S=show(lin+bloom_); body=np.clip(x['body'],0,1); h,w=body.shape; u=q['k']*ppu
    # Around the drink only what the drink itself changes counts. The page mixes its two plates a little differently from real light, and that must not show as a box.
    own=np.clip(G(maximum_filter(body,3),.6),0,1)[...,None]; D=S-show(bl+bb)
    X,Y=grid(q['view'],ppu); deep=(Y-q['k'])/q['k']
    # Two renders never have the same grain. Only what is stronger than grain is the mirror image or the shadow, and both begin at the foot.
    calm=np.dstack([G(D[...,i]*(1-own[...,0]),.012*u)/np.maximum(G(1-own[...,0],.012*u),.05) for i in range(3)]); gate=(smooth(.007,.022,np.abs(calm).max(-1))*smooth(-.20,-.06,deep))[...,None]; D=D*gate
    around=np.clip(B+D,0,1); full=own*S+(1-own)*around
    lit=lin+p['ring']; ring=np.maximum(show(lit+np.maximum(bb+glow(hot(lit),ppu)-glow(hot(bl),ppu),0))-S,0)
    ring*=smooth(.004,.012,G(ring.max(-1),.01*u))[...,None]
    if tight: S=full; al=np.clip(G(maximum_filter(body,3),.6),0,1); al[body>.995]=1
    else:
        S=around if not run else full
        if not run:      # the drink lies above this picture, so its inside is of no use here: the light round the foot goes on under it
            hole=body>.004; w_=(~hole).astype('float32'); fill=np.dstack([G((S-B)[...,i]*w_,.02*u)/np.maximum(G(w_,.02*u),1e-3) for i in range(3)]); S=np.where(hole[...,None],np.clip(B+fill*smooth(-.14,-.02,deep)[...,None],0,1),S)
        need=np.maximum((S-B)/np.maximum(1-B,.02),(B-S)/np.maximum(B,.02)).max(-1); need=np.where(np.abs(S-B).max(-1)<.003,0,need); al=np.clip(G(maximum_filter(need,5),1.6)*1.08,0,1)
        if run: al=np.maximum(al,np.clip(G(maximum_filter(body,3),.7),0,1))
        e=max(4,round(.05*u)); f=np.minimum(np.minimum(np.arange(w),np.arange(w)[::-1])[None],np.minimum(np.arange(h),np.arange(h)[::-1])[:,None])/e; al=al*np.clip(f,0,1)
    a3=al[...,None]; C=np.clip(np.where(a3>.004,(S-B*(1-a3))/np.maximum(a3,.004),0),0,1)
    # Where a colour hardly counts, a smooth one is as good and costs nothing.
    thin=1-smooth(.10,.45,al)[...,None]; s_=.02*u; soft=np.dstack([G(C[...,i]*al,s_)/np.maximum(G(al,s_),1e-3) for i in range(3)]); C=C*(1-thin)+soft*thin
    back=C*a3+B*(1-a3); print(f"{q['name']:10} {w}x{h} mismatch {np.abs(back-S).mean()*255:.2f} worst {np.abs(back-S).max()*255:.0f}",flush=True)
    out=np.dstack([C,al])
    if run:
        pre=np.dstack([C*a3,al]); r=ppu/RUN; pre=np.dstack([G(pre[...,i],.42*r) for i in range(4)]); XX,YY=grid(q['view'],RUN); pre=sample(pre,q['view'],ppu,XX,YY); out=np.dstack([np.where(pre[...,3:]>.004,pre[...,:3]/np.maximum(pre[...,3:],.004),0).clip(0,1),pre[...,3]])
    # Colours under full transparency: whatever is near, so the file has no hard steps there.
    e_=out[...,3]>.004; w_=G(e_.astype('float32'),6); far=np.dstack([G(out[...,i]*e_,6)/np.maximum(w_,1e-3) for i in range(3)]); out[...,:3]=np.where(e_[...,None],out[...,:3],far)
    return out,ring,body
def pack(ims,W,pad=3):
    order=sorted(range(len(ims)),key=lambda i:-ims[i].shape[0]); sky=[0]*W; where={}
    for i in order:
        h,w=ims[i].shape[:2]; w+=pad*2; h+=pad*2; best=min(((max(sky[x:x+w]),x) for x in range(0,W-w+1,4)),default=None); y,x=best; where[i]=(x+pad,y+pad); sky[x:x+w]=[y+h]*w
    H=max(sky); a=np.zeros((H,W,4),'float32')
    for i,(x,y) in where.items(): h,w=ims[i].shape[:2]; a[y:y+h,x:x+w]=ims[i]
    return a,where
DRINKS=[d for d in ('glass','can') if d in sys.argv[3:]] if sys.argv[3:] else ['glass','can']
if os.path.exists(f'{OUT}/bar.json'): J={**json.load(open(f'{OUT}/bar.json')),**J}
for drink in DRINKS:
    L=[q for q in json.load(open(drink+'.json')) if os.path.exists(f"{SRC}/{q['name']}.exr")]; by={q['name']:q for q in L}; body,_,_=cut(drink,by[drink+'-body'],True); fl,ring,_=cut(drink,by[drink+'-floor'],False)
    save(body,f'cooler-{drink}.webp',86,96); save(fl,f'cooler-{drink}-floor.webp',88,96,sharp=True); save(ring,f'cooler-{drink}-glow.webp',90,sharp=True)
    fr=[(q,cut(drink,q,False)[0]) for q in L if '-r' in q['name']]; W=(max(f.shape[1] for _,f in fr)*3+40)//4*4; at,where=pack([f for _,f in fr],W); save(at,f'cooler-{drink}-run.webp',74,80); H=at.shape[0]
    J[drink]=dict(body=SH.BODY,floor=SH.FLOOR,run=SH.RUN,atlas=[W,H],frames=[[round(q['k'],5),where[i][0],where[i][1],f.shape[1],f.shape[0]] for i,(q,f) in enumerate(fr)])
json.dump(J,open(f'{OUT}/bar.json','w')); print(json.dumps(sizes,indent=0)); print('total KB',sum(sizes.values())//1024)
