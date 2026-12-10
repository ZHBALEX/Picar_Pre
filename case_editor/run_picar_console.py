from __future__ import annotations

import argparse
import base64
import json
import mimetypes
import socket
import sys
import tempfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
from urllib.parse import parse_qs, unquote, urlparse

import numpy as np


REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from case_editor.amr import parse_amr_text as _parse_amr_text, revision as amr_revision, save_amr  # noqa: E402
from case_editor.body_operations import edit_bodies, surface_revision  # noqa: E402
from case_editor.case_project import CaseProject  # noqa: E402
from case_editor.probe import (  # noqa: E402
    generate_surface_marker_probes,
    nearest_surface_node,
    probe_spec_from_payload,
    read_probe_payload,
    resolve_marker_reference,
    resolve_marker_probes,
    step_surface_marker,
    summarize_probe_layout,
    write_probe_file,
)
from geometry.unstructure_surface.project import SurfaceProject  # noqa: E402
from geometry.unstructure_surface.surface import SurfaceBody, read_surface, summarize_surface, validate_surface, write_surface  # noqa: E402
from mesh.generation import generate_mesh  # noqa: E402
from mesh.optimization import autofill_axis_params  # noqa: E402
from mesh.io import format_mesh_input, read_mesh, read_mesh_input, summarize_mesh, validate_mesh, write_mesh, write_mesh_input  # noqa: E402
from motion.fort import fort_motion_info, resample_fort_motion, scale_fort_motion, swap_fort_yz  # noqa: E402
from motion.project import MotionProject  # noqa: E402
from motion.visualize import motion_envelope_frame_indices, motion_points_for_frames, sample_frame_indices  # noqa: E402


STATIC_DIR = Path(__file__).resolve().parent / "console"
CONSOLE_API_VERSION = "body-order-amr-tree-1"
CASE_WRITE_LOCK = Lock()
DENSE_UNIFORM_RATIO = 1.05
DENSE_SPACING_TOLERANCE = 1e-9
DEFAULT_MESH_INPUT_NAME = "mesh_input_twolayers.dat"
MESH_INPUT_CANDIDATES = (
    "mesh_input_twolayers.dat",
    "input_mesh_twolayers.dat",
    "mesh_input.dat",
    "input.dat",
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Launch the local Picar preprocessing console.")
    parser.add_argument("case", nargs="?", type=Path, help="Initial case directory. Defaults to example/run_case.")
    parser.add_argument("--case-dir", type=Path, default=None, help="Initial case directory. Overrides the positional case path.")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host. Default: 127.0.0.1.")
    parser.add_argument("--port", type=int, default=8765, help="Preferred bind port. If busy, the console uses the next free port. Default: 8765.")
    parser.add_argument("--strict-port", action="store_true", help="Fail instead of auto-selecting another port when --port is busy.")
    return parser.parse_args()


def make_handler(default_case_dir: Path):
    class PicarConsoleHandler(BaseHTTPRequestHandler):
        server_version = "PicarConsole/1.0"

        def do_GET(self) -> None:  # noqa: N802
            parsed = urlparse(self.path)
            if parsed.path.startswith("/api/"):
                self._handle_api(parsed.path, parse_qs(parsed.query))
                return
            self._serve_static(parsed.path)

        def do_POST(self) -> None:  # noqa: N802
            parsed = urlparse(self.path)
            if not parsed.path.startswith("/api/"):
                self.send_error(404, "Unknown route")
                return
            try:
                payload = self._read_json_body()
                with CASE_WRITE_LOCK:
                    result = _handle_post_api(parsed.path, payload, default_case_dir)
                self._send_json(result)
            except Exception as exc:  # pragma: no cover - terminal server guard
                self._send_json({"ok": False, "error": str(exc)}, status=400)

        def log_message(self, fmt: str, *args) -> None:
            return None

        def _handle_api(self, path: str, query: dict[str, list[str]]) -> None:
            try:
                if path == "/api/health":
                    self._send_json({
                        "app": "Picar Console",
                        "ok": True,
                        "api_version": CONSOLE_API_VERSION,
                        "origin_shift": True,
                        "mesh_preset_limits": True,
                        "surface_append": True,
                        "geometry_transform": True,
                        "geometry_yz_swap": True,
                        "geometry_metrics": True,
                        "geometry_body_edits": True,
                        "geometry_coordinated_remove": True,
                        "body_order_and_amr_tree": True,
                        "amr_optimization": True,
                        "amr_hierarchy_optimization": True,
                        "fort_preview": True,
                        "fort_import": True,
                        "fort_resample": True,
                        "fort_remove": True,
                        "fort_undeformed": True,
                        "control_sync": True,
                        "input_sync": True,
                        "setup_sync": True,
                        "probe_edit": True,
                    })
                elif path == "/api/batch/health":
                    from case_editor.run_batch_console import BATCH_API_VERSION
                    self._send_json({"ok": True, "api_version": BATCH_API_VERSION})
                elif path == "/api/report":
                    self._send_json(_case_report(_case_dir_from_query(query, default_case_dir)))
                elif path == "/api/mesh-input":
                    case_dir = _case_dir_from_query(query, default_case_dir)
                    self._send_json(_mesh_input_payload(case_dir))
                elif path == "/api/amr":
                    case_dir = _case_dir_from_query(query, default_case_dir)
                    self._send_json(_amr_payload(case_dir))
                elif path == "/api/probes":
                    case_dir = _case_dir_from_query(query, default_case_dir)
                    self._send_json(_probe_payload(case_dir))
                elif path == "/api/fort/report":
                    case_dir = _case_dir_from_query(query, default_case_dir)
                    self._send_json(_fort_report(case_dir))
                elif path == "/api/surface":
                    case_dir = _case_dir_from_query(query, default_case_dir)
                    self._send_file_text(case_dir / "unstruc_surface_in.dat")
                elif path == "/api/grid":
                    case_dir = _case_dir_from_query(query, default_case_dir)
                    axis = query.get("axis", ["x"])[0].lower()
                    if axis not in {"x", "y", "z"}:
                        raise ValueError("axis must be x, y, or z")
                    self._send_file_text(case_dir / f"{axis}grid.dat")
                else:
                    self.send_error(404, "Unknown API route")
            except Exception as exc:  # pragma: no cover - terminal server guard
                self._send_json({"error": str(exc)}, status=400)

        def _serve_static(self, request_path: str) -> None:
            rel = unquote(request_path).lstrip("/") or "index.html"
            if rel.startswith("batch/"):
                from case_editor.run_batch_console import asset_path
                target = asset_path(rel[6:] or "index.html")
            else:
                target = (STATIC_DIR / rel).resolve()
                if STATIC_DIR.resolve() not in target.parents:
                    target = None
            if target is None or not target.is_file():
                self.send_error(404, "Not found")
                return
            content_type = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
            data = target.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def _read_json_body(self) -> dict[str, object]:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length)
            if not raw:
                return {}
            return json.loads(raw.decode("utf-8"))

        def _send_file_text(self, path: Path) -> None:
            if not path.exists():
                raise FileNotFoundError(f"Missing file: {path}")
            data = path.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/plain; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

        def _send_json(self, payload: dict[str, object], status: int = 200) -> None:
            data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(data)

    return PicarConsoleHandler


