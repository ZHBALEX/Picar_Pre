"""Read-only run sheet from solver controls and the saved grid coordinates."""
from io import BytesIO
from math import hypot, isfinite, isclose
import re

import numpy as np


def quick_check(case, report, mesh):
    path = case / "input.dat"
    lines = path.read_text(encoding="utf-8-sig", errors="replace").splitlines() if path.exists() else []
    issues = list(report["validation"])

    def values(key, count):
        for index, line in enumerate(lines[:-1]):
            if re.match(r"^\s*" + key + r"\b", line, re.I):
                fields = lines[index + 1].split("!")[0].replace(",", " ").split()[:count]
                try:
                    numbers = [float(v.lower().replace("d", "e")) for v in fields]
                    if len(numbers) == count and all(map(isfinite, numbers)):
                        return numbers
                except ValueError:
                    pass
                break
        issues.append(f"Missing or unreadable input.dat field: {key}")
        return [None] * count

    re_input, dt = values("re", 2)
    velocity = values("uinit", 3)
    steps, monitor, dump, restart, stat, probe, stats_start, dump_start, period = values("no_tsteps", 9)
    speed = hypot(*velocity) if None not in velocity else None
    def fmt(v):
        return "n/a" if v is None else f"{v:.8g}"

    def vector(items):
        return ", ".join(map(fmt, items))

    def product(a, b):
        return fmt(a*b if a is not None and b is not None else None)

    settings = [
        ("Time step × steps", f"{fmt(dt)} × {fmt(steps)}"),
        ("Run duration (steps × dt)", product(steps, dt)),
        ("Steps / period", fmt(period)),
        ("Period duration / run periods", f"{product(period, dt)} / {fmt(steps / period)}" if period and period > 0 and steps is not None else "n/a"),
        ("Monitor / dump / restart strides", vector([monitor, dump, restart])),
        ("Statistics / probe strides", vector([stat, probe])),
        ("Statistics / dump start steps", vector([stats_start, dump_start])),
        ("Initial velocity (u, v, w)", vector(velocity)),
        ("Reference speed U = |initial velocity|", fmt(speed)),
        ("Input re / Re = re × U", f"{fmt(re_input)} / {product(re_input, speed)}"),
    ]
    if (dt is not None and dt <= 0) or (steps is not None and steps <= 0):
        issues.append("Non-positive time step or run length")
    for label, start in (("Statistics", stats_start), ("Dump", dump_start)):
        if steps is not None and start is not None and start > steps:
            issues.append(f"{label} start exceeds the configured run length")

    boundaries = []
    for axis in "xyz":
        for side, sign in (("1", "−"), ("2", "+")):
            code, *uvw = values(f"bc{axis}{side}", 4)
            pressure, p = values(f"pbc{axis}{side}", 2)
            boundaries.append((axis + sign, fmt(code), vector(uvw), fmt(pressure), fmt(p)))

    grids, curves, rates = [], [], []
    box = (report.get("mesh") or {}).get("dense_box")
    for i, axis in enumerate("xyz"):
        grid = getattr(mesh, axis, None)
        if grid is None:
            continue
        nodes = np.asarray(grid.values)
        delta = np.diff(nodes)
        if not len(delta):
            grids.append((axis, str(len(nodes)), fmt(nodes[0]), "—", "—", "—"))
            continue
        if not np.all(np.isfinite(delta) & (delta > 0)):
            issues.append(f"Invalid spacing on the {axis} grid")
            continue
        curves.append((axis, (nodes[1:] + nodes[:-1]) / 2, delta))
        if velocity[i] is not None:
            rates.append(abs(velocity[i]) / min(delta))
        dense = np.array([])
        extent = "n/a"
        if box:
            lo, hi = box[axis+"0"], box[axis+"1"]
            tol = 1e-9 * max(1, abs(lo), abs(hi))
            dense = delta[(nodes[:-1] >= lo-tol) & (nodes[1:] <= hi+tol)]
            extent = f"{fmt(lo)}–{fmt(hi)}"
        spacing = "n/a"
        if len(dense):
            spacing = fmt(min(dense)) if np.allclose(dense, dense[0], atol=1e-12, rtol=1e-8) else f"{fmt(min(dense))}–{fmt(max(dense))}"
        grids.append((axis, str(len(nodes)), f"{fmt(nodes[0])}–{fmt(nodes[-1])}", extent, str(len(dense)), spacing))
    if not curves or not box:
        issues.append("Grid coordinates or dense-region extent unavailable")
    rate = sum(rates) if rates and len(rates) == len(curves) else None
    settings.append(("Base-grid advective CFL (initial velocity)", product(rate, dt)))
    settings.append(("Base-grid dt at advective CFL = 1", fmt(1 / rate if rate else None)))
    amr = report.get("amr") or {}
    probes = report.get("probes") or {}
    forts = report["fort"]["files"]
    bodies = (report.get("surface") or {}).get("bodies", [])
    matching = sum(1 for f in forts if f.get("ok") and f.get("node_match") and f["body"] <= len(bodies))
    frame_counts = sorted({f["frames"] for f in forts if f.get("ok")})
    settings.append(("Motion frames per fort file", ", ".join(map(str, frame_counts)) or "n/a"))
    if any(f.get("dt") and dt and not isclose(f["dt"], dt, rel_tol=1e-7) for f in forts):
        issues.append("Motion-file dt differs from solver dt")
    if amr.get("error"):
        issues.append(amr["error"])
    from case_editor.case_project import CaseProject
    try:
        plan = CaseProject(case).plan_control_sync()
        issues.extend(issue.message for issue in plan.issues)
        issues.extend(f"Setup Sync: {c.field} = {c.current}; expected {c.desired}" for c in plan.changes)
    except (ValueError, OSError, IndexError) as exc:
        issues.append(f"Setup Sync could not check this case: {exc}")
    issues.extend(probes.get("errors", []))
    settings.extend([
        ("Surface bodies / matched fort files", f"{len(bodies)} / {matching}"),
        ("Saved AMR layers / blocks", f"{len(amr.get('layers', []))} / {amr.get('block_count', 0)}"),
        ("Resolved marker probes / total", f"{probes.get('plotted_marker_count', 0)} / {probes.get('marker_count', 0)}"),
    ])
    return {"case": case.name, "settings": settings, "grid": grids, "boundaries": boundaries,
            "issues": list(dict.fromkeys(issues))}, curves


