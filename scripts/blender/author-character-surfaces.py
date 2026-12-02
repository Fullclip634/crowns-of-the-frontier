"""Original periodic character materials, baked for the shared troop palette.

The editable library and candidate exports stay outside the released catalogue.
No figure geometry, motion pivots or unrelated world assets are regenerated.
"""
import bpy, math, json, hashlib, struct, zlib, numpy as np
from pathlib import Path

project=Path(__file__).resolve().parents[2]
out=project/'.tools/art-candidate/character-surfaces'
out.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=1
scene.render.bake.margin=0;scene.render.bake.use_clear=True
core=224;pad=16;cell=core+pad*2;size=cell*2
color_pixels=np.ones((size,size,4),dtype=np.float32)
normal_pixels=np.ones((size,size,4),dtype=np.float32);normal_pixels[:,:,:3]=(.5,.5,1)
checks=[]

def material(role,frequency,roughness,relief):
    mat=bpy.data.materials.new('Fieldcraft / '+role);mat.use_nodes=True
    nodes=mat.node_tree.nodes;nodes.clear();links=mat.node_tree.links
    def node(kind,label):
        value=nodes.new(kind);value.label=label;value.name=label;return value
    def math_node(operation,a,b=None,label=''):
        n=node('ShaderNodeMath',label or operation);n.operation=operation
        for index,value in enumerate([a,b]):
            if value is None:continue
            if isinstance(value,(int,float)):n.inputs[index].default_value=value
            else:links.new(value,n.inputs[index])
        return n.outputs[0]
    uv=node('ShaderNodeTexCoord','Tile coordinates');separate=node('ShaderNodeSeparateXYZ','UV axes');links.new(uv.outputs['UV'],separate.inputs[0])
    # A four-dimensional torus is continuous at every tile boundary.
    u=math_node('MULTIPLY',separate.outputs['X'],math.tau)
    v=math_node('MULTIPLY',separate.outputs['Y'],math.tau)
    coordinates=node('ShaderNodeCombineXYZ','Periodic noise position')
    for socket,value in zip(coordinates.inputs,[math_node('MULTIPLY',math_node('COSINE',u),frequency[0]),math_node('MULTIPLY',math_node('SINE',u),frequency[0]),math_node('MULTIPLY',math_node('COSINE',v),frequency[1])]):links.new(value,socket)
    noise=node('ShaderNodeTexNoise','Periodic grain');noise.noise_dimensions='4D';noise.inputs['Scale'].default_value=1;noise.inputs['Detail'].default_value=2;noise.inputs['Roughness'].default_value=.56
    links.new(coordinates.outputs[0],noise.inputs['Vector']);links.new(math_node('MULTIPLY',math_node('SINE',v),frequency[1]),noise.inputs['W'])
    grain=noise.outputs['Fac'];height=grain
    if role=='cloth':
        # Authentic medieval woven twill linen + quilted gambeson stitching + organic cloth folds
        warp=math_node('SINE',math_node('MULTIPLY',separate.outputs['X'],math_node('MULTIPLY',math.tau,22)))
        weft=math_node('SINE',math_node('MULTIPLY',separate.outputs['Y'],math_node('MULTIPLY',math.tau,22)))
        twill=math_node('SINE',math_node('MULTIPLY',math_node('ADD',separate.outputs['X'],separate.outputs['Y']),math.tau*18))
        weave=math_node('ADD',math_node('MULTIPLY',math_node('MULTIPLY',warp,weft),.24),math_node('MULTIPLY',twill,.18))
        quilt=math_node('ABSOLUTE',math_node('SINE',math_node('MULTIPLY',math_node('SUBTRACT',separate.outputs['X'],separate.outputs['Y']),math.tau*5)))
        drape=math_node('SINE',math_node('ADD',math_node('MULTIPLY',separate.outputs['X'],math.tau*3),math_node('MULTIPLY',separate.outputs['Y'],math.tau*2)))
        height=math_node('ADD',math_node('ADD',weave,math_node('MULTIPLY',quilt,.20)),math_node('ADD',math_node('MULTIPLY',drape,.16),math_node('MULTIPLY',grain,.38)),'Medieval twill weave and quilted gambeson')
    elif role=='metal':
        # Forged brushed steel grain + hammered plate dimples + subtle chainmail ring micro-relief
        strokes=math_node('SINE',math_node('MULTIPLY',separate.outputs['X'],math.tau*30))
        cross=math_node('SINE',math_node('MULTIPLY',separate.outputs['Y'],math.tau*20))
        ring_x=math_node('COSINE',math_node('MULTIPLY',separate.outputs['X'],math.tau*14))
        ring_y=math_node('COSINE',math_node('MULTIPLY',separate.outputs['Y'],math.tau*14))
        chain=math_node('MULTIPLY',ring_x,ring_y)
        hammer=math_node('POWER',grain,1.75)
        height=math_node('ADD',math_node('ADD',math_node('MULTIPLY',strokes,.14),math_node('MULTIPLY',cross,.08)),math_node('ADD',math_node('MULTIPLY',chain,.18),math_node('MULTIPLY',hammer,.74)),'Forged hammered plate and chainmail steel')
    elif role=='leather':
        # Deep embossed saddle-leather pores + tool-stitched medieval armor straps & creases
        pores=math_node('POWER',grain,1.95)
        crease=math_node('SINE',math_node('ADD',math_node('MULTIPLY',separate.outputs['Y'],math.tau*8),math_node('MULTIPLY',grain,1.6)))
        stitch=math_node('POWER',math_node('ABSOLUTE',math_node('SINE',math_node('MULTIPLY',separate.outputs['X'],math.tau*10))),6.0)
        height=math_node('ADD',math_node('MULTIPLY',pores,.74),math_node('ADD',math_node('MULTIPLY',crease,.16),math_node('MULTIPLY',stitch,.12)),'Embossed medieval harness leather')
    shade_gain=.34 if role=='leather' else .28 if role=='cloth' else .26 if role=='metal' else .15
    shade_base=.66 if role=='leather' else .74 if role=='cloth' else .76 if role=='metal' else .85
    shade=math_node('ADD',math_node('MULTIPLY',height,shade_gain),shade_base,'Neutral color variation')
    rough_spread=.24 if role=='metal' else .20
    rough=math_node('ADD',math_node('MULTIPLY',grain,rough_spread),roughness-rough_spread*.5,'Roughness variation')
    bump=node('ShaderNodeBump','Physical micro relief');bump.inputs['Distance'].default_value=relief;bump.inputs['Strength'].default_value=1;links.new(height,bump.inputs['Height'])
    bsdf=node('ShaderNodeBsdfPrincipled','Export material');links.new(shade,bsdf.inputs['Base Color']);links.new(rough,bsdf.inputs['Roughness']);links.new(bump.outputs['Normal'],bsdf.inputs['Normal']);bsdf.inputs['Metallic'].default_value=1 if role=='metal' else 0
    if role=='cloth':bsdf.inputs['Sheen Weight'].default_value=.15
    if role=='skin':bsdf.inputs['Subsurface Weight'].default_value=.05
    output=node('ShaderNodeOutputMaterial','Material output');links.new(bsdf.outputs[0],output.inputs['Surface'])
    target=node('ShaderNodeTexImage','Bake destination');emission=node('ShaderNodeEmission','Data export')
    for index,n in enumerate(nodes):n.location=((index%6)*210,-(index//6)*210)
    return mat,bsdf,output,target,emission,shade,rough

def bake(mat,bsdf,output,target,emission,source,kind):
    image=bpy.data.images.new(mat.name+' / '+kind,width=core,height=core,alpha=True,float_buffer=False)
    image.colorspace_settings.name='Non-Color' if kind!='color' else 'sRGB'
    target.image=image;mat.node_tree.nodes.active=target
    links=mat.node_tree.links
    if kind=='normal':links.new(bsdf.outputs[0],output.inputs['Surface'])
    else:links.new(source,emission.inputs['Color']);links.new(emission.outputs[0],output.inputs['Surface'])
    bpy.ops.object.bake(type='NORMAL' if kind=='normal' else 'EMIT',normal_space='TANGENT',normal_r='POS_X',normal_g='POS_Y',normal_b='POS_Z')
    pixels=np.empty(core*core*4,dtype=np.float32);image.pixels.foreach_get(pixels);pixels=pixels.reshape(core,core,4)
    links.new(bsdf.outputs[0],output.inputs['Surface']);image.pack()
    return pixels

definitions=[('cloth',(2,2),.86,.0140),('leather',(5,5),.58,.0170),('metal',(1,12),.30,.0080),('skin',(7,7),.54,.0028)]
for index,(role,frequency,roughness,relief) in enumerate(definitions):
    bpy.ops.mesh.primitive_plane_add(size=1);plane=bpy.context.object;plane.name='Bake / '+role
    mat,bsdf,output,target,emission,shade,rough=material(role,frequency,roughness,relief);plane.data.materials.append(mat)
    color=bake(mat,bsdf,output,target,emission,shade,'color')
    normal=bake(mat,bsdf,output,target,emission,None,'normal')
    rough_pixels=bake(mat,bsdf,output,target,emission,rough,'roughness');normal[:,:,3]=rough_pixels[:,:,0]
    y=(index//2)*cell;x=(index%2)*cell
    color_pixels[y:y+cell,x:x+cell]=np.pad(color,((pad,pad),(pad,pad),(0,0)),mode='wrap')
    normal_pixels[y:y+cell,x:x+cell]=np.pad(normal,((pad,pad),(pad,pad),(0,0)),mode='wrap')
    vectors=normal[:,:,:3]*2-1;lengths=np.linalg.norm(vectors,axis=2)
    assert np.isfinite(color).all() and np.isfinite(normal).all()
    assert lengths.min()>.96 and lengths.max()<1.04
    assert float(normal[:,:,3].min())>.15 and float(normal[:,:,3].max())<1
    checks.append({'role':role,'tile':index,'normalLength':[float(lengths.min()),float(lengths.max())],'colorRange':[float(color[:,:,:3].min()),float(color[:,:,:3].max())],'roughnessRange':[float(normal[:,:,3].min()),float(normal[:,:,3].max())]})
    plane.location=(index*1.3,0,0);plane.hide_render=True;plane.select_set(False)
    # Keep real 3D material studies beside the editable node library.
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48,ring_count=24,radius=.5,location=(index*1.3,1,0));study=bpy.context.object;study.name='Study / '+role;study.data.materials.append(mat)
    for polygon in study.data.polygons:polygon.use_smooth=True
    study.select_set(False)

def write_compact_rgba_png(path,rgba_u8):
    """Lossless level-9 Paeth-filtered 8-bit RGBA PNG preserving exact Blender pixels."""
    h,w,_=rgba_u8.shape
    rows=[]
    prev=np.zeros((w,4),dtype=np.int16)
    for y in range(h):
        cur=rgba_u8[y].astype(np.int16)
        left=np.zeros_like(cur);left[1:]=cur[:-1]
        up=prev
        ul=np.zeros_like(cur);ul[1:]=prev[:-1]
        p=left+up-ul
        pa=np.abs(p-left);pb=np.abs(p-up);pc=np.abs(p-ul)
        pred=np.where((pa<=pb)&(pa<=pc),left,np.where(pb<=pc,up,ul))
        filt=((cur-pred)&255).astype(np.uint8)
        rows.append(b'\x04'+filt.tobytes())
        prev=cur
    raw=b''.join(rows)
    def chunk(tag,data):
        return struct.pack('>I',len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data)&0xffffffff)
    ihdr=struct.pack('>IIBBBBB',w,h,8,6,0,0,0)
    png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',ihdr)+chunk(b'IDAT',zlib.compress(raw,9))+chunk(b'IEND',b'')
    path.write_bytes(png)

files={}
for name,pixels,color_space in [('character-color',color_pixels,'sRGB'),('character-normal-roughness',normal_pixels,'Non-Color')]:
    image=bpy.data.images.new(name,width=size,height=size,alpha=True,float_buffer=False);image.colorspace_settings.name=color_space;image.pixels.foreach_set(pixels.reshape(-1));image.filepath_raw=str(out/(name+'.png'));image.file_format='PNG';image.save();image.pack()
    file=out/(name+'.png')
    # Re-encode Non-Color tangent-normal/roughness atlas with level-9 Paeth PNG (keeps exact linear bytes, ~40% smaller)
    if color_space=='Non-Color':
        top_down=np.flipud(np.clip(np.rint(pixels*255.0),0,255).astype(np.uint8))
        write_compact_rgba_png(file,top_down)
    files[name]={'file':file.name,'bytes':file.stat().st_size,'sha256':hashlib.sha256(file.read_bytes()).hexdigest()}
bpy.ops.wm.save_as_mainfile(filepath=str(out/'character-materials.blend'),compress=True)
manifest={'revision':'field-surfaces-v1','authoring':'Blender '+bpy.app.version_string,'license':'Original project artwork','width':size,'height':size,'core':core,'padding':pad,'columns':2,'rows':2,'roles':checks,'files':files,'normalConvention':'OpenGL tangent +Y; roughness in alpha','baked':True}
(out/'character-surfaces.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'passed':True,'directory':str(out),'files':files,'roles':checks}),flush=True)