def _handle_post_api(path: str, payload: dict[str, object], default_case_dir: Path) -> dict[str, object]:
    if path in {"/api/batch/source", "/api/batch/preview", "/api/batch/create"}:
        from case_editor.run_batch_console import handle_api
        return {"ok": True, **handle_api(path.replace("/api/batch/", "/api/"), payload, default_case_dir)}

    case_dir = _payload_case_dir(payload, default_case_dir)
    if path == "/api/quick-check":
        from case_editor.quick_check import quick_check, figure_png
        report = _case_report(case_dir)
        mesh = read_mesh(case_dir, require_z=False) if report["mesh"] else None
        sheet, curves = quick_check(case_dir, report, mesh)
        return {**sheet, "png": base64.b64encode(figure_png(sheet, curves)).decode("ascii")}
    if path == "/api/mesh/autofill":
        original = _payload_mesh_params(payload)
        scale = float(original.get("scale_ref", 1.0))
        if not np.isfinite(scale) or scale <= 0:
            raise ValueError("Primary length scale must be finite and positive")
        params, report = autofill_axis_params(
            original, str(payload["axis"]), float(payload["ideal_delta"]) / scale,
            float(payload.get("max_dense_change", 0.05)), float(payload.get("max_side_change", 0.25)),
            int(payload.get("low_offset", 1)), int(payload.get("high_offset", -1)),
        )
        return {"ok": True, "params": params, "report": report}
    if path == "/api/mesh/preview":
        params = _payload_mesh_params(payload)
        mesh = generate_mesh(params, repair_degenerate=True)
        _shift_mesh(mesh, _payload_mesh_origin(payload))
        return {"ok": True, "mesh": _mesh_payload(mesh), "input_text": format_mesh_input(params)}
    if path == "/api/mesh/save":
        params = _payload_mesh_params(payload)
        out = write_mesh_input(case_dir / str(payload.get("input_name") or DEFAULT_MESH_INPUT_NAME), params)
        return {"ok": True, "path": str(out), "input_text": format_mesh_input(params)}
    if path == "/api/mesh/generate":
        params = _payload_mesh_params(payload)
        out = write_mesh_input(case_dir / str(payload.get("input_name") or DEFAULT_MESH_INPUT_NAME), params)
        mesh = generate_mesh(params)
        _shift_mesh(mesh, _payload_mesh_origin(payload))
        write_mesh(case_dir, mesh, include_index=True)
        return {"ok": True, "input_path": str(out), "mesh": _mesh_payload(mesh), "report": _case_report(case_dir)}
    if path == "/api/amr/optimize":
        from case_editor.amr_hierarchy import optimize_hierarchy

        amr = payload.get("amr")
        if not isinstance(amr, dict):
            raise ValueError("Missing AMR draft")
        mesh = read_mesh(case_dir, require_z=False)
        grid = {name: axis.values if axis is not None else []
                for name, axis in zip("xyz", (mesh.x, mesh.y, mesh.z))}
        mesh_input = _mesh_input_payload(case_dir)
        dense_box = _dense_box_from_params(mesh, mesh_input["params"])
        source_text = amr.get("source_text")
        amr_path = case_dir / "amr_in.dat"
        if source_text is None and amr_path.is_file():
            source_text = amr_path.read_bytes().decode("utf-8", errors="surrogateescape")
        result = optimize_hierarchy(amr, payload["block_id"], payload["axes"], grid,
                                    dense_box, payload.get("min_clearance", 1),
                                    scope=payload.get("scope", "selected"), source_text=source_text)
        return {**result, "ok": True, "dense_box": dense_box, "dense_source": mesh_input["source"]}
    if path == "/api/amr/resize-ready":
        from case_editor.amr_resize import resize_ready
        return {"ok": True, "amr": resize_ready(payload["amr"], case_dir, repair=True)}
    if path == "/api/amr/parse":
        text = payload.get("text")
        if not isinstance(text, str):
            raise ValueError("Missing AMR file text")
        target = case_dir / "amr_in.dat"
        parsed = _parse_amr_text(text)
        return {**parsed, "ok": True, "source_text": text,
                "revision": amr_revision(target.read_bytes() if target.is_file() else None)}
    if path == "/api/amr/save":
        amr = payload.get("amr")
        if not isinstance(amr, dict):
            raise ValueError("Missing AMR payload")
        case_dir.mkdir(parents=True, exist_ok=True)
        out = case_dir / "amr_in.dat"
        save_amr(out, amr)
        return {"ok": True, "path": str(out), "amr": _amr_payload(case_dir)}
    if path == "/api/probes/generate":
        return _generate_probe_payload(case_dir, payload)
    if path == "/api/probes/save":
        return _save_probe_payload(case_dir, payload)
    if path == "/api/probes/snap":
        return _snap_probe_payload(case_dir, payload)
    if path == "/api/probes/resolve":
        return _resolve_probe_payload(case_dir, payload)
    if path == "/api/probes/step":
        return _step_probe_payload(case_dir, payload)
    if path in {"/api/setup-sync/plan", "/api/input-sync/plan", "/api/control-sync/plan"}:
        return _setup_sync_payload(case_dir, payload, apply=False)
    if path in {"/api/setup-sync/apply", "/api/input-sync/apply", "/api/control-sync/apply"}:
        return _setup_sync_payload(case_dir, payload, apply=True)
    if path == "/api/geometry/save-surface":
        return _save_surface_payload(case_dir, payload)
    if path == "/api/geometry/import-stl":
        filename = Path(str(payload.get("filename") or "uploaded.stl")).name
        data_b64 = str(payload.get("content_base64") or "")
        if not data_b64:
            raise ValueError("Missing STL content")
        case_dir.mkdir(parents=True, exist_ok=True)
        stl_path = case_dir / filename
        stl_path.write_bytes(base64.b64decode(data_b64))
        project = SurfaceProject(case_dir)
        mode = _payload_import_mode(payload)
        out, bodies = project.convert_stl([stl_path], append=mode == "append")
        return {"ok": True, "mode": mode, "stl_path": str(stl_path), "surface_path": str(out), "bodies": len(bodies), "report": _case_report(case_dir)}
    if path == "/api/geometry/import-obj":
        filename = Path(str(payload.get("filename") or "uploaded.obj")).name
        data_b64 = str(payload.get("content_base64") or "")
        if not data_b64:
            raise ValueError("Missing OBJ content")
        case_dir.mkdir(parents=True, exist_ok=True)
        obj_path = case_dir / filename
        obj_path.write_bytes(base64.b64decode(data_b64))
        project = SurfaceProject(case_dir)
        mode = _payload_import_mode(payload)
        out, bodies = project.convert_obj([obj_path], append=mode == "append")
        return {"ok": True, "mode": mode, "obj_path": str(obj_path), "surface_path": str(out), "bodies": len(bodies), "report": _case_report(case_dir)}
    if path == "/api/geometry/export-stl":
        output = str(payload.get("output") or "surface_export.stl")
        out, bodies = SurfaceProject(case_dir).export_stl(output=output, body_ids=_payload_body_ids(payload))
        return {"ok": True, "path": str(out), "bodies": len(bodies)}
    if path == "/api/geometry/transform":
        return _transform_surface_payload(case_dir, payload)
    if path == "/api/geometry/metrics":
        return _geometry_metrics_payload(case_dir, payload)
    if path in ("/api/geometry/swap", "/api/geometry/move", "/api/geometry/duplicate", "/api/geometry/remove"):
        return edit_bodies(case_dir, path.rsplit("/", 1)[1], payload)
    if path == "/api/geometry/swap-yz-fort":
        return _swap_yz_surface_fort_payload(case_dir, payload)
    if path == "/api/geometry/remove-bodies":
        body_ids = set(_payload_body_ids(payload) or [])
        if not body_ids:
            raise ValueError("Select at least one body to remove")
        project = SurfaceProject(case_dir)
        bodies = project.load(required=True)
        kept = [body for idx, body in enumerate(bodies, start=1) if idx not in body_ids]
        write_surface(project.surface_path, kept)
        return {"ok": True, "path": str(project.surface_path), "bodies": _json_ready(summarize_surface(kept)), "report": _case_report(case_dir)}
    if path == "/api/fort/preview":
        return _fort_preview_payload(case_dir, payload)
    if path == "/api/fort/import":
        return _import_fort_payload(case_dir, payload)
    if path == "/api/fort/resample":
        return _resample_fort_payload(case_dir, payload)
    if path == "/api/fort/export-undeformed":
        return _fort_export_undeformed_payload(case_dir, payload)
    if path == "/api/fort/remove":
        return _remove_fort_payload(case_dir, payload)
    raise ValueError(f"Unknown API route: {path}")


