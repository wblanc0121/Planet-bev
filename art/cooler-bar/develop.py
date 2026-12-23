# Reads a render with its light groups, cleans the noise, and gives it the film look that all pictures of the site share.
import sys, ctypes as C, glob, numpy as np, OpenEXR
from PIL import Image
import os, importlib.util
_l=os.path.join(os.path.dirname(importlib.util.find_spec('bpy').origin),'lib','')      # Blender brings its own denoiser
def _oidn():
    for n in sorted(glob.glob(_l+'libtbb.so*'))[-1:]: C.CDLL(n,C.RTLD_GLOBAL)
    L=C.CDLL(_l+'libOpenImageDenoise.so.2'); p=C.c_void_p
    for f,a,r in (('oidnNewDevice',[C.c_int],p),('oidnCommitDevice',[p],None),('oidnNewFilter',[p,C.c_char_p],p),('oidnSetSharedFilterImage',[p,C.c_char_p,p,C.c_int]+[C.c_size_t]*5,None),('oidnSetFilterBool',[p,C.c_char_p,C.c_bool],None),('oidnCommitFilter',[p],None),('oidnExecuteFilter',[p],None),('oidnGetDeviceError',[p,C.POINTER(C.c_char_p)],C.c_int)):
        g=getattr(L,f); g.argtypes=a; g.restype=r
    d=L.oidnNewDevice(1); L.oidnCommitDevice(d); return L,d
_L=None
def denoise(c,alb,nor):
    global _L
    if _L is None: _L=_oidn()
    L,d=_L; h,w=c.shape[:2]; f=L.oidnNewFilter(d,b'RT'); out=np.empty_like(c); keep=[]
    for n,a in ((b'color',c),(b'albedo',alb),(b'normal',nor),(b'output',out)):
        a=a if n==b'output' else np.ascontiguousarray(a,'float32'); keep.append(a); L.oidnSetSharedFilterImage(f,n,a.ctypes.data_as(C.c_void_p),3,w,h,0,0,0)
    L.oidnSetFilterBool(f,b'hdr',True); L.oidnCommitFilter(f); L.oidnExecuteFilter(f); e=C.c_char_p()
    if L.oidnGetDeviceError(d,C.byref(e)): raise RuntimeError(e.value)
    return out
def load(path):
    g={}
    for part in OpenEXR.File(path,separate_channels=True).parts:
        for n,c in part.channels.items(): g.setdefault(n.rsplit('.',1)[0],{})[n.rsplit('.',1)[1]]=c.pixels.astype('float32')
    key=lambda t:next(k for k in g if k.endswith(t)); tri=lambda k,o:np.dstack([g[k][c] for c in o])
    alb,nor=tri(key('Denoising Albedo'),'RGB'),tri(key('Denoising Normal'),'XYZ')
    out={'raw':g}
    for k in g:
        n=k.split('.')[-1]
        if n.startswith('Combined_'): out[n[9:]]=denoise(tri(k,'RGB'),alb,nor)
        elif n in('lake','shore','delay','orb'): out[n]=next(iter(g[k].values()))
    return out
def tone(x,sat=1.06):
    """Per channel film curve, so hot amber goes to gold and never to pink."""
    x=np.maximum(x,0); a,b,c,d,e=2.51,.03,2.43,.59,.14; y=np.clip((x*(a*x+b))/(x*(c*x+d)+e),0,1); l=(y*[.2126,.7152,.0722]).sum(-1,keepdims=True); y=np.clip(l+(y-l)*sat,0,1); return np.where(y<=.0031308,12.92*y,1.055*y**(1/2.4)-.055)
def bloom(x,thr=1.1,amt=.10):
    from scipy.ndimage import gaussian_filter as G
    h=np.maximum(x-thr,0); k=x.shape[1]/1000; return x+amt*sum(w*np.dstack([G(h[...,i],s*k) for i in range(3)]) for s,w in ((5,1.0),(16,1.4),(48,1.8)))
MIX=dict(glow=1.0,bokeh=.55,key=1.0,side=.8,fill=1.0,hiller=1.0,walton4290=1.0,walton4289=1.0)
def mix(p,expo=1.0,**w):
    W={**MIX,**w}; return sum(p[k]*W[k] for k in W if k in p)*expo
