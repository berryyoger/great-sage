import bpy, math, sys
from mathutils import Vector
from math import sin,cos,pi
b=bpy
b.ops.wm.read_factory_settings(use_empty=True)
scene=b.context.scene; scene.render.engine='CYCLES';scene.cycles.samples=110
scene.cycles.use_denoising=False;scene.cycles.max_bounces=16;scene.cycles.transmission_bounces=14;scene.cycles.glossy_bounces=12
scene.cycles.transparent_max_bounces=12;scene.render.film_transparent=True
scene.render.resolution_x=660;scene.render.resolution_y=820;scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'
scene.world=b.data.worlds.new('Black studio');scene.world.use_nodes=True
world=scene.world.node_tree.nodes.get('Background');world.inputs[0].default_value=(.04,.047,.06,1);world.inputs[1].default_value=.28
def aim(obj,where):obj.rotation_euler=(Vector(where)-obj.location).to_track_quat('-Z','Y').to_euler()
cam=b.data.cameras.new('Product camera');o=b.data.objects.new('Camera',cam);scene.collection.objects.link(o);o.location=(1.44,-4.32,.936);aim(o,(0,0,0));cam.type='PERSP';cam.lens=57;scene.camera=o
# Deliberately unequal upper and lower cuts, opposed points and a few long uninterrupted windows.
rings=[]; vertices=[]; polys=[]; ids=[]
def ring(z,r,offset,skewx=0,skewy=0,distort=0):
 indices=[]
 for i,rad in enumerate([.98,1.06,.97,1.0,.94,1.08,.96]):
  a=offset+2*pi*i/7;xx=r*rad*cos(a);yy=r*rad*sin(a)
  indices.append(len(vertices));vertices.append((xx+skewx,yy+skewy,z+distort*(.75*cos(a)-.25*sin(a))))
 return indices
# Main body is hand-cut with two steps on the shoulder and an asymmetric pavilion.
top=len(vertices);vertices.append((.07,.01,1.23))
upper=ring(.56,.405,.04,-.01,0,.12)
shoulder=ring(.38,.475,.105,-.013,0,.11)
lower=ring(-.30,.456,.30,.03,0,.085)
bevel=ring(-.36,.438,.30,.033,0,.07)
bottom=len(vertices);vertices.append((-.09,.025,-1.23))
for i in range(7):
 j=(i+1)%7
 for f in [(top,upper[i],upper[j]),(upper[i],shoulder[i],shoulder[j]),(upper[i],shoulder[j],upper[j]),(shoulder[i],lower[i],lower[j]),(shoulder[i],lower[j],shoulder[j]),(lower[i],bevel[i],bevel[j],lower[j]),(bevel[i],bottom,bevel[j])]:
  polys.append(f)
me=b.data.meshes.new('Optical cut');me.from_pydata(vertices,[],polys);me.update()
cr=b.data.objects.new('Prism',me);scene.collection.objects.link(cr);cr.rotation_euler=(.065,-.19,-.34)
glass=b.data.materials.new('Optical glass');glass.use_nodes=True;g=glass.node_tree;g.nodes.clear();out=g.nodes.new('ShaderNodeOutputMaterial')
node=g.nodes.new('ShaderNodeBsdfGlass');node.inputs['Color'].default_value=(.979,.987,1,1);node.inputs['IOR'].default_value=1.521;node.inputs['Roughness'].default_value=.020
g.links.new(node.outputs[0],out.inputs['Surface'])
vol=g.nodes.new('ShaderNodeVolumeAbsorption');vol.inputs['Color'].default_value=(.65,.76,.82,1);vol.inputs['Density'].default_value=.11;g.links.new(vol.outputs[0],out.inputs['Volume'])
me.materials.append(glass)
mod=cr.modifiers.new('Polished chamfers','BEVEL');mod.width=.005;mod.segments=2;mod.affect='EDGES'
# Emissive softboxes in several sizes leave black gaps between their reflections.
def card(name,pos,x,y,strength,col,roll=0):
 b.ops.mesh.primitive_plane_add(size=2,location=pos);o=b.context.object;o.name=name;aim(o,(0,0,0));o.rotation_euler.rotate_axis('Z',roll);o.scale=(x/2,y/2,1);o.visible_camera=False
 mat=b.data.materials.new(name);mat.use_nodes=True;nt=mat.node_tree;nt.nodes.clear();em=nt.nodes.new('ShaderNodeEmission');em.inputs['Color'].default_value=(*col,1);em.inputs['Strength'].default_value=strength
 uv=nt.nodes.new('ShaderNodeTexCoord');sub=nt.nodes.new('ShaderNodeVectorMath');sub.operation='SUBTRACT';sub.inputs[1].default_value=(.5,.5,0);nt.links.new(uv.outputs['UV'],sub.inputs[0]);dist=nt.nodes.new('ShaderNodeVectorMath');dist.operation='LENGTH';nt.links.new(sub.outputs[0],dist.inputs[0]);r=nt.nodes.new('ShaderNodeValToRGB');r.color_ramp.elements[0].position=.17;r.color_ramp.elements[0].color=(strength,strength,strength,1);r.color_ramp.elements[1].position=.69;r.color_ramp.elements[1].color=(.02,.02,.02,1);nt.links.new(dist.outputs['Value'],r.inputs[0]);nt.links.new(r.outputs[0],em.inputs['Strength'])
 op=nt.nodes.new('ShaderNodeOutputMaterial');nt.links.new(em.outputs[0],op.inputs['Surface']);o.data.materials.append(mat)
card('Broad pearl left',(-3,-2,2.4),3.3,5.8,5.7,(1,.985,.96),-.25)
card('Ribbon right',(3,-.25,.8),1.5,5,4.8,(.91,.95,1),.15)
card('High window',(1.2,1,3.5),4.4,2.4,5.2,(.91,.96,1),.6)
card('Back longbox',(-2.3,3,-1),2.2,5,3.4,(.92,.95,1),-.3)
card('Floor',(0,1.2,-3.4),2.5,2.8,2.5,(.94,.90,.85),.5)
card('Soft right fill',(2,2,-2),4.1,4.6,1.4,(.86,.91,1),.15)
card('Soft left fill',(-3,0,-2),3.6,2.2,1.1,(.91,.95,1),.6)
card('Sliver',(-1.0,-3.5,.5),.13,4,9,(.99,.97,.95),.34)
card('Right slit',(2,3,1),.38,3.4,5,(1,1,1),-.3)
scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA'
import os
scene.cycles.samples=int(os.environ.get('PRISM_SAMPLES','42'));scene.render.resolution_percentage=int(os.environ.get('PRISM_PCT','100'))
node.inputs['IOR'].default_value=float(os.environ.get('PRISM_IOR','1.521'))
cr.rotation_euler.z+=float(os.environ.get('PRISM_TURN','0'))
from pathlib import Path
output = Path(os.environ.get('PRISM_OUTPUT', str(Path(__file__).resolve().parent/'build')))
output.mkdir(parents=True, exist_ok=True)
scene.render.filepath=str(output / (os.environ.get('PRISM_NAME','master')+'.png'))
b.ops.render.render(write_still=True)
