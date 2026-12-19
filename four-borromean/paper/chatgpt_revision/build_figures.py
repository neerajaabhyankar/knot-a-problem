"""Draw vector figures from the 24 integer vertices in link.json.
Standalone figure generation, Python 3 + numpy + matplotlib.
"""
from pathlib import Path
import json,itertools,sys
import numpy as np
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Circle,Polygon
from matplotlib.collections import LineCollection

HERE=Path(__file__).parent; P=HERE/'figures'; P.mkdir(exist_ok=True)
R=np.asarray(json.loads((HERE/'link.json').read_text())['rings'],float)
COLORS=['#BB6747','#267B9A','#B08B35','#538063']

def basis(d):
 d=np.array(d,dtype=float);d/=np.linalg.norm(d)
 q=np.array([0.,0.,1.]) if abs(d[2])<.88 else np.array([0.,1.,0.])
 u=np.cross(d,q);u/=np.linalg.norm(u);v=np.cross(d,u)
 return np.stack((u,v,d))

def projection(d,which):
 M=basis(d);a=R@M.T
 out=[];cross=[]
 for ci in which:
  for e in range(6):out.append((ci,e,np.array([a[ci,e],a[ci,(e+1)%6]])))
 for (ix,(ci,i,A)),(jx,(cj,j,B)) in itertools.combinations(enumerate(out),2):
  if ci==cj and (i-j)%6 in (0,1,5):continue
  a,b=A[:,:2];c,f=B[:,:2];p=b-a;q=f-c;den=np.linalg.det(np.stack((p,q)))
  if abs(den)<1e-12:continue
  h=c-a;t=np.linalg.det(np.stack((h,q)))/den;s=np.linalg.det(np.stack((h,p)))/den
  if 1.e-7<t<1-1.e-7 and 1.e-7<s<1-1.e-7:
   za=(1-t)*A[0,2]+t*A[1,2];zb=(1-s)*B[0,2]+s*B[1,2]
   cross.append(dict(ix=ix,jx=jx,t=t,s=s,za=za,zb=zb,point=a+t*p,angle=abs(den)/(np.linalg.norm(p)*np.linalg.norm(q))))
 return out,cross

def draw_link(ax,d,which,line=3.1,gap=0.10,extra=False):
 edges,cross=projection(d,which)
 arr=[[] for _ in edges]
 for c in cross:
  under,tt=(c['ix'],c['t']) if c['za']<c['zb'] else (c['jx'],c['s'])
  e=edges[under][2];length=np.linalg.norm(e[1,:2]-e[0,:2]);span=min(.4, gap/max(c['angle'],.35))/max(length,1e-9)
  arr[under].append((max(0,tt-span),min(1,tt+span)))
 for ix,(ci,_,E) in enumerate(edges):
  rs=sorted(arr[ix]);cuts=[];last=0.0
  for l,r in rs:
   if l>last+1e-5:cuts.append((last,l))
   last=max(last,r)
  if last<1-1e-5:cuts.append((last,1.))
  for a,b in cuts:
   seg=np.array([E[0,:2]+a*(E[1,:2]-E[0,:2]),E[0,:2]+b*(E[1,:2]-E[0,:2])])
   ax.plot(seg[:,0],seg[:,1],color='#ffffff',lw=line+1.25,solid_capstyle='round',zorder=3)
   ax.plot(seg[:,0],seg[:,1],color=COLORS[ci],lw=line,solid_capstyle='round',zorder=4)
 ax.set_aspect('equal');ax.axis('off');coords=np.vstack([e[2][:,:2] for e in edges]);xmin,ymin=coords.min(axis=0);xmax,ymax=coords.max(axis=0);pad=.30
 ax.set_xlim(xmin-pad,xmax+pad);ax.set_ylim(ymin-pad,ymax+pad)
 return len(cross)

def save(fig,name):
 fig.savefig(P/(name+'.pdf'),bbox_inches='tight',pad_inches=.1,transparent=True)
 fig.savefig(P/(name+'.png'),bbox_inches='tight',pad_inches=.1,dpi=190,transparent=False)
 plt.close(fig)

