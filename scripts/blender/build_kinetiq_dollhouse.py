"""
KINETIQ — Authoritative Blender 5.x Python Architectural & Equipment Asset Pipeline
Author: Nguyen Trong Tuan (Nguyễn Trọng Tuấn)

Reads canonical meter coordinates from `scripts/blender/kinetiq_canonical.json`
and generates:
  1. Source master `.blend` scene (`scripts/blender/kinetiq_dollhouse_master.blend`)
  2. Individual optimized `.glb` equipment + architectural shell bundles (`public/assets/spatial/glb/`)
  3. Optional Cycles reference renders (`docs/screenshots/phase-8/blender-renders/`)

Usage:
  D:\\Blender\\blender.exe --background --python scripts/blender/build_kinetiq_dollhouse.py -- --canonical scripts/blender/kinetiq_canonical.json --out public/assets/spatial/glb --render-dir docs/screenshots/phase-8/blender-renders
"""

import json
import math
import os
import sys

try:
    import bpy
    import bmesh
    from mathutils import Vector
except ImportError:
    print("[KINETIQ Blender Pipeline] ERROR: `bpy` is unavailable. Run inside Blender CLI.", file=sys.stderr)
    sys.exit(1)


# ============================================================================
# Coordinate helpers: Canonical Three.js Y-up (x, y_up, z) -> Blender Z-up
# glTF exporter converts Blender (X, Y, Z) -> glTF Y-up (X, Z, -Y) cleanly.
# ============================================================================
def to_blender_pos(tx, ty_up, tz):
    return (tx, -tz, ty_up)


def parse_hex_rgba(hex_str, alpha=1.0):
    h = (hex_str or "#E9EAEE").lstrip("#")
    if len(h) != 6:
        return (0.85, 0.86, 0.88, alpha)
    r = int(h[0:2], 16) / 255.0
    g = int(h[2:4], 16) / 255.0
    b = int(h[4:6], 16) / 255.0
    # sRGB -> Linear approximation for Blender Principled BSDF
    return (pow(r, 2.2), pow(g, 2.2), pow(b, 2.2), alpha)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_pbr_mat(
    name,
    rgba_linear,
    roughness=0.45,
    metallic=0.0,
    transmission=0.0,
    alpha=1.0,
    emission_rgba=None,
    emission_strength=0.0,
):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = rgba_linear
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if "Alpha" in bsdf.inputs:
            bsdf.inputs["Alpha"].default_value = alpha
        if transmission > 0.0 and "Transmission Weight" in bsdf.inputs:
            bsdf.inputs["Transmission Weight"].default_value = transmission
        elif transmission > 0.0 and "Transmission" in bsdf.inputs:
            bsdf.inputs["Transmission"].default_value = transmission
        if emission_rgba and emission_strength > 0.0:
            if "Emission Color" in bsdf.inputs:
                bsdf.inputs["Emission Color"].default_value = emission_rgba
            if "Emission Strength" in bsdf.inputs:
                bsdf.inputs["Emission Strength"].default_value = emission_strength
    if alpha < 0.99:
        if hasattr(mat, "blend_method"):
            mat.blend_method = "BLEND"
    return mat


def apply_box_uv(bm, scale=0.45):
    uv_layer = bm.loops.layers.uv.verify()
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ax >= ay:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            loop[uv_layer].uv = (u, v)


def _hash01(seed):
    x = math.sin(seed * 91.73 + 17.13) * 43758.5453
    return x - math.floor(x)


def create_packed_pbr_image(name, size, pixel_fn):
    img = bpy.data.images.new(name=name, width=size, height=size, alpha=False)
    buf = [0.0] * (size * size * 4)
    for y in range(size):
        for x in range(size):
            r, g, b = pixel_fn(x, y, size)
            i = (y * size + x) * 4
            buf[i] = max(0.0, min(1.0, r))
            buf[i + 1] = max(0.0, min(1.0, g))
            buf[i + 2] = max(0.0, min(1.0, b))
            buf[i + 3] = 1.0
    img.pixels.foreach_set(buf)
    img.pack()
    return img


