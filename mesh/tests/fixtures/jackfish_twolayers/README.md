Reference input and coordinate files from the user's jackfish OMP two-layer
mesh directory. These files are copied unchanged; the original case is not
modified. Plot data and executables are intentionally excluded.

The input has scale 1 and produces 385 / 129 / 161 coordinate nodes in X/Y/Z.
Tests compare every coordinate with an absolute tolerance of 5e-12.

Independent verification also compiled the original `vars.f90`, `read_input.f90`,
and `grid_generator_twolayers.f` with gfortran, disabled plotting, and regenerated
the grids at scales 1 and 2. Maximum absolute differences from Picar_Pre were
1.55e-13 and 2.53e-13, respectively.
