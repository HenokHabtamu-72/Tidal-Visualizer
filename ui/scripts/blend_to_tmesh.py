"""
Bakes a .blend scene into a compact TIDAL mesh (.tmesh) for the scenery objects.

    blender --background --factory-startup --python scripts/blend_to_tmesh.py -- in.blend out.tmesh '{"budget": 40000}'

Every visible mesh (modifiers applied, instances such as particle trees realised) is joined in world
space, decimated to the triangle budget, stood on the ground, centred and scaled to a footprint of 2.
Material colours, and image textures sampled at each corner, are baked into vertex colours; textures
themselves are dropped, because TIDAL restyles the objects for each vibe.

Options (JSON): budget (triangles), exclude (regex on object names), include (regex), zmax (drop
objects entirely above this height), heightmap (build a displaced grid from a heightmap image instead
of the scene's meshes), report (only print the object list).

.tmesh layout (little endian): "TMSH", u32 version=1, u32 vertexCount, u32 indexCount,
f32 x3 bboxMin, f32 x3 bboxMax, i16 x3 positions (quantised to the box), u8 x3 sRGB colours,
then u16 (vertexCount <= 65535) or u32 indices, each section padded to 4 bytes.
"""
import json
import math
import re
import struct
import sys

import bmesh
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
src, dst = argv[0], argv[1]
opts = json.loads(argv[2]) if len(argv) > 2 else {}
budget = int(opts.get('budget', 40000))
exclude = re.compile(opts['exclude'], re.I) if opts.get('exclude') else None
include = re.compile(opts['include'], re.I) if opts.get('include') else None

bpy.ops.wm.open_mainfile(filepath=src)
dg = bpy.context.evaluated_depsgraph_get()


def to_srgb(c):
    return 12.92 * c if c <= 0.0031308 else 1.055 * (max(c, 0.0) ** (1 / 2.4)) - 0.055


def find_input_link(node, name):
    inp = node.inputs.get(name)
    return inp.links[0].from_node if inp and inp.is_linked else None


texture_cache = {}


def texture_sampler(image):
    """A 128x128 copy of the image as a flat sRGB list, or None if it has no pixels."""
    if image.name in texture_cache:
        return texture_cache[image.name]
    sampler = None
    try:
        if image.has_data or image.filepath:
            small = image.copy()
            small.scale(128, 128)
            px = list(small.pixels)
            bpy.data.images.remove(small)
            # Byte images hold display (sRGB) values; float images hold linear ones.
            if image.is_float:
                px = [to_srgb(v) if (i % 4) != 3 else v for i, v in enumerate(px)]
            sampler = px
    except Exception:
        sampler = None
    texture_cache[image.name] = sampler
    return sampler


material_cache = {}


def material_source(mat):
    """(flat sRGB colour, texture sampler or None) for a material."""
    if mat is None:
        return (0.62, 0.62, 0.6), None
    if mat.name in material_cache:
        return material_cache[mat.name]
    colour = tuple(to_srgb(c) for c in mat.diffuse_color[:3])
    sampler = None
    if mat.use_nodes and mat.node_tree:
        for node in mat.node_tree.nodes:
            if node.type in ('BSDF_PRINCIPLED', 'BSDF_DIFFUSE'):
                key = 'Base Color' if node.type == 'BSDF_PRINCIPLED' else 'Color'
                linked = find_input_link(node, key)
                if linked is None:
                    colour = tuple(to_srgb(c) for c in node.inputs[key].default_value[:3])
                else:
                    # Follow a mix / ramp chain a couple of steps to the first image.
                    seen = 0
                    while linked is not None and linked.type != 'TEX_IMAGE' and seen < 4:
                        nxt = None
                        for inp in linked.inputs:
                            if inp.is_linked:
                                nxt = inp.links[0].from_node
                                break
                        linked, seen = nxt, seen + 1
                    if linked is not None and linked.type == 'TEX_IMAGE' and linked.image:
                        sampler = texture_sampler(linked.image)
                break
    material_cache[mat.name] = (colour, sampler)
    return colour, sampler


def sample(px, uv):
    u = uv[0] % 1.0
    v = uv[1] % 1.0
    x = min(127, int(u * 128))
    y = min(127, int(v * 128))
    i = (y * 128 + x) * 4
    return px[i], px[i + 1], px[i + 2]


