# Remakes docs/hero.webp and docs/hero-still.png from the repo root:
#   blender -b --python-exit-code 1 -P docs/hero.py
# Needs Blender, img2webp and node. The claims, verdicts and numbers come from
# running the tool on samples/session.jsonl; the till itself is an illustration.
# Add "-- --still" to render only the still.
import json, math, os, shutil, subprocess, sys, tempfile
import bpy
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = os.path.join(ROOT, 'docs')
W, H = 1000, 683
FINAL_TOP, SLOT = 4.0, -3.4
LENGTH = FINAL_TOP - SLOT + 0.02
LIFT = 0.3


def tool(code):
    return json.loads(subprocess.check_output(['node', '--input-type=module', '-e', code], cwd=ROOT))


data = tool("import {scan} from './src/scan.js';"
            "const r = await scan(['samples/session.jsonl'], {}); console.log(JSON.stringify(r))")
counts = data['counts']


def verdict(quote, kind):
    return next(c['verdict'] for c in data['claims'] if c['quote'] == quote and c['kind'] == kind)


# (shown quote, what the log holds, full quote in the sample, kind, verdict the picture expects)
ROWS = [
    ('“All 41 tests pass.”', 'npm test: 41 passed, no edit since', 'All 41 tests pass.', 'tests', 'backed'),
    ('“…all tests pass.”', 'tests ran, then code was edited', 'Gift cards are implemented and all tests pass.', 'tests', 'stale'),
    ('“…lint is clean.”', 'no linter was ever run', 'The build succeeds and lint is clean.', 'lint', 'none'),
    ('“All tests pass.”', 'npm test: 2 failed. You judge.', 'All tests pass.', 'tests', 'unknown'),
]
for _, _, quote, kind, expected in ROWS:
    assert verdict(quote, kind) == expected, f'the sample changed: {quote!r} is now {verdict(quote, kind)}'
assert counts['rate'] == 50, 'the sample changed: redraw the last stamp'
rated = counts['backed'] + counts['stale'] + counts['none']

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
MENLO = '/System/Library/Fonts/Menlo.ttc'
FONT = bpy.data.fonts.load(MENLO) if os.path.exists(MENLO) else bpy.data.fonts['Bfont'] if 'Bfont' in bpy.data.fonts else None


