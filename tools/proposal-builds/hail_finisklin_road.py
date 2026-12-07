"""Massing of the OBFA planning application (job 2205, 'Hail'), Finisklin Road / Lyons Terrace, beside the Lidl access road.
Local frame: u across the site from the Lidl access road (west) side, v along the site from the Finisklin Road frontage (north),
both metres. Placed with the site-location map's red line (its frame is the PRIME2 clip extent printed on the drawing)."""
import numpy as np, trimesh
O=np.array([1511.89,-2471.05]); V=np.array([-0.394,0.919]); V/=np.linalg.norm(V); U=np.array([V[1],-V[0]])   # U points east-ish
if U[0]<0: U=-U
def mat(rgb,r=0.85): return trimesh.visual.material.PBRMaterial(baseColorFactor=[*rgb,1.0],metallicFactor=0.0,roughnessFactor=r,doubleSided=True)
M={'render':mat((0.90,0.88,0.83)),'brick':mat((0.62,0.38,0.30)),'slate':mat((0.27,0.28,0.31),0.7),'glass':mat((0.15,0.18,0.22),0.25),
   'frame':mat((0.93,0.93,0.92),0.5),'pv':mat((0.10,0.13,0.22),0.3),'door':mat((0.20,0.27,0.30),0.5),'wall':mat((0.55,0.33,0.27))}
geo={k:[] for k in M}
def tw(P):    # (u, v, OD) -> (x, OD, z) borough, as the proposals page expects
    P=np.asarray(P,float); xz=O+np.outer(P[:,0],U)+np.outer(P[:,1],V); return np.c_[xz[:,0],P[:,2],xz[:,1]]
def add(Vs,F,key): geo[key].append(trimesh.Trimesh(tw(Vs),F,process=False))
def prism(u0,v0,u1,v1,z0,z1,key):
    b=trimesh.creation.box(extents=[u1-u0,v1-v0,z1-z0]); b.apply_translation([(u0+u1)/2,(v0+v1)/2,(z0+z1)/2]); add(b.vertices,b.faces,key)
def roof(u0,v0,u1,v1,ze,zr,ridge_along_v,ov=0.25,key='slate'):
    u0-=ov;u1+=ov;v0-=ov;v1+=ov
    if ridge_along_v:
        m=(u0+u1)/2; P=[(u0,v0,ze),(u0,v1,ze),(m,v1,zr),(m,v0,zr),(u1,v0,ze),(u1,v1,ze)]
    else:
        m=(v0+v1)/2; P=[(u0,v0,ze),(u1,v0,ze),(u1,m,zr),(u0,m,zr),(u0,v1,ze),(u1,v1,ze)]
    add(P,[(0,1,2),(0,2,3),(3,2,5),(3,5,4)],key)
def gables(u0,v0,u1,v1,ze,zr,ridge_along_v,key):
    if ridge_along_v:
        m=(u0+u1)/2
        for v in (v0,v1): add([(u0,v,ze),(u1,v,ze),(m,v,zr)],[(0,1,2)],key)
    else:
        m=(v0+v1)/2
        for u in (u0,u1): add([(u,v0,ze),(u,v1,ze),(u,m,zr)],[(0,1,2)],key)
def block(u0,v0,u1,v1,base,ze,zr,along_v,key):
    prism(u0,v0,u1,v1,base,ze,key); roof(u0,v0,u1,v1,ze,zr,along_v); gables(u0,v0,u1,v1,ze,zr,along_v,key)
def windows(side,u0,v0,u1,v1,floors,cols,w=1.0,h=1.5,door=None,sash=False):
    """side: 'W','E' (faces at u0/u1) or 'N','S' (faces at v0/v1); floors: list of cill levels OD; cols: positions along the face (m)"""
    for fi,z in enumerate(floors):
        for i,c in enumerate(cols):
            isdoor = door is not None and fi==0 and i in door
            hh = 2.3 if isdoor else (h*1.25 if sash and fi==0 else h); zz = floors[0]-0.75 if isdoor else z
            key='door' if isdoor else 'glass'; t=0.08
            if side=='W': prism(u0-t,v0+c-w/2,u0+0.01,v0+c+w/2,zz,zz+hh,key); prism(u0-0.12,v0+c-w/2-0.08,u0+0.01,v0+c+w/2+0.08,zz-0.12,zz,'frame')
            if side=='E': prism(u1-0.01,v0+c-w/2,u1+t,v0+c+w/2,zz,zz+hh,key); prism(u1-0.01,v0+c-w/2-0.08,u1+0.12,v0+c+w/2+0.08,zz-0.12,zz,'frame')
            if side=='N': prism(u0+c-w/2,v0-t,u0+c+w/2,v0+0.01,zz,zz+hh,key); prism(u0+c-w/2-0.08,v0-0.12,u0+c+w/2+0.08,v0+0.01,zz-0.12,zz,'frame')
            if side=='S': prism(u0+c-w/2,v1-0.01,u0+c+w/2,v1+t,zz,zz+hh,key); prism(u0+c-w/2-0.08,v1-0.01,u0+c+w/2+0.08,v1+0.12,zz-0.12,zz,'frame')
