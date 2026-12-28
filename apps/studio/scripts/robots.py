"""Makes the light robot models in public/robots from MuJoCo Menagerie.

Run it only to add or update a robot. Give it a checkout of https://github.com/google-deepmind/mujoco_menagerie:

    uv run --no-project --with trimesh --with fast-simplification --with scipy --with networkx \\
        python scripts/robots.py <checkout>
"""

import shutil
import sys
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

import trimesh

SOURCE, OUT = Path(sys.argv[1]), Path(__file__).parent.parent / "public" / "robots"
NOTE = """This robot model comes from MuJoCo Menagerie, https://github.com/google-deepmind/mujoco_menagerie,
folder {folder}, commit {commit}. Its licence is in LICENSE.

EngiMCP changed it: the drawn meshes were joined and made simpler, a "grip" site was added
between the fingers, the poses were left out{more}.
Masses, joints, arm motors and motor limits are unchanged.
"""


def light(mesh: trimesh.Trimesh, triangles: int) -> trimesh.Trimesh:
    mesh.merge_vertices(merge_tex=True, merge_norm=True)
    return (
        mesh.simplify_quadric_decimation(face_count=triangles)
        if len(mesh.faces) > triangles
        else mesh
    )


def make(
    folder: str,
    xml: str,
    name: str,
    *,
    share: float,
    site: tuple[str, dict[str, str]],
    paint: dict[str, str],
    turn: str | None,
    more: str,
    commit: str,
) -> None:
    source, out = SOURCE / folder, OUT / name
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    root = ET.parse(source / xml).getroot()
    assets = root.find("asset")
    assert assets is not None
    files = {
        m.get("name") or Path(m.get("file", "")).stem: m.get("file", "")
        for m in assets.findall("mesh")
    }
    drawn: set[str] = set()
    for body in root.iter("body"):
        groups: dict[tuple[str, str], list[str]] = defaultdict(list)
        for geom in list(body.findall("geom")):
            if "visual" in geom.get("class", ""):
                groups[geom.get("class", ""), geom.get("material", "")].append(geom.get("mesh", ""))
                body.remove(geom)
        for (kind, material), meshes in groups.items():
            whole = trimesh.util.concatenate(
                [trimesh.load(source / "assets" / files[m], force="mesh") for m in meshes]
            )
            title = f"{body.get('name')}_{material or kind}"
            light(whole, max(150, int(len(whole.faces) * share))).export(out / f"{title}.stl")
            ET.SubElement(assets, "mesh", name=title, file=f"{title}.stl")
            ET.SubElement(
                body,
                "geom",
                {"class": kind, "mesh": title, **({"material": material} if material else {})},
            )
            drawn.add(title)
        if body.get("name") == site[0]:
            ET.SubElement(body, "site", name="grip", size="0.002", group="4", **site[1])
    used = {g.get("mesh") for g in root.iter("geom")} - drawn - {None}
    for mesh in list(assets.findall("mesh")):
        title = mesh.get("name") or Path(mesh.get("file", "")).stem
        if title in drawn:
            continue
        if title not in used:
            assets.remove(mesh)
            continue
        # Only the outer shape touches other things, so the hull is enough.
        trimesh.load(source / "assets" / files[title], force="mesh").convex_hull.export(
            out / f"{title}_hull.stl"
        )
        mesh.set("name", title)
        mesh.set("file", f"{title}_hull.stl")
        mesh.set("maxhullvert", "48")
    for material in assets.findall("material"):
        if material.get("name") in paint:
            material.set("rgba", paint[material.get("name", "")])
    for key in root.findall("keyframe"):
        root.remove(key)
    compiler = root.find("compiler")
    assert compiler is not None
    compiler.attrib.pop("meshdir", None)
    if turn:
        base = root.find("worldbody/body")
        assert base is not None
        base.set("quat", turn)
    # The published grip of the real hand is 70 N. Menagerie's softer value drops over 0.1 kg.
    for motor in root.iter("general"):
        if motor.get("tendon") == "split":
            motor.set("gainprm", "0.8784313725 0 0")
            motor.set("biasprm", "0 -5600 -100")
            motor.set("forcerange", "-140 140")
    ET.indent(root)
    (out / "robot.xml").write_text(ET.tostring(root, encoding="unicode") + "\n", encoding="utf-8")
    shutil.copy(source / "LICENSE", out / "LICENSE")
    (out / "NOTE.txt").write_text(
        NOTE.format(folder=folder, commit=commit, more=more), encoding="utf-8"
    )
    print(
        name,
        sum(f.stat().st_size for f in out.iterdir()) // 1000,
        "kB",
        len(list(out.glob("*.stl"))),
        "meshes",
    )


head = (SOURCE / ".git" / "HEAD").read_text().strip()
commit = (SOURCE / ".git" / head[5:]).read_text().strip() if head.startswith("ref: ") else head
# The z axis of the grip site points out of the hand. Its y axis is the way the fingers close.
make(
    "trs_so_arm100",
    "so_arm100.xml",
    "so100",
    share=0.25,
    commit=commit,
    turn="0.7071068 0 0 0.7071068",
    site=("Fixed_Jaw", {"pos": "-0.004 -0.094 0", "xyaxes": "0 0 -1 1 0 0"}),
    paint={"white": "1 0.42 0.23 1", "black": "0.13 0.15 0.18 1"},
    more=", the base was turned a quarter turn, and the printed parts are orange",
)
make(
    "franka_emika_panda",
    "panda.xml",
    "panda",
    share=0.075,
    commit=commit,
    turn=None,
    site=("hand", {"pos": "0 0 0.1034"}),
    paint={},
    more=", and the hand grips with up to 70 N, as in its data sheet",
)