# Six-crossing reference diagram, its components are circles in the PLANE,
# not round circles in three-dimensional space: crossing breaks encode depth.
fig,ax=plt.subplots(figsize=(4.25,3.25))
centers=[(-1.03,-.61),(1.03,-.61),(0,.97)];rad=1.6
# three circle paths and analytically computed crossings
angs=np.linspace(0,2*np.pi,3000,endpoint=False)
for ci,(cx,cy) in enumerate(centers):
 points=np.column_stack([cx+rad*np.cos(angs),cy+rad*np.sin(angs)])
 under_points=[]
 for cj,(jx,jy) in enumerate(centers):
  if ci==cj:continue
  # over/under cyclic: 1 over 2, 2 over 0, 0 over 1
  over={(0,1):1,(1,2):2,(0,2):0}
  if over[tuple(sorted((ci,cj)))] != ci:
   dx=jx-cx;dy=jy-cy;t0=np.arctan2(dy,dx);dt=np.arccos(np.hypot(dx,dy)/(2*rad));under_points.extend([t0-dt,t0+dt])
 keep=np.ones(len(angs),dtype=bool)
 for t0 in under_points:
  delta=(angs-t0+np.pi)%(2*np.pi)-np.pi
  keep &= abs(delta)>.038
 for passcol,lw in [('#fff',6.35),(COLORS[[0,1,2][ci]],4.1)]:
  a0=np.append(angs,2*np.pi);x0=np.append(points[:,0],points[0,0]);y0=np.append(points[:,1],points[0,1]);km=np.append(keep,keep[0]);
  ax.plot(np.where(km,x0,np.nan),np.where(km,y0,np.nan),color=passcol,lw=lw,solid_capstyle='round',solid_joinstyle='round')
ax.set_aspect('equal');ax.set_xlim(-2.9,2.9);ax.set_ylim(-2.55,2.8);ax.axis('off')
save(fig,'borromean')

# main full link view: tilt away from symmetry directions to avoid projection degeneracy
fig,ax=plt.subplots(figsize=(6.9,4.65))
N=draw_link(ax,(-.12744398,-.98768239,.09078287),range(4),line=3.25,gap=.051)
print('overview crossings',N)
save(fig,'four_component')

# triple: exact direction used in the written Reidemeister certificate
fig,ax=plt.subplots(figsize=(5.4,3.95))
N=draw_link(ax,(-10,200,-1),[1,2,3],line=3.2,gap=.044)
print('triple crossings',N)
save(fig,'three_component')

# Conceptual tetrahedron, vector drawing: main 3 faces visible, fourth back
fig,ax=plt.subplots(figsize=(4.2,3.1))
vs={'v1':(0,2.35),'v2':(-2.05,-1.25),'v3':(2.05,-1.25),'v4':(.13,.05)}
a=lambda k: np.array(vs[k])
for ks,color in [(['v1','v2','v4'],'#267B9A'),(['v1','v4','v3'],'#B08B35'),(['v2','v3','v4'],'#BB6747')]:
 ax.add_patch(Polygon([a(k) for k in ks],facecolor=color,edgecolor='none',alpha=.13))
for a1,b1 in [('v1','v2'),('v1','v3'),('v2','v3'),('v1','v4'),('v2','v4'),('v3','v4')]:
 A=a(a1);B=a(b1)
 ax.plot([A[0],B[0]],[A[1],B[1]],lw=1.85,color='#475569',ls='--' if 'v4' in (a1,b1) else '-')
for k,coord in vs.items():
 ax.scatter(*coord,color='#293848',s=25,zorder=4)
 offsets={'v1':(-.02,.28),'v2':(-.30,-.16),'v3':(.34,-.16),'v4':(.16,.24)}
 o=offsets[k];ax.text(coord[0]+o[0],coord[1]+o[1],r'$v_{%s}$'%k[-1],fontsize=14,ha='center',va='center',color='#293848')
for text,x,y,c in [('F₃',-.94,.30,COLORS[2]),('F₂',1.08,.35,COLORS[1]),('F₁',0,-.75,COLORS[0])]:
 ax.text(x,y,text,color=c,fontsize=13,fontweight='bold',ha='center')
ax.set_xlim(-2.5,2.6);ax.set_ylim(-1.65,2.85);ax.set_aspect('equal');ax.axis('off');save(fig,'tetrahedron')