def make_textured_pbr_mat(name, img, roughness=0.52, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if bsdf:
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.image = img
        tex_node.location = (-360, 260)
        nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


def _wood_pixel(x, y, size, base_rgb, grain_rgb, planks=6):
    plank_h = size / planks
    pid = int(y / plank_h)
    py = (y % plank_h) / plank_h
    stagger = (pid % 2) * (size * 0.45)
    px = (x + stagger) % size
    joint = py < 0.025 or px < 3
    if joint:
        return (base_rgb[0] * 0.56, base_rgb[1] * 0.54, base_rgb[2] * 0.50)
    tone = 0.90 + 0.18 * _hash01(pid * 13.7 + 1.1)
    grain = 0.5 + 0.5 * math.sin((y * 0.35 + math.sin(x * 0.055 + pid * 2.1) * 2.4))
    micro = _hash01(x * 0.7 + y * 3.3) * 0.04
    t = grain * 0.24 + micro
    return (
        (base_rgb[0] * (1.0 - t) + grain_rgb[0] * t) * tone,
        (base_rgb[1] * (1.0 - t) + grain_rgb[1] * t) * tone,
        (base_rgb[2] * (1.0 - t) + grain_rgb[2] * t) * tone,
    )


def _rubber_pixel(x, y, size):
    n = _hash01(x * 1.37 + y * 7.91)
    fleck = 0.24 if n > 0.96 else (0.14 if n > 0.90 else 0.0)
    base = 0.145 + n * 0.032 + fleck
    return (base * 0.98, base, base * 1.04)


def _travertine_pixel(x, y, size):
    slab = size // 2
    gx = x % slab
    gy = y % slab
    if gx < 2 or gy < 2:
        return (0.68, 0.65, 0.60)
    vein = 0.5 + 0.5 * math.sin(x * 0.04 + math.sin(y * 0.07) * 2.2)
    n = _hash01(x * 0.9 + y * 2.7) * 0.035
    v = 0.80 + vein * 0.065 + n
    return (v * 1.01, v * 0.98, v * 0.92)


def _turf_pixel(x, y, size):
    n = _hash01(x * 3.1 + y * 5.7)
    lane = 1.0 if (y % 64 < 2) else 0.0
    base = 0.15 + n * 0.045
    return (base * 0.92 + lane * 0.35, base * 0.98 + lane * 0.36, base * 1.04 + lane * 0.34)


def build_material_bank():
    tex_oak = create_packed_pbr_image(
        "KinetiqOakTex",
        256,
        lambda x, y, s: _wood_pixel(x, y, s, (0.76, 0.59, 0.40), (0.58, 0.41, 0.24), planks=6),
    )
    tex_sprung = create_packed_pbr_image(
        "KinetiqSprungOakTex",
        256,
        lambda x, y, s: _wood_pixel(x, y, s, (0.82, 0.67, 0.48), (0.65, 0.48, 0.30), planks=10),
    )
    tex_rubber = create_packed_pbr_image("KinetiqRubberTex", 256, _rubber_pixel)
    tex_travertine = create_packed_pbr_image("KinetiqTravertineTex", 256, _travertine_pixel)
    tex_turf = create_packed_pbr_image("KinetiqTurfTex", 256, _turf_pixel)

    return {
        "concrete_floor": make_textured_pbr_mat("KinetiqFloorConcrete", tex_travertine, roughness=0.62, metallic=0.02),
        "podium_edge": make_pbr_mat("KinetiqPodiumPlinth", parse_hex_rgba("#2C3038"), roughness=0.45, metallic=0.18),
        "oak": make_textured_pbr_mat("KinetiqEuropeanOak", tex_oak, roughness=0.48, metallic=0.0),
        "walnut": make_pbr_mat("KinetiqDarkWalnut", parse_hex_rgba("#5C4028"), roughness=0.48, metallic=0.0),
        "sprung_oak": make_textured_pbr_mat("KinetiqSprungOak", tex_sprung, roughness=0.38, metallic=0.0),
        "rubber": make_textured_pbr_mat("KinetiqRubberGym", tex_rubber, roughness=0.84, metallic=0.02),
        "turf": make_textured_pbr_mat("KinetiqTurfSlate", tex_turf, roughness=0.88, metallic=0.0),
        "wall_plaster": make_pbr_mat("KinetiqArchitecturalWall", parse_hex_rgba("#ECE8DF"), roughness=0.72, metallic=0.0),
        "anodized": make_pbr_mat("KinetiqAnodizedFrame", parse_hex_rgba("#202228"), roughness=0.34, metallic=0.82),
        "brass_trim": make_pbr_mat("KinetiqBrassTrim", parse_hex_rgba("#D6AE5E"), roughness=0.24, metallic=0.90),
        "graphite": make_pbr_mat("KinetiqGraphiteSteel", parse_hex_rgba("#1C1F26"), roughness=0.40, metallic=0.72),
        "chrome": make_pbr_mat("KinetiqBrushedChrome", parse_hex_rgba("#DCE0E8"), roughness=0.17, metallic=0.94),
        "solar": make_pbr_mat("KinetiqSolarAccent", parse_hex_rgba("#FFD43B"), roughness=0.24, metallic=0.76),
        "crimson": make_pbr_mat("KinetiqCrimsonPlate", parse_hex_rgba("#B42318"), roughness=0.38, metallic=0.20),
        "sand_leather": make_pbr_mat("KinetiqSandLeather", parse_hex_rgba("#E8DFCF"), roughness=0.54, metallic=0.0),
        "carbon_leather": make_pbr_mat("KinetiqCarbonLeather", parse_hex_rgba("#1A1C22"), roughness=0.52, metallic=0.05),
        "linen_mat": make_pbr_mat("KinetiqWovenYoga", parse_hex_rgba("#E2DAC8"), roughness=0.82, metallic=0.0),
        "cork": make_pbr_mat("KinetiqCork", parse_hex_rgba("#B08354"), roughness=0.85, metallic=0.0),
        "glass": make_pbr_mat("KinetiqStudioGlass", (0.74, 0.84, 0.93, 1.0), roughness=0.08, metallic=0.05, transmission=0.72, alpha=0.26),
        "mirror": make_pbr_mat("KinetiqMirrorWall", (0.90, 0.92, 0.95, 1.0), roughness=0.03, metallic=0.97),
        "limestone": make_textured_pbr_mat("KinetiqLimestone", tex_travertine, roughness=0.44, metallic=0.02),
        "foliage": make_pbr_mat("KinetiqBotanical", parse_hex_rgba("#385842"), roughness=0.66, metallic=0.0),
        "warm_led": make_pbr_mat(
            "KinetiqWarmCoveLED",
            parse_hex_rgba("#FFF3D1"),
            roughness=0.2,
            emission_rgba=(1.0, 0.86, 0.56, 1.0),
            emission_strength=3.6,
        ),
        "gate_led": make_pbr_mat(
            "KinetiqGateGreenLED",
            parse_hex_rgba("#16A34A"),
            roughness=0.2,
            emission_rgba=(0.12, 0.78, 0.34, 1.0),
            emission_strength=2.6,
        ),
    }


def add_box(name, w_x, h_y_up, d_z, tx, ty_up, tz, mat, rot_y=0.0, rot_x=0.0, rot_z=0.0, bevel=0.008, parent=None):
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(w_x, d_z, h_y_up), verts=bm.verts)
    if bevel > 0.0 and min(w_x, h_y_up, d_z) > bevel * 2.5:
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, affect="EDGES")
    apply_box_uv(bm, scale=0.42)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = to_blender_pos(tx, ty_up, tz)
    obj.rotation_euler = (rot_x, rot_z, rot_y)
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = False
    bpy.context.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    return obj


