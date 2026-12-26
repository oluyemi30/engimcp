"""EngiMCP civil and structural module."""

from collections.abc import Sequence

from engimcp_sdk import Discipline, EngineeringModule, ModuleManifest, ToolSpec

from . import beams as b
from . import members as m
from . import quantities as q

TOOLS = (
    ToolSpec("analyze_beam", "Beam analysis",
             "Reactions, shear force, bending moment and deflection of a beam with any supports, "
             "point loads, distributed loads and moments. Handles continuous beams.",
             b.BeamInput, b.BeamResult, b.analyze_beam),
    ToolSpec("analyze_frame", "Frame and truss analysis",
             "Member forces, displacements and reactions of a plane truss or rigid frame.",
             b.FrameInput, b.FrameResult, b.analyze_frame),
    ToolSpec("calculate_section_properties", "Section properties",
             "Area, second moments, elastic and plastic moduli of rectangles, tubes, I and T "
             "sections.", m.SectionInput, m.SectionResult, m.calculate_section_properties),
    ToolSpec("calculate_column_buckling", "Column buckling",
             "Euler buckling load of a column, and its nominal strength in steel.",
             m.ColumnInput, m.ColumnResult, m.calculate_column_buckling),
    ToolSpec("calculate_concrete_beam", "Reinforced concrete beam",
             "Bending strength of a rectangular reinforced concrete section to ACI 318.",
             m.ConcreteBeamInput, m.ConcreteBeamResult, m.calculate_concrete_beam),
    ToolSpec("calculate_bearing_capacity", "Foundation bearing capacity",
             "Ultimate and allowable soil pressure under a shallow footing.",
             m.BearingInput, m.BearingResult, m.calculate_bearing_capacity),
    ToolSpec("calculate_open_channel", "Open channel flow",
             "Normal depth or flow in a drain, canal or channel, with Manning's equation.",
             m.ChannelInput, m.ChannelResult, m.calculate_open_channel),
    ToolSpec("calculate_concrete_quantities", "Concrete materials",
             "Cement bags, sand, gravel and water for a slab, footing, column or beam, and the "
             "cost with your prices.", q.ConcreteInput, q.ConcreteResult,
             q.calculate_concrete_quantities),
    ToolSpec("calculate_block_wall", "Block wall materials",
             "Blocks, cement and sand for a wall, and the cost with your prices.",
             q.BlockWallInput, q.BlockWallResult, q.calculate_block_wall),
)


class CivilModule(EngineeringModule):
    manifest = ModuleManifest(
        id="engimcp.civil", name="Civil and structural",
        description="Beams, frames, trusses, sections, columns, concrete, foundations, "
                    "channels, and materials for concrete and walls.",
        version="0.3.0", discipline=Discipline.CIVIL,
        validation="Structures are checked for equilibrium separately from the solver. The tests "
                   "compare results with published formulas.",
        test_suites=("tests/unit/test_civil.py", "tests/unit/test_quantities.py"),
        limitations=("Not a complete design-code check.", "Linear, static and two-dimensional."))

    def tools(self) -> Sequence[ToolSpec]:
        return TOOLS


module = CivilModule()