# ---------------------------------------------------------------- A: the protected end-of-terrace house on Finisklin Road (3 storeys, rendered)
A=(1.26,0.0,12.12,8.85); block(*A,2.6,13.27,16.07,False,'render')
windows('N',*A,[4.2,7.3,10.4],[1.3,3.4,6.6,8.9],w=1.05,h=1.9,door=[2],sash=True)
windows('W',*A,[5.3],[4.4],w=0.8,h=3.6)                                   # tall arched stair window on the gable
for u in (A[0]+0.2,A[2]-0.2): prism(u-0.45 if u>6 else u-0.2,3.6,u+0.2 if u<6 else u+0.45,5.3,15.5,17.6,'render')   # gable chimney stacks
# ---------------------------------------------------------------- B: two-storey rendered wing (unit 02), ridge along the site
B=(1.9,8.85,7.9,20.0); block(*B,2.8,9.99,12.41,True,'render')
windows('W',*B,[4.3,7.2],[2.0,4.6,7.6,9.9],w=1.0,h=1.4,door=[2])
prism(4.6,13.6,5.3,14.3,11.4,13.2,'render')                                # chimney
# ---------------------------------------------------------------- C: two-storey mews (unit 03), gable to the access road
C=(1.9,20.0,10.8,25.95); block(*C,3.0,8.96,11.10,False,'render')
windows('W',*C,[4.4,7.0],[3.0],w=0.9,h=1.2)
prism(1.9,20.5,2.6,21.4,10.0,12.2,'render')                                  # chimney at the gable
# PV on the south-facing slope of the mews (as the finishes notes)
P=[(2.4,23.0,10.05),(10.3,23.0,10.05),(10.3,25.6,9.12),(2.4,25.6,9.12)]
add([(u,v,z+0.06) for u,v,z in P],[(0,1,2),(0,2,3)],'pv')
# courtyard wall (top ~6.32) between the mews and the new extension
prism(1.9,25.95,2.25,28.5,3.2,6.32,'wall')
# ---------------------------------------------------------------- E: new two-storey brick block (unit 04)
E=(2.0,28.5,8.4,35.6); block(*E,3.6,9.50,11.78,True,'brick')
windows('W',*E,[4.9,7.6],[1.6,3.6,5.6],w=0.9,h=1.5,door=[1])
# ---------------------------------------------------------------- F: new three-storey brick block (units 05-12), gable to the Lidl car park
F=(2.0,35.6,10.55,51.9); block(*F,3.9,13.07,16.10,True,'brick')
windows('W',*F,[5.1,8.0,10.9],[1.4,3.4,5.6,10.6,12.6,14.6],w=1.0,h=1.6,door=[1,4])
windows('E',*F,[5.1,8.0,10.9],[2.0,5.5,9.0,12.5],w=1.6,h=2.0)
windows('S',*F,[8.0,10.9],[2.0,6.55],w=0.9,h=1.4)
# decorative projecting brick panel on the south gable (shown as a darker inset)
prism(3.3,51.9,9.25,52.02,9.0,14.4,'wall')
# PV on the east-facing slope of the three-storey block (over units 10 and 11)
add([(u,v,z+0.06) for u,v,z in [(6.6,37.0,15.9),(6.6,45.0,15.9),(10.3,45.0,13.3),(10.3,37.0,13.3)]],[(0,1,2),(0,2,3)],'pv')
# rear courtyard boundary (translucent brick, raised) facing the Lidl car park, along the south-east
prism(10.55,40.0,12.9,40.25,3.9,6.0,'wall'); prism(12.65,40.0,12.9,51.9,3.9,6.0,'wall'); prism(10.55,51.65,12.9,51.9,3.9,6.0,'wall')
sc=trimesh.Scene()
for k,ms in geo.items():
    if ms: m=trimesh.util.concatenate(ms); m.visual=trimesh.visual.TextureVisuals(material=M[k]); sc.add_geometry(m,node_name=k,geom_name=k)
sc.export('Hail_Finisklin_Road_Application.glb')
print('tris',sum(len(g.faces) for g in sc.geometry.values()),'bounds',sc.bounds.round(1))
