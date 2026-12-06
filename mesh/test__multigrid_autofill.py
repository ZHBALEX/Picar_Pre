from pathlib import Path

import numpy as np

from case_editor.run_picar_console import _default_mesh_params, _handle_post_api
from mesh.generation import generate_mesh
from mesh.optimization import AXIS_KEYS, autofill_axis_params


def spreadsheet_params():
    p = _default_mesh_params()
    for axis, domain, start, end, count, low, high in [
        ("x", 30.2, 18.45, 22.3, 1152, 32, 96),
        ("y", 20, 8.94, 11.06, 640, 64, 64),
        ("z", 6, 2.5, 3.5, 80, 16, 16),
    ]:
        k = AXIS_KEYS[axis]
        p.update({k["length"]: domain, k["center"]: (start + end) / 2,
                  k["dense_length"]: end - start, k["dense_count"]: count,
                  k["left_stretch"]: low, k["right_stretch"]: high,
                  k["left_uniform"]: 0, k["right_uniform"]: 0,
                  k["left_length"]: 0, k["right_length"]: 0})
    return p


def test_spreadsheet_autofill_anchors_start_and_preserves_other_axes():
    params = spreadsheet_params()
    for axis, delta in [("x", .0033), ("y", .0033), ("z", .0125)]:
        result, report = autofill_axis_params(params, axis, delta)
        k = AXIS_KEYS[axis]
        old_start = params[k["center"]] - params[k["dense_length"]] / 2
        assert np.isclose(result[k["center"]] - result[k["dense_length"]] / 2, old_start)
        assert np.isclose(result[k["dense_length"]] / result[k["dense_count"]], delta)
        assert abs(result[k["dense_length"]] - params[k["dense_length"]]) <= params[k["dense_length"]] * .05
        for key in params:
            if key not in k.values():
                assert result[key] == params[key]
        assert result[k["left_stretch"]] == report["quality"]["left_stretch"]["count"] + 1
        assert result[k["right_stretch"]] == report["quality"]["right_stretch"]["count"] - 1
        assert report["quality"]["dense"]["odd"] <= 15
        assert report["quality"]["total"]["odd"] <= 20
        assert params == spreadsheet_params()
        generate_mesh(result)


def test_offsets_and_semidense_counts():
    params = spreadsheet_params()
    params.update(n_left_uniform=16, len_left=.15, n_right_uniform=96, len_right=.8)
    for low, high in [(1, -1), (-1, 1), (0, 0)]:
        result, report = autofill_axis_params(params, "x", .0033, low_offset=low, high_offset=high)
        assert result["n_left_stretch"] - low == report["quality"]["left_stretch"]["count"]
        assert result["n_right_stretch"] - high == report["quality"]["right_stretch"]["count"]
        assert result["len_left"] == .15 and result["len_right"] == .8
        assert result["n_left_uniform"] % 2 == 0 and result["n_right_uniform"] % 2 == 0
        generate_mesh(result)


def test_autofill_api_scale_and_no_writes(tmp_path: Path):
    params = spreadsheet_params()
    params["scale_ref"] = 2
    response = _handle_post_api("/api/mesh/autofill", {"params": params, "axis": "x", "ideal_delta": .0066}, tmp_path)
    result = response["params"]
    assert np.isclose(2 * result["Lx_dense"] / result["Nx_dense"], .0066)
    assert not list(tmp_path.iterdir())


def test_autofill_reports_impossible_limit():
    try:
        autofill_axis_params(spreadsheet_params(), "x", .0033, max_dense_change=0)
    except ValueError as exc:
        assert "no candidate" in str(exc)
    else:
        raise AssertionError("Must not move dense end outside a zero-change limit")


