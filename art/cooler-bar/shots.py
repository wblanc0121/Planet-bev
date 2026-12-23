# python shots.py draft|final      writes the picture lists: plate.json, glass.json, can.json
import json, sys
HC,REST,X0=1.60,6.2,.25; FRONT=.24     # the front of a drink lies this much nearer than its middle
TALL=[-1.15,-.75,.80,2.40]; WIDE=[-2.80,-.75,2.0,1.90]
BODY=[-.33,-1.06,.33,.08]; FLOOR=[-.90,-1.12,.90,1.12]; RUN=[-.55,-1.06,.55,1.00]     # boxes around the foot of the drink, in units of its own size
N=18; K0,K1=.103,.80; ks=[K0*(K1/K0)**(i/(N-1)) for i in range(N)]
# Pixels per unit (tall, wide, body, floor, run) and samples (pl, b, f, r). The two plates need an even number of pixels each way.
SIZES=dict(draft=dict(tall=320,wide=240,body=420,floor=200,run=260,pl=14,b=20,f=12,r=10),final=dict(tall=640,wide=560,body=1000,floor=400,run=600,pl=96,b=220,f=110,r=64))
def at(k,box,x=X0): fx,fy=x/HC*k,k; return [round(v,5) for v in (fx+k*box[0],fy+k*box[1],fx+k*box[2],fy+k*box[3])]
if __name__=='__main__':
    Q=sys.argv[1] if len(sys.argv)>1 else 'draft'; S=SIZES[Q]
    json.dump([dict(name='tall',view=TALL,ppu=S['tall'],spp=S['pl'],lamps=False),dict(name='wide',view=WIDE,ppu=S['wide'],spp=S['pl'],lamps=True)],open('plate.json','w'))
    for drink,spin,face in (('glass',0,0),('can',-40,-9)):     # the can turns on its way until its name faces the visitor
        L=[dict(name=f'{drink}-body',view=at(1,BODY),ppu=S['body'],spp=S['b'],k=1,focus=REST-FRONT,turn=face),dict(name=f'{drink}-floor',view=at(1,FLOOR),ppu=S['floor'],spp=S['f'],k=1,turn=face)]
        for i,k in enumerate(ks): L.append(dict(name=f'{drink}-r{i:02d}',view=at(k,RUN),ppu=S['run'],spp=S['r'],k=k,d=REST/k,focus=REST/k-FRONT,x=X0,turn=face+spin*(1-k)**1.6))
        json.dump(L,open(drink+'.json','w'))
    # The moving frames are focused on the drink, because the page adds the blur of the lens. So the bar around it has to be known in the same focus, without a drink.
    json.dump([dict(name=f'empty-r{i:02d}',view=at(k,RUN),ppu=S['run'],spp=round(S['r']*1.5),k=k,focus=REST/k-FRONT,drink=False) for i,k in enumerate(ks)],open('empty.json','w'))
    print(Q,[round(k,3) for k in ks])