def add_cyl(name, radius, length, tx, ty_up, tz, mat, axis="Y_UP", rot_y=0.0, rot_x=0.0, segments=16, parent=None):
    mesh = bpy.data.meshes.new(name + "_mesh")
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=segments,
        radius1=radius,
        radius2=radius,
        depth=length,
    )
    if axis == "X":
        bmesh.ops.rotate(bm, cent=(0, 0, 0), matrix=Vector((0, 0, 0)).to_track_quat("X", "Z").to_matrix(), verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    if axis == "X":
        obj.rotation_euler = (0.0, math.pi / 2, rot_y)
    elif axis == "Z":
        obj.rotation_euler = (math.pi / 2 + rot_x, 0.0, rot_y)
    else:
        obj.rotation_euler = (rot_x, 0.0, rot_y)
    obj.location = to_blender_pos(tx, ty_up, tz)
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    bpy.context.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    return obj


def add_curve_tube(name, points_tx_ty_tz, radius, mat, segments=10, parent=None):
    curve_data = bpy.data.curves.new(name + "_curve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = radius
    curve_data.bevel_resolution = 3
    curve_data.resolution_u = 10

    spline = curve_data.splines.new("POLY")
    spline.points.add(len(points_tx_ty_tz) - 1)
    for i, (px, py, pz) in enumerate(points_tx_ty_tz):
        bx, by, bz = to_blender_pos(px, py, pz)
        spline.points[i].co = (bx, by, bz, 1.0)

    obj = bpy.data.objects.new(name, curve_data)
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    return obj


# ============================================================================
# 6 Distinct Equipment Asset Builders (local origin [0, 0, 0] in meters)
# ============================================================================
def create_pilates_reformer(mats, tx=0.0, ty=0.0, tz=0.0, rot_y=0.0, name_prefix="Reformer"):
    root = bpy.data.objects.new(f"{name_prefix}_Root", None)
    root.location = to_blender_pos(tx, ty, tz)
    root.rotation_euler = (0.0, 0.0, rot_y)
    bpy.context.collection.objects.link(root)

    # 4 tapered dark walnut legs + brass leveling feet
    for idx, (lx, lz) in enumerate([(-0.36, -0.98), (0.36, -0.98), (-0.36, 0.98), (0.36, 0.98)]):
        add_cyl(f"{name_prefix}_Leg_{idx}", 0.038, 0.24, lx, 0.12, lz, mats["walnut"], segments=12, parent=root)
        add_cyl(f"{name_prefix}_Foot_{idx}", 0.044, 0.024, lx, 0.012, lz, mats["solar"], segments=12, parent=root)

    # Twin European Oak rails & end boards + brushed chrome carriage tracks
    for sx in (-0.39, 0.39):
        add_box(f"{name_prefix}_SideRail_{sx}", 0.075, 0.15, 2.24, sx, 0.28, 0.0, mats["oak"], bevel=0.008, parent=root)
        add_cyl(f"{name_prefix}_Track_{sx}", 0.016, 2.08, sx * 0.76, 0.36, 0.0, mats["chrome"], axis="Z", segments=10, parent=root)
    for ez in (-1.08, 1.08):
        add_box(f"{name_prefix}_EndBoard_{ez}", 0.84, 0.16, 0.09, 0.0, 0.28, ez, mats["oak"], bevel=0.008, parent=root)

    # Front walnut standing platform
    add_box(f"{name_prefix}_StandPlatform", 0.72, 0.042, 0.24, 0.0, 0.37, -0.96, mats["walnut"], bevel=0.006, parent=root)

    # Sliding carriage + sand leather upholstered pad + tilted headrest + twin shoulder blocks
    add_box(f"{name_prefix}_CarriageBase", 0.70, 0.04, 0.98, 0.0, 0.37, -0.10, mats["graphite"], bevel=0.005, parent=root)
    add_box(f"{name_prefix}_CarriagePad", 0.68, 0.095, 0.94, 0.0, 0.43, -0.10, mats["sand_leather"], bevel=0.022, parent=root)
    add_box(f"{name_prefix}_Headrest", 0.30, 0.072, 0.22, 0.0, 0.495, 0.28, mats["carbon_leather"], rot_x=-0.16, bevel=0.012, parent=root)
    for sx in (-0.19, 0.19):
        add_cyl(f"{name_prefix}_ShPost_{sx}", 0.015, 0.14, sx, 0.48, 0.14, mats["chrome"], segments=10, parent=root)
        add_box(f"{name_prefix}_Shoulder_{sx}", 0.11, 0.155, 0.13, sx, 0.525, 0.14, mats["carbon_leather"], bevel=0.016, parent=root)

    # 5 color-coded resistance springs
    for i, kx in enumerate([-0.16, -0.08, 0.0, 0.08, 0.16]):
        s_mat = mats["crimson"] if i in (1, 3) else mats["solar"] if i == 2 else mats["chrome"]
        add_cyl(f"{name_prefix}_Spring_{i}", 0.013, 0.44, kx, 0.315, -0.74, s_mat, axis="Z", segments=8, parent=root)

    # Pulley risers, chrome wheels & tensioned lines + curved tubular U-footbar
    for sx in (-0.29, 0.29):
        add_cyl(f"{name_prefix}_Riser_{sx}", 0.020, 0.42, sx, 0.52, 1.02, mats["chrome"], segments=12, parent=root)
        add_cyl(f"{name_prefix}_Pulley_{sx}", 0.042, 0.022, sx, 0.72, 0.99, mats["graphite"], axis="X", segments=14, parent=root)
        sh_x = -0.19 if sx < 0 else 0.19
        add_curve_tube(
            f"{name_prefix}_Rope_{sx}",
            [(sx, 0.73, 0.97), (sx * 0.78, 0.58, 0.56), (sh_x, 0.45, 0.18)],
            0.006,
            mats["sand_leather"],
            parent=root,
        )

    add_curve_tube(
        f"{name_prefix}_Footbar",
        [(-0.37, 0.34, -0.88), (-0.37, 0.56, -0.96), (0.0, 0.575, -0.975), (0.37, 0.56, -0.96), (0.37, 0.34, -0.88)],
        0.022,
        mats["chrome"],
        parent=root,
    )
    return root


def create_power_squat_rack(mats, is_pt=False, tx=0.0, ty=0.0, tz=0.0, rot_y=0.0, name_prefix="Rack"):
    root = bpy.data.objects.new(f"{name_prefix}_Root", None)
    root.location = to_blender_pos(tx, ty, tz)
    root.rotation_euler = (0.0, 0.0, rot_y)
    bpy.context.collection.objects.link(root)

    accent = mats["solar"] if is_pt else mats["crimson"]
    for px in (-0.61, 0.61):
        for pz in (-0.56, 0.52):
            add_box(f"{name_prefix}_Post_{px}_{pz}", 0.085, 2.12, 0.085, px, 1.06, pz, mats["graphite"], bevel=0.008, parent=root)
        add_box(f"{name_prefix}_BaseArm_{px}", 0.085, 0.08, 1.48, px, 0.04, 0.0, mats["graphite"], bevel=0.006, parent=root)
        add_box(f"{name_prefix}_Spotter_{px}", 0.06, 0.055, 0.72, px, 0.84, 0.20, mats["anodized"], bevel=0.005, parent=root)

    if is_pt:
        for wx in (-0.50, 0.50):
            add_box(f"{name_prefix}_Stack_{wx}", 0.22, 1.65, 0.14, wx, 0.88, -0.52, mats["carbon_leather"], bevel=0.008, parent=root)

    add_cyl(f"{name_prefix}_CrossTopF", 0.026, 1.24, 0.0, 2.06, 0.52, accent, axis="X", segments=12, parent=root)
    add_cyl(f"{name_prefix}_CrossTopB", 0.026, 1.24, 0.0, 2.00, -0.56, mats["graphite"], axis="X", segments=12, parent=root)

    # Nested training bench
    add_box(f"{name_prefix}_BenchSpine", 0.24, 0.34, 1.05, 0.0, 0.18, 0.16, mats["graphite"], bevel=0.008, parent=root)
    add_box(f"{name_prefix}_BenchBack", 0.32, 0.075, 0.88, 0.0, 0.41, -0.05, mats["carbon_leather"], rot_x=0.12, bevel=0.014, parent=root)
    add_box(f"{name_prefix}_BenchSeat", 0.32, 0.075, 0.34, 0.0, 0.38, 0.54, mats["carbon_leather"], rot_x=-0.08, bevel=0.014, parent=root)

    # Olympic barbell & calibrated bumper plates
    add_cyl(f"{name_prefix}_Barbell", 0.020, 2.12, 0.0, 1.38, 0.22, mats["chrome"], axis="X", segments=12, parent=root)
    for sx in (-0.86, 0.86):
        add_cyl(f"{name_prefix}_Sleeve_{sx}", 0.036, 0.34, sx, 1.38, 0.22, mats["chrome"], axis="X", segments=12, parent=root)
        add_cyl(f"{name_prefix}_Plate25_{sx}", 0.225, 0.042, 0.76 if sx > 0 else -0.76, 1.38, 0.22, mats["crimson"], axis="X", segments=20, parent=root)
        add_cyl(f"{name_prefix}_Plate15_{sx}", 0.18, 0.036, 0.81 if sx > 0 else -0.81, 1.38, 0.22, mats["carbon_leather"], axis="X", segments=18, parent=root)
        add_cyl(f"{name_prefix}_Plate10_{sx}", 0.15, 0.032, 0.85 if sx > 0 else -0.85, 1.38, 0.22, mats["solar"], axis="X", segments=18, parent=root)
    return root


def create_velocity_treadmill(mats, tx=0.0, ty=0.0, tz=0.0, rot_y=0.0, name_prefix="Treadmill"):
    root = bpy.data.objects.new(f"{name_prefix}_Root", None)
    root.location = to_blender_pos(tx, ty, tz)
    root.rotation_euler = (0.0, 0.0, rot_y)
    bpy.context.collection.objects.link(root)

    add_box(f"{name_prefix}_DeckBase", 0.86, 0.14, 1.82, 0.0, 0.12, 0.08, mats["graphite"], bevel=0.015, parent=root)
    for rx in (-0.36, 0.36):
        add_box(f"{name_prefix}_SideRail_{rx}", 0.11, 0.032, 1.56, rx, 0.20, 0.16, mats["chrome"], bevel=0.006, parent=root)
    add_box(f"{name_prefix}_Belt", 0.58, 0.034, 1.56, 0.0, 0.198, 0.16, mats["rubber"], bevel=0.004, parent=root)
    add_box(f"{name_prefix}_MotorHood", 0.88, 0.24, 0.46, 0.0, 0.21, -0.75, mats["carbon_leather"], bevel=0.035, parent=root)

    for ux in (-0.38, 0.38):
        add_box(f"{name_prefix}_Column_{ux}", 0.08, 1.14, 0.12, ux, 0.74, -0.68, mats["graphite"], rot_x=0.18, bevel=0.012, parent=root)
        add_curve_tube(
            f"{name_prefix}_Handrail_{ux}",
            [(ux, 1.18, -0.62), (ux, 1.06, -0.18), (ux, 0.88, -0.14)],
            0.022,
            mats["graphite"],
            parent=root,
        )

    add_box(f"{name_prefix}_Console", 0.80, 0.34, 0.18, 0.0, 1.29, -0.58, mats["carbon_leather"], rot_x=-0.45, bevel=0.022, parent=root)
    add_box(f"{name_prefix}_Screen", 0.58, 0.19, 0.022, 0.0, 1.31, -0.48, mats["solar"], rot_x=-0.45, bevel=0.004, parent=root)
    return root


def create_yoga_mat_station(mats, tx=0.0, ty=0.0, tz=0.0, rot_y=0.0, name_prefix="Yoga"):
    root = bpy.data.objects.new(f"{name_prefix}_Root", None)
    root.location = to_blender_pos(tx, ty, tz)
    root.rotation_euler = (0.0, 0.0, rot_y)
    bpy.context.collection.objects.link(root)

    add_box(f"{name_prefix}_Tray", 0.80, 0.015, 1.90, 0.0, 0.01, 0.0, mats["walnut"], bevel=0.004, parent=root)
    add_box(f"{name_prefix}_MatPad", 0.76, 0.028, 1.84, 0.0, 0.032, 0.0, mats["linen_mat"], bevel=0.008, parent=root)
    add_cyl(f"{name_prefix}_Bolster", 0.088, 0.58, 0.0, 0.10, -0.60, mats["sand_leather"], axis="X", segments=16, parent=root)
    for bx in (-0.24, 0.24):
        add_box(f"{name_prefix}_Cork_{bx}", 0.14, 0.09, 0.22, bx, 0.075, -0.82, mats["cork"], bevel=0.01, parent=root)
    return root


def create_dance_audio_rig(mats, tx=0.0, ty=0.0, tz=0.0, rot_y=0.0, name_prefix="AudioRig"):
    root = bpy.data.objects.new(f"{name_prefix}_Root", None)
    root.location = to_blender_pos(tx, ty, tz)
    root.rotation_euler = (0.0, 0.0, rot_y)
    bpy.context.collection.objects.link(root)

    add_box(f"{name_prefix}_Sub", 0.70, 0.64, 0.56, 0.0, 0.32, 0.0, mats["graphite"], bevel=0.015, parent=root)
    add_cyl(f"{name_prefix}_Pole", 0.032, 0.64, 0.0, 0.88, 0.0, mats["chrome"], segments=12, parent=root)
    add_box(f"{name_prefix}_ArrayLow", 0.56, 0.42, 0.38, 0.0, 1.24, 0.0, mats["carbon_leather"], rot_x=0.08, bevel=0.012, parent=root)
    add_box(f"{name_prefix}_ArrayHigh", 0.52, 0.34, 0.35, 0.0, 1.62, 0.03, mats["carbon_leather"], rot_x=0.16, bevel=0.012, parent=root)
    add_cyl(f"{name_prefix}_Waveguide", 0.13, 0.036, 0.0, 1.24, 0.20, mats["solar"], axis="Z", segments=20, parent=root)
    return root


# ============================================================================
# Architectural Shell + Fixtures Builder from kinetiq_canonical.json
# ============================================================================
def build_architectural_shell(canonical, mats):
    bounds = canonical["bounds"]
    root = bpy.data.objects.new("KinetiqArchitecturalShell", None)
    bpy.context.collection.objects.link(root)

    # Outer architectural plinth & dark diorama skirt
    add_box(
        "OuterSlab",
        bounds["width"],
        0.10,
        bounds["depth"],
        bounds["centerX"],
        0.02,
        bounds["centerZ"],
        mats["concrete_floor"],
        bevel=0.012,
        parent=root,
    )
    add_box(
        "OuterPlinthTrim",
        bounds["width"] + 0.32,
        0.14,
        bounds["depth"] + 0.32,
        bounds["centerX"],
        -0.06,
        bounds["centerZ"],
        mats["podium_edge"],
        bevel=0.012,
        parent=root,
    )
    add_box(
        "OuterPlinthBrassBelt",
        bounds["width"] + 0.24,
        0.022,
        bounds["depth"] + 0.24,
        bounds["centerX"],
        0.015,
        bounds["centerZ"],
        mats["brass_trim"],
        bevel=0.004,
        parent=root,
    )

    zone_mat_map = {
        "RUBBER_SPECKLED": mats["rubber"],
        "OAK_WARM": mats["oak"],
        "SPRUNG_OAK": mats["sprung_oak"],
        "STUDIO_CONCRETE": mats["concrete_floor"],
        "TURF_GRAPHITE": mats["turf"],
    }
    for z in canonical["zones"]:
        zmat = zone_mat_map.get(z["floorMaterial"], mats["concrete_floor"])
        add_box(
            f"Floor_{z['areaId']}",
            z["width"] - 0.10,
            0.018,
            z["depth"] - 0.10,
            z["centerX"],
            0.072,
            z["centerZ"],
            zmat,
            bevel=0.004,
            parent=root,
        )
        # Subtle brass perimeter reveal border framing every training zone
        add_box(
            f"Border_{z['areaId']}",
            z["width"] - 0.04,
            0.012,
            z["depth"] - 0.04,
            z["centerX"],
            0.068,
            z["centerZ"],
            mats["brass_trim"],
            bevel=0.002,
            parent=root,
        )

    # Cutaway Architectural Walls, Glazed Partitions & Mirror Walls
    for w in canonical["walls"]:
        dx = w["x2"] - w["x1"]
        dz = w["z2"] - w["z1"]
        length = math.hypot(dx, dz)
        cx = (w["x1"] + w["x2"]) / 2.0
        cz = (w["z1"] + w["z2"]) / 2.0
        angle_y = -math.atan2(dz, dx)
        h = w["height"]
        th = w["thickness"]
        kind = w["kind"]
        wid = w["id"]

        if kind == "GLAZED_PARTITION":
            add_box(f"{wid}_TrackBot", length, 0.08, th + 0.03, cx, 0.12, cz, mats["anodized"], rot_y=angle_y, bevel=0.004, parent=root)
            add_box(f"{wid}_TrackTop", length, 0.055, th + 0.02, cx, 0.08 + h - 0.025, cz, mats["anodized"], rot_y=angle_y, bevel=0.004, parent=root)
            mullion_count = max(2, int(math.floor(length / 1.35)) + 1)
            for mi in range(mullion_count):
                t = mi / max(1, mullion_count - 1) - 0.5
                mx = cx + dx * t
                mz = cz + dz * t
                add_box(f"{wid}_Mul_{mi}", 0.045, h, th + 0.025, mx, 0.08 + h / 2.0, mz, mats["anodized"], rot_y=angle_y, bevel=0.003, parent=root)
            add_box(f"{wid}_Glass", max(0.1, length - 0.04), h - 0.12, 0.026, cx, 0.08 + h / 2.0, cz, mats["glass"], rot_y=angle_y, bevel=0.0, parent=root)
        elif kind == "MIRROR_WALL":
            add_box(f"{wid}_Back", length, h, th, cx, 0.08 + h / 2.0, cz, mats["anodized"], rot_y=angle_y, bevel=0.006, parent=root)
            add_box(f"{wid}_Mirror", max(0.1, length - 0.12), h - 0.24, th + 0.025, cx, 0.10 + h / 2.0, cz, mats["mirror"], rot_y=angle_y, bevel=0.003, parent=root)
        else:
            add_box(f"{wid}_Baseboard", length + 0.02, 0.11, th + 0.03, cx, 0.135, cz, mats["oak"], rot_y=angle_y, bevel=0.005, parent=root)
            add_box(f"{wid}_Wall", length, h, th, cx, 0.08 + h / 2.0, cz, mats["wall_plaster"], rot_y=angle_y, bevel=0.01, parent=root)
            add_box(f"{wid}_Cap", length + 0.02, 0.03, th + 0.02, cx, 0.08 + h + 0.01, cz, mats["anodized"], rot_y=angle_y, bevel=0.003, parent=root)

    # Fixtures
    for fx in canonical["fixtures"]:
        fx_id = fx["id"]
        kind = fx["kind"]
        x, z, rot_y = fx["x"], fx["z"], fx["rotY"]
        w, d, h = fx["width"], fx["depth"], fx["height"]

        f_root = bpy.data.objects.new(fx_id, None)
        f_root.location = to_blender_pos(x, 0.08, z)
        f_root.rotation_euler = (0.0, 0.0, rot_y)
        bpy.context.collection.objects.link(f_root)
        f_root.parent = root

        if kind == "RECEPTION_DESK":
            add_box(f"{fx_id}_Body", w, h - 0.06, d, 0.0, (h - 0.06) / 2.0, 0.0, mats["limestone"], bevel=0.015, parent=f_root)
            add_box(f"{fx_id}_CounterTop", w + 0.14, 0.06, d + 0.12, 0.0, h - 0.03, 0.0, mats["oak"], bevel=0.012, parent=f_root)
            add_box(f"{fx_id}_ToeKick", w - 0.12, 0.09, d + 0.04, 0.0, 0.045, 0.0, mats["warm_led"], bevel=0.003, parent=f_root)
            for mx in (-1.45, 1.45):
                add_box(f"{fx_id}_Monitor_{mx}", 0.56, 0.34, 0.03, mx, h + 0.24, 0.06, mats["graphite"], bevel=0.005, parent=f_root)
                add_box(f"{fx_id}_Stand_{mx}", 0.06, 0.14, 0.06, mx, h + 0.07, 0.06, mats["chrome"], bevel=0.003, parent=f_root)
        elif kind == "BRAND_WALL":
            add_box(f"{fx_id}_Slate", w, h, d, 0.0, h / 2.0, 0.0, mats["anodized"], bevel=0.01, parent=f_root)
            add_box(f"{fx_id}_GoldPlaque", 2.9, 0.68, 0.04, 0.0, h * 0.56, 0.08, mats["graphite"], bevel=0.008, parent=f_root)
            add_box(f"{fx_id}_SolarBar", 0.10, 0.52, 0.055, -1.24, h * 0.56, 0.095, mats["solar"], bevel=0.004, parent=f_root)
        elif kind == "QR_TURNSTILE":
            for sx in (-w * 0.34, w * 0.34):
                add_box(f"{fx_id}_Pier_{sx}", 0.18, h, d, sx, h / 2.0, 0.0, mats["chrome"], bevel=0.012, parent=f_root)
                add_box(f"{fx_id}_Reader_{sx}", 0.12, 0.03, 0.18, sx, h + 0.012, -d * 0.26, mats["gate_led"], bevel=0.003, parent=f_root)
            add_box(f"{fx_id}_Flap", w * 0.56, 0.66, 0.025, 0.0, 0.56, 0.0, mats["glass"], bevel=0.002, parent=f_root)
        elif kind == "LOUNGE_BENCH":
            add_box(f"{fx_id}_Frame", w - 0.12, 0.18, d - 0.08, 0.0, 0.11, 0.0, mats["oak"], bevel=0.008, parent=f_root)
            add_box(f"{fx_id}_Cushion", w, 0.18, d, 0.0, 0.29, 0.0, mats["sand_leather"], bevel=0.022, parent=f_root)
        elif kind == "PLANT_PLANTER":
            add_cyl(f"{fx_id}_Pot", w * 0.44, 0.48, 0.0, 0.24, 0.0, mats["limestone"], segments=18, parent=f_root)
            for cx, cy, cz, cr in [(0, 0.88, 0, 0.32), (-0.18, 0.74, 0.12, 0.23), (0.20, 0.76, -0.10, 0.24)]:
                mesh = bpy.data.meshes.new(f"{fx_id}_leaf_{cx}")
                bm = bmesh.new()
                bmesh.ops.create_icosphere(bm, subdivisions=2, radius=cr)
                bm.to_mesh(mesh)
                bm.free()
                lobj = bpy.data.objects.new(f"{fx_id}_Leaf_{cx}", mesh)
                lobj.location = to_blender_pos(cx, cy, cz)
                lobj.data.materials.append(mats["foliage"])
                bpy.context.collection.objects.link(lobj)
                lobj.parent = f_root
        elif kind == "DUMBBELL_RACK":
            add_box(f"{fx_id}_Tier1", w, 0.08, 0.12, 0.0, 0.42, 0.0, mats["graphite"], rot_x=0.15, bevel=0.006, parent=f_root)
            add_box(f"{fx_id}_Tier2", w, 0.08, 0.12, 0.0, 0.76, -0.08, mats["graphite"], rot_x=0.15, bevel=0.006, parent=f_root)
            for px in (-w / 2.0 + 0.12, 0.0, w / 2.0 - 0.12):
                add_box(f"{fx_id}_RackLeg_{px}", 0.08, h, d, px, h / 2.0, 0.0, mats["graphite"], bevel=0.006, parent=f_root)
            for i in range(-3, 4):
                add_cyl(f"{fx_id}_DB_{i}", 0.08, 0.26, i * 0.32, 0.84, -0.08, mats["chrome"], axis="Z", segments=12, parent=f_root)
        elif kind == "PROP_SHELF":
            add_box(f"{fx_id}_Carcass", w, h, d, 0.0, h / 2.0, 0.0, mats["oak"], bevel=0.01, parent=f_root)
            for sy in (0.45, 0.95, 1.35):
                add_box(f"{fx_id}_Shelf_{sy}", w - 0.10, 0.04, d + 0.02, 0.0, sy, 0.0, mats["walnut"], bevel=0.004, parent=f_root)
            for bx in (-0.9, -0.45, 0.0, 0.45, 0.9):
                add_cyl(f"{fx_id}_MatRoll_{bx}", 0.07, 0.34, bx, 1.06, 0.0, mats["sand_leather"], axis="Z", segments=12, parent=f_root)
        elif kind == "LIGHT_COVE":
            for lz in (-1.4, 0.0, 1.4):
                add_box(f"{fx_id}_LED_{lz}", w, 0.045, 0.11, 0.0, 2.26, lz, mats["warm_led"], bevel=0.004, parent=f_root)
        elif kind == "BENCH_PRESS":
            add_box(f"{fx_id}_Pad", w, 0.09, 0.36, 0.0, 0.44, 0.0, mats["carbon_leather"], bevel=0.012, parent=f_root)
            add_box(f"{fx_id}_Base", w - 0.24, 0.34, 0.12, 0.0, 0.19, 0.0, mats["graphite"], bevel=0.008, parent=f_root)

    # Backlit Arched Feature Mirrors in Pilates Studio (East wall inspired by Sola Reformer reference)
    for idx, mz in enumerate([1.2, 3.0, 4.8]):
        add_box(f"PilatesArchBacking_{idx}", 0.06, 1.98, 1.24, 7.82, 1.12, mz, mats["warm_led"], bevel=0.004, parent=root)
        add_box(f"PilatesArchGlass_{idx}", 0.08, 1.88, 1.08, 7.77, 1.10, mz, mats["mirror"], bevel=0.004, parent=root)
        add_cyl(f"PilatesArchTopLED_{idx}", 0.62, 0.055, 7.82, 2.08, mz, mats["warm_led"], axis="X", segments=20, parent=root)
        add_cyl(f"PilatesArchTopGlass_{idx}", 0.54, 0.075, 7.77, 2.08, mz, mats["mirror"], axis="X", segments=20, parent=root)

    # Warm Overhead Reception Lighting Bar
    add_box("ReceptionLightBlade", 5.8, 0.06, 0.14, -7.4, 2.38, -10.1, mats["warm_led"], bevel=0.005, parent=root)
    return root


def export_glb(filepath):
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        export_apply=True,
        export_materials="EXPORT",
        export_lights=False,
        export_cameras=False,
    )
    size_kb = os.path.getsize(filepath) / 1024.0
    print(f"[KINETIQ Blender Pipeline] Exported {filepath} ({size_kb:.1f} KB)")


def add_studio_camera(name, pos_three, target_three, lens=42):
    cam_data = bpy.data.cameras.new(name + "_cam")
    cam_data.lens = lens
    cam_obj = bpy.data.objects.new(name, cam_data)
    cam_pos = Vector(to_blender_pos(*pos_three))
    tgt_pos = Vector(to_blender_pos(*target_three))
    cam_obj.location = cam_pos
    direction = tgt_pos - cam_pos
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(cam_obj)
    return cam_obj


def configure_cycles_lighting():
    world = bpy.data.worlds.new("KinetiqDaylight")
    bpy.context.scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.78, 0.81, 0.86, 1.0)
        bg.inputs["Strength"].default_value = 0.85

    sun_data = bpy.data.lights.new("ArchitecturalSun", type="SUN")
    sun_data.energy = 3.2
    sun_data.color = (1.0, 0.96, 0.89)
    sun_data.angle = math.radians(4.5)
    sun_obj = bpy.data.objects.new("ArchitecturalSun", sun_data)
    sun_obj.location = to_blender_pos(15.0, 24.0, 14.0)
    sun_obj.rotation_euler = (Vector(to_blender_pos(-2.5, 0.0, -1.0)) - sun_obj.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(sun_obj)

    area_data = bpy.data.lights.new("PilatesSoftbox", type="AREA")
    area_data.energy = 120.0
    area_data.size = 4.5
    area_data.color = (1.0, 0.95, 0.88)
    area_obj = bpy.data.objects.new("PilatesSoftbox", area_data)
    area_obj.location = to_blender_pos(4.0, 4.5, 3.0)
    bpy.context.collection.objects.link(area_obj)


def run_pipeline(canonical_path, out_dir, render_dir=None):
    with open(canonical_path, "r", encoding="utf-8") as fh:
        canonical = json.load(fh)

    os.makedirs(out_dir, exist_ok=True)

    # 1. Export each standalone Equipment GLB cleanly centered at [0, 0, 0]
    builders = {
        "eq-pilates-reformer": lambda m: create_pilates_reformer(m),
        "eq-power-squat-rack": lambda m: create_power_squat_rack(m, is_pt=False),
        "eq-velocity-treadmill": lambda m: create_velocity_treadmill(m),
        "eq-yoga-mat-station": lambda m: create_yoga_mat_station(m),
        "eq-dance-audio-rig": lambda m: create_dance_audio_rig(m),
        "eq-pt-functional-rig": lambda m: create_power_squat_rack(m, is_pt=True, name_prefix="PT_Rig"),
    }
    for asset_id, builder_fn in builders.items():
        clear_scene()
        mats = build_material_bank()
        builder_fn(mats)
        export_glb(os.path.join(out_dir, f"{asset_id}.glb"))

    # 2. Export Architectural Shell GLB aligned to exact CanonicalSpatialFacility bounds
    clear_scene()
    mats = build_material_bank()
    build_architectural_shell(canonical, mats)
    export_glb(os.path.join(out_dir, "kinetiq-architectural-shell.glb"))

    # 3. Assemble Full Facility Master .blend + optional Cycles inspection renders
    clear_scene()
    mats = build_material_bank()
    build_architectural_shell(canonical, mats)

    for eq in canonical["equipment"]:
        eq_type = eq["equipmentType"]
        ex, ez, erot = eq["x"], eq["z"], eq.get("rotY", 0.0)
        ey = 0.08
        eid = eq["equipmentId"]
        if eq_type == "PILATES_REFORMER":
            create_pilates_reformer(mats, ex, ey, ez, erot, name_prefix=eid)
        elif eq_type in ("POWER_RACK", "SQUAT_RACK"):
            create_power_squat_rack(mats, False, ex, ey, ez, erot, name_prefix=eid)
        elif eq_type == "TREADMILL":
            create_velocity_treadmill(mats, ex, ey, ez, erot, name_prefix=eid)
        elif eq_type in ("YOGA_STATION", "YOGA_MAT_STATION"):
            create_yoga_mat_station(mats, ex, ey, ez, erot, name_prefix=eid)
        elif eq_type in ("AUDIO_RIG", "AUDIO_SYSTEM"):
            create_dance_audio_rig(mats, ex, ey, ez, erot, name_prefix=eid)
        else:
            create_power_squat_rack(mats, True, ex, ey, ez, erot, name_prefix=eid)

    configure_cycles_lighting()
    blend_path = os.path.join(os.path.dirname(canonical_path), "kinetiq_dollhouse_master.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"[KINETIQ Blender Pipeline] Saved master source scene -> {blend_path}")

    if render_dir:
        os.makedirs(render_dir, exist_ok=True)
        scene = bpy.context.scene
        scene.render.engine = "CYCLES"
        scene.cycles.device = "CPU"
        scene.cycles.samples = 24
        scene.cycles.use_denoising = True
        scene.render.resolution_x = 1280
        scene.render.resolution_y = 720
        scene.render.image_settings.file_format = "PNG"

        anchors = canonical["cameraAnchors"]
        cam_specs = [
            ("01-blender-dollhouse-overview.png", anchors["OVERVIEW"]["position"], anchors["OVERVIEW"]["target"], 40),
            ("02-blender-pilates-studio.png", anchors["PILATES"]["position"], anchors["PILATES"]["target"], 42),
            ("03-blender-gym-zone.png", anchors["GYM"]["position"], anchors["GYM"]["target"], 42),
            ("04-blender-reformer-closeup.png", (4.5, 1.85, 3.8), (2.2, 0.45, 2.2), 54),
        ]
        for fname, pos, tgt, lens in cam_specs:
            cam = add_studio_camera(f"Cam_{fname}", pos, tgt, lens=lens)
            scene.camera = cam
            scene.render.filepath = os.path.join(render_dir, fname)
            bpy.ops.render.render(write_still=True)
            print(f"[KINETIQ Blender Pipeline] Rendered {scene.render.filepath}")


if __name__ == "__main__":
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []

    def arg_val(flag, default):
        if flag in argv:
            i = argv.index(flag)
            if i + 1 < len(argv):
                return argv[i + 1]
        return default

    c_path = os.path.abspath(arg_val("--canonical", "scripts/blender/kinetiq_canonical.json"))
    o_dir = os.path.abspath(arg_val("--out", "public/assets/spatial/glb"))
    r_raw = arg_val("--render-dir", None)
    r_dir = os.path.abspath(r_raw) if r_raw else None
    run_pipeline(c_path, o_dir, r_dir)
