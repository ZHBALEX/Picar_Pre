/* Preview stays local until the user applies the proposal to the AMR draft. */
(function () {
  const axes = ["x", "y", "z"];
  const number = value => Number(Number(value).toPrecision(9)).toString();
  const signed = value => value > 0 ? `+${number(value)}` : number(value);
  const pair = values => values.map(number).join(" / ");
  const size = values => values.join(" × ");

  function create(panel, { preview, apply, overlay, unavailable, selected, valid }) {
    const modes = [["center", "Keep center close"], ["fixed_start", "Fix start"],
      ["fixed_end", "Fix end"], ["locked", "Lock both"]];
    panel.innerHTML = `
      <h3 data-title></h3>
      <label class="field">Optimize
        <select data-scope>
          <option value="hierarchy">Whole hierarchy</option>
          <option value="selected">Selected block only</option>
        </select>
      </label>
      <div class="amr-axis-options">
        <span>Axis</span><span>Boundaries</span><span>Max cells/side</span>
        ${axes.map(a => `<b>${a.toUpperCase()}</b>
          <select aria-label="${a.toUpperCase()} boundaries" data-mode="${a}">
            ${modes.map(([key,label]) => `<option value="${key}">${label}</option>`).join("")}
          </select>
          <input aria-label="${a.toUpperCase()} maximum parent cells per side" data-limit="${a}" type="number" required min="0" max="32" step="1" value="2">`).join("")}
      </div>
      <label class="field">Minimum clearance (parent cells per side)
        <input type="number" data-clearance required min="0" step="1" value="1">
      </label>
      <p class="hint">Written coordinates select parent cells. Their outer grid lines are the generated faces. Axis settings apply to every block in scope. Preview and Apply use file-wide AMR_RESIZE=0.</p>
      <div class="actions"><button type="button" data-preview>Preview</button>
        <button type="button" data-apply disabled>Apply to draft</button>
        <button type="button" data-close>Close</button></div>
      <p data-status class="hint" role="status"></p>
      <div data-report></div>`;
    const find = selector => panel.querySelector(selector);
    const report = find("[data-report]");
    const status = find("[data-status]");
    const previewButton = find("[data-preview]");
    const applyButton = find("[data-apply]");
    let generation = 0;
    let result = null;
    let block = null;

    function invalidate(message = "") {
      generation++;
      result = null;
      report.replaceChildren();
      status.textContent = message;
      applyButton.disabled = true;
      previewButton.disabled = false;
      overlay(null);
    }

    function close() {
      if (panel.hidden) return;
      panel.hidden = true;
      block = null;
      document.querySelector("[data-amr-optimize]")?.setAttribute("aria-expanded", "false");
      invalidate();
    }

    function open(next) {
      if (!panel.hidden && block === next) { close(); return; }
      invalidate();
      block = next;
      panel.hidden = false;
      document.querySelector("[data-amr-optimize]")?.setAttribute("aria-expanded", "true");
      find("[data-title]").textContent = "AMR optimization";
      find('[data-scope] option[value="selected"]').textContent = `Block ${next.id} only`;
      status.textContent = unavailable();
      panel.scrollIntoView({ block: "nearest" });
    }

    function showTable(parent, caption, headings, rows) {
      const table = document.createElement("table");
      table.createCaption().textContent = caption;
      const header = table.createTHead().insertRow();
      for (const heading of headings) {
        const cell = document.createElement("th");
        cell.scope = "col";
        cell.textContent = heading;
        header.append(cell);
      }
      const body = table.createTBody();
      for (const row of rows) {
        const tr = body.insertRow();
        for (const value of row) tr.insertCell().textContent = value;
      }
      parent.append(table);
    }

    function displayBlock(data, b, section) {
      const activeAxes = axes.filter(a => b.axes[a]?.before);
      showTable(section, `Block ${b.id} · face shifts (parent cells)`, ["Axis", "Start", "End", "MG steps¹"],
        activeAxes.map(a => {
          const { before, after, start_cells, end_cells } = b.axes[a];
          return [a.toUpperCase(), signed(start_cells), signed(end_cells),
            `${before.steps} → ${after.steps} (${signed(after.steps - before.steps)})`];
        }));
      for (const a of activeAxes) {
        const { before, after, reason } = b.axes[a];
        const details = document.createElement("details");
        const summary = document.createElement("summary");
        summary.textContent = `${a.toUpperCase()} · parent cells ${after.low}–${after.high}`;
        details.append(summary);
        const rows = [
          ["Written start/end", [before.start, before.end].join(" / "), [after.start, after.end].join(" / ")],
          ["Parent cell IDs", pair([before.low, before.high]), pair([after.low, after.high])],
          ["Nodes", before.nodes, after.nodes],
          ["Exact halvings", before.halvings, after.halvings],
        ];
        if (after.actual) {
          rows.push(["Generated faces", pair(before.actual), pair(after.actual)],
            ["Face displacement", "—", pair(after.actual.map((value, i) => value - before.actual[i]))]);
        }
        if (after.parent_margin) rows.push(["Parent clearance", pair(before.parent_margin), pair(after.parent_margin)]);
        if (after.child_margin) rows.push(["Child clearance", pair(before.child_margin), pair(after.child_margin)]);
        showTable(details, `${a.toUpperCase()} predictions`, ["", "Current", "Proposed"], rows);
        if (data.dense_box) {
          const note = document.createElement("p");
          note.className = "hint";
          note.textContent = `Dense limits: ${pair([data.dense_box[a+"0"], data.dense_box[a+"1"]])}.`;
          details.append(note);
        }
        if (reason) {
          const note = document.createElement("p");
          note.className = "hint";
          note.textContent = reason;
          details.append(note);
        }
        section.append(details);
      }
      const dimensions = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = `Nodes · ${size(b.after_nodes)}`;
      dimensions.append(summary);
      const rows = [["Nodes", size(b.before_nodes), size(b.after_nodes)],
        ["Exact halvings", size(b.before_halvings), size(b.after_halvings)]];
      if (b.after_bottom) rows.push(["Estimated bottom cells", size(b.before_bottom), size(b.after_bottom)]);
      showTable(dimensions, `Block ${b.id} · X × Y × Z`, ["", "Current", "Proposed"], rows);
      section.append(dimensions);
    }

    function display(data) {
      for (const item of data.weak_axes) {
        const note = document.createElement("p");
        note.className = "amr-limit";
        note.textContent = `Block ${item.block_id}, ${item.axis.toUpperCase()}: ${item.steps} estimated coarsening step${item.steps === 1 ? "" : "s"}. ${item.reason}`;
        report.append(note);
      }
      for (const b of data.blocks) {
        for (const a of axes) {
          const ties = b.axes[a]?.after?.edge_ties;
          if (!ties?.length) continue;
          const note = document.createElement("p");
          note.className = "amr-limit";
          note.textContent = `Block ${b.id}, ${a.toUpperCase()} ${ties.join(" and ")}: the written coordinate is on or near a parent grid line. Solver rounding can affect the owning cell.`;
          report.append(note);
        }
        const section = document.createElement("section");
        displayBlock(data, b, section);
        report.append(section);
      }
      const footnote = document.createElement("p");
      footnote.className = "hint";
      footnote.textContent = "¹ Estimated coarsening steps with at least 8 bottom cells per direction. Parentheses show steps gained.";
      if (data.roundtrip_verified) footnote.textContent += " Saved-format replay reproduced the proposed grid.";
      report.append(footnote);
    }

    function previewBoxes(data) {
      const proposed = new Map(data.amr.layers.flatMap(layer => layer.blocks.map(b => [b.id, b])));
      return data.blocks.map(b => {
        const fallback = proposed.get(b.id);
        function box(key) {
          const start = [], end = [];
          axes.forEach((name, i) => {
            const extent = b.axes[name]?.[key]?.actual || [fallback.start[i], fallback.end[i]];
            start.push(extent[0]);
            end.push(extent[1]);
          });
          return { start, end };
        }
        const before = box("before"), after = box("after");
        const moved = axes.some((_, i) => before.start[i] !== after.start[i] || before.end[i] !== after.end[i]);
        return { id: b.id, before, after, moved };
      });
    }

    panel.addEventListener("input", event => {
      if (event.target.dataset.mode) {
        find(`[data-limit="${event.target.dataset.mode}"]`).disabled = event.target.value === "locked";
      }
      invalidate();
    });
    find("[data-close]").onclick = close;
    previewButton.onclick = async () => {
      invalidate();
      const error = unavailable();
      if (error) { status.textContent = error; return; }
      if (!block || block !== selected() || !valid()) return;
      const invalid = find("input:invalid");
      if (invalid) { invalid.reportValidity(); return; }
      const options = {};
      for (const a of axes) {
        const mode = find(`[data-mode="${a}"]`).value;
        options[a] = { mode, max_move: mode === "locked" ? 0 : find(`[data-limit="${a}"]`).valueAsNumber };
      }
      const token = generation;
      previewButton.disabled = true;
      status.textContent = "Checking block sizes and dense bounds…";
      try {
        const data = await preview(block.id, options, find("[data-clearance]").valueAsNumber, find("[data-scope]").value);
        if (token !== generation) return;
        if (unavailable()) { invalidate(unavailable()); return; }
        display(data);
        result = data;
        const boxes = previewBoxes(data);
        overlay(boxes);
        status.textContent = boxes.some(b => b.moved) ? "Solid lines show current grid faces. Dashed lines show proposed faces (Layer 1: green, Layer 2: purple)."
          : (data.changed ? "Same generated faces. Apply updates the written AMR settings."
            : "Current grid faces retained within these limits.");
        applyButton.disabled = !data.changed;
      } catch (err) {
        if (token === generation) invalidate(err.message);
      } finally {
        if (token === generation) previewButton.disabled = false;
      }
    };
    applyButton.onclick = () => {
      const error = unavailable();
      if (error) { invalidate(error); return; }
      if (!result?.changed || block !== selected() || !valid()) return;
      const draft = result.amr;
      const id = block.id;
      close();
      apply(draft, id);
    };
    return { open, close, invalidate };
  }
  window.PicarAmrOptimizer = { create };
})();
