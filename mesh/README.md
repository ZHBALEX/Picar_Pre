# Mesh preprocessing

This package contains structured Cartesian mesh helpers for PICAR cases.

## Common commands

Run the included basic example:

```powershell
python -m mesh.run_mesh_tools --case-dir mesh/examples generate
python -m mesh.run_mesh_tools --case-dir mesh/examples inspect
python -m mesh.run_mesh_tools --case-dir mesh/examples view --mode 2d --plane xy --save mesh/examples/grid_preview.png --no-show
python -m mesh.run_mesh_tools --case-dir mesh/examples view --mode 1d --axis all --save mesh/examples/spacing.png --no-show
```

Open the visual input designer:

```powershell
python -m http.server 8765
```

Then visit `http://localhost:8765/mesh/editor/`. The designer only creates the
mesh-generator `input.dat`; use `generate` afterward to create the grid files.

Generate with multigrid-friendly dense-length optimization:

```powershell
python -m mesh.run_mesh_tools --case-dir mesh/examples generate --optimize
```

The default optimizer prioritizes dense-region count quality first. To trade
dense and total interval quality more aggressively, use:

```powershell
python -m mesh.run_mesh_tools --case-dir mesh/examples generate --optimize --priority balanced
```

To follow the Excel `mesh_Input_calculator.xlsx` style, use the preferred-count
table method. It computes `target dense count = dense length / ideal delta`,
then selects the closest count of the form `odd_remainder * 2^k` with odd
remainders from `1, 3, 5, ..., 21`.

```powershell
python -m mesh.run_mesh_tools --case-dir mesh/examples optimize-input --method table --ideal-delta 0.0033
```

You can also set per-axis target spacings:

```powershell
python -m mesh.run_mesh_tools --case-dir mesh/examples optimize-input --method table --ideal-delta-x 0.0033 --ideal-delta-y 0.0033
```

Write a separate optimized input file without overwriting the original:

```powershell
python -m mesh.run_mesh_tools --case-dir mesh/examples optimize-input
```

Inspect an existing case mesh:

```powershell
python -m mesh.run_mesh_tools --case-dir example/run_case inspect
```

Generate `xgrid.dat`, `ygrid.dat`, and `zgrid.dat` from a compact mesh-parameter
`input.dat`:

```powershell
python -m mesh.run_mesh_tools --case-dir path/to/case generate
```

Save an x-y grid preview without opening a GUI window:

```powershell
python -m mesh.run_mesh_tools --case-dir path/to/case view --save grid.png --no-show
```

## Python API

```python
from mesh import MeshProject

project = MeshProject("path/to/case")
mesh, report = project.generate(optimize=True)
print(project.report())
```

The supported entry points are the package API and `python -m mesh.run_mesh_tools`.

## Visualization

Grid axes are decoupled, so `view` supports separate modes:

```powershell
# From generated x/y/z grid files. zgrid.dat is not required for xy.
python -m mesh.run_mesh_tools --case-dir path/to/case view --save grid_xy.png --no-show

# From a mesh-generation input file, before xgrid/ygrid/zgrid exist.
python -m mesh.run_mesh_tools --case-dir path/to/case view --input input_mesh_twolayers.dat --save input_preview.png --no-show

# Other planes require the corresponding axis files.
python -m mesh.run_mesh_tools --case-dir path/to/case view --plane yz --save grid_yz.png --no-show

# 1D spacing curves for grid-size changes.
python -m mesh.run_mesh_tools --case-dir path/to/case view --mode 1d --axis all --save spacing.png --no-show

# 3D wireframe. Requires xgrid.dat, ygrid.dat, and zgrid.dat.
python -m mesh.run_mesh_tools --case-dir path/to/case view --mode 3d --max-lines 24
```

When visualizing from an input file, 2D views outline the dense mesh region with
a red box.

## Count semantics

