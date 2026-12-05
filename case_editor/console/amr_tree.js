/* The first layer's parent number refers to the base grid. All other links
   resolve in the immediately preceding layer. */
(function () {
  function entries(amr) {
    return amr.layers.flatMap(layer => layer.blocks.map(block => ({ layer: layer.layer, block })));
  }

  function children(amr, block) {
    const layer = amr.layers.find(layer => layer.blocks.includes(block));
    const next = layer && amr.layers.find(other => other.layer === layer.layer + 1);
    return next ? next.blocks.filter(child => child.parent === block.id) : [];
  }

  function subtree(amr, block) {
    const result = new Set([block]);
    for (const node of result) {
      for (const child of children(amr, node)) result.add(child);
    }
    return result;
  }

  function addToLayer(amr, level, block) {
    let layer = amr.layers.find(item => item.layer === level);
    if (!layer) {
      layer = { layer: level, blocks: [] };
      amr.layers.push(layer);
      amr.layers.sort((a, b) => a.layer - b.layer);
    }
    layer.blocks.push(block);
  }

  function removeFromLayers(amr, blocks) {
    for (const layer of amr.layers) {
      layer.blocks = layer.blocks.filter(block => !blocks.has(block));
    }
    amr.layers = amr.layers.filter(layer => layer.blocks.length > 0);
  }

  function renumber(amr) {
    // Leave a malformed draft repairable through its existing IDs in the parent selector.
    if (treeError(amr)) return;
    let next = 1;
    let previous = new Map();
    for (const layer of amr.layers) {
      if (layer.layer > 1) {
        layer.blocks.sort((a, b) => previous.get(a.parent) - previous.get(b.parent));
      }
      const oldToNew = new Map();
      for (const block of layer.blocks) {
        oldToNew.set(block.id, next);
        if (layer.layer > 1) block.parent = previous.get(block.parent);
        block.id = next++;
      }
      previous = oldToNew;
    }
  }

  function deleteBranch(amr, block) {
    removeFromLayers(amr, subtree(amr, block));
    renumber(amr);
  }

  function reorderBlock(amr, block, target) {
    const layer = amr.layers.find(layer => layer.blocks.includes(block));
    if (!layer || !layer.blocks.includes(target) || (layer.layer > 1 && block.parent !== target.parent)) {
      throw new Error("Drop on a sibling row to reorder, or on As child to change its parent.");
    }
    if (block === target) return false;
    const from = layer.blocks.indexOf(block);
    const to = layer.blocks.indexOf(target);
    layer.blocks.splice(from, 1);
    layer.blocks.splice(to, 0, block);
    renumber(amr);
    return true;
  }

  function addBlock(amr, parent, bounds) {
    const all = entries(amr);
    const parentEntry = all.find(item => item.block === parent);
    const level = parentEntry ? parentEntry.layer + 1 : 1;
    const firstRoot = all.find(item => item.layer === 1)?.block;
    const template = all.find(item => item.layer === level)?.block || parent;
    const low = parent?.start || bounds?.min || [0, 0, 0];
    const high = parent?.end || bounds?.max || [1, 1, 1];
    const block = {
      id: all.reduce((max, item) => Math.max(max, item.block.id), 0) + 1,
      parent: parent ? parent.id : (firstRoot?.parent ?? 0),
      start: low.map((x, i) => x === high[i] ? x : Number((x + (high[i] - x) * 0.25).toPrecision(15))),
      end: high.map((x, i) => x === low[i] ? x : Number((x - (x - low[i]) * 0.25).toPrecision(15))),
      moving: 0,
      source_id: null,
      template_id: template?.source_id ?? template?.template_id ?? null,
    };
    addToLayer(amr, level, block);
    renumber(amr);
    return block;
  }

  function reparent(amr, block, parent) {
    const all = entries(amr);
    const source = all.find(item => item.block === block);
    const target = all.find(item => item.block === parent);
    if (!source || (parent && !target)) throw new Error("Choose a block in the loaded AMR tree.");
    const branch = subtree(amr, block);
    if (branch.has(parent)) throw new Error("A block cannot be moved under itself or its descendants.");
    const level = target ? target.layer + 1 : 1;
    if (source.layer === level && (!target || block.parent === target.block.id)) return false;
    // Promotion follows the root convention of the same branch where possible.
    let ancestor = source;
    while (ancestor && ancestor.layer > 1) {
      ancestor = all.find(item => item.layer === ancestor.layer - 1 && item.block.id === ancestor.block.parent);
    }
    const rootParent = ancestor?.block.parent ?? all.find(item => item.layer === 1)?.block.parent ?? 0;
    block.parent = parent ? parent.id : rootParent;
    const shift = level - source.layer;
    if (shift) {
      removeFromLayers(amr, branch);
      for (const item of all) {
        if (branch.has(item.block)) addToLayer(amr, item.layer + shift, item.block);
      }
    }
    renumber(amr);
    return true;
  }

  function treeError(amr) {
    const ids = new Set();
    for (let i = 0; i < amr.layers.length; i++) {
      const layer = amr.layers[i];
      if (layer.layer !== i + 1) return "AMR layer numbers must start at 1 and be consecutive.";
      for (const block of layer.blocks) {
        if (!Number.isSafeInteger(block.id) || block.id <= 0 || ids.has(block.id)) return "Use unique positive block IDs.";
        ids.add(block.id);
        if (!Number.isSafeInteger(block.parent) || block.parent < 0) return "Parent must be a nonnegative integer.";
        if (i && !amr.layers[i - 1].blocks.some(parent => parent.id === block.parent)) {
          return `Choose a parent in Layer ${i} for Block ${block.id}.`;
        }
      }
    }
    return "";
  }

  function create(container, { onChange, onError, onSelect, onOptimize, getBounds }) {
    let amr = null;
    let selected = null;
    let nativeSource = null;
    let hoverRow = null;
    let sourceRow = null;

    function formValid() {
      const invalid = container.querySelector("input:invalid");
      if (!invalid) return true;
      invalid.reportValidity();
      return false;
    }

    function valid() {
      if (!formValid()) return false;
      const error = amr && treeError(amr);
      if (error) onError(error);
      return !error;
    }

    function notify(focusSelector) {
      draw();
      onChange(amr);
      onSelect?.(selected);
      if (focusSelector) container.querySelector(focusSelector)?.focus();
    }

    function move(block, parent) {
      if (!formValid()) return;
      try {
        if (reparent(amr, block, parent)) {
          selected = block;
          notify(`[data-amr-id="${selected.id}"]`);
        }
      } catch (err) {
        onError(err.message);
      }
    }

    const dragHint = "Drop on a sibling row to reorder, on As child to nest, or on Base grid to return to Layer 1.";

    function dragSource(element, event) {
      const row = element?.closest("[data-amr-id]");
      if (!row || container.inert || !formValid()) return null;
      if (event.pointerType === "touch" && !element.closest(".amr-grip")) return null;
      return row;
    }

    function dropTarget(element, event) {
      const zone = element?.closest("[data-amr-id], [data-amr-child-drop], [data-amr-root-drop]");
      if (zone && container.contains(zone)) return zone;
      if (!element?.closest(".amr-tree")) return null;
      // Include the narrow gaps and indentation beside a nested row.
      return [...container.querySelectorAll("[data-amr-id]")].find(node => {
        const rect = node.getBoundingClientRect();
        return event.clientY >= rect.top - 2 && event.clientY <= rect.bottom + 2;
      }) || null;
    }

    function dragPlan(source, hit, event) {
      const target = dropTarget(hit, event);
      if (!container.contains(source) || !target || !amr) return null;
      const all = entries(amr);
      const item = all.find(item => String(item.block.id) === source.dataset.amrId);
      if (!item) return null;
      const nest = !target.hasAttribute("data-amr-id");
      const destId = nest ? target.dataset.amrChildDrop : target.dataset.amrId;
      const dest = all.find(item => String(item.block.id) === destId);
      if (!dest && !target.hasAttribute("data-amr-root-drop")) return null;
      const block = item.block;
      let reason = "";
      if (nest) {
        const parent = dest?.block || null;
        if (parent && subtree(amr, block).has(parent)) reason = "A branch cannot move under itself or its descendants.";
        else if (dest && item.layer === dest.layer + 1 && block.parent === parent.id) reason = `Block ${block.id} already belongs to Block ${parent.id}.`;
        else if (!dest && item.layer === 1) reason = `Block ${block.id} is already on the base grid.`;
        return { block, target, destination: parent, nest, reason,
          preview: parent ? `Move Block ${block.id} under Block ${parent.id}.` : `Move Block ${block.id} to Layer 1.` };
      }
      if (item.layer !== dest.layer || (item.layer > 1 && block.parent !== dest.block.parent)) {
        reason = "Choose a sibling row to reorder, or drop on As child to change its parent.";
      } else if (block === dest.block) reason = "Drop on a different row to change the block number.";
      const after = all.indexOf(dest) > all.indexOf(item);
      return { block, target, destination: dest.block, nest, after, reason,
        preview: `Insert Block ${block.id} ${after ? "after" : "before"} Block ${dest.block.id}.` };
    }

    function dragOver(source, hit, event) {
      const plan = dragPlan(source, hit, event);
      sourceRow = source;
      source.classList.add("amr-drag-source");
      hoverRow?.removeAttribute("data-insert");
      hoverRow?.classList.remove("amr-drop-invalid", "amr-drop-parent");
      hoverRow = plan?.target || null;
      if (plan?.reason) hoverRow.classList.add("amr-drop-invalid");
      else if (plan?.nest) hoverRow.classList.add("amr-drop-parent");
      else if (plan) hoverRow.dataset.insert = plan.after ? "after" : "before";
      const hint = container.querySelector(".amr-drag-hint");
      if (hint) hint.textContent = plan ? plan.reason || plan.preview : dragHint;
    }

    function clearDrag() {
      sourceRow?.classList.remove("amr-drag-source");
      hoverRow?.removeAttribute("data-insert");
      hoverRow?.classList.remove("amr-drop-invalid", "amr-drop-parent");
      sourceRow = hoverRow = null;
      const hint = container.querySelector(".amr-drag-hint");
      if (hint) hint.textContent = dragHint;
    }

    function dragDrop(source, hit, event) {
      const plan = dragPlan(source, hit, event);
      if (!plan) return;
      if (plan.reason) onError(plan.reason);
      else if (plan.nest) move(plan.block, plan.destination);
      else reorder(plan.block, plan.destination);
    }

    function reorder(block, target) {
      if (formValid() && reorderBlock(amr, block, target)) {
        selected = block;
        notify(`[data-amr-id="${block.id}"]`);
      }
    }

    container.addEventListener("keydown", event => {
      if (!event.altKey || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
      const row = event.target.closest("[data-amr-id]");
      if (!row) return;
      const item = entries(amr).find(item => String(item.block.id) === row.dataset.amrId);
      if (!item) return;
      event.preventDefault();
      const layer = amr.layers.find(layer => layer.layer === item.layer);
      const group = layer.layer === 1 ? layer.blocks : layer.blocks.filter(other => item.block.parent === other.parent);
      const target = group[group.indexOf(item.block) + (event.key === "ArrowUp" ? -1 : 1)];
      if (target) reorder(item.block, target);
    });

    window.PicarPointerDrag?.bind(container, { source: dragSource, over: dragOver, drop: dragDrop, clear: clearDrag });
    container.addEventListener("dragstart", event => {
      if (event.defaultPrevented) return;
      nativeSource = dragSource(event.target, event);
      if (!nativeSource) { event.preventDefault(); return; }
      event.dataTransfer.setData("text/plain", nativeSource.dataset.amrId);
      event.dataTransfer.effectAllowed = "move";
    });
    container.addEventListener("dragover", event => {
      if (!nativeSource) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      dragOver(nativeSource, event.target, event);
    });
    container.addEventListener("drop", event => {
      if (!nativeSource) return;
      event.preventDefault();
      dragDrop(nativeSource, event.target, event);
      nativeSource = null;
      clearDrag();
    });
    container.addEventListener("dragend", () => { nativeSource = null; clearDrag(); });

    function showFields(all, item) {
      const block = item.block;
      const panel = document.createElement("section");
      panel.className = "axis-group amr-editor";
      panel.innerHTML = `<div class="amr-settings-heading"><h3>Block ${block.id} settings</h3>
        <button type="button" data-amr-optimize aria-controls="amrOptimization" aria-expanded="false">Optimize AMR</button></div>
        <label class="field">Parent block<select data-amr-parent-select></select></label>
        <div class="grid three" data-amr-scalar></div>
        <div class="grid three" data-amr-corner="start"></div>
        <div class="grid three" data-amr-corner="end"></div>`;
      const optimize = panel.querySelector("[data-amr-optimize]");
      optimize.onclick = () => { if (valid()) onOptimize?.(block); };
      const parentSelect = panel.querySelector("select");
      const branch = subtree(amr, block);
      parentSelect.add(new Option("Base grid (Layer 1)", "root"));
      for (const other of all) {
        if (!branch.has(other.block)) parentSelect.add(new Option(`Block ${other.block.id} · Layer ${other.layer}`, String(other.block.id)));
      }
      const currentParent = all.find(other => other.layer === item.layer - 1 && other.block.id === block.parent);
      if (item.layer > 1 && !currentParent) {
        const missing = new Option(`Missing parent ${block.parent}`, "missing");
        missing.disabled = true;
        parentSelect.add(missing);
      }
      parentSelect.value = item.layer === 1 ? "root" : (currentParent ? String(block.parent) : "missing");
      parentSelect.onchange = () => move(block, parentSelect.value === "root" ? null : all.find(other => String(other.block.id) === parentSelect.value).block);

      function field(group, name, labelText, value, min) {
        const label = document.createElement("label");
        label.textContent = labelText;
        const input = document.createElement("input");
        input.type = "number";
        input.required = true;
        input.step = min === undefined ? "any" : "1";
        if (min !== undefined) input.min = String(min);
        input.value = String(value);
        input.dataset.amrField = name;
        label.append(input);
        group.append(label);
        return input;
      }
      const scalar = panel.querySelector("[data-amr-scalar]");
      const idInput = field(scalar, "id", "ID", block.id, 1);
      idInput.readOnly = true;
      idInput.title = "Assigned by block order";
      function bindValue(input, assign) {
        input.oninput = () => {
          if (!input.validity.valid) return;
          assign(input.valueAsNumber);
          updateBoundsHint();
          onChange(amr);
        };
      }
      const boundsHint = document.createElement("p");
      boundsHint.className = "hint amr-bounds-note";
      function updateBoundsHint() {
        const parent = currentParent?.block;
        const outside = parent && block.start.some((start, i) => {
          const lower = Math.min(parent.start[i], parent.end[i]);
          const upper = Math.max(parent.start[i], parent.end[i]);
          return Math.min(start, block.end[i]) < lower || Math.max(start, block.end[i]) > upper;
        });
        boundsHint.hidden = !outside;
        boundsHint.textContent = outside ? `Bounds extend outside Block ${parent.id}.` : "";
      }
      if (item.layer === 1) bindValue(field(scalar, "parent", "Base parent", block.parent, 0), value => { block.parent = value; });
      bindValue(field(scalar, "moving", "Moving", block.moving, 0), value => { block.moving = value; });
      for (const corner of ["start", "end"]) {
        const group = panel.querySelector(`[data-amr-corner="${corner}"]`);
        for (const [axis, letter] of ["X", "Y", "Z"].entries()) {
          const label = `${corner === "start" ? "Start" : "End"} ${letter}`;
          const input = field(group, `${corner}.${axis}`, label, block[corner][axis]);
          bindValue(input, value => { block[corner][axis] = value; });
        }
      }
      updateBoundsHint();
      panel.append(boundsHint);
      container.append(panel);
    }

    function draw() {
      container.innerHTML = `<div class="actions amr-actions">
        <button type="button" data-amr-action="add-root">Add root</button>
        <button type="button" data-amr-action="add-child">Add child</button>
        <button type="button" data-amr-action="delete">Delete</button>
        </div>`;
      const all = amr ? entries(amr) : [];
      function add(parent) {
        if (!formValid()) return;
        if (!amr) amr = { resize: Number(document.getElementById("amrResize")?.value || 0), layers: [] };
        selected = addBlock(amr, parent, getBounds?.());
        notify(`[data-amr-id="${selected.id}"]`);
      }
      container.querySelector("[data-amr-action=add-root]").onclick = () => add(null);
      const addChild = container.querySelector("[data-amr-action=add-child]");
      const remove = container.querySelector("[data-amr-action=delete]");
      addChild.disabled = remove.disabled = !selected;
      addChild.onclick = () => add(selected);
      remove.onclick = () => {
        const branch = subtree(amr, selected);
        const descendants = branch.size - 1;
        const count = descendants ? ` and ${descendants} descendant${descendants === 1 ? "" : "s"}` : "";
        if (!window.confirm(`Delete Block ${selected.id}${count} from the AMR draft?`)) return;
        const member = all.find(item => item.block === selected);
        const parent = all.find(item => item.layer === member.layer - 1 && item.block.id === selected.parent);
        deleteBranch(amr, selected);
        selected = parent?.block || entries(amr)[0]?.block || null;
        notify(selected ? `[data-amr-id="${selected.id}"]` : "[data-amr-action=add-root]");
      };
      if (!all.length) return;

      const base = document.createElement("div");
      base.className = "amr-parent-zone amr-base";
      base.dataset.amrRootDrop = "";
      base.textContent = "Base grid";
      base.title = "Drop here to move a branch to Layer 1";
      container.append(base);
      const tree = document.createElement("ul");
      tree.className = "amr-tree";
      tree.setAttribute("aria-label", "AMR block hierarchy");
      container.append(tree);
      const nodes = new Map();
      for (const { layer, block } of all) {
        const li = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "amr-node";
        button.dataset.amrId = String(block.id);
        button.setAttribute("aria-pressed", String(block === selected));
        button.title = "Drag to a sibling's slot, or press Alt + Up / Down";
        button.innerHTML = `<span class="amr-grip" aria-hidden="true">⠿</span><span>Block ${block.id}</span><small>Layer ${layer}</small>`;
        button.draggable = true;
        button.onclick = () => {
          if (!formValid() || selected === block) return;
          selected = block;
          draw();
          onSelect?.(selected);
          container.querySelector(`[data-amr-id="${block.id}"]`)?.focus();
        };
        const row = document.createElement("div");
        row.className = "amr-block-row";
        const zone = document.createElement("span");
        zone.className = "amr-parent-zone";
        zone.dataset.amrChildDrop = String(block.id);
        zone.textContent = "As child";
        zone.title = `Drop here to make Block ${block.id} the parent`;
        row.append(button, zone);
        li.append(row);
        nodes.set(block, li);
        const parent = all.find(other => other.layer === layer - 1 && other.block.id === block.parent);
        const parentNode = parent && nodes.get(parent.block);
        if (parentNode) {
          let childrenList = parentNode.querySelector(":scope > ul");
          if (!childrenList) { childrenList = document.createElement("ul"); parentNode.append(childrenList); }
          childrenList.append(li);
        } else {
          tree.append(li);
        }
      }
      const hint = document.createElement("p");
      hint.className = "hint amr-drag-hint";
      hint.textContent = dragHint;
      container.append(hint);
      const item = all.find(item => item.block === selected);
      if (item) showFields(all, item);
    }

    return {
      render(next, selectedId) {
        if (amr !== next) {
          const items = next ? entries(next) : [];
          selected = (items.find(item => item.block.id === selectedId) || items[0])?.block || null;
          nativeSource = null;
          clearDrag();
        }
        amr = next;
        draw();
        onSelect?.(selected);
      },
      valid,
    };
  }

  const api = { create, addBlock, reparent, reorderBlock, deleteBranch, subtree, treeError };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else window.PicarAmrTree = api;
})();
