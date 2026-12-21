import numpy as np, struct, json

CT = {5120:('b',1),5121:('B',1),5122:('h',2),5123:('H',2),5125:('I',4),5126:('f',4)}
NCOMP = {'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}

class Glb:
    def __init__(self, extras=None):
        self.bin=bytearray(); self.views=[]; self.accessors=[]; self.meshes=[]
        self.nodes=[]; self.materials=[]; self.images=[]; self.textures=[]; self.samplers=[]
        self.extras=extras or {}
    def _align(self):
        while len(self.bin)%4: self.bin.append(0)
    def view(self, data, target=None):
        self._align(); off=len(self.bin); self.bin+=data
        v={'buffer':0,'byteOffset':off,'byteLength':len(data)}
        if target: v['target']=target
        self.views.append(v); return len(self.views)-1
    def accessor(self, arr, comp, type_, target=None, minmax=False):
        data=arr.tobytes()
        vi=self.view(data, target)
        a={'bufferView':vi,'componentType':comp,'count':int(arr.shape[0]),'type':type_}
        if minmax:
            a['min']=[float(x) for x in arr.min(axis=0)]
            a['max']=[float(x) for x in arr.max(axis=0)]
        self.accessors.append(a); return len(self.accessors)-1
    def image(self, path, mime='image/png'):
        data=open(path,'rb').read(); vi=self.view(data)
        self.images.append({'bufferView':vi,'mimeType':mime}); return len(self.images)-1
    def sampler(self):
        self.samplers.append({'magFilter':9729,'minFilter':9987,'wrapS':10497,'wrapT':10497})
        return len(self.samplers)-1
    def texture(self, image_idx, sampler_idx):
        self.textures.append({'sampler':sampler_idx,'source':image_idx}); return len(self.textures)-1
    def material(self, m):
        self.materials.append(m); return len(self.materials)-1
    def mesh(self, name, V, N, tris, material, UV=None):
        attrs={'POSITION':self.accessor(V.astype('<f4'),5126,'VEC3',34962,True),
               'NORMAL':self.accessor(N.astype('<f4'),5126,'VEC3',34962)}
        if UV is not None:
            attrs['TEXCOORD_0']=self.accessor(UV.astype('<f4'),5126,'VEC2',34962)
        idx=tris.astype('<u4').reshape(-1)
        prim={'attributes':attrs,'indices':self.accessor(idx,5125,'SCALAR',34963),'material':material}
        self.meshes.append({'name':name,'primitives':[prim]}); return len(self.meshes)-1
    def node(self, name, mesh_idx):
        self.nodes.append({'name':name,'mesh':mesh_idx}); return len(self.nodes)-1
    def write(self, path, generator='vestra-build-mannequin'):
        js={'asset':{'version':'2.0','generator':generator},
            'scene':0,'scenes':[{'nodes':list(range(len(self.nodes)))}],
            'nodes':self.nodes,'meshes':self.meshes,'materials':self.materials,
            'accessors':self.accessors,'bufferViews':self.views,
            'buffers':[{'byteLength':len(self.bin)}]}
        if self.images: js['images']=self.images
        if self.textures: js['textures']=self.textures
        if self.samplers: js['samplers']=self.samplers
        if self.extras: js['extras']=self.extras
        jb=json.dumps(js,separators=(',',':')).encode()
        while len(jb)%4: jb+=b' '
        b=bytes(self.bin)
        while len(b)%4: b+=b'\0'
        total=12+8+len(jb)+8+len(b)
        out=struct.pack('<III',0x46546C67,2,total)
        out+=struct.pack('<II',len(jb),0x4E4F534A)+jb
        out+=struct.pack('<II',len(b),0x004E4942)+b
        open(path,'wb').write(out)
        return len(out)
