# Picar Case Editor

This package provides a lightweight case-directory workflow for Picar
preprocessing files. It follows the same high-level pattern as pyvicar: create a
case object around one directory, then edit or generate the files that belong to
that case.

The implementation keeps Picar's current input files unchanged. It does not
replace the solver format; it only gives a cleaner Python and command-line layer
for generating and checking:

- `input.dat`
- `canonical_body_in.dat`
- `xgrid.dat`, `ygrid.dat`, `zgrid.dat`
- `unstruc_surface_in.dat`

## Modules

- `input_editor.py`
  Formatting-preserving edits for common `input.dat` values.

- `canonical_body_editor.py`
  Read/write helpers for the body counts and motion records in
  `canonical_body_in.dat`.

- `mesh_editor.py`
  Structured Cartesian grid read/write/generation helpers.

- `case_project.py`
  Directory-level workflow that connects input, mesh, canonical body, and
  unstructured surface files.

- `run_case_editor.py`
  Command-line interface for the case workflow.

- `data_facts.py`
  Solver-independent facts scanned from grid, surface, and `fort.*` data files.

- `control/`
  Versioned setup profiles and dry-run/apply sync plans. The first profile is
  `picar-current`.

## Command-Line Workflow

Run commands from the repository root.

## Local Console

Start the browser-based preprocessing console from the terminal:

```powershell
python -B picar_console.py case_editor/test_case
```

The console serves only local files from this repository session. It loads the
current `unstruc_surface_in.dat`, `xgrid.dat`, `ygrid.dat`, and `zgrid.dat` into
one shared 3D scene. The default view is performance-oriented: surface points,
mesh boundary, dense-region box, and coordinate axes/ticks. If the case contains
`probe_in.dat`, the Setup panel enables a probe layer backed by
`case_editor.probe`. Sampled full-grid and surface-triangle overlays are optional
layers. The Probe panel previews automatic surface-node sampling, edits marker
probes by body/reference or nearest-node XYZ snapping, edits fluid probes by
exact XYZ, and moves node markers one connected surface edge at a time with
screen-relative arrow buttons. Automatic sampling can include the surface ends
or inset the first/last probe, and loaded probes report slice/spacing diagnostics.
It writes `probe_in.dat` only when Save is selected. The Geometry
panel can import surface/STL/OBJ files, and the Mesh panel can
edit mesh-input parameters, save `input.dat`, and generate `xgrid.dat`,
`ygrid.dat`, and `zgrid.dat`. If the preferred port is already occupied, the
launcher prints the next free local URL.

### Geometry body numbers and copies

**Setup → Quick check saved case** reads the active directory and displays the
time controls, boundary codes, initial velocity, Reynolds number, measured grid
spacing and input checks. Copy the figure as a PNG or download it. The run
duration is in solver time units. The advective CFL estimate uses the initial
velocity components and the smallest saved base-grid spacing on each active
axis. Refined-grid spacing and evolving local velocities require solver data.

The initial view, ISO and Reset face the low-x boundary for both height axes.
Surface points and triangle edges share a depth buffer.

Check a body under **Geometry → Bodies** to highlight its points and triangles
in the shared viewport. Drag a row onto its destination body number or into
the gap between two rows. Touchscreens can drag from the grip on the right.
Intervening bodies shift to make room. With a body checkbox focused,
**Alt+↑** and **Alt+↓** move it one place. Select two bodies and click
**Swap body numbers** to exchange their solver slots. **Move fort files** follows the geometries by
default. Clearing it keeps each motion file at its current number. The fort
number base comes from **Setup → Fort start** (default 41).

Under **Duplicate bodies**, select one body or all the parts of a fish. Set the
XYZ offset for the group, then choose any matching fort files, marker probes,
and saved AMR blocks to copy. AMR blocks are identified explicitly by layer and
block ID. Each AMR copy shares its source's parent. The file assigns numbers
in layer and row order and updates child references to match. Zero offset
makes coincident copies. The new bodies are selected after the edit.

These actions write the loaded case. Existing canonical records and marker body
references follow their bodies. In a mixed case, new solids are inserted before
the membranes, and existing membrane forts follow their shifted body numbers.
A reorder across the solid/membrane boundary asks for confirmation because it
changes how the solver classifies both geometries.