The Picar Console Mesh sidebar uses one Axis selector for Preset and Mesh
Parameters. Preset opens to show a proportional region strip, draft fields,
and a compact result table after Calculate. Each axis keeps its own draft.
Apply updates that axis's generation parameters. Resolve pending drafts with
Apply or Reset Preset before Save Input or Generate XYZ. The dense start is fixed
by the preset; only the tail moves during calculation. Domain bounds are preset
inputs and remain fixed during the search. Target spacings are independent.

Dense odd remainder <=15 and total interval odd remainder <=20 are hard filters.
Among valid candidates, the ranking is strictly dense odd remainder, total odd
remainder, then absolute tail displacement from the preset. Side-count movement
and side-base quality only break remaining ties. There is no fallback to a
result that violates the hard filters or movement limits. For example, length 4
and spacing 0.006 with a 1% tail limit has no valid dense count: 672 has odd
remainder 21 and is rejected. Increasing the limit is an explicit user choice.

The search uses even preferred side bases with odd remainders up to 21, and
considers all such side candidates within the allowed count-change range
(default 25%). Dense-end movement defaults to 5% of preset dense length.
It optimizes counts under these explicit rules, not solver convergence.

Stretch counts use per-axis small/large-coordinate-end offsets, selectable as
`+1/-1`, `-1/+1`, or zero. The quality report distinguishes the preferred base
from the count actually written to the input. Semi-dense counts have no offset;
their lengths stay fixed and zero-count layers remain absent. Total quality
uses the sum of actual interval counts, including semi-dense layers. The
coordinate-node count is total intervals plus one. Calculation only produces a staged result; Apply updates the selected axis,
and Save Input and Generate XYZ remain explicit actions.

For example, the spreadsheet X range 18.45–22.3 at target dx=0.0033 can become
18.45–22.2516 with 1152 dense intervals. Side bases 32/96 with +1/-1 yield
written stretch counts 33/95 and 1280 total intervals (1281 coordinates).

The mesh generator treats `Nx_dense`, `n_left_stretch`, and related count fields
as interval counts. The written grid file therefore has `total intervals + 1`
coordinate nodes.

## Reference two-layer compatibility

Generation uses the original Fortran `makegrid` interval recurrence: moving
outward, the left intervals divide by `1 - i*g` and the right intervals multiply
by `1 + i*g`. A bounded bisection solves `g` to close each stretched layer at the
boundary. This preserves the converged grid without the original million-step
relaxation loop. The ratio and relaxation inputs are legacy iteration settings;
they do not prescribe a fixed geometric ratio for the final grid. Positive-cell
contraction is supported as well as expansion.

`scale_ref` multiplies domain lengths, dense-region centers/lengths, and layer
lengths, as in the reference generator. Console coordinates are physical values;
loading and saving mesh input converts these values using the reference scale.
The console's separate origin is applied after scaling.

When both input and grids exist, the console retains the input's complete
two-layer parameters only if regeneration matches all existing axes within
2e-8 (allowing coordinate-file rounding). Otherwise the grids remain authoritative
and parameters are inferred. This prevents loss of semi-dense layers during a
load/generate round trip without accepting stale input. Grid-only inference uses
a rounding-aware spacing tolerance instead of absorbing nearby stretched cells
into the dense region. It also recovers constant-spacing semi-dense bands on
both sides of the dense band, including their interval counts and lengths.
Directory loading and browser grid-file import use the same inference rules.
A one-cell semi-dense band cannot be distinguished from a stretched cell and
remains classified as stretched. The original scale and iteration seed ratios
cannot be recovered from coordinates alone; grid-only loading uses physical
coordinates with scale 1 and default iteration settings.

The jackfish reference fixture and tests compare every X/Y/Z coordinate. The
original Fortran sources were also compiled and run independently at scales 1
and 2; maximum coordinate differences were below 3e-13. Uniform/2D handling and
validation remain supported extensions to the legacy generator.

```powershell
python -B -m pytest -p no:cacheprovider mesh/test__mesh_generate.py
node --test mesh/test__mesh_preview.cjs
```

For multigrid performance, `inspect` reports how many times each dense and total
interval count can be divided by 2, plus the final odd remainder. Smaller odd
remainders are better; `1` is ideal.