def figure_png(sheet, curves):
    from matplotlib.backends.backend_agg import FigureCanvasAgg
    from matplotlib.figure import Figure

    fig = Figure(figsize=(8, 8.8), dpi=220, facecolor="white")
    FigureCanvasAgg(fig)
    def label(x, y, s, size=9, **kwargs):
        fig.text(x, y, s, fontsize=size, family="serif", va="top", parse_math=False, **kwargs)
    label(.075, .975, sheet["case"], 16)
    label(.075, .926, "(a)   Base-grid cell spacing", 11)
    ax = fig.add_axes([.11, .705, .81, .18])
    axis_styles = {"x": ("#634d92", "-"), "y": ("#ab493a", "--"), "z": ("#37749b", ":")}
    for axis, centers, widths in curves:
        color, style = axis_styles[axis]
        ax.semilogy(centers, widths, style, color=color, linewidth=1.15, label=axis)
    if curves:
        ax.legend(frameon=False, ncol=3, prop={"family": "serif", "size": 8, "style": "italic"})
    ax.set_xlabel("Coordinate", fontfamily="serif", fontsize=9)
    ax.set_ylabel("Cell width", fontfamily="serif", fontsize=9)
    ax.tick_params(direction="in", which="both", labelsize=8)
    for tick in ax.get_xticklabels() + ax.get_yticklabels():
        tick.set_fontfamily("serif")
    for spine in ax.spines.values():
        spine.set_linewidth(0.65)
    label(.075, .637, "(b)   Time and flow controls", 11)
    for i, (key, val) in enumerate(sheet["settings"]):
        y = .61 - i*.018
        label(.09, y, key)
        label(.61, y, val)
    label(.075, .316, "(c)   Saved grid and dense region", 11)
    def table(y, positions, rows, stride):
        for i, row in enumerate(rows):
            for x, s in zip(positions, row):
                label(x, y-i*stride, s, 8.5)
    table(.29, [.09,.18,.30,.49,.70,.83],
          [("Axis","Nodes","Domain","Dense extent","Intervals","Cell width"), *sheet["grid"]], .018)
    label(.075, .204, "(d)   Boundary conditions", 11)
    table(.178, [.09,.24,.39,.65,.82],
          [("Face","Velocity code","(u, v, w)","Pressure code","Pressure"), *sheet["boundaries"]], .019)
    label(.075, .037, f"Input checks: {len(sheet['issues'])} issue(s). CFL uses the base grid and initial flow.", 8)
    stream = BytesIO()
    fig.savefig(stream, format="png")
    return stream.getvalue()
