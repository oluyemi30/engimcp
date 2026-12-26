"""Runs ngspice in batch mode on decks that EngiMCP has built or checked."""

from .cards import check_card
from .runner import (
    MAX_POINTS,
    Analysis,
    OperatingPoint,
    SimulationData,
    Sweep,
    Transient,
    find_ngspice,
    ngspice_version,
    run,
)

__all__ = ["MAX_POINTS", "Analysis", "OperatingPoint", "SimulationData", "Sweep",
           "Transient",
           "check_card", "find_ngspice", "ngspice_version", "run"]