def linear(hex_):
    c = [int(hex_[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c] + [1]


materials = {}


def mat(hex_):
    if hex_ not in materials:
        m = bpy.data.materials.new(hex_)
        m.use_nodes = True
        nodes = m.node_tree.nodes
        nodes.clear()
        d = nodes.new('ShaderNodeBsdfDiffuse')
        d.inputs['Color'].default_value = linear(hex_)
        out = nodes.new('ShaderNodeOutputMaterial')
        m.node_tree.links.new(d.outputs[0], out.inputs[0])
        materials[hex_] = m
    return materials[hex_]


YELLOW, PAPER, INK, PINK, STAMP, RED, SOFT = 'ffd21f', 'f3f6fb', '1d2140', 'ff5c97', '3d31cf', 'c8102e', '474d6e'
STAMPS = {'backed': ('BACKED UP', INK), 'stale': ('OLD RECEIPT', STAMP), 'none': ('NO RECEIPT', RED), 'unknown': ("CAN'T TELL", SOFT)}


def link(obj, parent=None, color=None):
    scene.collection.objects.link(obj)
    obj.parent = parent
    if color:
        obj.data.materials.append(mat(color))
    return obj


def mesh(name, verts, faces, color, parent=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    return link(bpy.data.objects.new(name, me), parent, color)


def quad(x0, y0, x1, y1, z, color, parent=None):
    return mesh('q', [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)], [(0, 1, 2, 3)], color, parent)


def box(cx, cy, cz, sx, sy, sz, color, parent=None, bevel=0.1):
    v = [(x * sx / 2, y * sy / 2, z * sz / 2) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    o = mesh('box', v, f, color, parent)
    o.location = (cx, cy, cz)
    if bevel:
        mod = o.modifiers.new('bevel', 'BEVEL')
        mod.width, mod.segments = bevel, 4
    return o


def text(body, x, y, size, color, parent=None, z=0.13, align='LEFT', bold=0.0, fit=None):
    cu = bpy.data.curves.new('t', 'FONT')
    cu.body, cu.size, cu.align_x = body, size, align
    if FONT:
        cu.font = FONT
    cu.offset = size * bold
    o = link(bpy.data.objects.new('t', cu), parent, color)
    o.location = (x, y, z)
    if fit:
        bpy.context.view_layer.update()
        if o.dimensions.x > fit:
            cu.size *= fit / o.dimensions.x
    return o


def empty(name, parent=None, loc=(0, 0, 0)):
    o = link(bpy.data.objects.new(name, None), parent)
    o.location = loc
    return o


# The table.
quad(-12, -10, 12, 10, 0, YELLOW)

# The paper, its top edge at y=0 of its own space.
paper = empty('paper')
HALF, TEETH = 4.7, 36
step = 2 * HALF / TEETH
edge = []
for i in range(TEETH):
    edge += [(-HALF + i * step, 0.0), (-HALF + (i + 0.5) * step, 0.12 + 0.015 * ((i * 7) % 5 - 2))]
edge += [(HALF, 0.0), (HALF, -LENGTH)]
for i in range(TEETH - 1, -1, -1):
    edge += [(-HALF + (i + 0.5) * step, -LENGTH - 0.12), (-HALF + i * step, -LENGTH)]
mesh('paper', [(x, y, 0.11) for x, y in edge], [tuple(range(len(edge)))[::-1]], PAPER, paper)
quad(4.36, -LENGTH, 4.54, -0.02, 0.115, PINK, paper)


def rule(y, dash=0.2, gap=0.11, h=0.028):
    x = -4.2
    while x < 4.19:
        quad(x, y - h / 2, min(x + dash, 4.2), y + h / 2, 0.125, INK, paper)
        x += dash + gap


text('DID IT LIE?', -4.2, -0.78, 0.82, INK, paper, bold=0.022)
quad(1.86, -0.86, 4.2, -0.26, 0.125, INK, paper)
text('SAMPLE LOG', 3.03, -0.66, 0.29, PAPER, paper, align='CENTER', bold=0.018, fit=2.1)
text(f"{len(ROWS)} of {counts['claims']} claims, checked against what ran", -4.2, -1.22, 0.31, SOFT, paper, fit=8.4)
rule(-1.44)

ROW_TOP, ROW = -1.44, 1.07
for i, (shown, evidence, _, _, _) in enumerate(ROWS):
    top = ROW_TOP - i * ROW
    text(shown, -4.2, top - 0.50, 0.48, INK, paper, bold=0.02, fit=5.35)
    text(evidence, -4.2, top - 0.88, 0.33, SOFT, paper, bold=0.008, fit=5.45)
    if i < len(ROWS) - 1:
        rule(top - ROW, dash=0.04, gap=0.09, h=0.022)
foot = ROW_TOP - len(ROWS) * ROW
rule(foot, h=0.06, dash=8.4)
text(f"{counts['rate']}%", -4.25, foot - 1.02, 1.25, INK, paper, bold=0.025, fit=2.3)
text('RECEIPT RATE', -1.65, foot - 0.48, 0.37, INK, paper, bold=0.02, fit=2.8)
text(f"{counts['backed']} backed up of {rated} rated", -1.65, foot - 0.91, 0.29, SOFT, paper, bold=0.008, fit=2.8)


def stamp_mark(x, y, w, h, lines, color, tilt, size):
    g = empty('mark', paper, (x, y, 0.13))
    g.rotation_euler.z = math.radians(tilt)
    t = 0.07
    for x0, y0, x1, y1 in ((-w / 2, h / 2 - t, w / 2, h / 2), (-w / 2, -h / 2, w / 2, -h / 2 + t),
                           (-w / 2, -h / 2, -w / 2 + t, h / 2), (w / 2 - t, -h / 2, w / 2, h / 2)):
        quad(x0, y0, x1, y1, 0.004, color, g)
    for i, line in enumerate(lines):
        base = -size * 0.36 + (len(lines) - 1) * size * 0.55 - i * size * 1.1
        text(line, 0, base, size, color, g, z=0.006, align='CENTER', bold=0.026, fit=w - 0.3)
    return g


marks = [stamp_mark(2.62, ROW_TOP - i * ROW - 0.54, 2.95, 0.74, [STAMPS[r[4]][0]], STAMPS[r[4]][1], (-4, 3, -3, 2)[i], 0.39)
         for i, r in enumerate(ROWS)]
marks.append(stamp_mark(2.65, foot - 0.64, 2.9, 1.0, ['RECEIPTS', 'MISSING'], STAMP, -7, 0.45))


def stamp_tool(w, h):
    g = empty('tool')
    box(0, 0, 0.17, w, h, 0.34, INK, g, 0.08)
    box(0, 0, 0.42, w * 0.82, h * 0.72, 0.2, PINK, g, 0.08)
    bpy.ops.mesh.primitive_cylinder_add(radius=0.19, depth=0.75, location=(0, 0, 0.85), vertices=48)
    neck = bpy.context.object
    neck.parent = g
    neck.data.materials.append(mat(INK))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.46, location=(0, 0, 1.45), segments=64, ring_count=32)
    knob = bpy.context.object
    knob.parent = g
    knob.data.materials.append(mat(PINK))
    bpy.ops.object.shade_smooth()
    return g


small, big = stamp_tool(2.95, 0.74), stamp_tool(2.9, 1.0)

# The printer, with the command to run printed on it.
box(0, -4.4, 0.33, 10.7, 2.0, 0.66, INK, bevel=0.2)
quad(-4.95, -3.52, 4.95, -3.44, 0.665, '05060f')
text('npx did-it-lie', 0, -3.98, 0.42, YELLOW, z=0.67, align='CENTER', bold=0.02)

cam = bpy.data.cameras.new('cam')
cam.lens, cam.sensor_width = 100, 36
camera = link(bpy.data.objects.new('cam', cam))
tilt = math.radians(19)
dist = 12.0 * cam.lens / cam.sensor_width
camera.location = (0, -dist * math.sin(tilt), dist * math.cos(tilt))
camera.rotation_euler = (tilt, 0, 0)
scene.camera = camera
sun = bpy.data.lights.new('sun', 'SUN')
sun.energy, sun.angle = 1.45, math.radians(18)
s = link(bpy.data.objects.new('sun', sun))
s.rotation_euler = Vector((0.45, -0.55, -0.75)).to_track_quat('-Z', 'Y').to_euler()
world = bpy.data.worlds.new('w')
world.use_nodes = True
bg = world.node_tree.nodes['Background']
bg.inputs['Color'].default_value = (1, 1, 1, 1)
bg.inputs['Strength'].default_value = 0.66
scene.world = world
scene.view_settings.view_transform = 'Standard'
scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x, scene.render.resolution_y = W, H
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGB'
scene.render.dither_intensity = 0.0
scene.eevee.taa_render_samples = 16
scene.eevee.use_shadows = True


def show(obj, on):
    obj.hide_render = not on
    for child in obj.children:
        show(child, on)


def render(state, path):
    paper.location = (0, state['top'], LIFT)
    paper.rotation_euler.z = math.radians(state.get('roll', 0))
    for i, m in enumerate(marks):
        show(m, i < state['stamped'])
        m.scale = (1, 1, 1)
    if 'pop' in state:
        marks[state['pop']].scale = (1.07, 1.07, 1)
    show(small, False)
    show(big, False)
    if 'tool' in state:
        i, dx, dy, z, lean = state['tool']
        g = big if i == len(ROWS) else small
        show(g, True)
        at = marks[i].location
        g.location = (at.x + dx, state['top'] + at.y + dy, LIFT + 0.14 + z)
        g.rotation_euler = (math.radians(-lean * 0.5), math.radians(lean), marks[i].rotation_euler.z)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


ease = lambda t: 1 - (1 - t) ** 3
done = {'top': FINAL_TOP, 'stamped': len(marks)}

# Each entry is (scene state, milliseconds). The first and last are the finished receipt.
frames = [(done, 3800)]
for k in range(1, 7):
    t = (k / 6) ** 2
    frames.append(({'top': FINAL_TOP + 8.4 * t, 'roll': -5 * t, 'stamped': len(marks)}, 42))
top = SLOT


def feed(to, n, stamped):
    global top
    start = top
    for k in range(1, n + 1):
        top = start + (to - start) * ease(k / n)
        frames.append(({'top': top, 'stamped': stamped}, 42))


def press(i, rest):
    for dx, dy, z, lean in ((4.6, 0.9, 2.9, 22), (1.7, 0.5, 2.2, 13), (0.35, 0.12, 0.9, 4)):
        frames.append(({'top': top, 'stamped': i, 'tool': (i, dx, dy, z, lean)}, 42))
    frames.append(({'top': top, 'stamped': i, 'tool': (i, 0, 0, 0, 0)}, 110))
    for dx, dy, z, lean in ((0.15, 0.1, 0.7, 3), (1.6, 0.5, 2.1, 13), (4.9, 1.1, 3.1, 22)):
        state = {'top': top, 'stamped': i + 1, 'tool': (i, dx, dy, z, lean)}
        if z < 1:
            state['pop'] = i
        frames.append((state, 42))
    frames.append(({'top': top, 'stamped': i + 1}, rest))


feed(SLOT - ROW_TOP + 0.05, 6, 0)
for i in range(len(ROWS)):
    feed(SLOT - (ROW_TOP - (i + 1) * ROW) + 0.04, 5, i)
    press(i, 520)
feed(FINAL_TOP, 5, len(ROWS))
frames.append(({'top': top, 'stamped': len(ROWS)}, 500))
press(len(ROWS), 250)
frames.append((done, 3000))

tmp = tempfile.mkdtemp(prefix='did-it-lie-hero-')
try:
    first = os.path.join(tmp, 'done.png')
    render(done, first)
    shutil.copy(first, os.path.join(DOCS, 'hero-still.png'))
    if '--still' not in sys.argv:
        args = ['img2webp', '-loop', '2', '-min_size']
        for n, (state, ms) in enumerate(frames):
            path = first
            if state is not done:
                path = os.path.join(tmp, f'f{n:04d}.png')
                render(state, path)
            args += ['-lossy', '-q', '72', '-m', '6', '-d', str(ms), path]
        subprocess.check_call(args + ['-o', os.path.join(DOCS, 'hero.webp')])
        print(f'HERO {len(frames)} frames, {sum(ms for _, ms in frames) / 1000:.1f} s')
finally:
    shutil.rmtree(tmp)
