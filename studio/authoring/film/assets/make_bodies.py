from pathlib import Path
import json, math
import numpy as np
from scipy.ndimage import gaussian_filter,map_coordinates,distance_transform_edt
from PIL import Image,ImageDraw
root=Path(__file__).parent
N=900; C=N/2;R=417
x,y=np.meshgrid((np.arange(N)+.5-C)/R,(C-np.arange(N)-.5)/R)
r=np.hypot(x,y)
z=np.sqrt(np.maximum(0,1-r*r))
rng=np.random.RandomState(91)
def noise(n):
 src=rng.normal(size=(n,n))
 f=np.linspace(0,n-1,N)
 a,b=np.meshgrid(f,f)
 out=map_coordinates(src,[b,a],order=3,mode='reflect')
 return out/out.std()
def write(name,col):
 mask=np.clip((1-r)*R+.5,0,1)
 data=np.dstack((np.clip(col,0,255),mask*255)).astype('uint8')
 im=Image.fromarray(data).resize((600,600),Image.Resampling.LANCZOS)
 im.save(root/(name+'.png'),optimize=True)
def rgb(c):return np.asarray(c,dtype=float)
def mix(a,b,t):
 return np.asarray(a)*(1-t[...,None])+np.asarray(b)*t[...,None]
# Sun photosphere texture, warm from the core to the limb. Close weak contour fields form curved filaments.
coarse=noise(9);mid=noise(32);fine=noise(110);grain=noise(410)
flow=(x*.92+y*.46)*32+np.sin(y*3.75+x*1.6)*3.3+coarse*1.55+mid*.30
fil=np.power(.5+.5*np.cos(flow*2*np.pi),12)
hot=np.clip(.70*z**.6+.12+.04*coarse+.025*mid+.01*fine,0,1)
sun=mix(rgb([205,115,56]),rgb([255,243,208]),hot)
sun+=((fil-.28)*5.8+fine*1.65+grain*1.3)[...,None]*[1,.96,.80]
edge=np.clip((r-.982)/.014,0,1)
sun=mix(sun,rgb([255,224,166]),edge*.78)
write('sun',sun)
# Mask Natural Earth's geographic outlines in equirectangular coordinates, then inverse orthographic map to sphere.
MW,MH=3600,1800
land=Image.new('L',(MW,MH));p=ImageDraw.Draw(land)
def xy(ring):return [((lo+180)/360*(MW-1),(90-la)/180*(MH-1)) for lo,la in ring]
for feat in json.loads((root/'land.geojson').read_text())['features']:
 g=feat['geometry'];polys=g['coordinates'] if g['type']=='MultiPolygon' else [g['coordinates']]
 for poly in polys:
  p.polygon(xy(poly[0]),fill=255)
  for h in poly[1:]:p.polygon(xy(h),fill=0)
phi=np.radians(26);lam=np.radians(116)
lat=np.arcsin(np.clip(y*np.cos(phi)+z*np.sin(phi),-1,1))
lon=(lam+np.arctan2(x,z*np.cos(phi)-y*np.sin(phi))+np.pi)%(2*np.pi)-np.pi
tex=np.asarray(land)/255.
world=map_coordinates(tex,[(np.pi/2-lat)*(MH-1)/np.pi,(lon+np.pi)*(MW-1)/(2*np.pi)],order=1,mode='nearest')
shore=np.exp(-np.abs(distance_transform_edt(world>.5)-distance_transform_edt(world<.5))*.58)
light=np.clip((-.85*x+.18*y+.40*z),0,1)
base=mix(rgb([46,74,83]),rgb([102,141,137]),world)
base+=shore[...,None]*[27,26,20]
co=noise(18)*2+noise(74)*.95
base+=co[...,None]*world[...,None]*[1.8,1.8,1.2]
# Latitude and longitude graticules with a narrow stippled engraved line.
g1=np.abs(np.sin(6*lon));g2=np.abs(np.sin(6*lat))
gr=np.maximum(np.exp(-(g1/.013)**2),np.exp(-(g2/.015)**2))
base=mix(base,rgb([167,183,164]),gr*(.13+.08*(1-world)))
shade=.25+.71*np.sqrt(light)+.07*z
earth=base*shade[...,None]
rim=(np.clip((r-.984)/.014,0,1))*(.37+.58*np.clip(-x,0,1))
earth=mix(earth,rgb([136,166,164]),rim*.82)
write('earth',earth)
# Moon. Basins are foreshortened on the visible globe, and share a terminator with the earth.
low=noise(13);medium=noise(42);high=noise(110);grain=noise(370)
maria=np.clip((-low*.62-medium*.18+z*.18+.18),0,1)
height=np.zeros_like(x);albedo=np.zeros_like(x)
for i in range(370):
 xx=rng.uniform(-1,1);yy=rng.uniform(-1,1);rd=xx*xx+yy*yy
 if rd>.99:continue
 zz=math.sqrt(1-rd)
 rad=rng.uniform(.011,.03) if i>48 else rng.uniform(.043,.13)
 co=math.sqrt(rd+.000001);a=(x-xx)*xx/co+(y-yy)*yy/co;b=-(x-xx)*yy/co+(y-yy)*xx/co
 bound=(np.abs(x-xx)<rad*1.65)&(np.abs(y-yy)<rad*1.65)
 a=a[bound]/max(.24,zz);b=b[bound];d=np.hypot(a,b)/rad
 bowl=np.clip(1-d*d,0,1)
 rim=np.exp(-((d-.96)/.095)**2)
 angle=(a*(-xx/co-.18*yy/co)+b*(yy/co-.18*xx/co))/(rad*d+.00001)
 relief=(-.07*bowl+rim*(.11+.105*angle)+.055*d*angle*bowl)*min(1,rad/.035)
 height[bound]+=relief
 albedo[bound]+=-.04*bowl+.04*np.exp(-((d-1.05)/.16)**2)
ml=np.clip((-.9*x+.19*y+.33*z),0,1)
s=.22+.79*np.sqrt(ml)
v=(.70+.055*low+.025*medium+.022*high+.009*grain-.13*maria+height+albedo)*s
moon=np.stack((v*202,v*202,v*196+1.5),axis=-1)
moon=mix(moon,rgb([118,126,124]),np.clip((r-.987)/.014,0,1)*.46)
write('moon',moon)
print([(p.name,p.stat().st_size) for p in root.glob('*.png')])
