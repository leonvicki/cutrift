"""Render a bounded, keyframed scene. No source provided by a user, model or project is executed."""

import bpy, sys, json
from pathlib import Path
from mathutils import Vector

wd = Path(sys.argv[sys.argv.index("--") + 1])
job = json.loads((wd / "frames.json").read_text())
frames = job["poses"]
assert 2 <= len(frames) <= 36 and all(1 <= len(f) <= 36 for f in frames)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 5
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 3
scene.render.threads_mode = "FIXED"
scene.render.threads = 4
scene.render.resolution_percentage = 100
scene.render.resolution_x = scene.render.resolution_y = 384
scene.render.film_transparent = True
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGBA"
scene.render.image_settings.color_depth = "8"
scene.render.image_settings.compression = 30
scene.view_settings.view_transform = "Standard"
scene.render.fps = 12
scene.frame_start = 1
scene.frame_end = len(frames)
scene.world = bpy.data.worlds.new("Sky")
scene.world.use_nodes = True
bg = scene.world.node_tree.nodes.get("Background")
bg.inputs[0].default_value = (0.74, 0.79, 1, 1)
bg.inputs[1].default_value = 0.27


def point(ob, target=(0, 0, 0)):
    ob.rotation_euler = (Vector(target) - ob.location).to_track_quat("-Z", "Y").to_euler()


bpy.ops.object.camera_add(location=(0, -8, 0))
cam = bpy.context.object
point(cam)
cam.data.type = "ORTHO"
cam.data.ortho_scale = 4.35
scene.camera = cam
for name, location, color, power, size in [
    ("Softbox", (-3, -4, 4), (1, 0.95, 0.83), 490, 4),
    ("Fill", (4, -3, 1), (0.83, 0.93, 1), 270, 2.7),
    ("Edge", (2, 2, 3), (1, 0.92, 0.74), 680, 2.3),
    ("Bounce", (-1, -1, -4), (1, 0.63, 0.34), 130, 2.1),
]:
    bpy.ops.object.light_add(type="AREA", location=location)
    light = bpy.context.object
    light.name = name
    point(light)
    light.data.energy = power
    light.data.color = color
    light.data.size = size
objects = []
for j, d in enumerate(frames[0]):
    k = d[0]
    if k == "ball":
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20)
    if k == "disc":
        bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=1, depth=2)
    if k == "box":
        bpy.ops.mesh.primitive_cube_add(size=2)
    if k == "cone":
        bpy.ops.mesh.primitive_cone_add(vertices=36, radius1=1, depth=2)
    if k == "ring":
        bpy.ops.mesh.primitive_torus_add(
            major_radius=0.86, minor_radius=0.135, major_segments=56, minor_segments=16
        )
    ob = bpy.context.object
    ob.name = k + " " + str(j + 1)
    if k in ["ball", "ring"]:
        bpy.ops.object.shade_smooth()
    else:
        mod = ob.modifiers.new("Soft edge", "BEVEL")
        mod.width = 0.07 if k != "box" else 0.15
        mod.segments = 4
        ob.modifiers.new("Normals", "WEIGHTED_NORMAL")
    mat = bpy.data.materials.new("Enamel " + str(j))
    mat.use_nodes = True
    bs = mat.node_tree.nodes.get("Principled BSDF")
    ob.data.materials.append(mat)
    objects.append((ob, bs))


def rgb(c):
    return tuple(pow(int(c[i : i + 2], 16) / 255, 2.2) for i in (1, 3, 5)) + (1,)


for i, frame in enumerate(frames, 1):
    assert len(frame) == len(objects)
    for j, obm in enumerate(objects):
        ob, bs = obm
        vals = frame[j]
        assert vals[0] == frames[0][j][0]
        ob.location = vals[1:4]
        ob.scale = vals[4:7]
        ob.rotation_euler = vals[7:10]
        for p in ("location", "rotation_euler", "scale"):
            ob.keyframe_insert(data_path=p, frame=i)
        for param, val in [
            ("Base Color", rgb(vals[10])),
            ("Metallic", vals[11]),
            ("Roughness", vals[12]),
        ]:
            slot = bs.inputs[param]
            slot.default_value = val
            slot.keyframe_insert("default_value", frame=i)
scene.frame_set(1)
scene.render.filepath = "//frames/img_"
bpy.ops.wm.save_as_mainfile(filepath=str(wd / "art.blend"), compress=True)
scene.render.filepath = str(wd / "img_")
bpy.ops.render.render(animation=True)
