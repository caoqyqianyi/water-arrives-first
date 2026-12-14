#!/usr/bin/env python3
"""
verify_index.py — recompute the exposure index from the shipped data.

The map's dot sizes come from three numbers per property: distance to the coast,
distance to the nearest major river, and ground elevation. This script rebuilds
the index from those three columns in `data/atlas.json` and reports how closely
it reproduces the published values, so the model is checkable without network
access, a GIS, or a single dependency outside the standard library.

    python3 pipeline/verify_index.py

Exit code 0 means every property agrees to within 0.11 index points.
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ATLAS = ROOT / "data" / "atlas.json"


def exposure(d_coast: float, d_river: float, elev_m: float | None) -> float:
    """The model, in one place.

    Two physical terms, each decaying with distance, and a low-ground term that
    decides whether water arriving at the property can actually stand there:

        coastal  = exp(-d_coast / 40) * (0.25 + 0.75 * exp(-elev / 25))
        riverine = exp(-d_river / 15)
        low      = exp(-elev / 90)
        index    = 100 * max(coastal, riverine) * (0.45 + 0.55 * low)

    The index is a maximum rather than a sum: a property 2 km from the sea and
    800 km from a river is exposed once, not twice. Elevation enters twice on
    purpose — once through the decay length of the coastal term (surge dies
    quickly with height) and once as a standing-water ceiling.
    """
    elev = 0.0 if elev_m is None else max(0.0, float(elev_m))
    low_ground = math.exp(-elev / 90.0)
    coastal = math.exp(-float(d_coast) / 40.0) * (0.25 + 0.75 * math.exp(-elev / 25.0))
    riverine = math.exp(-float(d_river) / 15.0)
    return float(100 * max(coastal, riverine) * (0.45 + 0.55 * low_ground))


def main() -> int:
    atlas = json.loads(ATLAS.read_text())
    rows = atlas["sites"]

    diffs = []
    for r in rows:
        mine = round(exposure(r["d_coast"], r["d_river"], r["elev"]), 1)
        diffs.append((abs(mine - r["idx"]), r["name"], mine, r["idx"]))

    diffs.sort(reverse=True)
    worst = diffs[0][0]
    agree = sum(1 for d in diffs if d[0] <= 0.11)

    print(f"{len(rows)} properties in {ATLAS.relative_to(ROOT)}")
    print(f"reproduced to 0.1: {agree}/{len(rows)}   worst gap: {worst:.2f}")
    if worst > 0.11:
        print("\nlargest disagreements:")
        for d, name, mine, theirs in diffs[:5]:
            print(f"  {d:5.2f}  {name[:52]:52s} recomputed {mine:5.1f} vs published {theirs:5.1f}")
        return 1

    # the archetypes are a Gaussian mixture over the same three columns, fitted
    # once in the upstream pipeline; here we only sanity-check their sizes
    counts = {}
    for r in rows:
        counts[r["arch"]] = counts.get(r["arch"], 0) + 1
    print("\narchetype sizes (from the mixture, not recomputed here):")
    for k, v in sorted(counts.items(), key=lambda kv: -kv[1]):
        print(f"  {k:22s} {v:4d}")

    zeros = sum(1 for r in rows if r["idx"] == 0)
    capped = sum(1 for r in rows if r["d_river"] >= 900)
    flat = sum(1 for r in rows if r["elev"] == 0)
    print(f"\nwhere the screen is thin: {zeros} at index 0, "
          f"{capped} at the 900 km river cap, {flat} sampling 0 m elevation")
    return 0


if __name__ == "__main__":
    sys.exit(main())
