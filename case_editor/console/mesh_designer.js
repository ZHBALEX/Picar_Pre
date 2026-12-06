(function () {
  let api;
  let axis = "x";
  let drafts = {};
  const ids = ["Start", "DenseStart", "DenseEnd", "End", "Delta", "LowBase", "HighBase", "DenseChange", "SideChange", "Offsets"];
  const field = name => document.getElementById("design" + name);
  const element = id => document.getElementById(id);
  const names = { x: ["left", "right"], y: ["bottom", "top"], z: ["front", "back"] };
  const capital = name => name[0].toUpperCase() + name.slice(1);
  const number = value => Number(value.toPrecision(12));

  function makeDraft(a) {
    const cfg = api.getAxis(a);
    return {
      Start: cfg.start, DenseStart: cfg.denseStart, DenseEnd: cfg.denseEnd, End: cfg.end,
      Delta: a === "z" ? .0125 : .0033,
      LowBase: cfg.leftStretch ? Math.max(2, cfg.leftStretch - (cfg.leftStretch % 2)) : 0,
      HighBase: cfg.rightStretch ? Math.max(2, cfg.rightStretch + (cfg.rightStretch % 2)) : 0,
      DenseChange: 5, SideChange: 25, Offsets: 1,
      cfg, revision: 0, dirty: false, result: null, applied: false, error: "",
    };
  }

  function reset(changedAxis) {
    if (!api) return;
    if (changedAxis && drafts[changedAxis]) drafts[changedAxis] = makeDraft(changedAxis);
    else drafts = Object.fromEntries(["x", "y", "z"].map(a => [a, makeDraft(a)]));
    showAxis();
  }

  function showAxis() {
    const draft = drafts[axis];
    ids.forEach(name => { field(name).value = Number.isFinite(draft[name]) ? String(draft[name]) : ""; });
    const [low, high] = names[axis].map(capital);
    element("designLowLabel").textContent = `${low} stretch base`;
    element("designHighLabel").textContent = `${high} stretch base`;
    element("designDeltaLabel").textContent = `Ideal d${axis}`;
    document.querySelectorAll("#meshAxes [data-axis]").forEach(group => { group.hidden = group.dataset.axis !== axis; });
    render();
  }

  function edit() {
    const d = drafts[axis];
    ids.forEach(name => {
      const value = field(name).value;
      d[name] = value === "" ? NaN : Number(value);
    });
    d.revision += 1;
    d.dirty = true;
    d.result = null;
    d.applied = false;
    d.error = "";
    render();
  }

  function pendingAxes() {
    return Object.keys(drafts).filter(key => drafts[key].dirty).map(key => key.toUpperCase());
  }

  function renderRegions(d) {
    const cfg = d.cfg;
    const extent = d.End - d.Start;
    const [low, high] = names[axis].map(capital);
    const leftLayer = cfg.leftUniform ? cfg.leftLayerLength : 0;
    const rightLayer = cfg.rightUniform ? cfg.rightLayerLength : 0;
    const regions = [
      [`${low} stretch`, d.DenseStart - d.Start - leftLayer, "outer"],
      [`${low} layer`, leftLayer, "semi"],
      ["Dense region", d.DenseEnd - d.DenseStart, "dense"],
      [`${high} layer`, rightLayer, "semi"],
      [`${high} stretch`, d.End - d.DenseEnd - rightLayer, "outer"],
    ];
    const strip = element("meshDesignStrip");
    strip.replaceChildren();
    if (!(extent > 0 && regions.every(([, length]) => length >= 0))) {
      strip.setAttribute("aria-label", "Preset regions unavailable");
      return;
    }
    strip.setAttribute("aria-label", `${axis.toUpperCase()} preset from ${d.Start} to ${d.End}, dense region ${d.DenseStart} to ${d.DenseEnd}`);
    for (const [label, length, style] of regions) {
      if (length <= 0) continue;
      const cell = document.createElement("span");
      cell.className = style;
      cell.style.width = `${100 * length / extent}%`;
      cell.title = `${label}: ${number(length)}`;
      strip.append(cell);
    }
    if (d.result) {
      const marker = document.createElement("span");
      marker.className = "calculated-tail";
      marker.style.left = `${100 * (d.result.values.DenseEnd - d.Start) / extent}%`;
      marker.title = `Calculated dense end: ${number(d.result.values.DenseEnd)}`;
      strip.append(marker);
    }
  }

  function render() {
    const d = drafts[axis];
    renderRegions(d);
    const pending = pendingAxes();
    element("meshPresetState").textContent = pending.length ? `Pending: ${pending.join(", ")}` : "";
    element("applyMeshPreset").disabled = !d.result || d.applied;
    element("resetMeshPreset").disabled = !d.dirty && !d.result;

    const output = element("meshDesignResults");
    output.hidden = !d.error && !d.result;
    output.classList.toggle("mesh-result-error", Boolean(d.error));
    output.replaceChildren();
    if (d.error) { output.textContent = d.error; return; }
    if (!d.result) return;

    const { report, values } = d.result;
    const q = report.quality;
    const [low, high] = names[axis].map(capital);
    const table = document.createElement("table");
    table.className = "mesh-result-table";
    const header = table.createTHead().insertRow();
    for (const label of [d.applied ? "Applied" : "Calculated", "Count", "÷2", "Odd"]) {
      const cell = document.createElement("th");
      cell.scope = "col";
      cell.textContent = label;
      header.append(cell);
    }
    const body = table.createTBody();
    for (const [label, count, quality] of [
      ["Dense count", q.dense.count, q.dense],
      ["Total intervals", q.total.count, q.total],
      [`${low} stretch`, values.LeftStretch, null],
      [`${high} stretch`, values.RightStretch, null],
      [`${low} layer`, values.LeftUniform, q.left_uniform],
      [`${high} layer`, values.RightUniform, q.right_uniform],
    ]) {
      if (!count) continue;
      const row = body.insertRow();
      const title = document.createElement("th");
      title.scope = "row";
      title.textContent = label;
      row.append(title);
      row.insertCell().textContent = count;
      row.insertCell().textContent = quality ? quality.twos : "—";
      const odd = row.insertCell();
      odd.textContent = quality ? quality.odd : "—";
      if (quality === q.dense || quality === q.total) odd.className = "odd-remainder";
    }
    output.append(table);
    const line = document.createElement("p");
    line.className = "hint mesh-result-values";
    line.textContent = `Dense end ${number(values.DenseEnd)} (Δ ${number(values.DenseEnd - d.DenseEnd)}) · d${axis} ${number(report.spacing * d.result.scale)}${report.dense_fallback ? " - total-count fallback" : ""}`;
    output.append(line);
  }

  async function calculate() {
    const a = axis;
    const d = drafts[a];
    const revision = d.revision;
    d.result = null;
    d.applied = false;
    d.dirty = true;
    d.error = "";
    render();
    element("calculateMeshPreset").disabled = true;
    try {
      if (!(d.Start <= d.DenseStart && d.DenseStart < d.DenseEnd && d.DenseEnd <= d.End)) {
        throw new Error("Use Start ≤ Dense start < Dense end ≤ End.");
      }
      const params = api.getParams();
      const scale = params.scale_ref;
      const [low, high] = names[a];
      const before = JSON.stringify(api.getAxis(a));
      const offset = d.LowBase && d.HighBase ? d.Offsets : 0;
      const left = d.LowBase ? d.LowBase + offset : 0;
      const right = d.HighBase ? d.HighBase - offset : 0;
      if (![d.LowBase, d.HighBase].every(base => Number.isSafeInteger(base) && base >= 0 && base % 2 === 0)) {
        throw new Error("Stretch bases must be nonnegative even counts.");
      }
      Object.assign(params, {
        [`L${a}`]: (d.End - d.Start) / scale,
        [`${a}_center_dense`]: ((d.DenseStart + d.DenseEnd) / 2 - d.Start) / scale,
        [`L${a}_dense`]: (d.DenseEnd - d.DenseStart) / scale,
        [`n_${low}_stretch`]: left, [`n_${high}_stretch`]: right,
      });
      const health = await api.get("/api/health");
      if (drafts[a] !== d || revision !== d.revision) return;
      if (!health.mesh_preset_limits) {
        throw new Error(`Older Picar Console at ${location.host}. Use the URL printed by the updated console.`);
      }
      const result = await api.post("/api/mesh/autofill", {
        case_dir: api.caseDir(), params, axis: a, ideal_delta: d.Delta,
        max_dense_change: d.DenseChange / 100, max_side_change: d.SideChange / 100,
        low_offset: offset, high_offset: -offset,
      });
      if (drafts[a] !== d || revision !== d.revision) return;
      const p = result.params;
      const q = result.report.quality;
      if (q.total.odd > 20) {
        throw new Error(`Invalid result: total odd ${q.total.odd} (max 20).`);
      }
      d.result = { report: result.report, before, scale, values: {
        Start: d.Start, DenseStart: d.DenseStart, DenseEnd: d.DenseStart + p[`L${a}_dense`] * scale,
        End: d.End, DenseCount: p[`N${a}_dense`],
        LeftStretch: p[`n_${low}_stretch`], LeftUniform: p[`n_${low}_uniform`],
        RightUniform: p[`n_${high}_uniform`], RightStretch: p[`n_${high}_stretch`],
      } };
    } catch (error) {
      if (drafts[a] === d && revision === d.revision) d.error = error.message || String(error);
    } finally {
      element("calculateMeshPreset").disabled = false;
      if (a === axis) render();
    }
  }

  function apply() {
    const d = drafts[axis];
    if (!d.result) return;
    try {
      if (JSON.stringify(api.getAxis(axis)) !== d.result.before || api.getParams().scale_ref !== d.result.scale) {
        throw new Error("Mesh parameters changed. Calculate again.");
      }
      api.apply(axis, d.result.values);
      d.applied = true;
      d.dirty = false;
      api.status(`${axis.toUpperCase()} preset applied.`);
    } catch (error) {
      d.result = null;
      d.error = error.message || String(error);
    }
    render();
  }

  function requireApplied() {
    const pending = pendingAxes();
    if (!pending.length) return;
    element("meshDesigner").open = true;
    axis = pending[0].toLowerCase();
    element("meshDesignAxis").value = axis;
    showAxis();
    throw new Error(`Pending preset: ${pending.join(", ")}. Calculate and apply it, or use Reset Preset.`);
  }

  function init(callbacks) {
    api = callbacks;
    element("meshDesignAxis").addEventListener("change", event => { axis = event.target.value; showAxis(); });
    ids.forEach(name => field(name).addEventListener(name === "Offsets" ? "change" : "input", edit));
    element("calculateMeshPreset").addEventListener("click", calculate);
    element("applyMeshPreset").addEventListener("click", apply);
    element("resetMeshPreset").addEventListener("click", () => reset(axis));
  }

  window.PicarMeshDesigner = {
    init, reset, requireApplied,
  };
})();
