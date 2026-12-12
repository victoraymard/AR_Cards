#!/usr/bin/env python3
"""Convertit un modèle OBJ texturé en GLB léger pour le web, sans dépendance.

Usage : python3 tools/obj_to_glb.py modele.obj texture.jpg sortie.glb

Une seule texture JPEG pour tout le modèle. Positions quantifiées sur 16 bits,
normales sur 8 bits (extension KHR_mesh_quantization, gérée par Three.js).
"""
import json
import math
import struct
import sys
from array import array


def read_obj(path):
    pos, uvs, normals, tris = [], [], [], []
    with open(path, encoding='utf-8', errors='ignore') as f:
        for line in f:
            p = line.split()
            if not p:
                continue
            if p[0] == 'v':
                pos.append(tuple(map(float, p[1:4])))
            elif p[0] == 'vt':
                uvs.append((float(p[1]), float(p[2])))
            elif p[0] == 'vn':
                normals.append(tuple(map(float, p[1:4])))
            elif p[0] == 'f':
                corners = []
                for c in p[1:]:
                    i = (c.split('/') + ['', ''])[:3]
                    corners.append(tuple(
                        None if not s else (int(s) - 1 if int(s) > 0 else len(src) + int(s))
                        for s, src in zip(i, (pos, uvs, normals))))
                for k in range(1, len(corners) - 1):
                    tris.append((corners[0], corners[k], corners[k + 1]))
    return pos, uvs, normals, tris


def smooth_normals(pos, tris):
    acc = [[0.0, 0.0, 0.0] for _ in pos]
    for tri in tris:
        a, b, c = (pos[v[0]] for v in tri)
        u = [b[i] - a[i] for i in range(3)]
        w = [c[i] - a[i] for i in range(3)]
        n = (u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0])
        for v in tri:
            for i in range(3):
                acc[v[0]][i] += n[i]
    return acc


def main(src, texture, out):
    pos, uvs, normals, tris = read_obj(src)
    smooth = smooth_normals(pos, tris)
    lo = [min(p[i] for p in pos) for i in range(3)]
    hi = [max(p[i] for p in pos) for i in range(3)]
    center = [(lo[i] + hi[i]) / 2 for i in range(3)]
    scale = max(hi[i] - lo[i] for i in range(3)) / 2 or 1

    index, vertices = {}, bytearray()
    indices = array('I')
    qmin, qmax = [32767] * 3, [-32767] * 3
    for tri in tris:
        for corner in tri:
            if corner not in index:
                index[corner] = len(index)
                v, t, n = corner
                q = [round((pos[v][i] - center[i]) / scale * 32767) for i in range(3)]
                qmin = [min(a, b) for a, b in zip(qmin, q)]
                qmax = [max(a, b) for a, b in zip(qmax, q)]
                normal = normals[n] if n is not None else smooth[v]
                length = math.sqrt(sum(c * c for c in normal)) or 1
                uv = uvs[t] if t is not None else (0, 0)
                vertices += struct.pack('<3hh3bb2f', *q, 0,
                                        *(round(c / length * 127) for c in normal), 0,
                                        uv[0], 1 - uv[1])
            indices.append(index[corner])
    if sys.byteorder == 'big':
        indices.byteswap()
    small = len(index) < 65535
    index_bytes = (array('H', indices) if small else indices).tobytes()
    image = open(texture, 'rb').read()

    chunks, views = bytearray(), []
    for data, extra in ((bytes(vertices), {'byteStride': 20, 'target': 34962}),
                        (index_bytes, {'target': 34963}), (image, {})):
        views.append({'buffer': 0, 'byteOffset': len(chunks), 'byteLength': len(data), **extra})
        chunks += data + b'\0' * (-len(data) % 4)

    count = len(index)
    gltf = {
        'asset': {'version': '2.0', 'generator': 'obj_to_glb.py'},
        'extensionsUsed': ['KHR_mesh_quantization'],
        'extensionsRequired': ['KHR_mesh_quantization'],
        'scene': 0, 'scenes': [{'nodes': [0]}],
        'nodes': [{'mesh': 0, 'translation': center, 'scale': [scale] * 3}],
        'meshes': [{'primitives': [{'attributes': {'POSITION': 0, 'NORMAL': 1, 'TEXCOORD_0': 2},
                                    'indices': 3, 'material': 0}]}],
        'materials': [{'doubleSided': True, 'pbrMetallicRoughness': {
            'baseColorTexture': {'index': 0}, 'metallicFactor': 0, 'roughnessFactor': 1}}],
        'textures': [{'source': 0, 'sampler': 0}],
        'samplers': [{'magFilter': 9729, 'minFilter': 9987}],
        'images': [{'bufferView': 2, 'mimeType': 'image/jpeg'}],
        'bufferViews': views,
        'accessors': [
            {'bufferView': 0, 'componentType': 5122, 'normalized': True, 'count': count,
             'type': 'VEC3', 'min': [max(q / 32767, -1) for q in qmin], 'max': [q / 32767 for q in qmax]},
            {'bufferView': 0, 'byteOffset': 8, 'componentType': 5120, 'normalized': True,
             'count': count, 'type': 'VEC3'},
            {'bufferView': 0, 'byteOffset': 12, 'componentType': 5126, 'count': count, 'type': 'VEC2'},
            {'bufferView': 1, 'componentType': 5123 if small else 5125,
             'count': len(indices), 'type': 'SCALAR'},
        ],
        'buffers': [{'byteLength': len(chunks)}],
    }
    head = json.dumps(gltf, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    with open(out, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(head) + len(chunks)))
        f.write(struct.pack('<II', len(head), 0x4E4F534A) + head)
        f.write(struct.pack('<II', len(chunks), 0x004E4942) + chunks)
    print(f'{out} : {count} sommets, {len(tris)} triangles, {(28 + len(head) + len(chunks)) // 1024} Ko')


if __name__ == '__main__':
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