def _case_dir_from_query(query: dict[str, list[str]], default_case_dir: Path) -> Path:
    raw = query.get("case_dir", [str(default_case_dir)])[0]
    path = Path(raw)
    if not path.is_absolute():
        path = REPO_ROOT / path
    return path.resolve()


def _payload_case_dir(payload: dict[str, object], default_case_dir: Path) -> Path:
    raw = str(payload.get("case_dir") or default_case_dir)
    path = Path(raw)
    if not path.is_absolute():
        path = REPO_ROOT / path
    return path.resolve()


def _payload_mesh_params(payload: dict[str, object]) -> dict[str, object]:
    params = payload.get("params")
    if not isinstance(params, dict):
        raise ValueError("Missing mesh params")
    return params


def _payload_mesh_origin(payload: dict[str, object]) -> dict[str, float]:
    origin = payload.get("origin")
    if not isinstance(origin, dict):
        return {"x": 0.0, "y": 0.0, "z": 0.0}
    return {
        "x": float(origin.get("x") or 0.0),
        "y": float(origin.get("y") or 0.0),
        "z": float(origin.get("z") or 0.0),
    }


def _shift_mesh(mesh, origin: dict[str, float]) -> None:
    if origin["x"]:
        mesh.x.values = mesh.x.values + origin["x"]
    if origin["y"]:
        mesh.y.values = mesh.y.values + origin["y"]
    if mesh.z is not None and origin["z"]:
        mesh.z.values = mesh.z.values + origin["z"]


def _payload_body_ids(payload: dict[str, object]) -> list[int] | None:
    raw = payload.get("body_ids")
    if raw is None:
        return None
    if not isinstance(raw, list):
        raise ValueError("body_ids must be a list")
    return [int(item) for item in raw]


def _payload_vec3(payload: dict[str, object], key: str):
    raw = payload.get(key)
    if raw is None:
        return None
    if not isinstance(raw, list) or len(raw) != 3:
        raise ValueError(f"{key} must be a 3-value list")
    return tuple(float(item) for item in raw)


def _payload_import_mode(payload: dict[str, object]) -> str:
    raw_mode = str(payload.get("mode") or "").strip().lower()
    if raw_mode in {"replace", "append"}:
        return raw_mode
    if raw_mode == "add":
        return "append"
    return "append" if bool(payload.get("append")) else "replace"


def _payload_optional_positive_int(payload: dict[str, object], key: str) -> int | None:
    value = payload.get(key)
    if value is None or value == "":
        return None
    parsed = int(value)
    if parsed <= 0:
        raise ValueError(f"{key} must be positive")
    return parsed


def _case_file_name(value: object, default: str) -> str:
    name = Path(str(value or default)).name
    if not name:
        raise ValueError("Missing file name")
    return name


def _write_temp_upload(case_dir: Path, data: str | bytes, prefix: str, suffix: str) -> Path:
    case_dir.mkdir(parents=True, exist_ok=True)
    mode = "wb" if isinstance(data, bytes) else "w"
    kwargs = {"dir": case_dir, "prefix": prefix, "suffix": suffix, "delete": False}
    if isinstance(data, bytes):
        with tempfile.NamedTemporaryFile(mode, **kwargs) as stream:
            stream.write(data)
            return Path(stream.name)
    with tempfile.NamedTemporaryFile(mode, encoding="utf-8", **kwargs) as stream:
        stream.write(data)
        return Path(stream.name)


def _save_surface_payload(case_dir: Path, payload: dict[str, object]) -> dict[str, object]:
    content = str(payload.get("content") or "")
    if not content.strip():
        raise ValueError("Missing surface content")

    mode = _payload_import_mode(payload)
    surface_name = _case_file_name(payload.get("surface_name"), "unstruc_surface_in.dat")
    project = SurfaceProject(case_dir, surface_name=surface_name)
    temp_path = _write_temp_upload(case_dir, content, "surface_upload_", ".dat")
    try:
        imported = read_surface(temp_path)
        if not imported:
            raise ValueError("Uploaded surface contains no bodies")
        existing = project.load(required=False) if mode == "append" else []
        bodies = existing + imported
        out = project.save(bodies)
    finally:
        if temp_path.exists():
            temp_path.unlink()

    return {
        "ok": True,
        "mode": mode,
        "path": str(out),
        "imported_bodies": len(imported),
        "bodies": len(bodies),
        "report": _case_report(case_dir),
    }


def _case_report(case_dir: Path) -> dict[str, object]:
    project = CaseProject(case_dir)
    try:
        validation = project.validate()
    except Exception as exc:
        validation = [str(exc)]
    payload: dict[str, object] = {
        "case_dir": str(case_dir),
        "body_order_and_amr_tree": True,
        "amr_optimization": True,
        "amr_hierarchy_optimization": True,
        "geometry_coordinated_remove": True,
        "validation": validation,
        "surface": None,
        "mesh": None,
        "amr": None,
        "probes": None,
    }

    surface_bodies = []
    surface_path = case_dir / "unstruc_surface_in.dat"
    if surface_path.exists():
        revision = surface_revision(surface_path)
        surface_bodies = read_surface(surface_path)
        payload["surface"] = {
            "path": str(surface_path),
            "revision": revision,
            "bodies": _json_ready(summarize_surface(surface_bodies)),
            "errors": validate_surface(surface_bodies),
        }

    if (case_dir / "xgrid.dat").exists() and (case_dir / "ygrid.dat").exists():
        mesh = read_mesh(case_dir, require_z=False)
        payload["mesh"] = {
            "path": str(case_dir),
            "axes": _json_ready(summarize_mesh(mesh)),
            "dense_box": _mesh_dense_box(case_dir),
            "errors": validate_mesh(mesh),
        }

    amr_path = case_dir / "amr_in.dat"
    if amr_path.exists():
        try:
            payload["amr"] = _amr_payload(case_dir)
        except Exception as exc:
            payload["amr"] = {"ok": False, "path": str(amr_path), "error": str(exc), "layers": [], "block_count": 0}

    probe_path = case_dir / "probe_in.dat"
    if probe_path.exists():
        try:
            probe_payload = read_probe_payload(probe_path, surface_bodies)
            payload["probes"] = {
                "exists": True,
                "ok": probe_payload.get("ok", False),
                "path": str(probe_path),
                "marker_count": probe_payload.get("marker_count", 0),
                "fluid_count": probe_payload.get("fluid_count", 0),
                "plotted_marker_count": probe_payload.get("plotted_marker_count", 0),
                "unmatched_marker_count": probe_payload.get("unmatched_marker_count", 0),
                "errors": probe_payload.get("errors", []),
            }
        except Exception as exc:
            payload["probes"] = {"exists": True, "ok": False, "path": str(probe_path), "error": str(exc)}

    payload["fort"] = _fort_report(case_dir)
    return payload


def _geometry_metrics_payload(case_dir: Path, payload: dict[str, object]) -> dict[str, object]:
    surface_path = case_dir / "unstruc_surface_in.dat"
    if not surface_path.exists():
        raise FileNotFoundError(f"Missing file: {surface_path}")
    project = MotionProject(
        case_dir,
        fort_start=int(payload.get("fort_start") or 41),
    )
    metrics = project.geometry_metrics(
        body_ids=_payload_body_ids(payload),
        front_axis=str(payload.get("front_axis") or "x"),
        front_side=str(payload.get("front_side") or "min"),
        component_order=str(payload.get("component_order") or "xyz"),
        motion_mode=str(payload.get("motion_mode") or "velocity"),
    )
    bodies = read_surface(surface_path)
    selected_ids = set(metrics["body_ids"])
    summaries = [item for item in summarize_surface(bodies) if int(item["body"]) in selected_ids]
    return {"ok": True, "bodies": _json_ready(summaries), "metrics": _json_ready(metrics)}


def _probe_payload(case_dir: Path) -> dict[str, object]:
    surface_path = case_dir / "unstruc_surface_in.dat"
    bodies = read_surface(surface_path) if surface_path.exists() else []
    return read_probe_payload(case_dir / "probe_in.dat", bodies)


