"""
KINETIQ — Reproducible Blender 4.x Python Architectural & Equipment Asset Generator
Author: Nguyen Trong Tuan (Nguyễn Trọng Tuấn)

Usage (when Blender 4.0+ is installed locally):
  blender --background --python scripts/blender/build_kinetiq_dollhouse.py -- --out public/assets/spatial/glb

Note:
  In environments where `blender` binary is not installed, KINETIQ automatically renders
  its synchronized Three.js PBR + tangent-space NormalMap + mergeGeometries runtime pipeline
  using the exact same CanonicalSpatialFacility meter coordinates.
"""

import math
import os
import sys

try:
    import bpy
except ImportError:
    print("[KINETIQ Blender Pipeline] `bpy` module unavailable. Run inside Blender 4.x CLI.")
    sys.exit(0)


def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)


def make_pbr_mat(name, base_rgba, roughness=0.45, metallic=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = base_rgba
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


def add_beveled_box(name, size, loc, mat, bevel_width=0.015):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size[0], size[2], size[1])
    bpy.ops.object.transform_apply(scale=True)
    bev = obj.modifiers.new(name="Bevel", type="BEVEL")
    bev.width = bevel_width
    bev.segments = 3
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)
    return obj


def build_pilates_reformer_glb(out_dir):
    clear_scene()
    oak = make_pbr_mat("KinetiqOak", (0.82, 0.66, 0.47, 1.0), roughness=0.48, metallic=0.02)
    chrome = make_pbr_mat("KinetiqChrome", (0.86, 0.88, 0.91, 1.0), roughness=0.18, metallic=0.92)
    leather = make_pbr_mat("KinetiqSandLeather", (0.90, 0.87, 0.82, 1.0), roughness=0.58, metallic=0.0)
    carbon = make_pbr_mat("KinetiqCarbon", (0.13, 0.14, 0.17, 1.0), roughness=0.50, metallic=0.08)

    for sx in (-0.39, 0.39):
        add_beveled_box(f"Rail_{sx}", (0.075, 0.15, 2.24), (sx, 0.0, 0.28), oak, 0.01)
    for ez in (-1.08, 1.08):
        add_beveled_box(f"End_{ez}", (0.84, 0.16, 0.09), (0.0, ez, 0.28), oak, 0.01)

    add_beveled_box("CarriagePad", (0.68, 0.095, 0.94), (0.0, -0.1, 0.43), leather, 0.02)
    add_beveled_box("Headrest", (0.30, 0.075, 0.22), (0.0, 0.28, 0.49), carbon, 0.015)
    for sx in (-0.19, 0.19):
        add_beveled_box(f"Shoulder_{sx}", (0.11, 0.155, 0.13), (sx, 0.14, 0.52), carbon, 0.015)

    bpy.ops.mesh.primitive_cylinder_add(radius=0.022, depth=0.82, location=(0.0, -0.95, 0.54), rotation=(0, math.pi / 2, 0))
    fb = bpy.context.active_object
    fb.data.materials.append(chrome)

    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, "eq-pilates-reformer.glb")
    bpy.ops.export_scene.gltf(filepath=out_path, export_format="GLB", export_apply=True)
    print(f"[KINETIQ Blender Pipeline] Exported {out_path}")


if __name__ == "__main__":
    out_target = "public/assets/spatial/glb"
    if "--out" in sys.argv:
        idx = sys.argv.index("--out")
        if idx + 1 < len(sys.argv):
            out_target = sys.argv[idx + 1]
    build_pilates_reformer_glb(out_target)