def test_rejects_screenshot_dense_21_total_23():
    params = spreadsheet_params()
    params.update(Lx=20, x_center_dense=12, Lx_dense=4, Nx_dense=672,
                  n_left_stretch=33, n_right_stretch=31)
    try:
        autofill_axis_params(params, "x", .006, max_dense_change=.01, max_side_change=.20)
    except ValueError as exc:
        assert "total odd <= 20" in str(exc)
    else:
        raise AssertionError("The screenshot's 1% interval has no acceptable dense count")
    result, report = autofill_axis_params(params, "x", .006, max_dense_change=.05)
    assert report["quality"]["dense"]["odd"] <= 15
    assert report["quality"]["total"]["odd"] <= 20
    assert np.isclose(result["x_center_dense"] - result["Lx_dense"] / 2, 10)


def test_priority_is_dense_then_total_then_preset_tail():
    params = spreadsheet_params()
    params.update(Lx=30, x_center_dense=12, Lx_dense=4, Nx_dense=672,
                  n_left_stretch=33, n_right_stretch=31)
    # A smaller dense odd remainder wins even when its tail moves further.
    result, report = autofill_axis_params(params, "x", .006, max_dense_change=.25)
    assert report["quality"]["dense"]["odd"] == 1
    assert result["Nx_dense"] == 512

    # With the same dense remainder, total remainder wins over tail distance.
    params.update(x_center_dense=12.4, Lx_dense=4.8, Nx_dense=800)
    result, report = autofill_axis_params(params, "x", .006, max_dense_change=.40, max_side_change=0)
    assert result["Nx_dense"] == 512  # Total 576 has odd 9; nearer 1024 gives total odd 17.
    # Equal dense and total remainder: choose the tail closest to the preset.
    params.update(x_center_dense=11.2, Lx_dense=2.4, Nx_dense=400,
                  n_left_stretch=0, n_right_stretch=0)
    result, report = autofill_axis_params(params, "x", .006, max_dense_change=.50)
    assert result["Nx_dense"] == 512


def test_total_odd_limit_is_hard_even_with_acceptable_dense():
    params = spreadsheet_params()
    params.update(Lx_dense=3.84, x_center_dense=11.92, Nx_dense=640,
                  n_left_stretch=17, n_right_stretch=15)
    try:
        autofill_axis_params(params, "x", .006, max_dense_change=0, max_side_change=0)
    except ValueError as exc:
        assert "total odd <= 20" in str(exc)
    else:
        raise AssertionError("Total 672 has odd remainder 21 and must be rejected")


def test_long_dense_preset_requires_more_side_intervals():
    params = spreadsheet_params()
    params.update(Lx=26, x_center_dense=15, Lx_dense=10,
                  n_left_stretch=33, n_right_stretch=31)
    result, report = autofill_axis_params(params, "x", .006, max_dense_change=.20, max_side_change=.50)
    assert report["dense_fallback"]
    assert report["quality"]["total"]["odd"] <= 20
    generate_mesh(result)

    params.update(n_left_stretch=65, n_right_stretch=63)
    result, report = autofill_axis_params(params, "x", .006, max_dense_change=.20, max_side_change=.50)
    assert report["quality"]["dense"]["count"] == 1536
    assert report["quality"]["total"]["count"] == 1664
    assert report["quality"]["total"]["odd"] == 13
    assert np.isclose(report["dense_start"], 10)
    assert np.isclose(report["dense_end"], 19.216)
    assert generate_mesh(result).x.count == 1665

def test_single_stretch_at_outlet_calculate(tmp_path):
    params = spreadsheet_params()
    params.update(Lx=30, x_center_dense=19.99935, Lx_dense=20.0013,
                  n_left_stretch=84, n_right_stretch=0)
    for target in (.0033, .00330033):
        response = _handle_post_api("/api/mesh/autofill", {
            "params": params, "axis": "x", "ideal_delta": target,
            "max_dense_change": .40, "max_side_change": .80,
        }, tmp_path)
        report = response["report"]
        result = response["params"]
        assert report["low_offset"] == report["high_offset"] == 0
        assert report["dense_fallback"] and report["dense_end"] == 30
        assert (result["n_left_stretch"], result["Nx_dense"], result["n_right_stretch"]) == (84, 6060, 0)
        assert report["quality"]["total"]["count"] == 6144
        assert abs(report["spacing"] / target - 1) < .0002
        assert generate_mesh(result).x.count == 6145