def _generate_probe_payload(case_dir: Path, payload: dict[str, object]) -> dict[str, object]:
    surface_path = case_dir / "unstruc_surface_in.dat"
    if not surface_path.exists():
        raise ValueError("Generate probes requires unstruc_surface_in.dat")
    bodies = read_surface(surface_path)
    body_id = int(payload.get("body_id", 1))
    if body_id < 1 or body_id > len(bodies):
        raise ValueError(f"body_id must be between 1 and {len(bodies)}")
    markers = generate_surface_marker_probes(
        bodies[body_id - 1],
        body_id,
        plane_axis=str(payload.get("plane_axis") or "z").lower(),
        plane_value=float(payload.get("plane_value", 0.0)),
        n_samples=int(payload.get("n_samples", 30)),
        plane_tolerance=float(payload.get("plane_tolerance", 0.02)),
        x_band_factor=float(payload.get("x_band_factor", 0.25)),
        sides=str(payload.get("sides") or "both").lower(),
        deduplicate=bool(payload.get("deduplicate", True)),
        include_endpoints=bool(payload.get("include_endpoints", True)),
    )

    fluids: list[dict[str, object]] = []
    if bool(payload.get("preserve_fluids", True)) and (case_dir / "probe_in.dat").exists():
        existing = read_probe_payload(case_dir / "probe_in.dat", bodies)
        fluids = list(existing.get("fluids", []))
    spec = probe_spec_from_payload({"markers": markers, "fluids": fluids})
    resolved, errors = resolve_marker_probes(spec, bodies)
    generation = _probe_generation_summary(
        markers,
        str(payload.get("plane_axis") or "z").lower(),
        float(payload.get("plane_value", 0.0)),
    )
    for index, marker in enumerate(markers, start=1):
        marker["index"] = index
    return {
        "ok": not errors,
        "exists": False,
        "path": str(case_dir / "probe_in.dat"),
        "marker_count": len(markers),
        "fluid_count": len(fluids),
        "plotted_marker_count": len(resolved),
        "unmatched_marker_count": max(0, len(markers) - len(resolved)),
        "markers": markers,
        "fluids": fluids,
        "errors": errors,
        "preview": True,
        "generation": generation,
        "layout": generation,
    }


def _save_probe_payload(case_dir: Path, payload: dict[str, object]) -> dict[str, object]:
    spec = probe_spec_from_payload(payload)
    surface_path = case_dir / "unstruc_surface_in.dat"
    bodies = read_surface(surface_path) if surface_path.exists() else []
    _, marker_errors = resolve_marker_probes(spec, bodies)
    if marker_errors:
        raise ValueError("; ".join(marker_errors))
    out = write_probe_file(case_dir / "probe_in.dat", spec)
    result = read_probe_payload(out, bodies)
    result["saved"] = True
    return result


def _snap_probe_payload(case_dir: Path, payload: dict[str, object]) -> dict[str, object]:
    surface_path = case_dir / "unstruc_surface_in.dat"
    if not surface_path.exists():
        raise ValueError("Snap requires unstruc_surface_in.dat")
    bodies = read_surface(surface_path)
    body_id = int(payload.get("body_id", 1))
    if body_id < 1 or body_id > len(bodies):
        raise ValueError(f"body_id must be between 1 and {len(bodies)}")
    point = payload.get("point")
    if not isinstance(point, list) or len(point) != 3:
        raise ValueError("point must contain X, Y, and Z")
    snapped = nearest_surface_node(bodies[body_id - 1], [float(value) for value in point])
    return {"ok": True, "body": body_id, **snapped}


def _resolve_probe_payload(case_dir: Path, payload: dict[str, object]) -> dict[str, object]:
    surface_path = case_dir / "unstruc_surface_in.dat"
    if not surface_path.exists():
        raise ValueError("Resolve requires unstruc_surface_in.dat")
    bodies = read_surface(surface_path)
    body_id = int(payload.get("body_id", 1))
    if body_id < 1 or body_id > len(bodies):
        raise ValueError(f"body_id must be between 1 and {len(bodies)}")
    resolved = resolve_marker_reference(bodies[body_id - 1], int(payload.get("reference", 0)))
    return {"ok": True, "body": body_id, **resolved}


def _step_probe_payload(case_dir: Path, payload: dict[str, object]) -> dict[str, object]:
    surface_path = case_dir / "unstruc_surface_in.dat"
    if not surface_path.exists():
        raise ValueError("Surface movement requires unstruc_surface_in.dat")
    bodies = read_surface(surface_path)
    body_id = int(payload.get("body_id", 1))
    if body_id < 1 or body_id > len(bodies):
        raise ValueError(f"body_id must be between 1 and {len(bodies)}")
    result = step_surface_marker(
        bodies[body_id - 1],
        int(payload.get("reference", 0)),
        screen_right=payload.get("screen_right", []),
        screen_up=payload.get("screen_up", []),
        direction=str(payload.get("direction") or ""),
    )
    return {"ok": True, "body": body_id, **result}


def _probe_generation_summary(markers: list[dict[str, object]], plane_axis: str, plane_value: float) -> dict[str, object]:
    return summarize_probe_layout(markers, plane_axis=plane_axis, plane_value=plane_value)


def _amr_payload(case_dir: Path) -> dict[str, object]:
    path = case_dir / "amr_in.dat"
    if not path.exists():
        return {"ok": False, "path": str(path), "layers": [], "block_count": 0, "error": "Missing amr_in.dat"}
    raw = path.read_bytes()
    payload = _parse_amr_text(raw.decode("utf-8", errors="surrogateescape"))
    payload["revision"] = amr_revision(raw)
    payload["ok"] = True
    payload["path"] = str(path)
    payload["block_count"] = sum(len(layer["blocks"]) for layer in payload["layers"])
    return payload


def _setup_sync_payload(case_dir: Path, payload: dict[str, object], apply: bool) -> dict[str, object]:
    profile = str(payload.get("profile") or "picar-current")
    fort_start = int(payload.get("fort_start") or 41)
    project = CaseProject(case_dir)
    plan = project.sync_control_files(profile=profile, fort_start=fort_start, dry_run=not apply)
    return {
        "ok": True,
        "applied": bool(apply and not plan.has_errors),
        "blocked": plan.has_errors,
        "plan": _sync_plan_payload(plan),
        "report": plan.format_report(),
    }


def _sync_plan_payload(plan) -> dict[str, object]:
    return {
        "case_dir": str(plan.case_dir),
        "profile": plan.profile,
        "changes": [
            {
                "control_file": change.control_file,
                "field": change.field,
                "current": _json_ready(change.current),
                "desired": _json_ready(change.desired),
                "source": change.source,
                "mode": change.mode,
            }
            for change in plan.changes
        ],
        "issues": [
            {
                "severity": issue.severity,
                "message": issue.message,
            }
            for issue in plan.issues
        ],
        "written_files": [str(path) for path in plan.written_files],
        "has_errors": plan.has_errors,
    }


