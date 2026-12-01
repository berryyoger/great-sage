import numpy as np
from PIL import Image
from scipy.ndimage import median_filter,gaussian_filter
from pathlib import Path
import os
p=Path(os.environ.get('PRISM_OUTPUT', str(Path(__file__).resolve().parent/'build'))); imgs=[np.asarray(Image.open(p/(n+'.png')).convert('RGBA')) for n in ('red','green','blue')]
alpha=imgs[1][:,:,3]
x=np.stack([a[:,:,i].astype(np.float32) for i,a in enumerate(imgs)],axis=-1)
# Preserve stepped bevels and sharp cut lines while removing Monte Carlo fireflies.
sm=np.stack([median_filter(x[:,:,i],size=3) for i in range(3)],axis=-1)
sm2=np.stack([median_filter(sm[:,:,i],size=5) for i in range(3)],axis=-1)
sm=.30*sm+.70*sm2
# Dispersion stays in the refracted cut edges while broad planes remain silver.
lum=sm@np.array([.2126,.7152,.0722]);rgb=lum[:,:,None]+.67*(sm-lum[:,:,None])
# A gentle S-curve preserves the deep faces and opens the broad silver shoulders.
rgb=np.interp(rgb,[0,15,38,105,170,223,255],[0,14,40,115,190,243,255])
alpha=np.round(gaussian_filter(alpha.astype(float),.36)).astype('uint8')
im=Image.fromarray(np.dstack([np.clip(rgb,0,255).astype('uint8'),alpha]),'RGBA')
box=im.getbbox(); im=im.crop((box[0]-3,box[1]-3,box[2]+3,box[3]+3))
im.save(p/'sage-prism.webp','WEBP',quality=96,method=6,exact=True)
print(im.size)
