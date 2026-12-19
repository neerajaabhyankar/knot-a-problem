"""Exact arithmetic certificate for the 24-vertex tetrahedral link.
Requires only Python 3 standard library. Usage: python verify.py

Crossing 0,...,17 are numbered lexicographically by the two 3D edges
that cross after projecting away along d=(-10,200,-1), with components
K2, K3, K4 in that order; all segment parameters are rational.
"""
from fractions import Fraction as Q
from itertools import combinations
from pathlib import Path
import json
R=[[tuple(map(int,p)) for p in c] for c in json.loads((Path(__file__).parent/'link.json').read_text())['rings']]
assert len(R)==4 and all(len(c)==6 for c in R)

def dot(a,b):return sum(x*y for x,y in zip(a,b))
def sub(a,b):return tuple(x-y for x,y in zip(a,b))
def cross(a,b):return (a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0])
def det(a,b):return a[0]*b[1]-a[1]*b[0]
def rot(a):return(a[2],a[0],a[1])
def half(a,i):return (a[0],-a[1],-a[2]) if i==1 else (-a[0],a[1],-a[2]) if i==2 else (-a[0],-a[1],a[2])
assert R[0]==[p for pq in zip([R[0][0],rot(R[0][0]),rot(rot(R[0][0]))],[R[0][1],rot(R[0][1]),rot(rot(R[0][1]))]) for p in pq]
for i in range(1,4):assert R[i]==[half(p,i) for p in R[0]]

E=[(c,j,R[c][j],R[c][(j+1)%6]) for c in range(4) for j in range(6)]
# Exact segment-intersection check for all non-neighbouring pairs.
for (ci,ei,p,p1),(cj,ej,q,q1) in combinations(E,2):
 if ci==cj and (ei-ej)%6 in (0,1,5):continue
 u=sub(p1,p);v=sub(q1,q);h=sub(q,p);n=cross(u,v)
 if n==(0,0,0):
  assert cross(h,u)!=(0,0,0), 'Collinear edges: check separately'
 elif dot(h,n)==0:
  # If coplanar, solve in two coordinates; intersection interior is forbidden.
  for a,b in combinations(range(3),2):
   den=u[a]*v[b]-u[b]*v[a]
   if den:
    t=Q(h[a]*v[b]-h[b]*v[a],den)
    s=Q(h[a]*u[b]-h[b]*u[a],den)
    assert not (0<=t<=1 and 0<=s<=1), ('intersection',ci,ei,cj,ej)
    break
print('PASS: all four polygons embedded and mutually disjoint.')

# Integer-valued coordinates on screen: kernel is exactly d=(-10,200,-1).
U=(20,1,0);V=(-1,20,4010);D=(-10,200,-1)
assert dot(U,D)==dot(V,D)==0

def proj(p):return (dot(U,p),dot(V,p))

def crossings():
 X=[];W={1:[],2:[],3:[]}
 for ii,jj in combinations(range(6,24),2):
  ci,ei,p,p1=E[ii];cj,ej,q,q1=E[jj]
  if ci==cj and (ei-ej)%6 in (0,1,5):continue
  a,b,c,d=map(proj,(p,p1,q,q1));u=sub(b,a);v=sub(d,c);h=sub(c,a);den=det(u,v)
  if den==0:continue
  t=Q(det(h,v),den);s=Q(det(h,u),den)
  if not(0<t<1 and 0<s<1):continue
  first=dot(D,p)+t*dot(D,sub(p1,p));second=dot(D,q)+s*dot(D,sub(q1,q))
  assert first!=second
  over=ci if first>second else cj
  sign=1 if den*(first-second)>0 else -1
  ix=len(X);X.append(dict(no=ix,edges=(ii,jj),pair=(ci,cj),over=over,sign=sign))
  W[ci].append((ei+t,ix));W[cj].append((ej+s,ix))
 return X,{c:[ix for _,ix in sorted(w)] for c,w in W.items()}
X,W=crossings();assert len(X)==18
assert W=={
 1:[2,1,3,0,4,5,7,6,9,10,8,13,11,12],
 2:[4,0,14,1,11,15,16,17,8,5],
 3:[6,9,16,15,12,2,14,3,13,17,10,7]}
print('PASS: 18 crossings in projection of K2 + K3 + K4.')

M={x['no']:x for x in X}
def is_adjacent(w,a,b):return any((w[i],w[(i+1)%len(w)]) in [(a,b),(b,a)] for i in range(len(w)))
def II(a,b):
 global W
 assert M[a]['pair']==M[b]['pair'] and M[a]['over']==M[b]['over'] and M[a]['sign']==-M[b]['sign']
 assert all(is_adjacent(w,a,b) for w in W.values() if a in w)
 W={k:[x for x in w if x not in(a,b)] for k,w in W.items()}
def III(a,b,c):
 global W
 ids=(a,b,c);P=[M[x] for x in ids];assert {tuple(p['pair']) for p in P}=={(1,2),(1,3),(2,3)}
 levels={k:0 for k in range(1,4)}
 for p in P:levels[p['over']]+=1
 assert set(levels.values())=={0,1,2}
 for k,w in W.items():
  chosen=[x for x in ids if x in w];assert len(chosen)==2 and is_adjacent(w,*chosen)
  ia=w.index(chosen[0]);ib=w.index(chosen[1]);w[ia],w[ib]=w[ib],w[ia]

for c,d in [(4,5),(6,9),(7,10),(0,8),(15,16)]:II(c,d)
assert W=={1:[2,1,3,13,11,12],2:[14,1,11,17],3:[12,2,14,3,13,17]}
III(1,2,14)
II(2,3)
assert W=={1:[1,13,11,12],2:[1,14,11,17],3:[12,14,13,17]}
for k,w in W.items():
 over=[M[c]['over']==k for c in w]
 assert over==[over[0],not over[0],over[0],not over[0]], (k,over)
assert sorted([tuple(M[c]['pair']) for c in sorted(set(sum(W.values(),[])))])==[(1,2)]*2+[(1,3)]*2+[(2,3)]*2
print('PASS: 5 Reidemeister II, 1 III, 1 II leave the standard alternating 6-crossing Borromean diagram.')
print('Final crossing words:',W)
print('Over: K3 over K2; K2 over K4; K4 over K3 (twice per pair).')