def _transform_surface_payload(case_dir: Path, payload: dict[str, object]) -> dict[str, object]:
    project = SurfaceProject(case_dir)
    original = project.load(required=True)
    body_ids = sorted(set(_payload_body_ids(payload) or range(1, len(original) + 1)))
    if any(body_id < 1 or body_id > len(original) for body_id in body_ids):
        raise ValueError(f"body_id must be in 1..{len(original)}")
    scale = float(payload.get("scale", 1.0))
    if not np.isfinite(scale) or scale <= 0:
        raise ValueError("Scale must be finite and positive")
    fort_start = int(payload.get("fort_start") or 41)
    if fort_start <= 0:
        raise ValueError("fort_start must be positive")
    staged = []
    scaled_forts = []
    fort_errors = []
    temp_forts = []
    try:
        if scale != 1.0:
            for body_id in body_ids:
                path = case_dir / f"fort.{fort_start + body_id - 1}"
                try:
                    if not path.exists():
                        raise ValueError("File is missing")
                    info = fort_motion_info(path)
                    if info.node_count != original[body_id - 1].node_count:
                        raise ValueError(f"Node count does not match body {body_id}")
                    temp = _write_temp_upload(case_dir, b"", f"{path.name}.scale_", ".tmp")
                    temp_forts.append(temp)
                    scale_fort_motion(path, temp, scale)
                    staged.append((temp, path))
                except (ValueError, OSError) as exc:
                    fort_errors.append(f"{path.name}: {exc}; fort scaling skipped")
        temp = _write_temp_upload(case_dir, "", "surface_transform_", ".dat")
        staged.append((temp, project.surface_path))
        _, bodies = project.transform(
            body_ids=body_ids, output=temp,
            translate=_payload_vec3(payload, "translate"),
            rotation=_payload_vec3(payload, "rotation"), scale=scale,
        )
        # Validate every output before replacing any active case file.
        read_surface(temp)
        temp.replace(project.surface_path)
        for temp, path in staged[:-1]:
            try:
                temp.replace(path)
                scaled_forts.append(path.name)
            except OSError as exc:
                fort_errors.append(f"{path.name}: {exc}; fort scaling skipped")
    finally:
        for temp, _ in staged:
            temp.unlink(missing_ok=True)
        for temp in temp_forts:
            temp.unlink(missing_ok=True)
    return {"ok": True, "path": str(project.surface_path),
            "bodies": _json_ready(summarize_surface(bodies)),
            "scaled_forts": scaled_forts, "fort_errors": fort_errors,
            "report": _case_report(case_dir)}


def _swap_yz_surface_fort_payload(case_dir: Path, payload: dict[str, object]) -> dict[str, object]:
    body_ids = sorted(set(_payload_body_ids(payload) or []))
    if not body_ids:
        raise ValueError("Select at least one body to swap")
    fort_start = int(payload.get("fort_start") or 41)
    if fort_start <= 0:
        raise ValueError("fort_start must be positive")
    component_order = str(payload.get("component_order") or "xyz")
    require_fort = bool(payload.get("require_fort", True))

    surface_name = _case_file_name(payload.get("surface_name"), "unstruc_surface_in.dat")
    surface_path = case_dir / surface_name
    bodies = read_surface(surface_path)
    for body_id in body_ids:
        if body_id < 1 or body_id > len(bodies):
            raise ValueError(f"body_id must be in 1..{len(bodies)}, got {body_id}")

    fort_items = []
    missing_fort = []
    for body_id in body_ids:
        fort_path = case_dir / f"fort.{fort_start + body_id - 1}"
        if not fort_path.exists():
            missing_fort.append(fort_path.name)
            continue
        if not fort_path.is_file():
            raise ValueError(f"Not a file: {fort_path}")
        info = fort_motion_info(fort_path)
        surface_nodes = bodies[body_id - 1].node_count
        fort_items.append(
            {
                "body": body_id,
                "path": fort_path,
                "name": fort_path.name,
                "before": info,
                "surface_nodes": surface_nodes,
                "node_match": info.node_count == surface_nodes,
            }
        )
    if missing_fort and require_fort:
        raise FileNotFoundError(f"Missing fort files for selected bodies: {', '.join(missing_fort)}")

    target_ids = set(body_ids)
    swapped_bodies = [
        _swap_surface_body_yz(body) if body_id in target_ids else body
        for body_id, body in enumerate(bodies, start=1)
    ]

    temp_surface = _write_temp_upload(case_dir, "", "surface_swap_yz_", ".dat")
    temp_forts: list[tuple[dict[str, object], Path, object]] = []
    try:
        write_surface(temp_surface, swapped_bodies)
        read_surface(temp_surface)
        for item in fort_items:
            temp_fort = _write_temp_upload(case_dir, b"", f"{item['name']}.swap_yz_", ".tmp")
            after = swap_fort_yz(item["path"], temp_fort, component_order=component_order)
            temp_forts.append((item, temp_fort, after))

        temp_surface.replace(surface_path)
        written_forts = []
        for item, temp_fort, after in temp_forts:
            temp_fort.replace(item["path"])
            written_forts.append(
                {
                    "body": item["body"],
                    "name": item["name"],
                    "path": str(item["path"]),
                    "nodes": after.node_count,
                    "frames": after.frame_count,
                    "node_match": item["node_match"],
                    "surface_nodes": item["surface_nodes"],
                }
            )
    finally:
        if temp_surface.exists():
            temp_surface.unlink()
        for _, temp_fort, _ in temp_forts:
            if temp_fort.exists():
                temp_fort.unlink()

    return {
        "ok": True,
        "surface_path": str(surface_path),
        "body_ids": body_ids,
        "bodies": _json_ready(summarize_surface(swapped_bodies)),
        "forts": written_forts,
        "missing_fort": missing_fort,
        "component_order": component_order,
        "report": _case_report(case_dir),
    }


def _swap_surface_body_yz(body: SurfaceBody) -> SurfaceBody:
    nodes = body.nodes.copy()
    nodes[:, [2, 3]] = nodes[:, [3, 2]]
    elems = body.elems.copy()
    if elems.size:
        elems[:, [2, 3]] = elems[:, [3, 2]]
    return SurfaceBody(nodes=nodes, elems=elems, bbox=body.bbox)


def _import_fort_payload(case_dir: Path, payload: dict[str, object]) -> dict[str, object]:
    data = _decode_upload_base64(payload.get("content_base64"), "fort")
    mode = _payload_import_mode(payload)
    fort_start = int(payload.get("fort_start") or 41)
    if fort_start <= 0:
        raise ValueError("fort_start must be positive")

    requested_body_id = _payload_optional_positive_int(payload, "body_id")
    target_name = str(payload.get("target_name") or "").strip()
    if target_name:
        requested_body_id = _body_id_from_fort_name(target_name, fort_start)

    auto_rename = bool(payload.get("auto_rename", mode == "append"))
    if mode == "replace":
        body_id = requested_body_id or 1
    elif auto_rename:
        body_id = _next_available_fort_body_id(case_dir, fort_start, start_body_id=requested_body_id)
    else:
        if requested_body_id is None:
            raise ValueError("Set a body id or enable auto rename before adding a fort file")
        body_id = requested_body_id

    fort_number = fort_start + body_id - 1
    target_path = case_dir / f"fort.{fort_number}"
    if mode == "append" and target_path.exists():
        if not auto_rename:
            raise FileExistsError(f"{target_path.name} already exists; choose another body id or enable auto rename")
        body_id = _next_available_fort_body_id(case_dir, fort_start, start_body_id=body_id + 1)
        fort_number = fort_start + body_id - 1
        target_path = case_dir / f"fort.{fort_number}"

    temp_path = _write_temp_upload(case_dir, data, "fort_upload_", ".tmp")
    try:
        upload_info = fort_motion_info(temp_path)
    finally:
        if temp_path.exists():
            temp_path.unlink()

    case_dir.mkdir(parents=True, exist_ok=True)
    replaced = target_path.exists()
    target_path.write_bytes(data)
    info = fort_motion_info(target_path)
    surface_nodes = _surface_node_count_for_body(case_dir, body_id)
    return {
        "ok": True,
        "mode": mode,
        "body": body_id,
        "fort_number": fort_number,
        "name": target_path.name,
        "path": str(target_path),
        "original_name": _case_file_name(payload.get("filename"), "uploaded.fort"),
        "replaced": replaced,
        "auto_renamed": requested_body_id is None or fort_number != fort_start + (requested_body_id or body_id) - 1,
        "info": {
            "nodes": info.node_count,
            "frames": info.frame_count,
            "dt": info.dt,
            "first_time": info.first_time,
            "last_time": info.last_time,
            "node_match": surface_nodes is None or surface_nodes == info.node_count,
            "surface_nodes": surface_nodes,
        },
        "validated_upload": {
            "nodes": upload_info.node_count,
            "frames": upload_info.frame_count,
        },
        "report": _case_report(case_dir),
    }