# ------------------------------------------------------------------------------- gather geometry

def image_pixels(name, size):
    """The named image scaled to size x size: a flat RGBA list (sRGB for colour, raw for heights)."""
    image = bpy.data.images[name]
    small = image.copy()
    small.scale(size, size)
    px = list(small.pixels)
    bpy.data.images.remove(small)
    return px, image.is_float


def bilinear(px, size, u, v, channel=0):
    x = min(max(u, 0.0), 1.0) * (size - 1)
    y = min(max(v, 0.0), 1.0) * (size - 1)
    x0, y0 = int(x), int(y)
    x1, y1 = min(x0 + 1, size - 1), min(y0 + 1, size - 1)
    fx, fy = x - x0, y - y0

    def at(xx, yy):
        return px[(yy * size + xx) * 4 + channel]

    top = at(x0, y0) * (1 - fx) + at(x1, y0) * fx
    bottom = at(x0, y1) * (1 - fx) + at(x1, y1) * fx
    return top * (1 - fy) + bottom * fy


def build_heightmap(cfg):
    """A displaced grid from a heightmap image (for scenes whose relief lives in a displacement texture)."""
    n = int(cfg.get('grid', 200))
    crop = float(cfg.get('crop', 1.0))
    relief = float(cfg.get('relief', 0.12))
    hpx, _ = image_pixels(cfg['image'], 512)
    cpx, cfloat = image_pixels(cfg['texture'], 256) if cfg.get('texture') else (None, False)
    start = 0.5 - crop / 2
    heights = [bilinear(hpx, 512, start + crop * i / n, start + crop * j / n) for j in range(n + 1) for i in range(n + 1)]
    h0, h1 = min(heights), max(heights)
    span = (h1 - h0) or 1.0
    bm = bmesh.new()
    col = bm.loops.layers.color.new('Col')
    verts = [bm.verts.new(((i / n) * 2 - 1, (j / n) * 2 - 1, (heights[j * (n + 1) + i] - h0) / span * relief * 2))
             for j in range(n + 1) for i in range(n + 1)]
    for j in range(n):
        for i in range(n):
            a = j * (n + 1) + i
            face = bm.faces.new((verts[a], verts[a + 1], verts[a + n + 2], verts[a + n + 1]))
            for loop in face.loops:
                if cpx is None:
                    loop[col] = (0.62, 0.58, 0.5, 1.0)
                    continue
                vx, vy = (loop.vert.co.x + 1) / 2, (loop.vert.co.y + 1) / 2
                u, v = start + crop * vx, start + crop * vy
                c = [bilinear(cpx, 256, u, v, ch) for ch in range(3)]
                if cfloat:
                    c = [to_srgb(x) for x in c]
                loop[col] = (c[0], c[1], c[2], 1.0)
    return bm


out = bmesh.new()
col_layer = out.loops.layers.color.new('Col')
report = []

if opts.get('heightmap'):
    out.free()
    out = build_heightmap(opts['heightmap'])

for inst in ([] if opts.get('heightmap') else dg.object_instances):
    obj = inst.object
    original = obj.original
    if obj.type not in ('MESH', 'CURVE', 'SURFACE', 'META', 'FONT'):
        continue
    if original.hide_render:
        continue
    name = original.name
    if exclude and exclude.search(name):
        continue
    if include and not include.search(name):
        continue
    try:
        mesh = obj.to_mesh()
    except RuntimeError:
        continue
    if mesh is None or len(mesh.polygons) == 0:
        obj.to_mesh_clear()
        continue

    matrix = inst.matrix_world.copy()
    uv_layer = mesh.uv_layers.active
    slots = [s.material for s in obj.material_slots]
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.transform(matrix)
    bm.faces.ensure_lookup_table()
    uv = bm.loops.layers.uv.active if uv_layer else None
    src_col = bm.loops.layers.color.new('Col')
    for face in bm.faces:
        mat = slots[face.material_index] if face.material_index < len(slots) else None
        colour, sampler = material_source(mat)
        for loop in face.loops:
            c = sample(sampler, loop[uv].uv) if (sampler and uv is not None) else colour
            loop[src_col] = (c[0], c[1], c[2], 1.0)
    dims = [v.co for v in bm.verts]
    lo = Vector((min(p.x for p in dims), min(p.y for p in dims), min(p.z for p in dims)))
    hi = Vector((max(p.x for p in dims), max(p.y for p in dims), max(p.z for p in dims)))
    if 'zmax' in opts and lo.z > opts['zmax']:
        # Entirely above the cut-off (clouds and the like).
        bm.free()
        obj.to_mesh_clear()
        continue
    report.append({'name': name, 'instance': inst.is_instance, 'faces': len(bm.faces), 'size': [round(x, 2) for x in (hi - lo)]})

    # Append into the combined mesh (bmesh has no merge op, so go through a temporary mesh).
    tmp = bpy.data.meshes.new('tmp')
    bm.to_mesh(tmp)
    bm.free()
    obj.to_mesh_clear()
    out.from_mesh(tmp)
    bpy.data.meshes.remove(tmp)