To remove a fish, select all its parts under **Geometry → Bodies** and open
**Remove bodies**. Confirming the selection removes the matching canonical
records, numbered fort files and marker probes. The surviving bodies, their
fort slots and their probe references are renumbered together.

To remove refinement regions in the same operation, check them under
**Also remove saved AMR branches**. The confirmation includes their descendants.
Immediately after copying a group of bodies with AMR, the console selects the
copied bodies and suggests their newly copied AMR blocks for removal. For an
older copy, select the corresponding blocks yourself. Save or reload a pending
AMR draft before removing saved branches.

### AMR block tree

Open **AMR** to edit the refinement hierarchy. Use **Add root** to create a
first-layer region, including in a case with no AMR file. Select a block and
use **Add child** to create a nested region.

Drag a block onto a sibling row to insert it at that position. Moving the
fifth root onto the first row makes it Block 1 and shifts the original four
to slots 2–5. Block IDs follow the solver's layer and row order. Existing
children continue to reference the same physical parent as its number changes.

To move a branch under another block, drag it onto **As child** at the right
of the new parent's row. Drop it onto **Base grid** to return it to the
first layer. The **Parent block** selector offers the same choices. The
branch keeps its coordinates and descendants while block IDs and parent
references update to match the new order. First-layer rows retain their
base-grid parent number. Deleting a branch shows how many descendants will
be removed.

The viewport previews edits immediately. **Save AMR** writes the draft to
`amr_in.dat`. **Reload AMR** restores the saved version.

In a block's settings, **Optimize AMR** defaults to the whole hierarchy.
It processes parents first, using the saved base grid for roots and the
resulting refined parent grid for each child. Choose selected-block scope
to edit a single block. For each axis, choose a fixed face, lock both faces,
or allow both to move. Set the maximum displacement of each generated face
in parent cells and the minimum clearance between a block and its parent.

The search selects inclusive parent-cell indices. The actual grid faces
are the outer grid lines of that span. Movable input coordinates are written
inside the first and last selected cells so parsing a rounded coordinate on a
grid line cannot accidentally add a cell. A zero cell displacement can thus
change the input coordinate while preserving the generated face. Fixed input
coordinates stay fixed. The preview flags any remaining ambiguous faces,
checks the generated extents against the dense region and replays the
serialized AMR rows through the full hierarchy.

The report shows signed start/end movements, predicted node counts and
coarsening steps. The estimate assumes a minimum of eight bottom cells per
active axis. The axis details also show how many times the interval count
divides evenly by two. Both columns of the comparison replay the initial
grid with resize disabled. **Apply to draft** sets `AMR_RESIZE=0` for the
whole hierarchy. Use **Save AMR** to write those full-precision coordinates.

## One-File Example

The easiest entry point is:

```powershell
python example/build_2d_cylinder_case.py
```

Edit the config at the top of that file to change geometry, mesh, flow
parameters, and output directory. It calls `build_case(config)` from
`case_editor.workflow`.

## Python One-Function Workflow

```python
from case_editor import build_2d_cylinder_case

case = build_2d_cylinder_case(
    case_dir="example/generated_circle2d_case",
    center=(19.2, 10.0, 0.005),
    radius=0.25,
    points=600,
    thickness=0.01,
    layers=3,
)

print(case.report())
```

For full control:

```python
from case_editor import CaseBuildConfig, MeshBuildConfig, SurfaceBuildConfig, build_case

config = CaseBuildConfig(
    case_dir="example/my_case",
    surface=SurfaceBuildConfig(
        kind="circle",
        params={"radius": 0.25, "n": 600, "layers": 3},
        center=(19.2, 10.0, 0.005),
        thickness=0.01,
    ),
    mesh=MeshBuildConfig(nx=121, ny=81, nz=1, xout=24.0, yout=20.0, zout=0.0),
)

case = build_case(config)
print(case.report())
```

## Manual Command-Line Workflow

### 1. Create an Editable Case

Copy the small template files from `example/run_case`:

```powershell
python case_editor/run_case_editor.py --case-dir case_editor/test_case init
```

Large `fort.*` files are skipped by default. To copy them too:

```powershell
python case_editor/run_case_editor.py --case-dir case_editor/test_case init --include-large
```

Use another template directory:

```powershell
python case_editor/run_case_editor.py --case-dir my_case init --template example/run_case
```

### 2. Generate or Convert the Surface

The case editor expects `unstruc_surface_in.dat` to exist before canonical body
sync. Use the unified surface tools for this step.

Solver-style thin 2D cylinder:

```powershell
python geometry/unstructure_surface/run_surface_tools.py --case-dir case_editor/test_case generate circle --param radius=0.25 --param n=600 --param layers=3 --center 19.2 10 0.005 --thickness 0.01
```

Thin 3D side-wall cylinder:

```powershell
python geometry/unstructure_surface/run_surface_tools.py --case-dir case_editor/test_case generate circle --param radius=0.25 --param n=96 --center 19.2 10 0 --thickness 0.1
```

Convert STL files already inside the case directory:

```powershell
python geometry/unstructure_surface/run_surface_tools.py --case-dir case_editor/test_case convert-stl
```

Convert OBJ files already inside the case directory:

```powershell
python geometry/unstructure_surface/run_surface_tools.py --case-dir case_editor/test_case convert-obj
```

### 3. Sync `canonical_body_in.dat`

Create canonical body counts from the current surface file:

```powershell
python case_editor/run_case_editor.py --case-dir case_editor/test_case canonical --nbody-solid 1 --nbody-membrane 0 --motion-type 3 --zone-max 1
```

For multi-body surfaces, omit `--nbody-solid` to use the number of bodies in
`unstruc_surface_in.dat`.

### 4. Generate Mesh Files

Generate uniform grid files and update `input.dat` counts/domain lengths:

```powershell
python case_editor/run_case_editor.py --case-dir case_editor/test_case mesh --nx 121 --ny 81 --nz 1 --xout 24 --yout 20 --zout 0
```

### 5. Edit Common `input.dat` Values

```powershell
python case_editor/run_case_editor.py --case-dir case_editor/test_case input --u 1.0 --v 0 --w 0 --re 1000 --dt 0.001 --ib-present 1 --body-type 2 --formulation 1
```

### 6. Validate the Whole Case

```powershell
python case_editor/run_case_editor.py --case-dir case_editor/test_case validate
```

### 7. Sync Control Files from Data

Inspect the proposed control changes first:

```powershell
python case_editor/run_case_editor.py --case-dir case_editor/test_case sync --dry-run
```

Apply the plan when its status is `READY`:

```powershell
python case_editor/run_case_editor.py --case-dir case_editor/test_case sync
```

The sync engine updates only values that can be proved from data files. It does
not infer solid/membrane classification, body motion intent, or solver `dt`.
Errors such as a surface/canonical body-count mismatch or a fort/surface node
count mismatch block the whole write.

A valid case prints:

```text
Case Validation
===============
Status: PASS
```

For a full summary:

```powershell
python case_editor/run_case_editor.py --case-dir case_editor/test_case report
```

## Python Workflow

```python
from case_editor import CaseProject

case = CaseProject("case_editor/test_case")
case.copy_template()
case.generate_mesh(nx=121, ny=81, nz=1, xout=24, yout=20, zout=0)
case.sync_canonical_from_surface(nbody_solid=1, motion_type=3)

editor = case.input_editor()
editor.set_initial_velocity(1.0, 0.0, 0.0)
editor.set_re_dt(1000.0, 0.001)
editor.set_internal_boundary(present=1, body_type=2, formulation=1)
editor.write()

print(case.report())
```

## Design Notes

- `CaseProject` is the high-level entry point.
- The surface pipeline remains in `geometry/unstructure_surface`.
- `canonical_body_in.dat` can be generated from only `unstruc_surface_in.dat`;
  no separate canonical body geometry is required.
- Solver-style 2D unstructured surfaces are thin side-wall boundary surfaces
  with triangle elements, matching `example/run_case_2D`.
- Flat 2D boundary curves with zero elements are supported for quick sketches.
- 3D unstructured surfaces are boundary-only surface points and triangle
  elements.
- The current mesh generator is uniform. Nonuniform segmented grids can be added
  on top of `GridAxis` without changing the case workflow.