def _resample_fort_payload(case_dir: Path, payload: dict[str, object]) -> dict[str, object]:
    body_id = int(payload.get("body_id") or 1)
    if body_id <= 0:
        raise ValueError("body_id must be positive")
    fort_start = int(payload.get("fort_start") or 41)
    if fort_start <= 0:
        raise ValueError("fort_start must be positive")
    target_steps = int(payload.get("target_steps_per_cycle") or payload.get("target_steps") or 0)
    if target_steps <= 0:
        raise ValueError("target_steps_per_cycle must be positive")
    source_steps = _payload_optional_positive_int(payload, "source_steps_per_cycle")
    component_order = str(payload.get("component_order") or "xyz")

    fort_path = case_dir / f"fort.{fort_start + body_id - 1}"
    if not fort_path.exists():
        raise FileNotFoundError(f"Motion file not found for body {body_id}: {fort_path}")
    before = fort_motion_info(fort_path)
    effective_source_steps = source_steps or before.frame_count
    if before.frame_count % effective_source_steps != 0:
        raise ValueError(f"{fort_path.name} has {before.frame_count} frames, not a whole number of {effective_source_steps}-step cycles")

    temp_fort = _write_temp_upload(case_dir, b"", f"{fort_path.name}.resample_", ".tmp")
    try:
        after = resample_fort_motion(
            fort_path,
            temp_fort,
            source_steps_per_cycle=source_steps,
            target_steps_per_cycle=target_steps,
            component_order=component_order,
        )
        temp_fort.replace(fort_path)
    finally:
        if temp_fort.exists():
            temp_fort.unlink()

    surface_nodes = _surface_node_count_for_body(case_dir, body_id)
    return {
        "ok": True,
        "body": body_id,
        "name": fort_path.name,
        "path": str(fort_path),
        "component_order": component_order,
        "source_steps_per_cycle": effective_source_steps,
        "target_steps_per_cycle": target_steps,
        "cycles": before.frame_count // effective_source_steps,
        "before": {
            "nodes": before.node_count,
            "frames": before.frame_count,
            "dt": before.dt,
            "first_time": before.first_time,
            "last_time": before.last_time,
        },
        "after": {
            "nodes": after.node_count,
            "frames": after.frame_count,
            "dt": after.dt,
            "first_time": after.first_time,
            "last_time": after.last_time,
            "node_match": surface_nodes is None or surface_nodes == after.node_count,
            "surface_nodes": surface_nodes,
        },
        "report": _case_report(case_dir),
    }


def _decode_upload_base64(value: object, label: str) -> bytes:
    data_b64 = str(value or "")
    if not data_b64:
        raise ValueError(f"Missing {label} content")
    data = base64.b64decode(data_b64, validate=True)
    if not data:
        raise ValueError(f"Uploaded {label} file is empty")
    return data


def _body_id_from_fort_name(name: str, fort_start: int) -> int:
    target = Path(name).name
    if not target.startswith("fort."):
        raise ValueError("Fort target name must look like fort.41")
    suffix = target.split(".", 1)[1]
    if not suffix.isdigit():
        raise ValueError("Fort target name must end with a numeric suffix")
    body_id = int(suffix) - int(fort_start) + 1
    if body_id <= 0:
        raise ValueError(f"{target} is before fort_start {fort_start}")
    return body_id


def _next_available_fort_body_id(case_dir: Path, fort_start: int, start_body_id: int | None = None) -> int:
    occupied = {int(item["body"]) for item in _indexed_fort_files(case_dir, fort_start)}
    surface_count = _surface_body_count(case_dir)
    if start_body_id is not None:
        body_id = max(1, int(start_body_id))
        while body_id in occupied:
            body_id += 1
        return body_id

    max_body = max([surface_count, *occupied], default=0)
    for body_id in range(1, max_body + 1):
        if body_id not in occupied:
            return body_id
    return max_body + 1


def _surface_body_count(case_dir: Path) -> int:
    surface_path = case_dir / "unstruc_surface_in.dat"
    if not surface_path.exists():
        return 0
    return len(read_surface(surface_path))


def _surface_node_count_for_body(case_dir: Path, body_id: int) -> int | None:
    surface_path = case_dir / "unstruc_surface_in.dat"
    if not surface_path.exists():
        return None
    bodies = read_surface(surface_path)
    if body_id < 1 or body_id > len(bodies):
        return None
    return bodies[body_id - 1].node_count


def _fort_report(case_dir: Path, fort_start: int = 41) -> dict[str, object]:
    surface_bodies = read_surface(case_dir / "unstruc_surface_in.dat") if (case_dir / "unstruc_surface_in.dat").exists() else []
    files = []
    for path in sorted(case_dir.glob("fort.*")):
        suffix = path.name.split(".", 1)[1]
        if not suffix.isdigit():
            continue
        body_id = int(suffix) - int(fort_start) + 1
        if body_id <= 0:
            continue
        surface_nodes = surface_bodies[body_id - 1].node_count if body_id <= len(surface_bodies) else None
        item: dict[str, object] = {
            "body": body_id,
            "path": str(path),
            "name": path.name,
            "surface_nodes": surface_nodes,
            "ok": False,
        }
        try:
            info = fort_motion_info(path)
            item.update({
                "ok": True,
                "nodes": info.node_count,
                "frames": info.frame_count,
                "dt": info.dt,
                "first_time": info.first_time,
                "last_time": info.last_time,
                "node_match": surface_nodes is None or surface_nodes == info.node_count,
            })
        except Exception as exc:
            item["error"] = str(exc)
        files.append(item)
    return {
        "ok": True,
        "fort_start": fort_start,
        "body_count": len(surface_bodies),
        "files": files,
    }


def _fort_preview_payload(case_dir: Path, payload: dict[str, object]) -> dict[str, object]:
    body_id = int(payload.get("body_id") or 1)
    frame = int(payload.get("frame") if payload.get("frame") is not None else -1)
    samples = max(1, min(int(payload.get("samples") or 24), 96))
    component_order = str(payload.get("component_order") or "xyz")
    motion_mode = str(payload.get("motion_mode") or "velocity")

    bodies = read_surface(case_dir / "unstruc_surface_in.dat")
    if body_id < 1 or body_id > len(bodies):
        raise ValueError(f"body_id must be in 1..{len(bodies)}, got {body_id}")
    body = bodies[body_id - 1]
    fort_path = case_dir / f"fort.{41 + body_id - 1}"
    if not fort_path.exists():
        raise FileNotFoundError(f"Motion file not found for body {body_id}: {fort_path}")

    info = fort_motion_info(fort_path)
    if info.node_count != body.node_count:
        raise ValueError(f"fort node count {info.node_count} does not match body {body_id} surface nodes {body.node_count}")
    if frame < 0:
        frame = info.frame_count + frame
    if frame < 0 or frame >= info.frame_count:
        raise ValueError(f"frame must be in [-{info.frame_count}, {info.frame_count - 1}], got {payload.get('frame')}")

    frame_indices = sample_frame_indices(
        info.frame_count,
        samples,
        highlight_frame=frame,
        required_frames=motion_envelope_frame_indices(
            body,
            fort_path,
            component_order=component_order,
            motion_mode=motion_mode,
        ),
    )
    point_frames, times = motion_points_for_frames(
        body,
        fort_path,
        frame_indices,
        component_order=component_order,
        motion_mode=motion_mode,
    )
    frames = [
        {
            "frame": frame_index,
            "time": times[frame_index],
            "highlight": frame_index == frame,
            "points": _json_ready(point_frames[frame_index].reshape(-1)),
        }
        for frame_index in frame_indices
    ]
    return {
        "ok": True,
        "body_id": body_id,
        "node_count": body.node_count,
        "frame": frame,
        "frames": frames,
        "info": {
            "nodes": info.node_count,
            "frames": info.frame_count,
            "dt": info.dt,
            "first_time": info.first_time,
            "last_time": info.last_time,
        },
    }