print('TMESH_OBJECTS ' + json.dumps(report))
if opts.get('report'):
    sys.exit(0)
if len(out.faces) == 0:
    print('TMESH_ERROR no mesh geometry found')
    sys.exit(1)

bmesh.ops.triangulate(out, faces=out.faces[:])
combined = bpy.data.meshes.new('combined')
out.to_mesh(combined)
out.free()

# ------------------------------------------------------------------------------- decimate

holder = bpy.data.objects.new('combined', combined)
bpy.context.scene.collection.objects.link(holder)
triangles = len(combined.polygons)
if triangles > budget:
    mod = holder.modifiers.new('decimate', 'DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = budget / triangles
dg = bpy.context.evaluated_depsgraph_get()
dg.update()
final = holder.evaluated_get(dg).to_mesh()
final.calc_loop_triangles()

# ------------------------------------------------------------------------------- normalise

verts = final.vertices
xs = [v.co.x for v in verts]
ys = [v.co.y for v in verts]
zs = [v.co.z for v in verts]
cx = (min(xs) + max(xs)) / 2
cy = (min(ys) + max(ys)) / 2
z0 = min(zs)
footprint = max(max(xs) - min(xs), max(ys) - min(ys)) or 1.0
k = 2.0 / footprint

# Blender is Z-up; three.js is Y-up: (x, y, z) -> (x, z, -y).
pos = [((v.co.x - cx) * k, (v.co.z - z0) * k, -(v.co.y - cy) * k) for v in verts]

# Corner colours averaged per vertex (indexed geometry keeps the file small).
acc = [[0.0, 0.0, 0.0, 0] for _ in verts]
attr = final.color_attributes.get('Col')
if attr is not None and attr.domain == 'CORNER':
    for li, loop in enumerate(final.loops):
        c = attr.data[li].color
        a = acc[loop.vertex_index]
        a[0] += c[0]
        a[1] += c[1]
        a[2] += c[2]
        a[3] += 1
colours = []
for a in acc:
    n = a[3] or 1
    # Byte colour attributes report linear values through the API.
    colours.append(tuple(max(0, min(255, round(to_srgb(a[i] / n) * 255))) for i in range(3)) if a[3] else (158, 158, 153))

indices = [i for tri in final.loop_triangles for i in tri.vertices]

lo = [min(p[i] for p in pos) for i in range(3)]
hi = [max(p[i] for p in pos) for i in range(3)]


def quant(value, i):
    span = (hi[i] - lo[i]) or 1.0
    return max(-32768, min(32767, round((value - lo[i]) / span * 65535) - 32768))


def pad(buf):
    while len(buf) % 4:
        buf += b'\0'
    return buf


body = bytearray(b'TMSH')
body += struct.pack('<III', 1, len(pos), len(indices))
body += struct.pack('<6f', *lo, *hi)
body += pad(bytearray(struct.pack('<%dh' % (len(pos) * 3), *[quant(p[i], i) for p in pos for i in range(3)])))
body += pad(bytearray(bytes(c for col in colours for c in col)))
fmt = 'H' if len(pos) <= 65535 else 'I'
body += pad(bytearray(struct.pack('<%d%s' % (len(indices), fmt), *indices)))
with open(dst, 'wb') as f:
    f.write(body)

print('TMESH_OK ' + json.dumps({
    'vertices': len(pos),
    'triangles': len(indices) // 3,
    'source_triangles': triangles,
    'bytes': len(body),
    'size': [round(h - l, 3) for l, h in zip(lo, hi)],
}))
