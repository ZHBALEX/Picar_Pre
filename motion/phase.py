"""Rephase one closed cycle of prescribed node velocities."""

from pathlib import Path

import numpy as np

from motion.fort import _write_frame, components_to_physical, fort_motion_info, read_frame


def shift_velocity_cycle(path: Path, node_count: int, steps: int, degrees: float,
                         component_order: str, output: Path | None = None) -> np.ndarray:
    """Return the physical pre-step displacement and optionally write shifted velocities."""
    info = fort_motion_info(path)
    if info.frame_count != steps or info.node_count != node_count:
        raise ValueError(f"{path.name}: phase requires one {steps}-step cycle with {node_count} nodes; "
                         f"found {info.frame_count} frames with {info.node_count} nodes")
    if output is not None and output.resolve() == path.resolve():
        raise ValueError("Phase output must differ from the source fort")

    dt = np.empty(steps)
    times = np.empty(steps)
    total = np.zeros((node_count, 3))
    travel = np.zeros_like(total)
    for i in range(steps):
        header, velocity = read_frame(path, i, node_count)
        dt[i], times[i] = header.dt, header.time
        if header.node_count != node_count or not np.isfinite(velocity).all():
            raise ValueError(f"{path.name}: invalid node data in frame {i + 1}")
        increment = velocity * dt[i]
        total += increment
        travel += np.abs(increment)
    if not (np.isfinite(dt).all() and np.isfinite(times).all() and np.all(dt > 0)):
        raise ValueError(f"{path.name}: invalid frame time or dt")
    if not np.allclose(np.diff(times), dt[1:], rtol=1e-8, atol=1e-12 * dt.max()):
        raise ValueError(f"{path.name}: frame times disagree with dt")
    if not np.isfinite(travel).all() or np.any(np.abs(total) > 1e-12 + 1e-7 * travel):
        raise ValueError(f"{path.name}: motion does not close over one cycle (max drift {abs(total).max():.4g})")

    edges = np.r_[0., np.cumsum(dt)]
    period = edges[-1]
    shift = degrees % 360 / 360 * period
    # Snap roundoff at recorded frame boundaries (e.g. 90 degrees of a 720-step cycle).
    tolerance = min(8 * steps * np.finfo(float).eps * period, dt.min() * 1e-6)
    nearest = np.argmin(np.abs(edges - shift))
    if abs(edges[nearest] - shift) <= tolerance:
        shift = edges[nearest] % period
    start = int(np.searchsorted(edges, shift, side="right") - 1)
    displacement = np.zeros_like(total)
    for i in range(start + 1):
        weight = dt[i] if i < start else shift - edges[i]
        if weight:
            displacement += read_frame(path, i, node_count)[1] * weight

    if output is not None:
        # Walk original piecewise-constant velocities, splitting an output step
        # at source boundaries. The output retains its original clock, even for variable dt.
        j = start
        available = edges[j + 1] - shift
        velocity = read_frame(path, j, node_count)[1]
        with output.open("wb") as stream:
            for interval, time in zip(dt, times):
                left = interval
                output_velocity = velocity
                if left > available + tolerance:
                    integrated = np.zeros_like(total)
                    while left > available + tolerance:
                        integrated += velocity * available
                        left -= available
                        j = (j + 1) % steps
                        available = dt[j]
                        velocity = read_frame(path, j, node_count)[1]
                    output_velocity = (integrated + velocity * left) / interval
                _write_frame(stream, interval, time, output_velocity)
                available -= left
                if available <= tolerance:
                    j = (j + 1) % steps
                    available = dt[j]
                    velocity = read_frame(path, j, node_count)[1]
    return components_to_physical(displacement, component_order)