def _fort_export_undeformed_payload(case_dir: Path, payload: dict[str, object]) -> dict[str, object]:
    output = str(payload.get("output") or "unstruc_surface_undeformed.dat")
    project = MotionProject(
        case_dir,
        surface_name=str(payload.get("surface_name") or "unstruc_surface_in.dat"),
        fort_start=int(payload.get("fort_start") or 41),
    )
    output_path, bodies, stats = project.export_undeformed_surface(
        body_ids=_payload_body_ids(payload),
        output=output,
        component_order=str(payload.get("component_order") or "xyz"),
        motion_mode=str(payload.get("motion_mode") or "velocity"),
    )
    return {
        "ok": True,
        "path": str(output_path),
        "body_count": len(bodies),
        "stats": [
            {
                "body": item.body_id,
                "fort": str(item.fort_path),
                "nodes": item.nodes,
                "frames": item.frames,
                "first_time": item.first_time,
                "last_time": item.last_time,
                "max_cycle_drift": item.max_cycle_drift,
                "mean_cycle_drift": item.mean_cycle_drift,
                "max_surface_offset": item.max_surface_offset,
                "mean_surface_offset": item.mean_surface_offset,
            }
            for item in stats
        ],
    }


def _remove_fort_payload(case_dir: Path, payload: dict[str, object]) -> dict[str, object]:
    body_ids = _payload_body_ids(payload) or []
    if not body_ids:
        raise ValueError("Select at least one fort file to remove")
    fort_start = int(payload.get("fort_start") or 41)
    remove_body_ids = sorted(set(body_ids))
    removed: list[dict[str, object]] = []
    missing: list[dict[str, object]] = []
    moved: list[dict[str, object]] = []
    fort_files = _indexed_fort_files(case_dir, fort_start)

    for body_id in remove_body_ids:
        if body_id <= 0:
            raise ValueError(f"body_id must be positive, got {body_id}")
        fort_number = fort_start + body_id - 1
        path = case_dir / f"fort.{fort_number}"
        item = {"body": body_id, "name": path.name, "path": str(path)}
        if path.exists():
            if not path.is_file():
                raise ValueError(f"Not a file: {path}")
            path.unlink()
            removed.append(item)
        else:
            missing.append(item)

    for item in fort_files:
        old_body_id = item["body"]
        old_path = item["path"]
        if old_body_id in remove_body_ids or not old_path.exists():
            continue
        shift = sum(1 for removed_body_id in remove_body_ids if removed_body_id < old_body_id)
        if shift <= 0:
            continue
        new_body_id = old_body_id - shift
        new_path = case_dir / f"fort.{fort_start + new_body_id - 1}"
        if new_path.exists():
            raise FileExistsError(f"Cannot shift {old_path.name} to {new_path.name}; target already exists")
        old_path.replace(new_path)
        moved.append(
            {
                "from_body": old_body_id,
                "to_body": new_body_id,
                "from_name": old_path.name,
                "to_name": new_path.name,
                "from_path": str(old_path),
                "to_path": str(new_path),
            }
        )

    return {"ok": True, "removed": removed, "missing": missing, "moved": moved, "report": _case_report(case_dir)}


def _indexed_fort_files(case_dir: Path, fort_start: int) -> list[dict[str, object]]:
    files: list[dict[str, object]] = []
    for path in sorted(case_dir.glob("fort.*")):
        suffix = path.name.split(".", 1)[1]
        if not suffix.isdigit() or not path.is_file():
            continue
        fort_number = int(suffix)
        body_id = fort_number - fort_start + 1
        if body_id <= 0:
            continue
        files.append({"body": body_id, "fort_number": fort_number, "path": path})
    return sorted(files, key=lambda item: int(item["body"]))


def _mesh_input_payload(case_dir: Path) -> dict[str, object]:
    input_path = case_dir / DEFAULT_MESH_INPUT_NAME
    if (case_dir / "xgrid.dat").exists() and (case_dir / "ygrid.dat").exists():
        mesh = read_mesh(case_dir, require_z=False)
        # Retain both semi-dense layers only when the input reproduces the grids.
        # Unrelated or stale input must not override the actual case coordinates.
        for candidate in _mesh_input_paths(case_dir):
            if not candidate.exists():
                continue
            try:
                params = read_mesh_input(candidate)
                generated = generate_mesh(params)
                matches = True
                for actual, expected in zip((mesh.x, mesh.y, mesh.z), (generated.x, generated.y, generated.z)):
                    if actual is None or expected is None:
                        matches = matches and actual is expected
                    else:
                        matches = matches and actual.count == expected.count and np.allclose(
                            actual.values - actual.values[0], expected.values, rtol=0.0, atol=2e-8
                        )
                if matches:
                    return {"ok": True, "path": str(candidate), "params": _json_ready(params), "source": candidate.name}
            except (ValueError, KeyError, OSError):
                continue
        params = _params_from_existing_mesh(mesh)
        return {"ok": True, "path": str(input_path), "params": _json_ready(params), "source": "inferred-grid"}
    for candidate in _mesh_input_paths(case_dir):
        if not candidate.exists():
            continue
        try:
            params = read_mesh_input(candidate)
            return {"ok": True, "path": str(candidate), "params": _json_ready(params), "source": candidate.name}
        except Exception:
            continue
    return {"ok": False, "path": str(input_path), "params": _json_ready(_default_mesh_params()), "source": "default"}


def _mesh_payload(mesh) -> dict[str, object]:
    return {
        "x": mesh.x.values.tolist(),
        "y": mesh.y.values.tolist(),
        "z": mesh.z.values.tolist() if mesh.z is not None else [],
        "summary": _json_ready(summarize_mesh(mesh)),
    }


def _params_from_existing_mesh(mesh) -> dict[str, object]:
    x0, x1 = float(mesh.x.values[0]), float(mesh.x.values[-1])
    y0, y1 = float(mesh.y.values[0]), float(mesh.y.values[-1])
    if mesh.z is not None and mesh.z.count > 1:
        z0, z1 = float(mesh.z.values[0]), float(mesh.z.values[-1])
    else:
        z0, z1 = 0.0, 0.0
    x_axis = _axis_params_from_grid(mesh.x.values)
    y_axis = _axis_params_from_grid(mesh.y.values)
    z_axis = _axis_params_from_grid(mesh.z.values) if mesh.z is not None and mesh.z.count > 1 else None
    params = _default_mesh_params()
    params.update(
        {
            "Lx": x1 - x0,
            "Ly": y1 - y0,
            "Lz": max(0.0, z1 - z0),
            "x_center_dense": x_axis["center"],
            "y_center_dense": y_axis["center"],
            "z_center_dense": z_axis["center"] if z_axis is not None else 0.0,
            "Lx_dense": x_axis["dense_length"],
            "Ly_dense": y_axis["dense_length"],
            "Lz_dense": z_axis["dense_length"] if z_axis is not None else 0.0,
            "Nx_dense": x_axis["dense_count"],
            "Ny_dense": y_axis["dense_count"],
            "Nz_dense": z_axis["dense_count"] if z_axis is not None else 0,
            "n_left_stretch": x_axis["left_stretch"],
            "n_left_uniform": x_axis.get("left_uniform", 0),
            "n_right_uniform": x_axis.get("right_uniform", 0),
            "n_right_stretch": x_axis["right_stretch"],
            "n_bottom_stretch": y_axis["left_stretch"],
            "n_bottom_uniform": y_axis.get("left_uniform", 0),
            "n_top_uniform": y_axis.get("right_uniform", 0),
            "n_top_stretch": y_axis["right_stretch"],
            "n_front_stretch": z_axis["left_stretch"] if z_axis is not None else 0,
            "n_front_uniform": z_axis.get("left_uniform", 0) if z_axis is not None else 0,
            "n_back_uniform": z_axis.get("right_uniform", 0) if z_axis is not None else 0,
            "n_back_stretch": z_axis["right_stretch"] if z_axis is not None else 0,
            "len_left": x_axis.get("left_length", 0),
            "len_right": x_axis.get("right_length", 0),
            "len_bottom": y_axis.get("left_length", 0),
            "len_top": y_axis.get("right_length", 0),
            "len_front": z_axis.get("left_length", 0) if z_axis is not None else 0,
            "len_back": z_axis.get("right_length", 0) if z_axis is not None else 0,
        }
    )
    return params


