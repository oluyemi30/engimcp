"""EngiMCP electronics module."""

from __future__ import annotations

from collections.abc import Sequence

from engimcp_ngspice import find_ngspice, ngspice_version
from engimcp_sdk import (
    Discipline,
    EngineeringError,
    EngineeringModule,
    ExternalRequirement,
    ModuleManifest,
    Permission,
    PromptSpec,
    RequirementStatus,
    ResourceSpec,
    ToolSpec,
)

from . import circuits as c
from . import formulas as f
from . import logic, sequential

CONVENTIONS = """# EngiMCP electronics conventions

- Values are plain SI numbers or strings with a unit: `0.02` and `"20 mA"` are the same current.
- Ground is the node `0` or `gnd`.
- Current is positive when it enters a component's positive terminal, so a source that delivers
  power shows a negative current and negative absorbed power.
- `analyze_circuit` solves linear DC circuits. `simulate_circuit` runs ngspice on the same
  component format and adds capacitors, inductors, LEDs and step sources.
- `physically_verified` is always false. A calculation or simulation is not a hardware test.
"""


def _design_led(arguments: dict[str, str]) -> str:
    return (f"Choose a series resistor for an LED on a {arguments.get('supply', '12 V')} supply "
            f"at {arguments.get('current', '20 mA')}. Call calculate_resistor_value, then confirm "
            "the operating point with simulate_circuit. Report the exact value, the standard "
            "value, the resistor power, and every assumption and warning.")


TOOLS = (
    ToolSpec("calculate_ohms_law", "Ohm's law",
             "Give any two of voltage, current and resistance to get the third, and the power.",
             f.TwoOfThreeInput, f.OhmsLawResult, f.calculate_ohms_law),
    ToolSpec("calculate_electrical_power", "Electrical power",
             "Power in a resistive load from any two of voltage, current and resistance.",
             f.TwoOfThreeInput, f.PowerResult, f.calculate_electrical_power),
    ToolSpec("calculate_voltage_divider", "Voltage divider",
             "Output voltage, current and dissipation of a two-resistor divider, with an "
             "optional load.", f.DividerInput, f.DividerResult, f.calculate_voltage_divider),
    ToolSpec("calculate_resistor_value", "LED series resistor",
             "Series resistor for one or more LEDs from supply voltage, forward voltage and "
             "current. Also gives the next standard value and a power rating.",
             f.LedResistorInput, f.LedResistorResult, f.calculate_resistor_value,
             limitations=("An example calculation, not a component recommendation.",)),
    ToolSpec("calculate_resistor_network", "Series and parallel resistors",
             "Equivalent resistance of resistors in series or in parallel.",
             f.ResistorNetworkInput, f.ResistanceResult, f.calculate_resistor_network),
    ToolSpec("calculate_capacitor", "Capacitor",
             "Charge and stored energy at a voltage, and reactance at a frequency.",
             f.CapacitorInput, f.CapacitorResult, f.calculate_capacitor),
    ToolSpec("calculate_rc_circuit", "RC circuit",
             "Time constant, cutoff frequency and, for a given time, the capacitor voltage.",
             f.RcInput, f.RcResult, f.calculate_rc_circuit),
    ToolSpec("analyze_circuit", "DC circuit analysis",
             "Solve every node voltage and branch current of a DC circuit of resistors and "
             "sources with Kirchhoff's laws.", c.AnalyzeInput, c.AnalyzeResult, c.analyze_circuit),
    ToolSpec("simulate_circuit", "Simulate with ngspice",
             "Run a real ngspice simulation of a circuit: its resting voltages, its behaviour over "
             "time, or its response over frequency. Takes resistors, capacitors, inductors, "
             "diodes, LEDs, transistors, op-amps and sources.",
             c.SimulateInput, c.SimulateResult, c.simulate_circuit,
             permissions=frozenset({Permission.COMPUTE, Permission.ENGINE_RUN}),
             timeout_seconds=30,
             limitations=("Needs ngspice installed.", "Returns at most about 400 samples.")),
    ToolSpec("analyze_logic", "Logic gates and truth tables",
             "Truth table and simplified form of a Boolean expression or a circuit of logic gates.",
             logic.LogicInput, logic.LogicResult, logic.analyze_logic,
             limitations=("Combinational logic only: no flip-flops, clocks or gate delays.",
                          "At most 8 inputs.")),
    ToolSpec("simulate_logic", "Flip-flops and counters",
             "Step a clocked circuit of gates and D, T or JK flip-flops, and get its timing "
             "diagram.", sequential.SequentialInput, sequential.SequentialResult,
             sequential.simulate_logic),
)


class ElectronicsModule(EngineeringModule):
    manifest = ModuleManifest(
        id="engimcp.electronics",
        name="Electronics",
        description="Ohm's law, power, dividers, LED resistors, RC circuits, DC circuit analysis, "
                    "ngspice simulation, logic gates and flip-flops.",
        version="0.3.0",
        discipline=Discipline.ELECTRONICS,
        permissions=(Permission.COMPUTE, Permission.ENGINE_RUN),
        requirements=(ExternalRequirement(
            name="ngspice", purpose="simulate_circuit",
            install_url="https://ngspice.sourceforge.io/download.html"),),
        validation="Calculations check Kirchhoff's laws or an equivalent formula. The ngspice "
                   "tests compare simulations with closed-form results.",
        test_suites=("tests/unit/test_electronics.py", "tests/unit/test_logic.py",
                     "tests/unit/test_sequential.py",
                     "tests/integration/test_ngspice.py"),
        limitations=("Ideal components: no tolerance, parasitics or thermal effects.",),
    )

    def tools(self) -> Sequence[ToolSpec]:
        return TOOLS

    def resources(self) -> Sequence[ResourceSpec]:
        return (ResourceSpec("engimcp://electronics/conventions", "Electronics conventions",
                             "Units, ground, and sign conventions", lambda: CONVENTIONS),)

    def prompts(self) -> Sequence[PromptSpec]:
        return (PromptSpec("design_led_resistor", "Choose and check an LED series resistor",
                           (("supply", "Supply voltage, such as 12 V"),
                            ("current", "LED current, such as 20 mA")), _design_led),)

    def check_requirements(self, settings: dict[str, str]) -> list[RequirementStatus]:
        try:
            binary = find_ngspice(settings)
            detail = f"version {ngspice_version(binary)}"
        except EngineeringError as exc:
            return [RequirementStatus(name="ngspice", available=False, detail=exc.message)]
        return [RequirementStatus(name="ngspice", available=True, detail=detail)]


module = ElectronicsModule()
