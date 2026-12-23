# python wire.py EXPORT     puts the exported pictures and their numbers into the page
import sys, json, re, glob, shutil, os
src=sys.argv[1]; D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','dist'); p=f'{D}/cooler-bar.js'; L=open(p).read().split('\n'); i=next(n for n,l in enumerate(L) if l.startswith('const BAR = '))
B=json.loads(re.match(r'const BAR = (.*);$',L[i]).group(1)); N=json.load(open(f'{src}/bar.json')); B.update(N)
num=lambda o: json.dumps(o,separators=(', ',': '))
L[i]=f'const BAR = {num(B)};'; open(p,'w').write('\n'.join(L))
t=0
for f in sorted(glob.glob(f'{src}/*.webp')): shutil.copy(f,f'{D}/assets/{os.path.basename(f)}'); t+=os.path.getsize(f)
print('wired',sorted(N),t//1024,'KB')