def _axis_params_from_grid(values) -> dict[str, float | int]:
    start = float(values[0])
    end = float(values[-1])
    spacing: list[float] = []
    for i in range(len(values) - 1):
        delta = float(values[i + 1] - values[i])
        if delta > 0.0:
            spacing.append(delta)
    if not spacing:
        return {"center": 0.0, "dense_length": 0.0, "dense_count": 0, "left_stretch": 0, "right_stretch": 0}

    min_spacing = min(spacing)
    max_spacing = max(spacing)
    if max_spacing / min_spacing <= DENSE_UNIFORM_RATIO:
        return {
            "center": 0.5 * (end - start),
            "dense_length": max(0.0, end - start),
            "dense_count": len(spacing),
            "left_stretch": 0,
            "right_stretch": 0,
        }

    # Two rounded coordinate differences can differ by up to 2e-8.
    threshold = min_spacing + max(2e-8, min_spacing * DENSE_SPACING_TOLERANCE)
    best_start = 0
    best_end = 0
    run_start = -1
    for i, delta in enumerate(spacing):
        is_dense = delta <= threshold
        if is_dense and run_start < 0:
            run_start = i
        if (not is_dense or i == len(spacing) - 1) and run_start >= 0:
            run_end = i if is_dense and i == len(spacing) - 1 else i - 1
            if run_end - run_start > best_end - best_start:
                best_start = run_start
                best_end = run_end
            run_start = -1

    # Recover the constant-spacing semi-dense bands adjacent to the dense band.
    # A single cell is ambiguous and remains part of the stretched region.
    left_uniform = 0
    right_uniform = 0
    if best_start >= 2:
        delta = spacing[best_start - 1]
        tolerance = max(2e-8, delta * DENSE_SPACING_TOLERANCE)
        i = best_start - 1
        while i >= 0 and abs(spacing[i] - delta) <= tolerance:
            i -= 1
        if best_start - i - 1 >= 2:
            left_uniform = best_start - i - 1
    if len(spacing) - best_end - 1 >= 2:
        delta = spacing[best_end + 1]
        tolerance = max(2e-8, delta * DENSE_SPACING_TOLERANCE)
        i = best_end + 1
        while i < len(spacing) and abs(spacing[i] - delta) <= tolerance:
            i += 1
        if i - best_end - 1 >= 2:
            right_uniform = i - best_end - 1

    dense_start = float(values[best_start])
    dense_end = float(values[min(best_end + 1, len(values) - 1)])
    return {
        "center": 0.5 * (dense_start + dense_end) - start,
        "dense_length": max(0.0, dense_end - dense_start),
        "dense_count": max(1, best_end - best_start + 1),
        "left_stretch": best_start - left_uniform,
        "left_uniform": left_uniform,
        "right_uniform": right_uniform,
        "left_length": float(values[best_start] - values[best_start - left_uniform]),
        "right_length": float(values[best_end + 1 + right_uniform] - values[best_end + 1]),
        "right_stretch": max(0, len(spacing) - best_end - 1 - right_uniform),
    }


def _default_mesh_params() -> dict[str, object]:
    return {
        "scale_ref": 1.0,
        "Lx": 24.0,
        "Ly": 20.0,
        "Lz": 0.0,
        "x_center_dense": 12.0,
        "y_center_dense": 10.0,
        "z_center_dense": 0.0,
        "Lx_dense": 8.0,
        "Ly_dense": 6.0,
        "Lz_dense": 0.0,
        "Nx_dense": 64,
        "Ny_dense": 48,
        "Nz_dense": 0,
        "len_left": 1.0,
        "len_right": 1.0,
        "len_bottom": 1.0,
        "len_top": 1.0,
        "len_front": 0.0,
        "len_back": 0.0,
        "n_left_stretch": 16,
        "n_left_uniform": 8,
        "n_right_uniform": 8,
        "n_right_stretch": 16,
        "n_bottom_stretch": 16,
        "n_bottom_uniform": 8,
        "n_top_uniform": 8,
        "n_top_stretch": 16,
        "n_front_stretch": 0,
        "n_front_uniform": 0,
        "n_back_uniform": 0,
        "n_back_stretch": 0,
        "r_left": 0.9,
        "r_right": 0.6,
        "r_bottom": 0.9,
        "r_top": 0.9,
        "r_front": 0.65,
        "r_back": 0.65,
        "relax": 0.001,
        "flag_plot": True,
        "flag_preplot": True,
    }


def _mesh_dense_box(case_dir: Path) -> dict[str, float] | None:
    mesh = None
    if (case_dir / "xgrid.dat").exists() and (case_dir / "ygrid.dat").exists():
        try:
            mesh = read_mesh(case_dir, require_z=False)
            params = _mesh_input_payload(case_dir)["params"]
        except Exception:
            params = None
    else:
        params = None
    if params is None:
        for input_path in _mesh_input_paths(case_dir):
            if not input_path.exists():
                continue
            try:
                params = read_mesh_input(input_path)
                break
            except Exception:
                continue
    if params is None:
        return None
    return _dense_box_from_params(mesh, params)


def _dense_box_from_params(mesh, params) -> dict[str, float]:
    x_start = float(mesh.x.values[0]) if mesh is not None else 0.0
    y_start = float(mesh.y.values[0]) if mesh is not None else 0.0
    z_start = float(mesh.z.values[0]) if mesh is not None and mesh.z is not None and mesh.z.count > 1 else 0.0
    scale = float(params.get("scale_ref", 1.0))
    x0 = x_start + scale * (float(params["x_center_dense"]) - 0.5 * float(params["Lx_dense"]))
    x1 = x_start + scale * (float(params["x_center_dense"]) + 0.5 * float(params["Lx_dense"]))
    y0 = y_start + scale * (float(params["y_center_dense"]) - 0.5 * float(params["Ly_dense"]))
    y1 = y_start + scale * (float(params["y_center_dense"]) + 0.5 * float(params["Ly_dense"]))
    if "z_center_dense" in params and float(params.get("Lz_dense", 0.0)) > 0.0:
        z0 = z_start + scale * (float(params["z_center_dense"]) - 0.5 * float(params["Lz_dense"]))
        z1 = z_start + scale * (float(params["z_center_dense"]) + 0.5 * float(params["Lz_dense"]))
    else:
        z0 = 0.0
        z1 = 0.0
    return {"x0": x0, "x1": x1, "y0": y0, "y1": y1, "z0": z0, "z1": z1}


def _mesh_input_paths(case_dir: Path) -> list[Path]:
    return [case_dir / name for name in MESH_INPUT_CANDIDATES]


def _json_ready(value):
    if hasattr(value, "tolist"):
        return value.tolist()
    if isinstance(value, Path):
        return str(value)
    if isinstance(value, dict):
        return {key: _json_ready(item) for key, item in value.items()}
    if isinstance(value, list):
        return [_json_ready(item) for item in value]
    return value


def main() -> None:
    args = parse_args()
    case_dir = (args.case_dir or args.case or (REPO_ROOT / "example" / "run_case")).resolve()
    handler = make_handler(case_dir)
    port = args.port if args.strict_port else _first_free_port(args.host, args.port)
    server = ThreadingHTTPServer((args.host, port), handler)
    url = f"http://{args.host}:{port}/"
    print("Picar Console")
    print("=============")
    print(f"Case dir : {case_dir}")
    if port != args.port:
        print(f"Port     : {args.port} was busy; using {port}")
    print(f"URL      : {url}")
    print("Note     : Open this exact URL. If 8765 shows a directory listing, it is another server.")
    print("Press Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()


def _first_free_port(host: str, preferred: int, attempts: int = 50) -> int:
    for port in range(preferred, preferred + attempts):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.settimeout(0.2)
            if sock.connect_ex((host, port)) != 0:
                return port
    raise OSError(f"No free port found from {preferred} to {preferred + attempts - 1}")


if __name__ == "__main__":
    main()
