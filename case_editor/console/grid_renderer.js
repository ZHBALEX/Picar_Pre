// Both consoles draw the same Cartesian lattice from the loaded coordinate arrays.
(function () {
  function regionBoundaries(params) {
    return [["x", "left", "right"], ["y", "bottom", "top"], ["z", "front", "back"]].map(([axis, low, high]) => {
      const counts = [params[`n_${low}_stretch`], params[`n_${low}_uniform`], params[`N${axis}_dense`],
        params[`n_${high}_uniform`], params[`n_${high}_stretch`]];
      const indices = [0];
      for (const count of counts) indices.push(indices[indices.length - 1] + count);
      return indices;
    });
  }

  function sampleAxis(values, boundaries, budget) {
    if (values.length <= budget) return values;
    const last = values.length - 1;
    const indices = new Set([0, last]);
    if (boundaries?.at(-1) === last) {
      for (const index of boundaries) indices.add(index);
    }
    // Give distant far-field nodes and closely spaced near-body nodes both
    // a share of the budget. Every returned coordinate is an original node.
    const span = values[last] - values[0];
    let threshold = 1;
    for (let i = 1; i < last; i++) {
      const fraction = 0.5 * (i / last + (values[i] - values[0]) / span);
      if (fraction * (budget - 1) >= threshold) {
        indices.add(i);
        threshold = Math.floor(fraction * (budget - 1)) + 1;
      }
    }
    return Array.from(indices).sort((a, b) => a - b).map(i => values[i]);
  }

  function draw(ctx, mesh, mode, project, rect, meshPreview = false) {
    if (!mesh?.x?.length || !mesh.y?.length) return;
    const axes = [mesh.x, mesh.y, mesh.z?.length ? mesh.z : [0]];
    const origin = axes.map(axis => axis[0]);
    const corner = project(origin);
    const core = window.PicarViewportCore;
    const plane = core.isPlaneView(mode);
    const walls = meshPreview && !plane;
    const hidden = plane ? core.planeAxes(mode).d : -1;
    // The orthographic projection is affine. Four projections supply every
    // line endpoint, including in the planar views with all nodes visible.
    const vectors = axes.map((axis, i) => {
      const end = origin.slice();
      end[i] = axis[axis.length - 1];
      const p = project(end);
      return [p.x - corner.x, p.y - corner.y, p.depth - corner.depth];
    });
    const offsets = axes.map((axis, i) => {
      const span = axis[axis.length - 1] - axis[0];
      if (!span || i === hidden) return [[0, 0]];
      const nodes = plane || walls ? axis : sampleAxis(axis, mesh.gridBoundaries?.[i], i === 2 ? 7 : 9);
      const result = [];
      for (const value of nodes) {
        const t = (value - axis[0]) / span;
        const dx = t * vectors[i][0], dy = t * vectors[i][1];
        if (plane) {
          const horizontal = vectors[i][0] !== 0;
          const screen = horizontal ? corner.x + dx : corner.y + dy;
          if (screen < -1 || screen > (horizontal ? rect.width : rect.height) + 1) continue;
        }
        result.push([dx, dy]);
      }
      return result;
    });
    ctx.save();
    ctx.strokeStyle = walls ? "rgba(45, 47, 50, 0.46)" : "rgba(73, 85, 97, 0.28)";
    ctx.lineWidth = plane || walls ? 0.7 : 0.5;
    ctx.beginPath();
    vectors.forEach(([dx, dy], i) => {
      if (!dx && !dy) return;
      const j = (i + 1) % 3, k = (i + 2) % 3;
      function lineAt(a, b) {
        const x = corner.x + a[0] + b[0], y = corner.y + a[1] + b[1];
        ctx.moveTo(x, y);
        ctx.lineTo(x + dx, y + dy);
      }
      if (walls) {
        // The farthest corner anchors the three rear faces as the camera rotates.
        // Traverse two rows per direction, sharing their common edge once.
        const farJ = offsets[j].at(vectors[j][2] > 0 ? -1 : 0);
        const farK = offsets[k].at(vectors[k][2] > 0 ? -1 : 0);
        for (const a of offsets[j]) lineAt(a, farK);
        for (const b of offsets[k]) if (b !== farK) lineAt(farJ, b);
      } else {
        for (const a of offsets[j]) {
          for (const b of offsets[k]) lineAt(a, b);
        }
      }
    });
    ctx.stroke();
    ctx.restore();
  }

  window.PicarGrid = {draw, regionBoundaries, sampleAxis};
})();
