(function () {
  const inletView = {angleX: 0.36, angleY: -2.12};
  const MAX_DRAWN_PROBES = 6000;
  const DENSE_UNIFORM_RATIO = 1.05;
  const DENSE_SPACING_TOLERANCE = 1e-9;
  // Rows follow refinement depth. See PALETTE.md when adding a layer.
  const AMR_PALETTE = [
    { current: "#ab493a", proposed: "#08745c" },
    { current: "#a37012", fill: "#37749b", proposed: "#80558d" },
    { current: "#75618e", proposed: "#946125" },
    { current: "#9b7936", proposed: "#396985" },
    { current: "#42796b", proposed: "#934e60" },
    { current: "#8f526e", proposed: "#576d40" },
  ];
  const MESH_INPUT_FIELDS = [
    ["scale_ref", "float"], ["Lx", "float"], ["Ly", "float"], ["Lz", "float"],
    ["x_center_dense", "float"], ["y_center_dense", "float"], ["z_center_dense", "float"],
    ["Lx_dense", "float"], ["Ly_dense", "float"], ["Lz_dense", "float"],
    ["Nx_dense", "int"], ["Ny_dense", "int"], ["Nz_dense", "int"],
    ["len_left", "float"], ["len_right", "float"], ["len_bottom", "float"], ["len_top", "float"], ["len_front", "float"], ["len_back", "float"],
    ["n_left_stretch", "int"], ["n_left_uniform", "int"], ["n_right_uniform", "int"], ["n_right_stretch", "int"],
    ["n_bottom_stretch", "int"], ["n_bottom_uniform", "int"], ["n_top_uniform", "int"], ["n_top_stretch", "int"],
    ["n_front_stretch", "int"], ["n_front_uniform", "int"], ["n_back_uniform", "int"], ["n_back_stretch", "int"],
    ["r_left", "float"], ["r_right", "float"], ["r_bottom", "float"], ["r_top", "float"], ["r_front", "float"], ["r_back", "float"],
    ["relax", "float"], ["flag_plot", "bool"], ["flag_preplot", "bool"],
  ];
  const TWOLAYER_2D_INPUT_FIELDS = [
    ["scale_ref", "float"], ["Lx", "float"], ["Ly", "float"],
    ["x_center_dense", "float"], ["y_center_dense", "float"], ["Lx_dense", "float"], ["Ly_dense", "float"],
    ["Nx_dense", "int"], ["Ny_dense", "int"],
    ["len_left", "float"], ["len_right", "float"], ["len_bottom", "float"], ["len_top", "float"],
    ["n_left_stretch", "int"], ["n_left_uniform", "int"], ["n_right_uniform", "int"], ["n_right_stretch", "int"],
    ["n_bottom_stretch", "int"], ["n_bottom_uniform", "int"], ["n_top_uniform", "int"], ["n_top_stretch", "int"],
    ["r_left", "float"], ["r_right", "float"], ["r_bottom", "float"], ["r_top", "float"],
    ["relax", "float"], ["flag_plot", "bool"], ["flag_preplot", "bool"],
  ];

  const el = {
    caseDir: document.getElementById("caseDir"),
    loadCase: document.getElementById("loadCase"),
    fitView: document.getElementById("fitView"),
    resetView: document.getElementById("resetView"),
    topView: document.getElementById("topView"),
    isoView: document.getElementById("isoView"),
    upAxis: document.getElementById("upAxis"),
    xyView: document.getElementById("xyView"),
    xzView: document.getElementById("xzView"),
    yzView: document.getElementById("yzView"),
    dropzone: document.getElementById("dropzone"),
    fileInput: document.getElementById("fileInput"),
    viewport: document.getElementById("viewport"),
    stats: document.getElementById("stats"),
    subtitle: document.getElementById("subtitle"),
    commands: document.getElementById("commands"),
    exportPlotJson: document.getElementById("exportPlotJson"),
    exportPlotPng: document.getElementById("exportPlotPng"),
    showSurfacePoints: document.getElementById("showSurfacePoints"),
    showSurfaceLines: document.getElementById("showSurfaceLines"),
    showSurfaceFaces: document.getElementById("showSurfaceFaces"),
    showSurfaceOutlines: document.getElementById("showSurfaceOutlines"),
    showMeshBounds: document.getElementById("showMeshBounds"),
    showDenseRegion: document.getElementById("showDenseRegion"),
    showAmrRegions: document.getElementById("showAmrRegions"),
    probeLayerControl: document.getElementById("probeLayerControl"),
    showProbes: document.getElementById("showProbes"),
    meshPreview: document.getElementById("meshPreview"),
    showFullMesh: document.getElementById("showFullMesh"),
    showFortMotion: document.getElementById("showFortMotion"),
    showAxes: document.getElementById("showAxes"),
    loadedFiles: document.getElementById("loadedFiles"),
    geometryFile: document.getElementById("geometryFile"),
    importGeometry: document.getElementById("importGeometry"),
    appendGeometry: document.getElementById("appendGeometry"),
    exportStl: document.getElementById("exportStl"),
    bodyList: document.getElementById("bodyList"),
    bodyColorButtons: document.querySelectorAll("#bodyColors button"),
    swapBodySlots: document.getElementById("swapBodySlots"),
    duplicateBodies: document.getElementById("duplicateBodies"),
    copyAmr: document.getElementById("copyAmr"),
    removeAmr: document.getElementById("removeAmr"),
    geometryFrontSide: document.getElementById("geometryFrontSide"),
    calculateGeometryMetrics: document.getElementById("calculateGeometryMetrics"),
    geometryMetricsReport: document.getElementById("geometryMetricsReport"),
    moveX: document.getElementById("moveX"),
    moveY: document.getElementById("moveY"),
    moveZ: document.getElementById("moveZ"),
    rotX: document.getElementById("rotX"),
    rotY: document.getElementById("rotY"),
    rotZ: document.getElementById("rotZ"),
    bodyScale: document.getElementById("bodyScale"),
    applyBodyTransform: document.getElementById("applyBodyTransform"),
    swapBodyYzFort: document.getElementById("swapBodyYzFort"),
    removeBodies: document.getElementById("removeBodies"),
    meshAxes: document.getElementById("meshAxes"),
    meshInputFile: document.getElementById("meshInputFile"),
    loadMeshInput: document.getElementById("loadMeshInput"),
    scaleRef: document.getElementById("scaleRef"),
    relax: document.getElementById("relax"),
    meshGeneratePlot: document.getElementById("meshGeneratePlot"),
    meshPreplot: document.getElementById("meshPreplot"),
    previewMesh: document.getElementById("previewMesh"),
    saveMeshInput: document.getElementById("saveMeshInput"),
    generateMesh: document.getElementById("generateMesh"),
    amrResize: document.getElementById("amrResize"),
    amrList: document.getElementById("amrList"),
    saveAmr: document.getElementById("saveAmr"),
    probeGenerateBody: document.getElementById("probeGenerateBody"),
    probePlaneAxis: document.getElementById("probePlaneAxis"),
    probePlaneValue: document.getElementById("probePlaneValue"),
    probeSamples: document.getElementById("probeSamples"),
    probeTolerance: document.getElementById("probeTolerance"),
    probeBandFactor: document.getElementById("probeBandFactor"),
    probeSides: document.getElementById("probeSides"),
    probeDeduplicate: document.getElementById("probeDeduplicate"),
    probeIncludeEndpoints: document.getElementById("probeIncludeEndpoints"),
    generateProbes: document.getElementById("generateProbes"),
    probeEditType: document.getElementById("probeEditType"),
    probeEditIndex: document.getElementById("probeEditIndex"),
    probeMarkerFields: document.getElementById("probeMarkerFields"),
    probeEditBody: document.getElementById("probeEditBody"),
    probeEditReference: document.getElementById("probeEditReference"),
    probeEditX: document.getElementById("probeEditX"),
    probeEditY: document.getElementById("probeEditY"),
    probeEditZ: document.getElementById("probeEditZ"),
    probeSurfaceStep: document.getElementById("probeSurfaceStep"),
    moveProbeToReference: document.getElementById("moveProbeToReference"),
    applyProbeEdit: document.getElementById("applyProbeEdit"),
    addMarkerProbe: document.getElementById("addMarkerProbe"),
    addFluidProbe: document.getElementById("addFluidProbe"),
    deleteProbe: document.getElementById("deleteProbe"),
    saveProbes: document.getElementById("saveProbes"),
    reloadProbes: document.getElementById("reloadProbes"),
    probeReport: document.getElementById("probeReport"),
    syncProfile: document.getElementById("syncProfile"),
    syncFortStart: document.getElementById("syncFortStart"),
    previewSetupSync: document.getElementById("previewSetupSync"),
    applySetupSync: document.getElementById("applySetupSync"),
    setupSyncReport: document.getElementById("setupSyncReport"),
    fortFile: document.getElementById("fortFile"),
    fortImportBody: document.getElementById("fortImportBody"),
    fortAutoName: document.getElementById("fortAutoName"),
    replaceFort: document.getElementById("replaceFort"),
    appendFort: document.getElementById("appendFort"),
    fortList: document.getElementById("fortList"),
    fortBody: document.getElementById("fortBody"),
    fortFrame: document.getElementById("fortFrame"),
    fortSourceSteps: document.getElementById("fortSourceSteps"),
    fortTargetSteps: document.getElementById("fortTargetSteps"),
    resampleFort: document.getElementById("resampleFort"),
    fortSamples: document.getElementById("fortSamples"),
    fortOrder: document.getElementById("fortOrder"),
    fortMode: document.getElementById("fortMode"),
    previewFort: document.getElementById("previewFort"),
    clearFort: document.getElementById("clearFort"),
    fortUndeformedOutput: document.getElementById("fortUndeformedOutput"),
    exportFortUndeformed: document.getElementById("exportFortUndeformed"),
  };

  const state = {
    surface: null,
    selectedBodies: new Set(),
    surfaceRevision: null,
    loadedCaseDir: null,
    treeApiReady: false,
    coordinatedRemoveReady: false,
    caseLoading: false,
    bodyEditBusy: false,
    mesh: { x: null, y: null, z: null, denseBox: null },
    amr: null,
    savedAmr: null,
    amrDirty: false,
    amrRequest: "",
    amrError: "",
    amrRevision: null,
    selectedAmrBlock: null,
    probes: null,
    probeEditing: false,
    probeTarget: null,
    probeResolveRequest: 0,
    fort: null,
    motion: null,
    loadedFiles: [],
    meshControlsReady: false,
    meshPreviewSuspended: false,
    pendingGeometryFile: null,
    pendingFortFile: null,
    geometryMetrics: null,
    bounds: null,
    ...inletView,
    viewMode: "iso",
    upAxis: "z",
    zoom: 1,
    panX: 0,
    panY: 0,
    dragging: false,
    dragMode: null,
    lastX: 0,
    lastY: 0,
    framePending: false,
  };

  let optimizerMesh = null;
  let optimizerAvailable = false;
  let previewAmrBoxes = new Map();
  let amrProjectionCache = null;
  const amrOptimizer = window.PicarAmrOptimizer.create(document.getElementById("amrOptimization"), {
    preview: (block_id, axes, min_clearance, scope) => postJson("/api/amr/optimize", {
      case_dir: state.loadedCaseDir, amr: state.amr, block_id, axes, min_clearance, scope,
    }),
    apply(draft, id) {
      markAmrEdited(normalizeAmr({ ...draft, resize: 1 }));
      renderAmrPanel(id);
      setStatus("Optimization applied to the AMR draft. Use Save AMR to write it.");
    },
    overlay(boxes) {
      previewAmrBoxes = new Map((boxes || []).map(box => [box.id, box]));
      requestDraw();
    },
    selected: () => state.selectedAmrBlock,
    valid: () => amrTree.valid(),
    unavailable() {
      if (!optimizerAvailable) return "Restart the console server to load the AMR optimizer.";
      if (state.caseLoading || state.amrRequest || state.bodyEditBusy ||
          state.loadedCaseDir !== el.caseDir.value.trim()) return "Load the active case before previewing.";
      if (!optimizerMesh || !["x", "y", "z"].every((a, i) => optimizerMesh[i] === state.mesh[a])) {
        return "Load the saved case grid to optimize AMR; the viewport grid has changed.";
      }
      if (!state.mesh.x || !state.mesh.y) return "The case needs saved grid coordinates.";
      return "";
    },
  });
  const amrTree = window.PicarAmrTree.create(el.amrList, {
    onChange: markAmrEdited,
    onError: setStatus,
    onOptimize: block => amrOptimizer.open(block),
    getBounds() {
      const box = meshDomainBox();
      return box ? { min: [box.x0, box.y0, box.z0], max: [box.x1, box.y1, box.z1] }
        : (surfaceBounds() || state.bounds);
    },
    onSelect(block) {
      amrOptimizer.close();
      state.selectedAmrBlock = block;
      requestDraw();
    },
  });
  init();

  function init() {
    const params = new URLSearchParams(location.search);
    el.caseDir.value = params.get("case_dir") || "";
    buildMeshControls();
    fillMeshControls(defaultMeshParams());
    state.meshControlsReady = true;
    document.querySelectorAll("[data-panel]").forEach((button) => {
      button.addEventListener("click", () => selectPanel(button.dataset.panel));
    });
    el.loadCase.addEventListener("click", () => loadCase({ discardAmr: true }));
    document.getElementById("batchMode").addEventListener("click", () => {
      const dialog = document.getElementById("batchDialog");
      const frame = dialog.querySelector("iframe");
      const source = state.loadedCaseDir;
      if (!source || state.caseLoading) return;
      if (frame.dataset.source !== source) {
        const query = new URLSearchParams({ case: source, view: state.viewMode, up: state.upAxis,
          ax: state.angleX, ay: state.angleY });
        frame.src = "/batch/?" + query;
        frame.dataset.source = source;
      }
      dialog.showModal();
    });
    el.fitView.addEventListener("click", fit);
    el.resetView.addEventListener("click", resetView);
    el.topView.addEventListener("click", topView);
    el.isoView.addEventListener("click", isoView);
    el.upAxis.addEventListener("change", () => {
      state.upAxis = el.upAxis.value;
      if (state.viewMode === "top") topView();
      else isoView();
    });
    el.xyView.addEventListener("click", () => planeView("xy"));
    el.xzView.addEventListener("click", () => planeView("xz"));
    el.yzView.addEventListener("click", () => planeView("yz"));
    el.exportPlotJson.addEventListener("click", exportPlotJson);
    el.exportPlotPng.addEventListener("click", exportPlotPng);
    el.fileInput.addEventListener("change", () => readFiles(el.fileInput.files));
    ["dragenter", "dragover"].forEach((name) => el.dropzone.addEventListener(name, onDrag));
    ["dragleave", "drop"].forEach((name) => el.dropzone.addEventListener(name, offDrag));
    el.dropzone.addEventListener("drop", (event) => readFiles(event.dataTransfer.files));
    [
      el.showSurfacePoints,
      el.showSurfaceLines,
      el.showSurfaceFaces,
      el.showSurfaceOutlines,
      el.showMeshBounds,
      el.showDenseRegion,
      el.showAmrRegions,
      el.showProbes,
      el.showFortMotion,
      el.showAxes,
    ].forEach((node) => node.addEventListener("change", requestDraw));
    for (const [toggle, other] of [[el.showFullMesh, el.meshPreview], [el.meshPreview, el.showFullMesh]]) {
      toggle.addEventListener("change", () => {
        if (toggle.checked) other.checked = false;
        requestDraw();
      });
    }
    el.viewport.addEventListener("mousedown", startDrag);
    window.addEventListener("mousemove", drag);
    window.addEventListener("mouseup", () => {
      if (state.dragging) {
        state.dragging = false;
        state.dragMode = null;
        el.viewport.classList.remove("panning");
        requestDraw();
      }
    });
    el.viewport.addEventListener("wheel", zoom, { passive: false });
    el.importGeometry.addEventListener("click", () => importGeometry(false));
    el.appendGeometry.addEventListener("click", () => importGeometry(true));
    el.exportStl.addEventListener("click", exportStl);
    el.calculateGeometryMetrics.addEventListener("click", calculateGeometryMetrics);
    el.applyBodyTransform.addEventListener("click", applyBodyTransform);
    el.swapBodyYzFort.addEventListener("click", swapSelectedBodyYzFort);
    el.removeBodies.addEventListener("click", removeSelectedBodies);
    el.bodyColorButtons.forEach(button => {
      const color = button.dataset.color;
      button.style.setProperty("--body-color", window.PicarBodyPalette[color]);
      button.addEventListener("click", () => {
        for (const id of state.selectedBodies) state.surface.bodies[id - 1].plotColor = color;
        saveBodyColors();
        renderBodyList();
        requestDraw();
      });
    });
    el.bodyList.addEventListener("change", () => {
      state.selectedBodies = new Set(selectedBodyIds());
      el.removeAmr.querySelectorAll("input:checked").forEach(input => { input.checked = false; });
      updateBodyActions();
      requestDraw();
    });
    bindBodyOrdering();
    el.caseDir.addEventListener("input", updateBodyActions);
    el.caseDir.addEventListener("input", updateAmrActions);
    el.amrList.addEventListener("input", () => amrOptimizer.invalidate());
    el.swapBodySlots.addEventListener("click", () => editBodySlots("swap"));
    el.duplicateBodies.addEventListener("click", () => editBodySlots("duplicate"));
    el.loadMeshInput.addEventListener("click", loadSelectedMeshInput);
    el.previewMesh.addEventListener("click", previewMeshFromControls);
    el.saveMeshInput.addEventListener("click", saveMeshInput);
    el.generateMesh.addEventListener("click", generateMesh);
    el.amrResize.addEventListener("change", () => {
      const amr = state.amr || normalizeAmr(null);
      amr.resize = Number(el.amrResize.value);
      markAmrEdited(amr);
      amrTree.render(amr);
    });
    document.getElementById("reloadAmr").addEventListener("click", reloadAmr);
    el.saveAmr.addEventListener("click", saveAmr);
    document.getElementById("resizeReadyAmr").onclick = fitAmrResize;
    el.generateProbes.addEventListener("click", generateProbePreview);
    el.probeEditType.addEventListener("change", () => {
      stopProbeEditing();
      renderProbePanel();
    });
    el.probeEditIndex.addEventListener("pointerdown", beginProbeEditing);
    el.probeEditIndex.addEventListener("change", () => {
      fillSelectedProbeFields();
      beginProbeEditing();
    });
    el.probeEditBody.addEventListener("change", previewSelectedMarkerReference);
    el.probeEditReference.addEventListener("change", previewSelectedMarkerReference);
    el.probeSurfaceStep.querySelectorAll("[data-probe-step]").forEach((button) => {
      button.addEventListener("click", () => stepSelectedMarker(button.dataset.probeStep));
    });
    el.moveProbeToReference.addEventListener("click", moveSelectedProbeToReference);
    el.applyProbeEdit.addEventListener("click", applySelectedProbePosition);
    el.addMarkerProbe.addEventListener("click", addMarkerProbe);
    el.addFluidProbe.addEventListener("click", addFluidProbe);
    el.deleteProbe.addEventListener("click", deleteSelectedProbe);
    el.saveProbes.addEventListener("click", saveProbes);
    el.reloadProbes.addEventListener("click", loadCase);
    el.previewSetupSync.addEventListener("click", previewSetupSync);
    el.applySetupSync.addEventListener("click", applySetupSync);
    el.previewFort.addEventListener("click", previewFortMotion);
    el.clearFort.addEventListener("click", clearFortMotion);
    el.exportFortUndeformed.addEventListener("click", exportFortUndeformed);
    el.fortFile.addEventListener("change", selectPendingFortFile);
    el.fortAutoName.addEventListener("change", syncFortImportControls);
    el.replaceFort.addEventListener("click", () => importFort("replace"));
    el.appendFort.addEventListener("click", () => importFort("append"));
    el.fortBody.addEventListener("change", updateFortResamplePlaceholder);
    el.resampleFort.addEventListener("click", resampleSelectedFort);
    el.scaleRef.addEventListener("input", previewMeshFromControls);
    el.relax.addEventListener("input", previewMeshFromControls);
    window.addEventListener("resize", requestDraw);
    updateCommands();
    loadCase();
    requestDraw();
  }

  async function loadCase({ discardAmr = false, geometryEdit = null } = {}) {
    if (state.caseLoading || state.amrRequest) return false;
    state.caseLoading = true;
    const caseDir = el.caseDir.value.trim();
    updateBodyActions();
    updateAmrActions();
    let loaded = false;
    setStatus("Loading case files...");
    try {
      const query = caseDir ? `?case_dir=${encodeURIComponent(caseDir)}` : "";
      const report = await fetchJson(`/api/report${query}`);
      const sameCase = report.case_dir === state.loadedCaseDir;
      const revision = report.surface?.revision;
      const editedRevision = geometryEdit?.surface_revision || geometryEdit?.report?.surface?.revision;
      let blueIds;
      if (sameCase && state.surfaceRevision && revision && editedRevision === revision) {
        blueIds = blueBodyIds();
        if (geometryEdit.original_ids) {
          blueIds = blueIds.flatMap(id => [geometryEdit.original_ids[id], geometryEdit.copies?.[id]]).filter(Boolean);
        }
      } else if (sameCase && revision && revision === state.surfaceRevision && state.surface) {
        blueIds = blueBodyIds();
      }
      const keepAmrDraft = sameCase && state.amrDirty && !discardAmr;
      const discardMessage = sameCase ? "Reload this case from disk and discard the unsaved AMR edits?"
        : "Discard the unsaved AMR edits and switch cases?";
      if (!keepAmrDraft && state.amrDirty && !window.confirm(discardMessage)) {
        el.caseDir.value = state.loadedCaseDir;
        updateBodyActions();
        updateAmrActions();
        setStatus("Kept the current case and AMR edits.");
        return false;
      }
      el.caseDir.value = report.case_dir || caseDir;
      state.treeApiReady = report.body_order_and_amr_tree === true;
      optimizerAvailable = report.amr_hierarchy_optimization === true;
      state.coordinatedRemoveReady = report.geometry_coordinated_remove === true;
      document.getElementById("consoleVersionNotice").hidden = state.treeApiReady;
      state.surfaceRevision = null;
      updateBodyActions();
      const loadedQuery = `?case_dir=${encodeURIComponent(el.caseDir.value.trim())}`;
      const loads = [];

      state.surface = null;
      state.selectedBodies.clear();
      state.mesh = { x: null, y: null, z: null, denseBox: null };
      if (!keepAmrDraft) {
        state.amr = null;
        state.amrDirty = false;
        state.amrError = report.amr && !report.amr.ok ? report.amr.error : "";
        state.amrRevision = report.amr?.revision ?? null;
        state.selectedAmrBlock = null;
      }
      state.probes = null;
      stopProbeEditing();
      state.fort = report.fort || null;
      state.motion = null;
      state.loadedFiles = [];
      state.pendingGeometryFile = null;
      state.pendingFortFile = null;
      state.geometryMetrics = null;
      setProbeLayerAvailable(false);

      if (report.surface) {
        addLoadedFile("surface", "unstruc_surface_in.dat", "case surface");
        loads.push(fetchText(`/api/surface${loadedQuery}`).then((text) => {
          state.surface = parseSurface(text);
        }));
      }
      if (report.mesh) {
        state.mesh.denseBox = report.mesh.dense_box || null;
        ["x", "y", "z"].forEach((axis) => {
          loads.push(fetchText(`/api/grid${loadedQuery}&axis=${axis}`)
            .then((text) => {
              state.mesh[axis] = parseGridAxis(text);
              addLoadedFile(axis, `${axis}grid.dat`, "case grid");
            })
            .catch(() => { state.mesh[axis] = null; }));
        });
      }
      if (report.amr && report.amr.ok) {
        if (!keepAmrDraft) state.amr = normalizeAmr(report.amr);
        addLoadedFile("amr", "amr_in.dat", "case AMR");
      }
      if (report.probes && report.probes.exists) {
        setProbeLayerAvailable(true);
        loads.push(fetchJson(`/api/probes${loadedQuery}`)
          .then((probes) => {
            state.probes = normalizeProbes(probes);
            el.showProbes.checked = true;
            addLoadedFile("probes", "probe_in.dat", "case probes");
          })
          .catch((err) => {
            state.probes = normalizeProbes({
              ok: false,
              exists: true,
              path: report.probes.path || "",
              marker_count: report.probes.marker_count || 0,
              fluid_count: report.probes.fluid_count || 0,
              markers: [],
              fluids: [],
              errors: [cleanErrorMessage(err)],
            });
            addLoadedFile("probes", "probe_in.dat", "probe parse error");
          }));
      }
      if (backendSupportsFort(report)) {
        loads.push(fetchJson(`/api/fort/report${loadedQuery}`)
          .then((fort) => {
            state.fort = fort;
          })
          .catch((err) => {
            state.fort = {
              ok: false,
              body_count: report.surface ? report.surface.bodies.length : 0,
              files: [],
              error: cleanErrorMessage(err),
            };
          }));
      } else {
        state.fort = {
          ok: false,
          body_count: report.surface ? report.surface.bodies.length : 0,
          files: [],
          error: "Fort preview API is missing. Restart the console with `python -B picar_console.py`.",
        };
      }

      await Promise.all(loads);
      optimizerMesh = ["x", "y", "z"].map(axis => state.mesh[axis]);
      await loadMeshInputControls({ preview: false });
      state.loadedCaseDir = report.case_dir || caseDir;
      state.surfaceRevision = report.surface?.revision || null;
      if (state.surface && state.surfaceRevision) {
        const restoredIds = blueIds ?? readBodyColors();
        for (const id of restoredIds) {
          const body = state.surface.bodies[id - 1];
          if (body) body.plotColor = "blue";
        }
        if (editedRevision === revision) saveBodyColors();
      }
      showSavedAmrBlocks(report.amr);
      loaded = true;
      recomputeBounds();
      fit();
      if (report.mesh || !state.mesh.x || !state.mesh.y) {
        setStatus(formatReport(report));
      } else {
        updateStats();
      }
    } catch (err) {
      setStatus(cleanErrorMessage(err));
    } finally {
      state.caseLoading = false;
      updateAmrActions();
      updateBodyActions();
    }
    renderLoadedFiles();
    renderBodyList();
    renderGeometryMetrics();
    renderAmrPanel();
    renderFortPanel();
    renderProbePanel();
    updateCommands();
    return loaded;
  }

  async function readFiles(files) {
    let loadedGrid = false;
    let importedMeshCount = 0;
    for (const file of Array.from(files)) {
      try {
        const lower = file.name.toLowerCase();
        if (lower.includes("unstruc_surface")) {
          const text = await file.text();
          state.surface = parseSurface(text);
          state.selectedBodies.clear();
          state.surfaceRevision = null;
          addLoadedFile("surface", file.name, "dropped surface");
          state.pendingGeometryFile = file;
        } else if (lower.endsWith(".stl") || lower.endsWith(".obj")) {
          state.pendingGeometryFile = file;
          addLoadedFile(`mesh:${file.name}`, file.name, `importing ${meshFileLabel(lower)}`);
          renderLoadedFiles();
          if (await importGeometry(importedMeshCount > 0, file)) {
            importedMeshCount += 1;
          }
        } else if (isFortFileName(lower)) {
          state.pendingFortFile = file;
          addLoadedFile("fort-upload", file.name, "pending fort import");
        } else if (isMeshInputName(lower)) {
          const text = await file.text();
          const params = parseMeshInputText(text);
          fillMeshControls(params);
          state.meshControlsReady = true;
          previewMeshFromControls();
          addLoadedFile("mesh-input", file.name, "loaded input");
        } else if (lower.startsWith("xgrid")) {
          const text = await file.text();
          state.mesh.x = parseGridAxis(text);
          loadedGrid = true;
          addLoadedFile("x", file.name, "dropped grid");
        } else if (lower.startsWith("ygrid")) {
          const text = await file.text();
          state.mesh.y = parseGridAxis(text);
          loadedGrid = true;
          addLoadedFile("y", file.name, "dropped grid");
        } else if (lower.startsWith("zgrid")) {
          const text = await file.text();
          state.mesh.z = parseGridAxis(text);
          loadedGrid = true;
          addLoadedFile("z", file.name, "dropped grid");
        } else if (lower === "amr_in.dat" || lower.includes("amr")) {
          if (state.amrRequest || state.caseLoading || state.bodyEditBusy) throw new Error("Wait for the case edit to finish.");
          const caseDir = state.loadedCaseDir;
          if (!caseDir || el.caseDir.value.trim() !== caseDir) throw new Error("Load the target case first.");
          const text = await file.text();
          if (state.amrDirty && !window.confirm("Replace the unsaved AMR draft with the dropped file?")) continue;
          const data = await postJson("/api/amr/parse", { case_dir: caseDir, text });
          if (state.loadedCaseDir !== caseDir) continue;
          state.amrRevision = data.revision;
          state.amrError = "";
          markAmrEdited(normalizeAmr(data));
          addLoadedFile("amr", file.name, "dropped AMR");
        }
      } catch (err) {
        setStatus(`Could not load ${file.name}: ${err.message || err}`);
      }
    }
    if (loadedGrid && state.mesh.x && state.mesh.y) {
      state.mesh.denseBox = inferDenseBox();
      const params = paramsFromCurrentGrid();
      state.mesh.gridBoundaries = window.PicarGrid.regionBoundaries(params);
      fillMeshControls(params);
      state.meshControlsReady = true;
    }
    recomputeBounds();
    fit();
    updateStats();
    state.geometryMetrics = null;
    renderLoadedFiles();
    renderBodyList();
    renderGeometryMetrics();
    renderAmrPanel();
    renderFortPanel();
    renderProbePanel();
  }

  async function loadSelectedMeshInput() {
    const file = el.meshInputFile.files && el.meshInputFile.files[0];
    if (!file) {
      setStatus("Choose a mesh_input_twolayers.dat file first.");
      return;
    }
    try {
      const params = parseMeshInputText(await file.text());
      fillMeshControls(params);
      state.meshControlsReady = true;
      previewMeshFromControls();
      addLoadedFile("mesh-input", file.name, "loaded input");
      renderLoadedFiles();
      setStatus(`Loaded mesh input: ${file.name}`);
    } catch (err) {
      setStatus(`Load mesh input failed: ${err.message || err}`);
    }
  }

  function addLoadedFile(id, name, kind) {
    state.loadedFiles = state.loadedFiles.filter((item) => item.id !== id);
    state.loadedFiles.push({ id, name, kind });
  }

  function renderLoadedFiles() {
    if (!el.loadedFiles) return;
    if (!state.loadedFiles.length) {
      el.loadedFiles.innerHTML = `<div class="item-row"><span class="item-meta">No files loaded</span></div>`;
      return;
    }
    el.loadedFiles.innerHTML = state.loadedFiles.map((item) => `
      <div class="item-row">
        <div class="item-main" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}<br><span class="item-meta">${escapeHtml(item.kind)}</span></div>
        <button type="button" data-remove-file="${escapeHtml(item.id)}" title="Unload from the preview">Unload</button>
      </div>
    `).join("");
    el.loadedFiles.querySelectorAll("[data-remove-file]").forEach((button) => {
      button.addEventListener("click", () => removeLoadedFile(button.dataset.removeFile));
    });
  }

  function removeLoadedFile(id) {
    if (id === "surface") state.surface = null;
    if (id === "x") state.mesh.x = null;
    if (id === "y") state.mesh.y = null;
    if (id === "z") state.mesh.z = null;
    if (id === "amr") {
      if (state.amrDirty && !window.confirm("Discard the unsaved AMR edits?")) return;
      state.amr = null;
      state.amrDirty = false;
      state.selectedAmrBlock = null;
    }
    if (id === "probes") {
      state.probes = null;
      setProbeLayerAvailable(false);
    }
    if (id === "mesh-input") {
      fillMeshControls(defaultMeshParams());
      state.meshControlsReady = true;
    }
    if (id.startsWith("mesh:") && state.pendingGeometryFile && id === `mesh:${state.pendingGeometryFile.name}`) {
      state.pendingGeometryFile = null;
    }
    if (id === "fort-upload") {
      state.pendingFortFile = null;
      if (el.fortFile) el.fortFile.value = "";
    }
    state.loadedFiles = state.loadedFiles.filter((item) => item.id !== id);
    if (!state.mesh.x || !state.mesh.y) state.mesh.denseBox = null;
    recomputeBounds();
    updateStats();
    renderLoadedFiles();
    renderBodyList();
    state.geometryMetrics = null;
    renderGeometryMetrics();
    renderAmrPanel();
    renderFortPanel();
    renderProbePanel();
    requestDraw();
  }

  function blueBodyIds() {
    return (state.surface?.bodies || []).flatMap((body, i) => body.plotColor === "blue" ? [i + 1] : []);
  }

  function saveBodyColors() {
    if (!state.surfaceRevision) return;
    const key = "picar.body-colors:" + state.loadedCaseDir;
    try {
      const blueIds = blueBodyIds();
      if (blueIds.length) localStorage.setItem(key, JSON.stringify({revision: state.surfaceRevision, blueIds}));
      else localStorage.removeItem(key);
    } catch { /* Keep the in-memory colors when browser storage is unavailable. */ }
  }

  function readBodyColors() {
    try {
      const saved = JSON.parse(localStorage.getItem("picar.body-colors:" + state.loadedCaseDir));
      if (saved?.revision === state.surfaceRevision && Array.isArray(saved.blueIds)) return saved.blueIds.filter(Number.isInteger);
    } catch { /* Missing or invalid preferences use the default palette. */ }
    return [];
  }

  function renderBodyList() {
    if (!el.bodyList) return;
    updateBodyActions();
    if (!state.surface || !state.surface.bodies.length) {
      el.bodyList.innerHTML = `<div class="item-row"><span class="item-meta">No surface bodies</span></div>`;
      return;
    }
    el.bodyList.innerHTML = state.surface.bodies.map((body, index) => {
      const bounds = bodyBounds(body);
      const label = `Body ${index + 1}`;
      const meta = `${body.nodeCount} nodes, ${body.elemCount} elems | x ${formatShort(bounds.min[0])}..${formatShort(bounds.max[0])}`;
      return `
        <div class="item-row" data-body-slot="${index + 1}" data-reorderable="${canEditBodySlots() && state.surface.bodies.length > 1}">
          <label>
            <input type="checkbox" data-body-id="${index + 1}" aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown" ${state.selectedBodies.has(index + 1) ? "checked" : ""}>
            <span class="body-swatch" style="--body-color:${window.PicarBodyPalette[body.plotColor]}" role="img" aria-label="${body.plotColor}" title="${body.plotColor}"></span>
            <span class="item-main">${label}<br><span class="item-meta">${meta}</span></span>
          </label>
          <span class="body-grip" title="Drag to change body number" aria-hidden="true">⠿</span>
        </div>
      `;
    }).join("");
  }

  async function calculateGeometryMetrics() {
    if (!state.surface || !state.surface.bodies.length) {
      setStatus("Geometry metrics require a loaded surface.");
      return;
    }
    const selected = selectedBodyIds();
    const bodyIds = selected.length
      ? selected
      : Array.from({ length: state.surface.bodies.length }, (_, index) => index + 1);
    const oldLabel = el.calculateGeometryMetrics.textContent;
    el.calculateGeometryMetrics.disabled = true;
    el.calculateGeometryMetrics.textContent = "Calculating...";
    el.geometryMetricsReport.textContent = "Scanning geometry and matching fort frames...";
    try {
      await requireGeometryMetricsApi();
      const result = await postJson("/api/geometry/metrics", {
        case_dir: el.caseDir.value.trim(),
        body_ids: bodyIds,
        front_axis: "x",
        front_side: el.geometryFrontSide.value || "min",
        fort_start: state.fort && state.fort.fort_start ? Number(state.fort.fort_start) : 41,
        component_order: el.fortOrder.value || "xyz",
        motion_mode: el.fortMode.value || "velocity",
      });
      state.geometryMetrics = result;
      renderGeometryMetrics();
      setStatus(`Geometry metrics calculated for body ${bodyIds.join(", ")}.`);
    } catch (err) {
      state.geometryMetrics = null;
      el.geometryMetricsReport.textContent = `Geometry metrics failed: ${cleanErrorMessage(err)}`;
      setStatus(`Geometry metrics failed: ${cleanErrorMessage(err)}`);
    } finally {
      el.calculateGeometryMetrics.disabled = false;
      el.calculateGeometryMetrics.textContent = oldLabel;
    }
  }

  function renderGeometryMetrics() {
    if (!el.geometryMetricsReport) return;
    const result = state.geometryMetrics;
    if (!result || !result.metrics) {
      el.geometryMetricsReport.textContent = "Open and calculate to inspect the active case.";
      return;
    }
    const metrics = result.metrics;
    const reference = metrics.reference;
    const sections = [
      `<div class="metric-report-head"><strong>Bodies ${metrics.body_ids.map(Number).join(", ")}</strong><span>${Number(metrics.node_count).toLocaleString()} nodes</span></div>`,
      formatMetricSection("Reference geometry", reference, [
        ["Point center", reference.point_center],
        ["Box center", reference.box_center],
        [`Front · ${String(reference.front_axis).toUpperCase()} ${reference.front_side}`, reference.front_point_center, `${reference.front_node_count} node${reference.front_node_count === 1 ? "" : "s"}`],
      ]),
    ];
    if (metrics.motion) {
      sections.push(formatMetricSection(
        `Fort motion · ${metrics.motion.motion_mode} · ${metrics.motion.component_order}`,
        metrics.motion,
        [
          ["Cycle point", metrics.motion.point_center],
          ["Cycle front", metrics.motion.front_point_center],
          ["Overall box", metrics.motion.box_center],
        ],
      ));
    }
    if ((metrics.issues || []).length) {
      sections.push(`<div class="metric-warnings">${metrics.issues.map((issue) => `<div>${escapeHtml(issue)}</div>`).join("")}</div>`);
    }
    if ((result.bodies || []).length > 1) {
      const bodySections = result.bodies.map((body) => formatMetricSection(`Body ${Number(body.body)}`, body)).join("");
      sections.push(`<details class="metric-subdetails"><summary>Per-body reference ranges</summary>${bodySections}</details>`);
    }
    el.geometryMetricsReport.innerHTML = sections.join("");
  }

  function formatMetricSection(title, item, centers = []) {
    const axisRows = ["X", "Y", "Z"].map((axis, index) => `
      <tr>
        <th scope="row">${axis}</th>
        <td>${formatMetricNumber(item.min[index])}</td>
        <td>${formatMetricNumber(item.max[index])}</td>
        <td>${formatMetricNumber(item.span[index])}</td>
      </tr>
    `).join("");
    const centerRows = centers.length ? `
      <div class="metric-centers">
        ${centers.map(([label, point, note]) => `
          <div class="metric-center-row">
            <span>${escapeHtml(label)}</span>
            <strong>${formatMetricPoint(point)}</strong>
            ${note ? `<small>${escapeHtml(note)}</small>` : ""}
          </div>
        `).join("")}
      </div>
    ` : "";
    const hasSurfaceArea = item.surface_area !== null
      && item.surface_area !== undefined
      && Number.isFinite(Number(item.surface_area));
    const areaRow = hasSurfaceArea ? `
      <div class="metric-scalar-row">
        <span>Surface area</span>
        <strong>${formatMetricNumber(item.surface_area)}</strong>
      </div>
    ` : "";
    return `
      <section class="metric-section">
        <h3>${escapeHtml(title)}</h3>
        <table class="metric-table">
          <thead><tr><th>Axis</th><th>Min</th><th>Max</th><th>Span</th></tr></thead>
          <tbody>${axisRows}</tbody>
        </table>
        ${areaRow}
        ${centerRows}
      </section>
    `;
  }

  function formatMetricPoint(point) {
    return `(${point.map(formatMetricNumber).join(", ")})`;
  }

  function formatMetricNumber(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "n/a";
    return (Math.abs(number) < 0.0005 ? 0 : number).toFixed(3);
  }

  function markAmrEdited(amr) {
    amrProjectionCache = null; // The tree editor can mutate the current draft in place.
    amrOptimizer.invalidate();
    state.amr = amr;
    if (!state.amrDirty) {
      [el.copyAmr, el.removeAmr].forEach(list => {
        list.querySelectorAll("input:checked").forEach(input => { input.checked = false; });
      });
    }
    state.amrDirty = true;
    updateAmrActions();
    recomputeBounds();
    updateStats();
    requestDraw();
  }

  function updateAmrActions() {
    const activeCase = state.loadedCaseDir && el.caseDir.value.trim() === state.loadedCaseDir;
    const busy = Boolean(state.amrRequest || state.caseLoading || state.bodyEditBusy);
    const locked = !activeCase || !state.treeApiReady || busy || !!state.amrError;
    if (locked) amrOptimizer.close();
    const changedOnDisk = state.amrDirty && (state.savedAmr?.revision ?? null) !== state.amrRevision;
    el.amrList.inert = locked;
    el.amrResize.disabled = locked;
    el.saveAmr.disabled = locked || !state.amrDirty || changedOnDisk;
    document.getElementById("resizeReadyAmr").disabled = locked || changedOnDisk || !state.amr;
    document.getElementById("reloadAmr").disabled = !activeCase || busy;
    el.loadCase.disabled = busy;
    el.copyAmr.disabled = el.removeAmr.disabled = locked || state.amrDirty;
    const summary = amrSummary();
    const action = changedOnDisk ? "The saved AMR changed on disk. Reload AMR to discard this draft."
      : "Save AMR to use the draft in Geometry, or Reload AMR to discard it.";
    document.getElementById("amrStatus").textContent = state.amrError || state.amrRequest ||
      [summary, state.amrDirty && action].filter(Boolean).join(". ");
    const geometryStatus = document.getElementById("geometryAmrStatus");
    geometryStatus.hidden = !state.amrDirty;
    geometryStatus.textContent = state.amrDirty ? `${summary}. ${action}` : "";
  }

  function renderAmrPanel(selectedId) {
    el.amrResize.value = String(state.amr?.resize ?? 1);
    amrTree.render(state.amr, selectedId);
    updateAmrActions();
  }

  async function reloadAmr() {
    if (document.getElementById("reloadAmr").disabled) return;
    if (state.amrDirty && !window.confirm("Discard the unsaved AMR edits and reload from disk?")) return;
    const caseDir = state.loadedCaseDir;
    state.amrRequest = "Reloading…";
    updateAmrActions();
    updateBodyActions();
    try {
      const data = await fetchJson(`/api/amr?case_dir=${encodeURIComponent(caseDir)}`);
      if (caseDir !== state.loadedCaseDir) return;
      if (!data.ok && data.error !== "Missing amr_in.dat") throw new Error(data.error);
      state.amr = data.ok ? normalizeAmr(data) : null;
      state.amrRevision = data.revision ?? null;
      state.amrError = "";
      state.amrDirty = false;
      state.selectedAmrBlock = null;
      showSavedAmrBlocks(data.ok ? data : null);
      if (data.ok) addLoadedFile("amr", "amr_in.dat", "case AMR");
      else state.loadedFiles = state.loadedFiles.filter(item => item.id !== "amr");
      renderLoadedFiles();
      renderAmrPanel();
      recomputeBounds();
      updateStats();
      requestDraw();
    } catch (err) {
      setStatus(`Reload AMR failed: ${cleanErrorMessage(err)}`);
    } finally {
      state.amrRequest = "";
      updateAmrActions();
      updateBodyActions();
    }
  }

  async function fitAmrResize() {
    if (!amrTree.valid()) return;
    const caseDir = state.loadedCaseDir;
    state.amrRequest = "Checking resize 1…";
    updateAmrActions();
    try {
      const result = await postJson("/api/amr/resize-ready", { case_dir: caseDir, amr: { ...state.amr, resize: 1 } });
      if (state.loadedCaseDir !== caseDir) return;
      const changed = state.amr.resize !== result.amr.resize || result.amr.layers.some((layer, i) => layer.blocks.some((block, j) => {
        const old = state.amr.layers[i].blocks[j];
        return block.start.some((v, k) => v !== old.start[k] || block.end[k] !== old.end[k]);
      }));
      if (changed) {
        markAmrEdited(normalizeAmr(result.amr));
        renderAmrPanel(state.selectedAmrBlock?.id);
      }
      setStatus(changed ? "Resize 1 checked and applied to the draft. Review and save AMR." :
        "Resize 1 startup bounds fit on the current grid.");
    } catch (err) {
      setStatus(cleanErrorMessage(err));
    } finally {
      state.amrRequest = "";
      updateAmrActions();
    }
  }

  async function saveAmr() {
    if (el.saveAmr.disabled || !amrTree.valid()) return;
    const caseDir = state.loadedCaseDir;
    state.amrRequest = "Saving…";
    updateAmrActions();
    updateBodyActions();
    try {
      const amr = { ...state.amr, revision: state.amrRevision };
      const result = await postJson("/api/amr/save", { case_dir: caseDir, amr });
      if (state.loadedCaseDir !== caseDir) return;
      const selectedId = state.selectedAmrBlock?.id;
      state.amr = normalizeAmr(result.amr);
      state.amrRevision = result.amr.revision;
      state.amrDirty = false;
      showSavedAmrBlocks(result.amr);
      addLoadedFile("amr", "amr_in.dat", "case AMR");
      renderLoadedFiles();
      renderAmrPanel(selectedId);
      requestDraw();
      setStatus(`AMR saved: ${result.path || "amr_in.dat"}`);
    } catch (err) {
      setStatus(`Save AMR failed: ${cleanErrorMessage(err)}`);
    } finally {
      state.amrRequest = "";
      updateAmrActions();
      updateBodyActions();
    }
  }

  function editableProbes() {
    if (!state.probes) {
      state.probes = normalizeProbes({ ok: true, exists: false, markers: [], fluids: [], errors: [] });
    }
    return state.probes;
  }

  function bodySelectOptions(selected) {
    const count = state.surface ? state.surface.bodies.length : 0;
    if (!count) return `<option value="1">Body 1</option>`;
    return Array.from({ length: count }, (_, index) => {
      const bodyId = index + 1;
      return `<option value="${bodyId}"${bodyId === selected ? " selected" : ""}>Body ${bodyId}</option>`;
    }).join("");
  }

  function renderProbePanel() {
    if (!el.probeEditType || !el.probeEditIndex) return;
    const generateBody = Math.max(1, Number(el.probeGenerateBody.value) || 1);
    const editBody = Math.max(1, Number(el.probeEditBody.value) || 1);
    el.probeGenerateBody.innerHTML = bodySelectOptions(generateBody);
    el.probeEditBody.innerHTML = bodySelectOptions(editBody);

    const probes = state.probes;
    const type = el.probeEditType.value === "fluid" ? "fluid" : "marker";
    const items = probes ? (type === "marker" ? probes.markers : probes.fluids) : [];
    const oldIndex = Math.max(0, Math.trunc(Number(el.probeEditIndex.value) || 0));
    el.probeEditIndex.innerHTML = items.length
      ? items.map((item, index) => {
        const label = type === "marker"
          ? `#${index + 1} | body ${item.body} | ref ${item.reference}`
          : `#${index + 1} | (${item.point.map(formatShort).join(", ")})`;
        return `<option value="${index}">${escapeHtml(label)}</option>`;
      }).join("")
      : `<option value="">No ${type} probes</option>`;
    if (items.length) el.probeEditIndex.value = String(Math.min(oldIndex, items.length - 1));
    el.probeEditIndex.disabled = !items.length;
    el.probeMarkerFields.style.display = type === "marker" ? "grid" : "none";
    el.probeSurfaceStep.hidden = type !== "marker";
    el.probeSurfaceStep.querySelectorAll("button").forEach((button) => {
      button.disabled = !items.length;
    });
    el.moveProbeToReference.hidden = type !== "marker";
    el.moveProbeToReference.disabled = !items.length || !state.probeTarget;
    el.applyProbeEdit.textContent = type === "marker" ? "Snap XYZ" : "Apply XYZ";
    el.deleteProbe.disabled = !items.length;
    el.applyProbeEdit.disabled = !items.length;
    fillSelectedProbeFields();
    updateProbeReport();
  }

  function selectedProbe() {
    if (!state.probes) return null;
    const type = el.probeEditType.value === "fluid" ? "fluid" : "marker";
    const items = type === "marker" ? state.probes.markers : state.probes.fluids;
    const index = Math.trunc(Number(el.probeEditIndex.value));
    if (!Number.isFinite(index) || index < 0 || index >= items.length) return null;
    return { type, items, index, probe: items[index] };
  }

  function fillSelectedProbeFields() {
    const selected = selectedProbe();
    if (!selected) {
      [el.probeEditX, el.probeEditY, el.probeEditZ].forEach((input) => { input.value = ""; });
      el.probeEditReference.value = "";
      requestDraw();
      return;
    }
    const probe = selected.probe;
    if (selected.type === "marker") {
      el.probeEditBody.value = String(probe.body);
      el.probeEditReference.value = String(probe.reference);
    }
    el.probeEditX.value = formatControlNumber(probe.point[0]);
    el.probeEditY.value = formatControlNumber(probe.point[1]);
    el.probeEditZ.value = formatControlNumber(probe.point[2]);
    requestDraw();
  }

  function beginProbeEditing() {
    const selected = selectedProbe();
    if (!selected) return;
    state.probeEditing = true;
    state.probeTarget = null;
    if (selected.type === "marker") previewSelectedMarkerReference();
    updateProbeReport();
    requestDraw();
  }

  function stopProbeEditing() {
    state.probeEditing = false;
    state.probeTarget = null;
    state.probeResolveRequest += 1;
    if (el.moveProbeToReference) el.moveProbeToReference.disabled = true;
    requestDraw();
  }

  async function previewSelectedMarkerReference() {
    const selected = selectedProbe();
    if (!selected || selected.type !== "marker") {
      stopProbeEditing();
      return null;
    }
    state.probeEditing = true;
    state.probeTarget = null;
    el.moveProbeToReference.disabled = true;
    const bodyId = Math.max(1, Math.trunc(numValue(el.probeEditBody, selected.probe.body || 1)));
    const reference = Math.max(1, Math.trunc(numValue(el.probeEditReference, selected.probe.reference || 1)));
    const requestId = ++state.probeResolveRequest;
    requestDraw();
    try {
      const result = await postJson("/api/probes/resolve", {
        case_dir: el.caseDir.value.trim(),
        body_id: bodyId,
        reference,
      });
      if (requestId !== state.probeResolveRequest || !state.probeEditing) return null;
      state.probeTarget = {
        body: bodyId,
        reference: result.reference,
        source: result.source || "node",
        point: vector3(result.point),
      };
      el.moveProbeToReference.disabled = false;
      updateProbeReport();
      requestDraw();
      return state.probeTarget;
    } catch (err) {
      if (requestId === state.probeResolveRequest) {
        state.probeTarget = null;
        el.moveProbeToReference.disabled = true;
        requestDraw();
        setStatus(`Reference preview failed: ${cleanErrorMessage(err)}`);
      }
      return null;
    }
  }

  async function moveSelectedProbeToReference() {
    const selected = selectedProbe();
    if (!selected || selected.type !== "marker") return;
    state.probeEditing = true;
    const target = state.probeTarget || await previewSelectedMarkerReference();
    if (!target) return;
    selected.probe.body = target.body;
    selected.probe.reference = target.reference;
    selected.probe.source = target.source;
    selected.probe.point = target.point.slice();
    refreshProbeCounts();
    renderProbePanel();
    recomputeBounds();
    requestDraw();
    setStatus(`Moved marker probe ${selected.index + 1} to body ${target.body}, ${target.source} ${target.reference}. Save to write probe_in.dat.`);
  }

  function probeScreenBasis() {
    if (isPlaneView()) {
      const axes = planeAxes(state.viewMode);
      const right = [0, 0, 0];
      const up = [0, 0, 0];
      right[axes.u] = 1;
      up[axes.v] = 1;
      return { right, up };
    }
    const basis = cameraBasis();
    return { right: basis.right.slice(), up: basis.up.slice() };
  }

  async function stepSelectedMarker(direction) {
    const selected = selectedProbe();
    if (!selected || selected.type !== "marker") return;
    const basis = probeScreenBasis();
    state.probeEditing = true;
    try {
      const result = await postJson("/api/probes/step", {
        case_dir: el.caseDir.value.trim(),
        body_id: selected.probe.body,
        reference: selected.probe.reference,
        direction,
        screen_right: basis.right,
        screen_up: basis.up,
      });
      selected.probe.body = result.body;
      selected.probe.reference = result.reference;
      selected.probe.source = result.source || "node";
      selected.probe.point = vector3(result.point);
      state.probeTarget = null;
      state.probeResolveRequest += 1;
      refreshProbeCounts();
      renderProbePanel();
      recomputeBounds();
      requestDraw();
      setStatus(`Moved marker probe ${selected.index + 1} one surface edge ${direction} to node ${result.reference}. Save to write probe_in.dat.`);
    } catch (err) {
      setStatus(`Surface step failed: ${cleanErrorMessage(err)}`);
    }
  }

  async function generateProbePreview() {
    if (!state.surface || !state.surface.bodies.length) {
      setStatus("Automatic probe generation requires a loaded surface.");
      return;
    }
    try {
      const result = await postJson("/api/probes/generate", {
        case_dir: el.caseDir.value.trim(),
        body_id: Math.max(1, Math.trunc(numValue(el.probeGenerateBody, 1))),
        plane_axis: el.probePlaneAxis.value || "z",
        plane_value: numValue(el.probePlaneValue, 0),
        n_samples: Math.max(1, Math.trunc(numValue(el.probeSamples, 30))),
        plane_tolerance: Math.max(0, numValue(el.probeTolerance, 0.02)),
        x_band_factor: Math.max(0.001, numValue(el.probeBandFactor, 0.25)),
        sides: el.probeSides.value || "both",
        deduplicate: el.probeDeduplicate.checked,
        include_endpoints: el.probeIncludeEndpoints.checked,
        preserve_fluids: true,
      });
      state.probes = normalizeProbes(result);
      state.probes.preview = true;
      stopProbeEditing();
      setProbeLayerAvailable(true);
      el.showProbes.checked = true;
      renderProbePanel();
      recomputeBounds();
      requestDraw();
      const quality = state.probes.generation
        ? ` Max slice error ${formatShort(state.probes.generation.max_plane_error || 0)}, max X error ${formatShort(state.probes.generation.max_x_error || 0)}.`
        : "";
      setStatus(`Probe preview generated: ${state.probes.markerCount} marker, ${state.probes.fluidCount} fluid.${quality} Save to write probe_in.dat.`);
    } catch (err) {
      setStatus(`Probe generation failed: ${cleanErrorMessage(err)}`);
    }
  }

  async function applySelectedProbePosition() {
    const selected = selectedProbe();
    if (!selected) return;
    state.probeEditing = true;
    const point = [numValue(el.probeEditX), numValue(el.probeEditY), numValue(el.probeEditZ)];
    try {
      if (selected.type === "fluid") {
        selected.probe.point = point;
        state.probeTarget = null;
        setStatus(`Updated fluid probe ${selected.index + 1}. Save to write probe_in.dat.`);
      } else {
        const bodyId = Math.max(1, Math.trunc(numValue(el.probeEditBody, selected.probe.body || 1)));
        const result = await postJson("/api/probes/snap", {
          case_dir: el.caseDir.value.trim(),
          body_id: bodyId,
          point,
        });
        selected.probe.body = bodyId;
        selected.probe.reference = result.reference;
        selected.probe.point = vector3(result.point);
        selected.probe.source = "node";
        state.probeTarget = {
          body: bodyId,
          reference: result.reference,
          source: "node",
          point: vector3(result.point),
        };
        setStatus(`Marker probe ${selected.index + 1} snapped to body ${bodyId}, node ${result.reference} (distance ${formatShort(result.distance)}).`);
      }
      refreshProbeCounts();
      renderProbePanel();
      recomputeBounds();
      requestDraw();
    } catch (err) {
      setStatus(`Probe position update failed: ${cleanErrorMessage(err)}`);
    }
  }

  async function addMarkerProbe() {
    if (!state.surface || !state.surface.bodies.length) {
      setStatus("Adding a marker probe requires a loaded surface.");
      return;
    }
    const probes = editableProbes();
    const bodyId = Math.max(1, Math.trunc(numValue(el.probeEditBody, 1)));
    const bounds = bodyBounds(state.surface.bodies[Math.min(bodyId - 1, state.surface.bodies.length - 1)]);
    const point = [0, 1, 2].map((axis) => 0.5 * (bounds.min[axis] + bounds.max[axis]));
    try {
      const result = await postJson("/api/probes/snap", { case_dir: el.caseDir.value.trim(), body_id: bodyId, point });
      probes.markers.push({
        index: probes.markers.length + 1,
        body: bodyId,
        reference: result.reference,
        source: "node",
        point: vector3(result.point),
      });
      refreshProbeCounts();
      state.probeEditing = true;
      state.probeTarget = {
        body: bodyId,
        reference: result.reference,
        source: "node",
        point: vector3(result.point),
      };
      el.probeEditType.value = "marker";
      renderProbePanel();
      el.probeEditIndex.value = String(probes.markers.length - 1);
      fillSelectedProbeFields();
      setProbeLayerAvailable(true);
      el.showProbes.checked = true;
      setStatus("Marker probe added at the nearest surface node. Adjust XYZ and apply if needed.");
    } catch (err) {
      setStatus(`Add marker probe failed: ${cleanErrorMessage(err)}`);
    }
  }

  function addFluidProbe() {
    const probes = editableProbes();
    const point = [numValue(el.probeEditX), numValue(el.probeEditY), numValue(el.probeEditZ)];
    probes.fluids.push({ index: probes.fluids.length + 1, point });
    refreshProbeCounts();
    state.probeEditing = true;
    state.probeTarget = null;
    el.probeEditType.value = "fluid";
    renderProbePanel();
    el.probeEditIndex.value = String(probes.fluids.length - 1);
    fillSelectedProbeFields();
    setProbeLayerAvailable(true);
    el.showProbes.checked = true;
    recomputeBounds();
    requestDraw();
    setStatus("Fluid probe added. Edit XYZ, then save probe_in.dat.");
  }

  function deleteSelectedProbe() {
    const selected = selectedProbe();
    if (!selected) return;
    selected.items.splice(selected.index, 1);
    stopProbeEditing();
    refreshProbeCounts();
    renderProbePanel();
    recomputeBounds();
    requestDraw();
    setStatus(`Deleted ${selected.type} probe ${selected.index + 1}. Save to update probe_in.dat.`);
  }

  async function saveProbes() {
    const probes = editableProbes();
    try {
      const result = await postJson("/api/probes/save", {
        case_dir: el.caseDir.value.trim(),
        markers: probes.markers.map((probe) => ({ body: probe.body, reference: probe.reference })),
        fluids: probes.fluids.map((probe) => ({ point: probe.point })),
      });
      state.probes = normalizeProbes(result);
      addLoadedFile("probes", "probe_in.dat", "case probes");
      setProbeLayerAvailable(true);
      el.showProbes.checked = true;
      renderLoadedFiles();
      renderProbePanel();
      recomputeBounds();
      requestDraw();
      setStatus(`Saved probe_in.dat: ${state.probes.markerCount} marker, ${state.probes.fluidCount} fluid.`);
    } catch (err) {
      setStatus(`Save probes failed: ${cleanErrorMessage(err)}`);
    }
  }

  function refreshProbeCounts() {
    if (!state.probes) return;
    state.probes.markers.forEach((probe, index) => { probe.index = index + 1; });
    state.probes.fluids.forEach((probe, index) => { probe.index = index + 1; });
    state.probes.markerCount = state.probes.markers.length;
    state.probes.fluidCount = state.probes.fluids.length;
    state.probes.plottedMarkerCount = state.probes.markers.length;
    state.probes.unmatchedMarkerCount = 0;
    state.probes.generation = null;
    state.probes.layout = null;
  }

  function updateProbeReport() {
    if (!el.probeReport) return;
    if (!state.probes) {
      el.probeReport.textContent = "No probe_in.dat loaded. Generate probes or add one manually.";
      return;
    }
    const lines = [
      `marker probes : ${state.probes.markers.length}`,
      `fluid probes  : ${state.probes.fluids.length}`,
      `state         : ${state.probes.preview ? "preview (not saved)" : (state.probes.exists ? "loaded" : "new")}`,
    ];
    if (state.probes.generation) {
      appendProbeLayoutLines(lines, state.probes.generation);
    } else if (state.probes.layout) {
      appendProbeLayoutLines(lines, state.probes.layout);
    }
    if (state.probeEditing) {
      const selected = selectedProbe();
      if (selected) lines.push(`editing       : ${selected.type} probe ${selected.index + 1} (orange)`);
      if (state.probeTarget) {
        lines.push(`target        : body ${state.probeTarget.body}, ${state.probeTarget.source} ${state.probeTarget.reference} (blue)`);
      }
    }
    state.probes.errors.forEach((error) => lines.push(`warning       : ${error}`));
    el.probeReport.textContent = lines.join("\n");
  }

  function appendProbeLayoutLines(lines, layout) {
    if (!layout) return;
    if (layout.plane_axis) {
      lines.push(`slice plane   : ${layout.plane_axis}=${formatShort(layout.plane_value || 0)}`);
    }
    if (isFiniteNumber(layout.max_plane_error)) {
      lines.push(`slice error   : max ${formatShort(layout.max_plane_error)}, mean ${formatShort(layout.mean_plane_error || 0)}`);
    }
    if (layout.has_target_errors && isFiniteNumber(layout.max_x_error)) {
      lines.push(`X error       : max ${formatShort(layout.max_x_error)}, mean ${formatShort(layout.mean_x_error || 0)}`);
    } else if (isFiniteNumber(layout.max_x_spacing_difference)) {
      lines.push(`X spacing diff: max ${formatShort(layout.max_x_spacing_difference)}, mean ${formatShort(layout.mean_x_spacing_difference || 0)}`);
    }
    if (isFiniteNumber(layout.mean_x_spacing)) {
      lines.push(`X spacing     : min ${formatShort(layout.min_x_spacing)}, mean ${formatShort(layout.mean_x_spacing)}, max ${formatShort(layout.max_x_spacing)}`);
    }
    if (isFiniteNumber(layout.mean_probe_spacing)) {
      lines.push(`probe spacing : min ${formatShort(layout.min_probe_spacing)}, mean ${formatShort(layout.mean_probe_spacing)}, max ${formatShort(layout.max_probe_spacing)}`);
    }
    if (isFiniteNumber(layout.max_pair_x_difference)) {
      lines.push(`pair X diff   : max ${formatShort(layout.max_pair_x_difference)}, mean ${formatShort(layout.mean_pair_x_difference || 0)}`);
    }
  }

  async function previewSetupSync() {
    try {
      await requireSetupSyncApi();
      const result = await postJson("/api/setup-sync/plan", setupSyncPayload());
      showSetupSyncResult(result);
    } catch (err) {
      showSetupSyncError(`Setup sync preview failed: ${cleanErrorMessage(err)}`);
    }
  }

  async function applySetupSync() {
    try {
      await requireSetupSyncApi();
      const result = await postJson("/api/setup-sync/apply", setupSyncPayload());
      showSetupSyncResult(result);
      if (result.applied) {
        await loadCase();
        showSetupSyncResult(result);
      }
    } catch (err) {
      showSetupSyncError(`Setup sync failed: ${cleanErrorMessage(err)}`);
    }
  }

  function setupSyncPayload() {
    return {
      case_dir: el.caseDir.value.trim(),
      profile: el.syncProfile.value || "picar-current",
      fort_start: Math.max(1, Math.trunc(numValue(el.syncFortStart, 41))),
    };
  }

  function showSetupSyncResult(result) {
    const report = result.report || "No sync report returned.";
    if (el.setupSyncReport) el.setupSyncReport.textContent = report;
    const action = result.applied ? "Setup synchronized." : (result.blocked ? "Setup sync blocked." : "Setup sync ready.");
    setStatus(`${action}\n\n${report}`);
  }

  function showSetupSyncError(message) {
    if (el.setupSyncReport) el.setupSyncReport.textContent = message;
    setStatus(message);
  }

  function renderFortPanel() {
    if (!el.fortList || !el.fortBody) return;
    const fort = state.fort || { body_count: state.surface ? state.surface.bodies.length : 0, files: [] };
    const files = fort.files || [];
    if (!files.length) {
      const detail = fort.error ? `Fort report failed: ${fort.error}` : `No fort.* files found in ${el.caseDir.value.trim() || "case directory"}`;
      el.fortList.innerHTML = `<div class="item-row"><span class="item-meta">${escapeHtml(detail)}</span></div>`;
    } else {
      el.fortList.innerHTML = files.map((item) => {
        const status = item.ok
          ? `${item.frames} frames, ${item.nodes} nodes${item.node_match === false ? " | node mismatch" : ""}`
          : `invalid: ${item.error || "cannot read"}`;
        return `
          <div class="item-row">
            <div class="item-main" title="${escapeHtml(item.path)}">Body ${item.body}: ${escapeHtml(item.name)}<br><span class="item-meta">${escapeHtml(status)}</span></div>
            <div class="item-actions">
              <button type="button" data-preview-fort="${escapeHtml(item.body)}">Preview</button>
              <button type="button" data-remove-fort="${escapeHtml(item.body)}">Remove</button>
            </div>
          </div>
        `;
      }).join("");
      el.fortList.querySelectorAll("[data-preview-fort]").forEach((button) => {
        button.addEventListener("click", () => previewFortBody(Number(button.dataset.previewFort)));
      });
      el.fortList.querySelectorAll("[data-remove-fort]").forEach((button) => {
        button.addEventListener("click", () => removeFortBody(Number(button.dataset.removeFort)));
      });
    }

    const bodyIds = files.length
      ? files.map((item) => Number(item.body)).filter((value) => Number.isFinite(value) && value > 0)
      : Array.from({ length: Number(fort.body_count || 0) }, (_, i) => i + 1);
    const current = Number(el.fortBody.value) || bodyIds[0] || 1;
    el.fortBody.innerHTML = bodyIds.length
      ? bodyIds.map((id) => `<option value="${id}">Body ${id}</option>`).join("")
      : `<option value="1">Body 1</option>`;
    el.fortBody.value = bodyIds.includes(current) ? String(current) : String(bodyIds[0] || 1);
    if (el.fortImportBody) {
      el.fortImportBody.placeholder = `auto: Body ${nextFortBodyId(fort)}`;
    }
    syncFortImportControls();
    updateFortResamplePlaceholder();
  }

  function selectPendingFortFile() {
    const file = el.fortFile.files && el.fortFile.files[0];
    if (!file) return;
    state.pendingFortFile = file;
    addLoadedFile("fort-upload", file.name, "pending fort import");
    renderLoadedFiles();
    setStatus(`Selected fort file: ${file.name}`);
  }

  function syncFortImportControls() {
    if (!el.fortAutoName || !el.fortImportBody) return;
    const auto = el.fortAutoName.checked;
    el.fortImportBody.disabled = auto;
    if (auto) el.fortImportBody.value = "";
  }

  async function importFort(mode) {
    const file = (el.fortFile.files && el.fortFile.files[0]) || state.pendingFortFile;
    if (!file) {
      setStatus("Choose or drop a fort.* file first.");
      return;
    }
    const fortStart = state.fort && state.fort.fort_start ? Number(state.fort.fort_start) : 41;
    const payload = {
      case_dir: el.caseDir.value.trim(),
      filename: file.name,
      mode,
      fort_start: fortStart,
    };

    if (mode === "replace") {
      const bodyId = Math.max(1, Math.trunc(Number(el.fortBody.value) || 1));
      const fortName = `fort.${fortStart + bodyId - 1}`;
      if (!window.confirm(`Replace ${fortName} with ${file.name}?`)) return;
      payload.body_id = bodyId;
      payload.auto_rename = false;
    } else {
      const auto = !el.fortAutoName || el.fortAutoName.checked;
      payload.auto_rename = auto;
      if (!auto) {
        const bodyId = Math.trunc(Number(el.fortImportBody.value) || 0);
        if (bodyId <= 0) {
          setStatus("Set a positive body number, or enable Auto next free name.");
          return;
        }
        payload.body_id = bodyId;
      }
    }

    try {
      await requireFortImportApi();
      payload.content_base64 = await fileToBase64(file);
      const result = await postJson("/api/fort/import", payload);
      state.pendingFortFile = null;
      if (el.fortFile) el.fortFile.value = "";
      await loadCase();
      const info = result.info || {};
      const mismatch = info.node_match === false
        ? `\nNode mismatch: ${result.name} has ${info.nodes} nodes, Body ${result.body} has ${info.surface_nodes}.`
        : "";
      const renamed = result.auto_renamed ? " using automatic name" : "";
      const verb = mode === "replace" ? (result.replaced ? "Replaced" : "Created") : "Added";
      setStatus(`${verb} ${file.name} as ${result.name} for Body ${result.body}${renamed}.${mismatch}`);
    } catch (err) {
      setStatus(`Fort import failed: ${cleanErrorMessage(err)}`);
    }
  }

  function nextFortBodyId(fort) {
    const files = (fort && fort.files) || [];
    const occupied = new Set(files.map((item) => Number(item.body)).filter((value) => Number.isFinite(value) && value > 0));
    const surfaceCount = Number(fort && fort.body_count) || (state.surface ? state.surface.bodies.length : 0);
    const maxBody = Math.max(surfaceCount, ...Array.from(occupied), 0);
    for (let bodyId = 1; bodyId <= maxBody; bodyId += 1) {
      if (!occupied.has(bodyId)) return bodyId;
    }
    return maxBody + 1;
  }

  function fortFileForBody(bodyId) {
    const files = state.fort && state.fort.files ? state.fort.files : [];
    return files.find((item) => Number(item.body) === Number(bodyId)) || null;
  }

  function updateFortResamplePlaceholder() {
    if (!el.fortSourceSteps || !el.fortBody) return;
    const item = fortFileForBody(Number(el.fortBody.value || 1));
    el.fortSourceSteps.placeholder = item && item.frames ? `auto: ${item.frames}` : "auto";
  }

  async function resampleSelectedFort() {
    const bodyId = Math.max(1, Math.trunc(Number(el.fortBody.value) || 1));
    const item = fortFileForBody(bodyId);
    const sourceSteps = Math.trunc(Number(el.fortSourceSteps.value) || 0);
    const targetSteps = Math.trunc(Number(el.fortTargetSteps.value) || 0);
    if (targetSteps <= 0) {
      setStatus("Set a positive target cycle step count.");
      return;
    }
    const sourceLabel = sourceSteps > 0 ? String(sourceSteps) : (item && item.frames ? String(item.frames) : "current frame count");
    const fortName = item && item.name ? item.name : `fort.${(state.fort && state.fort.fort_start ? state.fort.fort_start : 41) + bodyId - 1}`;
    if (!window.confirm(`Resample ${fortName} for Body ${bodyId} from ${sourceLabel} to ${targetSteps} steps per cycle?`)) return;

    try {
      await requireFortResampleApi();
      const result = await postJson("/api/fort/resample", {
        case_dir: el.caseDir.value.trim(),
        body_id: bodyId,
        fort_start: state.fort && state.fort.fort_start ? Number(state.fort.fort_start) : 41,
        source_steps_per_cycle: sourceSteps > 0 ? sourceSteps : null,
        target_steps_per_cycle: targetSteps,
        component_order: el.fortOrder.value || "xyz",
      });
      state.motion = null;
      await loadCase();
      setStatus(
        `Resampled ${result.name}: ${result.before.frames} -> ${result.after.frames} frames, `
        + `dt ${formatShort(result.before.dt)} -> ${formatShort(result.after.dt)}.`
      );
    } catch (err) {
      setStatus(`Fort resample failed: ${cleanErrorMessage(err)}`);
    }
  }

  async function previewFortMotion() {
    try {
      await requireFortPreviewApi();
      const result = await postJson("/api/fort/preview", {
        case_dir: el.caseDir.value.trim(),
        body_id: Number(el.fortBody.value || 1),
        frame: Number(el.fortFrame.value || -1),
        samples: Number(el.fortSamples.value || 24),
        component_order: el.fortOrder.value || "xyz",
        motion_mode: el.fortMode.value || "velocity",
      });
      state.motion = {
        bodyId: result.body_id,
        nodeCount: result.node_count,
        frame: result.frame,
        frames: result.frames.map((frame) => ({
          frame: frame.frame,
          time: frame.time,
          highlight: frame.highlight,
          points: Float64Array.from(frame.points),
        })),
        info: result.info,
      };
      recomputeBounds();
      fit();
      setStatus(`Fort preview body ${result.body_id}, frame ${result.frame}, ${result.frames.length} sampled snapshots.`);
    } catch (err) {
      state.motion = null;
      requestDraw();
      setStatus(`Fort preview failed: ${cleanErrorMessage(err)}`);
    }
  }

  function clearFortMotion() {
    state.motion = null;
    recomputeBounds();
    requestDraw();
    updateStats();
  }

  async function exportFortUndeformed() {
    try {
      await requireFortUndeformedApi();
      const fortStart = state.fort && state.fort.fort_start ? state.fort.fort_start : 41;
      const result = await postJson("/api/fort/export-undeformed", {
        case_dir: el.caseDir.value.trim(),
        output: (el.fortUndeformedOutput.value || "unstruc_surface_undeformed.dat").trim(),
        fort_start: fortStart,
        component_order: el.fortOrder.value || "xyz",
        motion_mode: el.fortMode.value || "velocity",
      });
      const stats = (result.stats || []).map((item) => (
        `Body ${item.body}: ${item.frames} frames, drift max=${formatShort(item.max_cycle_drift)}, offset max=${formatShort(item.max_surface_offset)}`
      ));
      const detail = stats.length ? `\n${stats.join("\n")}` : "";
      setStatus(`Exported undeformed surface:\n${result.path}${detail}`);
    } catch (err) {
      setStatus(`Export undeformed failed: ${cleanErrorMessage(err)}`);
    }
  }

  async function previewFortBody(bodyId) {
    if (!Number.isFinite(bodyId) || bodyId <= 0) {
      setStatus("Invalid fort body id.");
      return;
    }
    el.fortBody.value = String(bodyId);
    await previewFortMotion();
  }

  async function removeFortBody(bodyId) {
    if (!Number.isFinite(bodyId) || bodyId <= 0) {
      setStatus("Invalid fort body id.");
      return;
    }
    const fortStart = state.fort && state.fort.fort_start ? state.fort.fort_start : 41;
    const fortName = `fort.${fortStart + bodyId - 1}`;
    if (!window.confirm(`Remove ${fortName} and shift later fort files down?`)) return;
    try {
      const result = await postJson("/api/fort/remove", {
        case_dir: el.caseDir.value.trim(),
        body_ids: [bodyId],
        fort_start: fortStart,
      });
      if (state.motion && Number(state.motion.bodyId) >= bodyId) {
        state.motion = null;
      }
      await loadCase();
      const removed = result.removed && result.removed.length ? result.removed.map((item) => item.name).join(", ") : "none";
      const moved = result.moved && result.moved.length
        ? result.moved.map((item) => `${item.from_name} -> ${item.to_name}`).join(", ")
        : "none";
      setStatus(`Removed fort files: ${removed}\nShifted fort files: ${moved}`);
    } catch (err) {
      setStatus(`Remove fort failed: ${cleanErrorMessage(err)}`);
    }
  }

  function selectedBodyIds() {
    return Array.from(el.bodyList.querySelectorAll("[data-body-id]:checked")).map((node) => Number(node.dataset.bodyId));
  }

  function canEditBodySlots() {
    return Boolean(state.treeApiReady && state.surface && state.surfaceRevision && !state.bodyEditBusy
      && !state.caseLoading && !state.amrRequest && state.loadedCaseDir === el.caseDir.value.trim());
  }

  function updateBodyActions() {
    const ready = canEditBodySlots();
    el.bodyColorButtons.forEach(button => {
      button.disabled = !state.surface || !state.selectedBodies.size || state.caseLoading || state.bodyEditBusy;
    });
    const hint = document.getElementById("bodyOrderHint");
    let message = "Drag a body onto its new numbered row or between rows. On touchscreens use its grip. With a checkbox focused, Alt+↑ or Alt+↓ moves one place.";
    if (!state.surface || state.surface.bodies.length < 2) message = "Load a case with two or more bodies to reorder them.";
    else if (state.loadedCaseDir !== el.caseDir.value.trim()) message = "Load the case at this path to reorder its bodies.";
    else if (!state.surfaceRevision) message = state.pendingGeometryFile
      ? "Import the dropped surface into the case to enable body reordering."
      : "Reload the case to enable body reordering. If this persists, restart the console server.";
    hint.textContent = message;
    el.swapBodySlots.disabled = !ready || state.selectedBodies.size !== 2;
    el.swapBodySlots.title = "Select two bodies to exchange their solver numbers";
    el.duplicateBodies.disabled = !ready || !state.selectedBodies.size;
    el.removeBodies.disabled = !ready || !state.selectedBodies.size || !state.coordinatedRemoveReady;
    const removeHint = document.getElementById("removeBodiesHint");
    removeHint.hidden = !state.loadedCaseDir || state.coordinatedRemoveReady;
    removeHint.textContent = removeHint.hidden ? "" : "Restart the console server and reload this case to enable coordinated removal.";
    el.bodyList.querySelectorAll("[data-body-slot]").forEach(row => {
      row.dataset.reorderable = String(ready && state.surface.bodies.length > 1);
    });
  }

  function bindBodyOrdering() {
    const list = el.bodyList;
    let revision = null;
    const clearTarget = () => list.querySelector("[data-insert]")?.removeAttribute("data-insert");
    function insertion(source, hit, event) {
      if (!hit || !list.contains(source) || revision !== state.surfaceRevision || !canEditBodySlots()) return null;
      const sourceSlot = Number(source.dataset.bodySlot);
      const row = hit.closest("[data-body-slot]");
      if (row) {
        const destination = Number(row.dataset.bodySlot);
        return { row, destination, after: destination > sourceSlot };
      }
      // A gap points to the slot immediately before the next row.
      const rows = Array.from(list.querySelectorAll("[data-body-slot]"));
      const next = rows.find(item => event.clientY < item.getBoundingClientRect().top);
      const gap = next ? Number(next.dataset.bodySlot) : rows.length + 1;
      return { row: next || rows[rows.length - 1], after: !next, destination: gap - Number(sourceSlot < gap) };
    }
    window.PicarPointerDrag.bind(list, {
      source(element) {
        const row = element.closest('[data-body-slot][data-reorderable="true"]');
        if (!row || element.closest("input") || !canEditBodySlots()) return null;
        revision = state.surfaceRevision;
        return row;
      },
      over(source, hit, event) {
        const target = insertion(source, hit, event);
        clearTarget();
        if (target && target.destination !== Number(source.dataset.bodySlot)) {
          target.row.dataset.insert = target.after ? "after" : "before";
        }
      },
      drop(source, hit, event) {
        const target = insertion(source, hit, event);
        const slot = Number(source.dataset.bodySlot);
        if (target && target.destination !== slot) editBodySlots("move", [slot], target.destination);
      },
      clear: clearTarget,
    });
    list.addEventListener("keydown", event => {
      if (!event.altKey || !["ArrowUp", "ArrowDown"].includes(event.key) || !canEditBodySlots()) return;
      const slot = Number(event.target.dataset.bodyId);
      if (!slot) return;
      event.preventDefault();
      const destination = slot + (event.key === "ArrowUp" ? -1 : 1);
      if (destination >= 1 && destination <= state.surface.bodies.length) {
        editBodySlots("move", [slot], destination);
      }
    });
  }

  function showSavedAmrBlocks(amr) {
    state.savedAmr = amr || null;
    const options = (amr?.layers || []).flatMap(layer => layer.blocks.map(block =>
      `<label><input type="checkbox" value="${Number(block.id)}"> Layer ${Number(layer.layer)} · Block ${Number(block.id)} · Parent ${Number(block.parent)}</label>`));
    for (const list of [el.copyAmr, el.removeAmr]) {
      list.querySelector("div").innerHTML = options.join("");
      list.hidden = !options.length;
    }
  }

  function checkedAmrIds(list) {
    return Array.from(list.querySelectorAll("input:checked"), input => Number(input.value));
  }

  async function editBodySlots(operation, ids = selectedBodyIds(), destination = null) {
    if (!canEditBodySlots()) return;
    const duplicate = operation === "duplicate";
    const previousSelection = selectedBodyIds();
    const includeFort = document.getElementById(duplicate ? "copyForts" : "swapSlotForts").checked;
    const payload = { case_dir: state.loadedCaseDir, revision: state.surfaceRevision,
      body_ids: ids, include_fort: includeFort, fort_start: Number(el.syncFortStart.value) };
    if (operation === "move") payload.destination = destination;
    if (duplicate) {
      payload.offset = ["copyX", "copyY", "copyZ"].map(id => document.getElementById(id).valueAsNumber);
      if (!payload.offset.every(Number.isFinite)) {
        setStatus("Enter a finite X, Y and Z copy offset.");
        return;
      }
      payload.include_probes = document.getElementById("copyProbes").checked;
      payload.amr_block_ids = checkedAmrIds(el.copyAmr);
      payload.amr_revision = state.savedAmr?.revision ?? null;
      if (payload.amr_block_ids.length && state.amrDirty) {
        setStatus("Save or reload your AMR edits before duplicating saved AMR blocks.");
        return;
      }
    }
    state.bodyEditBusy = true;
    updateBodyActions();
    updateAmrActions();
    setStatus(duplicate ? "Copying selected bodies…" : "Reordering body numbers…");
    try {
      const route = `/api/geometry/${operation}`;
      let result = await postJson(route, payload);
      if (result.confirm_type_change) {
        if (!window.confirm(result.confirm_type_change)) {
          setStatus("Cancelled body reorder.");
          return;
        }
        result = await postJson(route, { ...payload, allow_type_change: true });
      }
      const mapped = Object.entries(duplicate ? result.copies : result.original_ids)
        .filter(([a, b]) => Number(a) !== b).map(([a, b]) => `${a} → ${b}`).join(", ");
      const amr = Object.entries(result.amr_copies).map(([a, b]) => `${a} → ${b}`).join(", ");
      const verb = { swap: "Swapped", move: "Moved", duplicate: "Copied" }[operation];
      const summary = [`${verb} bodies ${mapped}.`, amr && `AMR blocks ${amr}.`, ...result.warnings].filter(Boolean);
      if (el.caseDir.value.trim() !== payload.case_dir) {
        setStatus(`${summary.join("\n")}\nSaved to ${payload.case_dir}.`);
        return;
      }
      if (await loadCase({geometryEdit: result}) && state.loadedCaseDir === payload.case_dir) {
        if (result.surface_revision && result.surface_revision !== state.surfaceRevision) {
          summary.push("The surface changed again. Select bodies from the refreshed list.");
        } else {
          state.selectedBodies = new Set(result.selected_ids);
          if (operation === "move") {
            previousSelection.forEach(id => state.selectedBodies.add(result.original_ids[id]));
          }
        }
        renderBodyList();
        if (duplicate && !state.amrDirty && result.surface_revision === state.surfaceRevision &&
            result.amr_revision && result.amr_revision === state.savedAmr?.revision) {
          const copiedBlocks = new Set(Object.values(result.amr_copies));
          el.removeAmr.querySelectorAll("input").forEach(input => { input.checked = copiedBlocks.has(Number(input.value)); });
        }
        if (operation === "move") el.bodyList.querySelector(`[data-body-id="${destination}"]`)?.focus();
        requestDraw();
      } else {
        summary.push("Files saved. Reload the case to refresh the view.");
      }
      setStatus(summary.join("\n"));
    } catch (err) {
      setStatus(cleanErrorMessage(err));
    } finally {
      state.bodyEditBusy = false;
      updateBodyActions();
      updateAmrActions();
    }
  }

  function bodyBounds(body) {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < body.nodeCount; i += 1) {
      for (let axis = 0; axis < 3; axis += 1) {
        const value = body.points[i * 3 + axis];
        min[axis] = Math.min(min[axis], value);
        max[axis] = Math.max(max[axis], value);
      }
    }
    return { min, max };
  }

  async function applyBodyTransform() {
    const ids = selectedBodyIds();
    if (!ids.length) {
      setStatus("Select at least one body first.");
      return;
    }
    const payload = {
      case_dir: el.caseDir.value.trim(),
      body_ids: ids,
      translate: [numValue(el.moveX), numValue(el.moveY), numValue(el.moveZ)],
      rotation: [numValue(el.rotX), numValue(el.rotY), numValue(el.rotZ)],
      scale: numValue(el.bodyScale, 1),
    };
    try {
      await requireGeometryTransformApi();
      const result = await postJson("/api/geometry/transform", payload);
      await loadCase({geometryEdit: result});
      const errors = result.fort_errors || [];
      const fortStatus = errors.length ? ` Fort errors: ${errors.join("; ")}. Model transform completed.` : "";
      setStatus(`Transformed body ${ids.join(", ")}.${fortStatus}`);
    } catch (err) {
      setStatus(`Body transform failed: ${err.message || err}`);
    }
  }

  async function swapSelectedBodyYzFort() {
    const ids = selectedBodyIds();
    if (!ids.length) {
      setStatus("Select at least one body first.");
      return;
    }
    const fortStart = state.fort && state.fort.fort_start ? Number(state.fort.fort_start) : 41;
    const fortNames = ids.map((bodyId) => `fort.${fortStart + bodyId - 1}`).join(", ");
    if (!window.confirm(`Swap Y/Z for Body ${ids.join(", ")} and rewrite ${fortNames}?`)) return;
    try {
      await requireGeometryYzSwapApi();
      const result = await postJson("/api/geometry/swap-yz-fort", {
        case_dir: el.caseDir.value.trim(),
        body_ids: ids,
        fort_start: fortStart,
        component_order: el.fortOrder.value || "xyz",
        require_fort: true,
      });
      await loadCase({geometryEdit: result});
      const mismatches = (result.forts || []).filter((item) => item.node_match === false);
      const mismatchText = mismatches.length
        ? `\nNode mismatch warning: ${mismatches.map((item) => `${item.name} ${item.nodes}/${item.surface_nodes}`).join(", ")}`
        : "";
      setStatus(`Swapped Y/Z for body ${ids.join(", ")} and ${fortNames}.${mismatchText}`);
    } catch (err) {
      setStatus(`Swap Y/Z failed: ${cleanErrorMessage(err)}`);
    }
  }

  async function removeSelectedBodies() {
    if (el.removeBodies.disabled || !canEditBodySlots()) return;
    const ids = selectedBodyIds();
    const branches = checkedAmrIds(el.removeAmr);
    if (!ids.length || (branches.length && state.amrDirty)) return;
    const fortStart = Number(el.syncFortStart.value);
    if (!Number.isInteger(fortStart) || fortStart < 1) {
      setStatus("Choose a positive Fort start in Setup Sync.");
      return;
    }
    // Walk one layer at a time. A root's parent number refers to the base grid.
    const affected = new Set(branches);
    for (const layer of state.savedAmr?.layers || []) {
      if (layer.layer > 1) {
        layer.blocks.forEach(block => { if (affected.has(block.parent)) affected.add(block.id); });
      }
    }
    const confirmLines = [
      `Remove bodies ${ids.join(", ")} from ${state.loadedCaseDir}?`,
      `Remove their canonical records, marker probes and matching fort files (${ids.map(id => "fort." + (fortStart + id - 1)).join(", ")}).`,
      affected.size ? `Remove AMR blocks ${[...affected].sort((a, b) => a - b).join(", ")} (including descendants).`
        : "Keep all saved AMR blocks.",
      "The remaining entries will be renumbered. This writes the case files.",
    ];
    if (!window.confirm(confirmLines.join("\n"))) return;
    const caseDir = state.loadedCaseDir;
    state.bodyEditBusy = true;
    updateBodyActions();
    updateAmrActions();
    setStatus("Removing selected bodies…");
    try {
      const result = await postJson("/api/geometry/remove", {
        case_dir: caseDir, body_ids: ids, revision: state.surfaceRevision, fort_start: fortStart,
        amr_block_ids: branches, amr_revision: state.savedAmr?.revision ?? null,
      });
      const summary = [`Removed bodies ${result.removed_ids.join(", ")}.`];
      if (result.removed_amr_ids.length) summary.push(`Removed AMR blocks ${result.removed_amr_ids.join(", ")}.`);
      summary.push(...result.warnings);
      if (el.caseDir.value.trim() === caseDir && await loadCase({geometryEdit: result}) && state.loadedCaseDir === caseDir) {
        state.selectedBodies = new Set(result.selected_ids);
        renderBodyList();
        requestDraw();
      } else {
        summary.push(`Saved to ${caseDir}. Reload the case to refresh the view.`);
      }
      setStatus(summary.join("\n"));
    } catch (err) {
      setStatus(`Remove bodies failed: ${cleanErrorMessage(err)}`);
    } finally {
      state.bodyEditBusy = false;
      updateBodyActions();
      updateAmrActions();
    }
  }

  async function requireGeometryTransformApi() {
    const health = await fetchJson("/api/health");
    if (!health.geometry_transform) {
      throw new Error("Backend is still running an old API. Stop the console server and restart `python -B picar_console.py` before editing bodies.");
    }
  }

  async function requireGeometryYzSwapApi() {
    const health = await fetchJson("/api/health");
    if (!health.geometry_yz_swap) {
      throw new Error("Backend is still running an old API. Stop the console server and restart `python -B picar_console.py` before swapping Y/Z.");
    }
  }

  async function requireGeometryMetricsApi() {
    const health = await fetchJson("/api/health");
    if (!health.geometry_metrics) {
      throw new Error("Backend is still running an old API. Restart `python -B picar_console.py` before calculating geometry metrics.");
    }
  }

  async function requireSurfaceAppendApi() {
    const health = await fetchJson("/api/health");
    if (!health.surface_append) {
      throw new Error("Backend is still running an old API. Stop the console server and restart `python -B picar_console.py` before appending surface DAT files.");
    }
  }

  async function requireFortPreviewApi() {
    const health = await fetchJson("/api/health");
    if (!health.fort_preview) {
      throw new Error("Backend is still running an old API. Stop the console server and restart `python -B picar_console.py` before previewing fort motion.");
    }
  }

  async function requireFortImportApi() {
    const health = await fetchJson("/api/health");
    if (!health.fort_import) {
      throw new Error("Backend is still running an old API. Stop the console server and restart `python -B picar_console.py` before importing fort files.");
    }
  }

  async function requireFortResampleApi() {
    const health = await fetchJson("/api/health");
    if (!health.fort_resample) {
      throw new Error("Backend is still running an old API. Stop the console server and restart `python -B picar_console.py` before resampling fort files.");
    }
  }

  async function requireFortUndeformedApi() {
    const health = await fetchJson("/api/health");
    if (!health.fort_undeformed) {
      throw new Error("Backend is still running an old API. Stop the console server and restart `python -B picar_console.py` before exporting undeformed geometry.");
    }
  }

  async function requireSetupSyncApi() {
    const health = await fetchJson("/api/health");
    if (!health.setup_sync) {
      throw new Error("Backend is still running an old API. Stop the console server and restart `python -B picar_console.py` before syncing setup.");
    }
  }

  function backendSupportsFort(report) {
    return !!(report && report.fort);
  }

  function isMeshInputName(name) {
    return name === "input.dat" || name.includes("mesh_input") || name.includes("input_mesh");
  }

  function isFortFileName(name) {
    return /^fort\.\d+$/.test(name) || name.endsWith(".fort");
  }

  function parseMeshInputText(text) {
    const values = [];
    text.split(/\r?\n/).forEach((rawLine) => {
      const line = rawLine.split("!", 1)[0].trim();
      if (!line) return;
      const token = line.split(/\s+/)[0];
      values.push(parseScalar(token));
    });
    const fields = values.length >= MESH_INPUT_FIELDS.length ? MESH_INPUT_FIELDS : TWOLAYER_2D_INPUT_FIELDS;
    if (values.length < fields.length) {
      throw new Error(`Mesh input has ${values.length} values; expected at least ${fields.length}.`);
    }
    const params = defaultMeshParams();
    fields.forEach(([key, kind], index) => {
      const value = values[index];
      if (kind === "int") params[key] = Math.trunc(Number(value));
      else if (kind === "bool") params[key] = Boolean(value);
      else params[key] = Number(value);
    });
    if (fields === TWOLAYER_2D_INPUT_FIELDS) {
      params.Lz = 0;
      params.z_center_dense = 0;
      params.Lz_dense = 0;
      params.Nz_dense = 0;
      params.len_front = 0;
      params.len_back = 0;
      params.n_front_stretch = 0;
      params.n_front_uniform = 0;
      params.n_back_uniform = 0;
      params.n_back_stretch = 0;
      params.r_front = 1;
      params.r_back = 1;
    }
    return params;
  }

  function parseScalar(token) {
    const lowered = String(token).trim().toLowerCase();
    if (["true", "t", ".true."].includes(lowered)) return true;
    if (["false", "f", ".false."].includes(lowered)) return false;
    const value = Number(lowered.replace(/[dD]/, "e"));
    if (!Number.isFinite(value)) throw new Error(`Invalid mesh input value: ${token}`);
    return value;
  }

  function paramsFromCurrentGrid() {
    const x = axisParamsFromValues(state.mesh.x);
    const y = axisParamsFromValues(state.mesh.y);
    const z = state.mesh.z && state.mesh.z.length > 1 ? axisParamsFromValues(state.mesh.z) : null;
    const p = defaultMeshParams();
    return {
      ...p,
      Lx: x.length,
      Ly: y.length,
      Lz: z ? z.length : 0,
      x_center_dense: x.center,
      y_center_dense: y.center,
      z_center_dense: z ? z.center : 0,
      Lx_dense: x.denseLength,
      Ly_dense: y.denseLength,
      Lz_dense: z ? z.denseLength : 0,
      Nx_dense: x.denseCount,
      Ny_dense: y.denseCount,
      Nz_dense: z ? z.denseCount : 0,
      n_left_stretch: x.leftStretch,
      n_left_uniform: x.leftUniform,
      n_right_uniform: x.rightUniform,
      n_right_stretch: x.rightStretch,
      n_bottom_stretch: y.leftStretch,
      n_bottom_uniform: y.leftUniform,
      n_top_uniform: y.rightUniform,
      n_top_stretch: y.rightStretch,
      n_front_stretch: z ? z.leftStretch : 0,
      n_front_uniform: z ? z.leftUniform : 0,
      n_back_uniform: z ? z.rightUniform : 0,
      n_back_stretch: z ? z.rightStretch : 0,
      len_left: x.leftLength,
      len_right: x.rightLength,
      len_bottom: y.leftLength,
      len_top: y.rightLength,
      len_front: z ? z.leftLength : 0,
      len_back: z ? z.rightLength : 0,
    };
  }

  function axisParamsFromValues(values) {
    const start = values[0];
    const end = values[values.length - 1];
    const length = end - start;
    const range = inferDenseRange(values) || [start, end];
    const spacing = [];
    for (let i = 0; i < values.length - 1; i += 1) spacing.push(values[i + 1] - values[i]);
    let denseCount = 0;
    let leftStretch = 0;
    let rightStretch = 0;
    for (let i = 0; i < spacing.length; i += 1) {
      const a = values[i];
      const b = values[i + 1];
      if (a >= range[0] - 1e-10 && b <= range[1] + 1e-10) denseCount += 1;
      else if (b <= range[0] + 1e-10) leftStretch += 1;
      else if (a >= range[1] - 1e-10) rightStretch += 1;
    }
    let leftUniform = 0;
    let rightUniform = 0;
    if (leftStretch >= 2) {
      const delta = spacing[leftStretch - 1];
      const tolerance = Math.max(2e-8, delta * DENSE_SPACING_TOLERANCE);
      let i = leftStretch - 1;
      while (i >= 0 && Math.abs(spacing[i] - delta) <= tolerance) i -= 1;
      if (leftStretch - i - 1 >= 2) leftUniform = leftStretch - i - 1;
    }
    const denseEnd = leftStretch + denseCount;
    if (rightStretch >= 2) {
      const delta = spacing[denseEnd];
      const tolerance = Math.max(2e-8, delta * DENSE_SPACING_TOLERANCE);
      let i = denseEnd;
      while (i < spacing.length && Math.abs(spacing[i] - delta) <= tolerance) i += 1;
      if (i - denseEnd >= 2) rightUniform = i - denseEnd;
    }
    return {
      leftUniform,
      rightUniform,
      leftLength: values[leftStretch] - values[leftStretch - leftUniform],
      rightLength: values[denseEnd + rightUniform] - values[denseEnd],
      length,
      center: 0.5 * (range[0] + range[1]) - start,
      denseLength: Math.max(0, range[1] - range[0]),
      denseCount,
      leftStretch: leftStretch - leftUniform,
      rightStretch: rightStretch - rightUniform,
    };
  }

  async function loadMeshInputControls(options = {}) {
    const preview = options.preview === true;
    try {
      const query = `?case_dir=${encodeURIComponent(el.caseDir.value.trim())}`;
      const payload = await fetchJson(`/api/mesh-input${query}`);
      fillMeshControls(payload.params);
      if (payload.ok) state.mesh.gridBoundaries = window.PicarGrid.regionBoundaries(payload.params);
      state.meshControlsReady = true;
      if (preview) previewMeshFromControls();
    } catch (err) {
      state.meshControlsReady = true;
      fillMeshControls(defaultMeshParams());
      if (preview) previewMeshFromControls();
      setStatus(`Mesh input controls not loaded: ${err}`);
    }
  }

  function selectPanel(panelId) {
    if (panelId !== "amrPanel") amrOptimizer.close();
    document.querySelectorAll("[data-panel]").forEach((button) => {
      button.classList.toggle("active", button.dataset.panel === panelId);
    });
    document.querySelectorAll(".control-panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === panelId);
    });
    if (panelId === "meshPanel" && !meshControlsHaveValues()) {
      loadMeshInputControls();
    }
    if (panelId !== "probePanel") stopProbeEditing();
    requestDraw();
  }

  function buildMeshControls() {
    const defs = [
      ["x", "x", "left", "right", "x"],
      ["y", "y", "bottom", "top", "y"],
      ["z", "z", "front", "back", "z"],
    ];
    el.meshAxes.innerHTML = defs.map(([axis, title, lowName, highName]) => `
      <section class="axis-group" data-axis="${axis}">
        <h3>${title}</h3>
        <div class="grid four">
          <label>Start<input id="${axis}Start" type="number" step="0.01"></label>
          <label>Dense start<input id="${axis}DenseStart" type="number" step="0.01"></label>
          <label>Dense end<input id="${axis}DenseEnd" type="number" step="0.01"></label>
          <label>End<input id="${axis}End" type="number" step="0.01"></label>
        </div>
        <div class="grid four">
          <label>${lowName} stretch<input id="${axis}LeftStretch" type="number" min="0" step="1"></label>
          <label>${lowName} layer<input id="${axis}LeftUniform" type="number" min="0" step="1"></label>
          <label>Dense count<input id="${axis}DenseCount" type="number" min="0" step="1"></label>
          <label>${highName} layer<input id="${axis}RightUniform" type="number" min="0" step="1"></label>
        </div>
        <div class="grid four">
          <label>${highName} stretch<input id="${axis}RightStretch" type="number" min="0" step="1"></label>
          <label>${lowName} length<input id="${axis}LeftLayerLength" type="number" min="0" step="0.01"></label>
          <label>${highName} length<input id="${axis}RightLayerLength" type="number" min="0" step="0.01"></label>
        </div>
        <details>
          <summary>Stretching ratios</summary>
          <div class="grid two">
            <label>${lowName} ratio<input id="${axis}LeftRatio" type="number" min="0.0001" step="0.01"></label>
            <label>${highName} ratio<input id="${axis}RightRatio" type="number" min="0.0001" step="0.01"></label>
          </div>
        </details>

      </section>
    `).join("");
    el.meshAxes.querySelectorAll("input").forEach(input => input.addEventListener("input", () => {
      previewMeshFromControls();
      window.PicarMeshDesigner.reset(input.closest(".axis-group").dataset.axis);
    }));
    window.PicarMeshDesigner.init({
      getAxis: readAxisControls, getParams: readMeshParams, get: fetchJson, post: postJson,
      caseDir: () => el.caseDir.value.trim(),
      apply: (axis, values) => {
        for (const [suffix, value] of Object.entries(values)) document.getElementById(axis + suffix).value = String(value);
        previewMeshFromControls();
      },
      status: setStatus,
    });
  }

  function fillMeshControls(params) {
    state.meshPreviewSuspended = true;
    const p = { ...(params || {}) };
    const scale = Number(p.scale_ref ?? 1);
    for (const key of ["Lx", "Ly", "Lz", "x_center_dense", "y_center_dense", "z_center_dense", "Lx_dense", "Ly_dense", "Lz_dense", "len_left", "len_right", "len_bottom", "len_top", "len_front", "len_back"]) {
      if (p[key] !== undefined) p[key] *= scale;
    }
    const start = previewStarts();
    const xStart = start.x;
    const yStart = start.y;
    const zStart = start.z;
    el.scaleRef.value = p.scale_ref ?? 1;
    el.relax.value = p.relax ?? 0.001;
    el.meshGeneratePlot.checked = p.flag_plot ?? true;
    el.meshPreplot.checked = p.flag_preplot ?? true;
    fillAxis("x", {
      start: xStart,
      denseStart: xStart + (p.x_center_dense ?? 12) - 0.5 * (p.Lx_dense ?? 8),
      denseEnd: xStart + (p.x_center_dense ?? 12) + 0.5 * (p.Lx_dense ?? 8),
      end: xStart + (p.Lx ?? 24),
      leftStretch: p.n_left_stretch ?? 16,
      leftUniform: p.n_left_uniform ?? 8,
      denseCount: p.Nx_dense ?? 64,
      rightUniform: p.n_right_uniform ?? 8,
      rightStretch: p.n_right_stretch ?? 16,
      leftLayerLength: p.len_left ?? 1,
      rightLayerLength: p.len_right ?? 1,
      leftRatio: p.r_left ?? 0.9,
      rightRatio: p.r_right ?? 0.6,
    });
    fillAxis("y", {
      start: yStart,
      denseStart: yStart + (p.y_center_dense ?? 10) - 0.5 * (p.Ly_dense ?? 6),
      denseEnd: yStart + (p.y_center_dense ?? 10) + 0.5 * (p.Ly_dense ?? 6),
      end: yStart + (p.Ly ?? 20),
      leftStretch: p.n_bottom_stretch ?? 16,
      leftUniform: p.n_bottom_uniform ?? 8,
      denseCount: p.Ny_dense ?? 48,
      rightUniform: p.n_top_uniform ?? 8,
      rightStretch: p.n_top_stretch ?? 16,
      leftLayerLength: p.len_bottom ?? 1,
      rightLayerLength: p.len_top ?? 1,
      leftRatio: p.r_bottom ?? 0.9,
      rightRatio: p.r_top ?? 0.9,
    });
    fillAxis("z", {
      start: zStart,
      denseStart: zStart + (p.z_center_dense ?? 0) - 0.5 * (p.Lz_dense ?? 0),
      denseEnd: zStart + (p.z_center_dense ?? 0) + 0.5 * (p.Lz_dense ?? 0),
      end: zStart + (p.Lz ?? 0),
      leftStretch: p.n_front_stretch ?? 0,
      leftUniform: p.n_front_uniform ?? 0,
      denseCount: p.Nz_dense ?? 0,
      rightUniform: p.n_back_uniform ?? 0,
      rightStretch: p.n_back_stretch ?? 0,
      leftLayerLength: p.len_front ?? 0,
      rightLayerLength: p.len_back ?? 0,
      leftRatio: p.r_front ?? 0.65,
      rightRatio: p.r_back ?? 0.65,
    });
    state.meshPreviewSuspended = false;
    if (typeof window !== "undefined" && window.PicarMeshDesigner) window.PicarMeshDesigner.reset();
  }

  function fillAxis(axis, values) {
    const map = {
      Start: values.start,
      DenseStart: values.denseStart,
      DenseEnd: values.denseEnd,
      End: values.end,
      LeftStretch: values.leftStretch,
      LeftUniform: values.leftUniform,
      DenseCount: values.denseCount,
      RightUniform: values.rightUniform,
      RightStretch: values.rightStretch,
      LeftLayerLength: values.leftLayerLength,
      RightLayerLength: values.rightLayerLength,
      LeftRatio: values.leftRatio,
      RightRatio: values.rightRatio,
    };
    Object.entries(map).forEach(([suffix, value]) => {
      const input = document.getElementById(axis + suffix);
      if (input) input.value = formatControlNumber(value);
    });
  }

  function readMeshParams() {
    const x = readAxisControls("x");
    const y = readAxisControls("y");
    const z = readAxisControls("z");
    validateAxisControls("x", x);
    validateAxisControls("y", y);
    if (z.end > z.start || z.denseCount > 0) validateAxisControls("z", z, true);
    const params = {
      scale_ref: numValue(el.scaleRef, 1),
      Lx: x.end - x.start,
      Ly: y.end - y.start,
      Lz: Math.max(0, z.end - z.start),
      x_center_dense: 0.5 * (x.denseStart + x.denseEnd) - x.start,
      y_center_dense: 0.5 * (y.denseStart + y.denseEnd) - y.start,
      z_center_dense: Math.max(0, 0.5 * (z.denseStart + z.denseEnd) - z.start),
      Lx_dense: x.denseEnd - x.denseStart,
      Ly_dense: y.denseEnd - y.denseStart,
      Lz_dense: Math.max(0, z.denseEnd - z.denseStart),
      Nx_dense: x.denseCount,
      Ny_dense: y.denseCount,
      Nz_dense: z.denseCount,
      len_left: x.leftLayerLength,
      len_right: x.rightLayerLength,
      len_bottom: y.leftLayerLength,
      len_top: y.rightLayerLength,
      len_front: z.leftLayerLength,
      len_back: z.rightLayerLength,
      n_left_stretch: x.leftStretch,
      n_left_uniform: x.leftUniform,
      n_right_uniform: x.rightUniform,
      n_right_stretch: x.rightStretch,
      n_bottom_stretch: y.leftStretch,
      n_bottom_uniform: y.leftUniform,
      n_top_uniform: y.rightUniform,
      n_top_stretch: y.rightStretch,
      n_front_stretch: z.leftStretch,
      n_front_uniform: z.leftUniform,
      n_back_uniform: z.rightUniform,
      n_back_stretch: z.rightStretch,
      r_left: x.leftRatio,
      r_right: x.rightRatio,
      r_bottom: y.leftRatio,
      r_top: y.rightRatio,
      r_front: z.leftRatio,
      r_back: z.rightRatio,
      relax: numValue(el.relax, 0.001),
      flag_plot: el.meshGeneratePlot.checked,
      flag_preplot: el.meshPreplot.checked,
    };
    if (!(params.scale_ref > 0)) throw new Error("Primary length scale must be positive");
    for (const key of ["Lx", "Ly", "Lz", "x_center_dense", "y_center_dense", "z_center_dense", "Lx_dense", "Ly_dense", "Lz_dense", "len_left", "len_right", "len_bottom", "len_top", "len_front", "len_back"]) params[key] /= params.scale_ref;
    return params;
  }

  function readAxisControls(axis) {
    return {
      start: numId(axis + "Start"),
      denseStart: numId(axis + "DenseStart"),
      denseEnd: numId(axis + "DenseEnd"),
      end: numId(axis + "End"),
      leftStretch: intId(axis + "LeftStretch"),
      leftUniform: intId(axis + "LeftUniform"),
      denseCount: intId(axis + "DenseCount"),
      rightUniform: intId(axis + "RightUniform"),
      rightStretch: intId(axis + "RightStretch"),
      leftLayerLength: numId(axis + "LeftLayerLength"),
      rightLayerLength: numId(axis + "RightLayerLength"),
      leftRatio: Math.max(1e-8, numId(axis + "LeftRatio")),
      rightRatio: Math.max(1e-8, numId(axis + "RightRatio")),
    };
  }

  function previewMeshFromControls() {
    if (state.meshPreviewSuspended || !state.meshControlsReady || !meshControlsHaveValues()) return;
    try {
      const params = readMeshParams();
      state.mesh.x = makeAxisNodesFromControls("x");
      state.mesh.y = makeAxisNodesFromControls("y");
      state.mesh.z = params.Lz > 0 ? makeAxisNodesFromControls("z") : null;
      const x = readAxisControls("x");
      const y = readAxisControls("y");
      const z = readAxisControls("z");
      state.mesh.gridBoundaries = window.PicarGrid.regionBoundaries(params);
      state.mesh.denseBox = {
        x0: x.denseStart,
        x1: x.denseEnd,
        y0: y.denseStart,
        y1: y.denseEnd,
        z0: z.denseStart,
        z1: z.denseEnd,
      };
      recomputeBounds();
      updateStats();
      requestDraw();
    } catch (err) {
      setStatus(`Mesh preview error: ${err.message || err}`);
    }
  }

  function validateAxisControls(axis, cfg, allowFlat = false) {
    if (!Number.isFinite(cfg.start) || !Number.isFinite(cfg.end)) throw new Error(`${axis.toUpperCase()} range is incomplete`);
    if (allowFlat && cfg.end === cfg.start && cfg.denseCount === 0) return;
    if (!(cfg.end > cfg.start)) throw new Error(`${axis.toUpperCase()} end must be greater than start`);
    if (!(cfg.denseStart >= cfg.start && cfg.denseEnd <= cfg.end && cfg.denseEnd >= cfg.denseStart)) {
      throw new Error(`${axis.toUpperCase()} dense range must stay inside the axis range`);
    }
  }

  function meshControlsHaveValues() {
    return ["xStart", "xDenseStart", "xDenseEnd", "xEnd", "yStart", "yDenseStart", "yDenseEnd", "yEnd"]
      .every((id) => {
        const input = document.getElementById(id);
        return input && String(input.value).trim() !== "";
      });
  }

  function defaultMeshParams() {
    return {
      scale_ref: 1,
      relax: 0.001,
      Lx: 24,
      Ly: 20,
      Lz: 0,
      x_center_dense: 12,
      y_center_dense: 10,
      z_center_dense: 0,
      Lx_dense: 8,
      Ly_dense: 6,
      Lz_dense: 0,
      Nx_dense: 64,
      Ny_dense: 48,
      Nz_dense: 0,
      n_left_stretch: 16,
      n_left_uniform: 8,
      n_right_uniform: 8,
      n_right_stretch: 16,
      n_bottom_stretch: 16,
      n_bottom_uniform: 8,
      n_top_uniform: 8,
      n_top_stretch: 16,
      n_front_stretch: 0,
      n_front_uniform: 0,
      n_back_uniform: 0,
      n_back_stretch: 0,
      len_left: 1,
      len_right: 1,
      len_bottom: 1,
      len_top: 1,
      len_front: 0,
      len_back: 0,
      r_left: 0.9,
      r_right: 0.6,
      r_bottom: 0.9,
      r_top: 0.9,
      r_front: 0.65,
      r_back: 0.65,
    };
  }

  function makeAxisNodesFromControls(axis) {
    const cfg = readAxisControls(axis);
    if (cfg.end <= cfg.start) return Float64Array.from([cfg.start, cfg.end]);
    const [leftUniformLength, leftStretchLength] = splitLayerLengths(cfg.denseStart - cfg.start, cfg.leftLayerLength, cfg.leftUniform, cfg.leftStretch);
    const [rightUniformLength, rightStretchLength] = splitLayerLengths(cfg.end - cfg.denseEnd, cfg.rightLayerLength, cfg.rightUniform, cfg.rightStretch);
    const denseSizes = uniformSizes(Math.max(0, cfg.denseEnd - cfg.denseStart), cfg.denseCount);
    const leftUniformSizes = uniformSizes(leftUniformLength, cfg.leftUniform);
    const rightUniformSizes = uniformSizes(rightUniformLength, cfg.rightUniform);
    const denseSpacing = denseSizes.length ? denseSizes[0] : 0;
    const leftAdjacent = leftUniformSizes.length ? leftUniformSizes[0] : denseSpacing;
    const rightAdjacent = rightUniformSizes.length ? rightUniformSizes[0] : denseSpacing;
    const sizes = [
      ...smoothStretchSizes(leftStretchLength, cfg.leftStretch, leftAdjacent, "left"),
      ...leftUniformSizes,
      ...denseSizes,
      ...rightUniformSizes,
      ...smoothStretchSizes(rightStretchLength, cfg.rightStretch, rightAdjacent, "right"),
    ];
    const nodes = [cfg.start];
    sizes.forEach((size) => nodes.push(nodes[nodes.length - 1] + size));
    if (nodes.length === 1) nodes.push(cfg.end);
    nodes[nodes.length - 1] = cfg.end;
    return Float64Array.from(nodes);
  }

  function splitLayerLengths(total, hint, uniformCount, stretchCount) {
    if (total <= 0) return [0, 0];
    if (uniformCount <= 0) return [0, total];
    if (stretchCount <= 0) return [total, 0];
    if (hint >= total) throw new Error("Uniform layer leaves no room for stretched intervals");
    const uniform = hint > 0 ? hint : total * uniformCount / (uniformCount + stretchCount);
    return [uniform, total - uniform];
  }

  function uniformSizes(length, count) {
    if (count <= 0 || length <= 0) return [];
    return Array(count).fill(length / count);
  }

  function smoothStretchSizes(length, count, adjacentSize, side) {
    if (count <= 0 || length <= 0) return [];
    if (adjacentSize <= 0) return uniformSizes(length, count);
    const makeSizes = (growth) => {
      const sizes = [];
      let previous = adjacentSize;
      for (let i = 1; i <= count; i += 1) {
        previous = side === "left"
          ? previous / (1 - i * growth)
          : previous * (1 + i * growth);
        sizes.push(previous);
      }
      return sizes;
    };
    let lo = side === "left" ? 0 : -1 / count;
    let hi = side === "left" ? (1 - 1e-14) / count : 1;
    const sum = (items) => items.reduce((acc, value) => acc + value, 0);
    if (side === "left" && length < adjacentSize * count) {
      lo = -1;
      while (sum(makeSizes(lo)) > length) lo *= 2;
    }
    if (side === "right" && sum(makeSizes(lo)) > length) throw new Error("Right stretch cannot close with positive intervals");
    while (side === "right" && sum(makeSizes(hi)) < length) hi *= 2;
    for (let iter = 0; iter < 100; iter += 1) {
      const mid = 0.5 * (lo + hi);
      if (sum(makeSizes(mid)) < length) lo = mid;
      else hi = mid;
    }
    const sizes = makeSizes(0.5 * (lo + hi));
    return side === "left" ? sizes.reverse() : sizes;
  }

  async function saveMeshInput() {
    try {
      window.PicarMeshDesigner.requireApplied();
      const result = await postJson("/api/mesh/save", { case_dir: el.caseDir.value.trim(), params: readMeshParams() });
      previewMeshFromControls();
      setStatus(`Mesh input saved: ${result.path || "mesh_input_twolayers.dat"}`);
    } catch (err) {
      setStatus(`Save mesh input failed: ${err.message || err}`);
    }
  }

  function readMeshOrigin() {
    return {
      x: numId("xStart"),
      y: numId("yStart"),
      z: numId("zStart"),
    };
  }

  function axisIntervalCount(axis) {
    const cfg = readAxisControls(axis);
    return cfg.leftStretch + cfg.leftUniform + cfg.denseCount + cfg.rightUniform + cfg.rightStretch;
  }

  async function generateMesh() {
    try {
      window.PicarMeshDesigner.requireApplied();
      const health = await fetchJson("/api/health");
      if (!health.origin_shift) {
        throw new Error("Backend is still running an old mesh generator API. Stop the console server and restart `python -B picar_console.py` before Generate XYZ.");
      }
      const params = readMeshParams();
      const result = await postJson("/api/mesh/generate", { case_dir: el.caseDir.value.trim(), params, origin: readMeshOrigin() });
      if (result.mesh) {
        state.mesh.gridBoundaries = window.PicarGrid.regionBoundaries(params);
        state.mesh.x = Float64Array.from(result.mesh.x);
        state.mesh.y = Float64Array.from(result.mesh.y);
        state.mesh.z = result.mesh.z.length ? Float64Array.from(result.mesh.z) : null;
        optimizerMesh = ["x", "y", "z"].map(axis => state.mesh[axis]);
      }
      recomputeBounds();
      requestDraw();
      setStatus(result.mesh && result.mesh.z.length ? "xgrid/ygrid/zgrid generated." : "xgrid/ygrid generated; set a positive Z range to write zgrid.dat.");
    } catch (err) {
      setStatus(`Generate XYZ failed: ${err.message || err}`);
    }
  }

  async function importGeometry(append, explicitFile = null) {
    const file = explicitFile || (el.geometryFile.files && el.geometryFile.files[0]) || state.pendingGeometryFile;
    if (!file) {
      setStatus("Choose or drop a .stl, .obj, or .dat file first.");
      return false;
    }
    try {
      const lower = file.name.toLowerCase();
      let result;
      if (lower.endsWith(".dat")) {
        if (append) await requireSurfaceAppendApi();
        setStatus(`${append ? "Appending" : "Importing"} surface: ${file.name}`);
        const content = await file.text();
        result = await postJson("/api/geometry/save-surface", {
          case_dir: el.caseDir.value.trim(),
          content,
          mode: append ? "append" : "replace",
          append,
        });
      } else if (lower.endsWith(".stl") || lower.endsWith(".obj")) {
        const label = meshFileLabel(lower);
        setStatus(`${append ? "Appending" : "Importing"} ${label}: ${file.name}`);
        const contentBase64 = await fileToBase64(file);
        result = await postJson(`/api/geometry/import-${label.toLowerCase()}`, {
          case_dir: el.caseDir.value.trim(),
          filename: file.name,
          content_base64: contentBase64,
          mode: append ? "append" : "replace",
          append,
        });
      } else {
        setStatus("Geometry import supports .stl, .obj, and .dat.");
        return false;
      }
      await loadCase({geometryEdit: append ? result : null});
      state.pendingGeometryFile = null;
      renderLoadedFiles();
      renderBodyList();
      setStatus(append ? "Geometry appended." : "Geometry imported.");
      return true;
    } catch (err) {
      setStatus(`Geometry import failed: ${err.message || err}`);
      return false;
    }
  }

  async function exportStl() {
    try {
      const ids = selectedBodyIds();
      const result = await postJson("/api/geometry/export-stl", {
        case_dir: el.caseDir.value.trim(),
        output: "surface_export.stl",
        body_ids: ids,
      });
      const selected = ids.length ? ` bodies ${ids.join(", ")}` : "";
      setStatus(`STL exported${selected}: ${result.path}`);
    } catch (err) {
      setStatus(`STL export failed: ${err.message || err}`);
    }
  }

  function exportPlotJson() {
    try {
      const payload = buildPlotExport();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      downloadBlob(blob, `picar_plot_${timestampForFilename()}.json`);
      setStatus("Plot JSON exported.");
    } catch (err) {
      setStatus(`Plot JSON export failed: ${err.message || err}`);
    }
  }

  function exportPlotPng() {
    try {
      draw();
      if (!el.viewport.toBlob) {
        throw new Error("Canvas PNG export is not supported by this browser.");
      }
      el.viewport.toBlob((blob) => {
        if (!blob) {
          setStatus("Plot PNG export failed: empty canvas image.");
          return;
        }
        downloadBlob(blob, `picar_plot_${timestampForFilename()}.png`);
        setStatus("Plot PNG exported.");
      }, "image/png");
    } catch (err) {
      setStatus(`Plot PNG export failed: ${err.message || err}`);
    }
  }

  function buildPlotExport() {
    return {
      version: 1,
      exported_at: new Date().toISOString(),
      case_dir: el.caseDir.value.trim(),
      canvas: {
        width: el.viewport.width,
        height: el.viewport.height,
        css_width: Math.round(el.viewport.getBoundingClientRect().width),
        css_height: Math.round(el.viewport.getBoundingClientRect().height),
        device_pixel_ratio: window.devicePixelRatio || 1,
      },
      view: {
        mode: state.viewMode,
        up_axis: state.upAxis,
        angle_x: state.angleX,
        angle_y: state.angleY,
        zoom: state.zoom,
        pan_x: state.panX,
        pan_y: state.panY,
        bounds: state.bounds ? {
          min: state.bounds.min.slice(),
          max: state.bounds.max.slice(),
          span: state.bounds.span,
        } : null,
      },
      layers: {
        surface_points: el.showSurfacePoints.checked,
        surface_triangles: el.showSurfaceLines.checked,
        surface_faces: el.showSurfaceFaces.checked,
        surface_outlines: el.showSurfaceOutlines.checked,
        mesh_boundary: el.showMeshBounds.checked,
        dense_region: el.showDenseRegion.checked,
        amr_regions: el.showAmrRegions.checked,
        probes: el.showProbes.checked,
        sampled_grid: el.showFullMesh.checked,
        mesh_preview: el.meshPreview.checked,
        fort_motion: el.showFortMotion.checked,
        axes_and_ticks: el.showAxes.checked,
      },
      data: {
        surface: serializeSurface(state.surface),
        mesh: serializeMesh(state.mesh),
        amr: state.amr || null,
        probes: state.probes || null,
        fort: state.fort || null,
        motion: serializeMotion(state.motion),
      },
    };
  }

  function serializeSurface(surface) {
    if (!surface) return null;
    return {
      bodies: surface.bodies.map((body, bodyIndex) => ({
        body_id: bodyIndex + 1,
        plot_color: window.PicarBodyPalette[body.plotColor],
        node_count: body.nodeCount,
        elem_count: body.elemCount,
        points: arrayToList(body.points),
        elems: arrayToList(body.elems),
      })),
    };
  }

  function serializeMesh(mesh) {
    return {
      x: mesh.x ? arrayToList(mesh.x) : null,
      y: mesh.y ? arrayToList(mesh.y) : null,
      z: mesh.z ? arrayToList(mesh.z) : null,
      dense_box: mesh.denseBox || null,
      region_boundary_indices: mesh.gridBoundaries || null,
    };
  }

  function serializeMotion(motion) {
    if (!motion) return null;
    return {
      body_id: motion.bodyId,
      node_count: motion.nodeCount,
      frame: motion.frame,
      info: motion.info || null,
      frames: motion.frames.map((frame) => ({
        frame: frame.frame,
        time: frame.time,
        highlight: frame.highlight,
        points: arrayToList(frame.points),
      })),
    };
  }

  function arrayToList(values) {
    return Array.prototype.slice.call(values || []);
  }

  function downloadBlob(blob, filename) {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function timestampForFilename() {
    return new Date().toISOString().replace(/[:.]/g, "-");
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",", 2)[1] || "");
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function meshFileLabel(lowerName) {
    return lowerName.endsWith(".obj") ? "OBJ" : "STL";
  }

  function parseSurface(text) {
    const values = numericTokens(text);
    const bodies = [];
    let i = 0;
    while (i < values.length) {
      while (i + 2 < values.length && isSentinel(values, i)) i += 3;
      if (i >= values.length) break;
      const nodeCount = Math.trunc(values[i]);
      const elemCount = Math.trunc(values[i + 1]);
      i += 2;
      const points = new Float64Array(nodeCount * 3);
      const nodeMap = new Map();
      for (let n = 0; n < nodeCount; n += 1) {
        const nodeId = Math.trunc(values[i++]);
        nodeMap.set(nodeId, n);
        points[n * 3] = values[i++];
        points[n * 3 + 1] = values[i++];
        points[n * 3 + 2] = values[i++];
      }
      const elems = new Int32Array(elemCount * 3);
      for (let e = 0; e < elemCount; e += 1) {
        i += 1;
        elems[e * 3] = nodeMap.get(Math.trunc(values[i++])) ?? -1;
        elems[e * 3 + 1] = nodeMap.get(Math.trunc(values[i++])) ?? -1;
        elems[e * 3 + 2] = nodeMap.get(Math.trunc(values[i++])) ?? -1;
      }
      if (i + 2 < values.length && !isSentinel(values, i)) i += 3;
      bodies.push({ points, elems, nodeCount, elemCount, plotColor: "purple" });
    }
    return { bodies };
  }

  function parseGridAxis(text) {
    const values = [];
    text.split(/\r?\n/).forEach((line) => {
      const parts = line.trim().split(/\s+/).filter(Boolean);
      if (parts.length === 1) values.push(Number(parts[0]));
      if (parts.length >= 2) values.push(Number(parts[1]));
    });
    return Float64Array.from(values.filter(Number.isFinite));
  }

  function normalizeAmr(amr) {
    const rawLayers = Array.isArray(amr && amr.layers) ? amr.layers : [];
    return {
      ...amr,
      ok: amr && amr.ok !== false,
      path: amr && amr.path ? String(amr.path) : "",
      resize: Math.trunc(Number(amr?.resize ?? 1)),
      layers: rawLayers.map((layer, layerIndex) => ({
        layer: Math.trunc(Number(layer.layer) || layerIndex + 1),
        blocks: Array.isArray(layer.blocks) ? layer.blocks.map((block) => ({
          ...block,
          id: Math.trunc(Number(block.id) || 0),
          parent: Math.trunc(Number(block.parent) || 0),
          start: vector3(block.start),
          end: vector3(block.end),
          moving: Math.trunc(Number(block.moving) || 0),
        })) : [],
      })),
    };
  }

  function normalizeProbes(probes) {
    const rawMarkers = Array.isArray(probes && probes.markers) ? probes.markers : [];
    const rawFluids = Array.isArray(probes && probes.fluids) ? probes.fluids : [];
    return {
      ok: probes && probes.ok !== false,
      exists: probes && probes.exists !== false,
      path: probes && probes.path ? String(probes.path) : "",
      markerCount: Math.trunc(Number(probes && probes.marker_count) || rawMarkers.length),
      fluidCount: Math.trunc(Number(probes && probes.fluid_count) || rawFluids.length),
      plottedMarkerCount: Math.trunc(Number(probes && probes.plotted_marker_count) || rawMarkers.length),
      unmatchedMarkerCount: Math.trunc(Number(probes && probes.unmatched_marker_count) || 0),
      preview: !!(probes && probes.preview),
      generation: probes && probes.generation && typeof probes.generation === "object"
        ? probes.generation
        : null,
      layout: probes && probes.layout && typeof probes.layout === "object"
        ? probes.layout
        : null,
      errors: Array.isArray(probes && probes.errors) ? probes.errors.map(String) : [],
      markers: rawMarkers.map((marker, markerIndex) => ({
        index: Math.trunc(Number(marker.index) || markerIndex + 1),
        body: Math.trunc(Number(marker.body) || 0),
        reference: Math.trunc(Number(marker.reference) || 0),
        source: marker.source ? String(marker.source) : "marker",
        point: vector3(marker.point),
      })),
      fluids: rawFluids.map((probe, probeIndex) => ({
        index: Math.trunc(Number(probe.index) || probeIndex + 1),
        point: vector3(probe.point),
      })),
    };
  }

  function setProbeLayerAvailable(available) {
    if (!el.showProbes) return;
    el.showProbes.disabled = !available;
    if (el.probeLayerControl) {
      el.probeLayerControl.classList.toggle("disabled", !available);
      el.probeLayerControl.title = available ? "" : "No probe_in.dat detected for this case";
    }
    if (!available) el.showProbes.checked = false;
  }

  function vector3(value) {
    const raw = Array.isArray(value) ? value : [];
    return [Number(raw[0]) || 0, Number(raw[1]) || 0, Number(raw[2]) || 0];
  }

  function previewStarts() {
    const surface = surfaceBounds();
    return {
      x: state.mesh.x && state.mesh.x.length ? state.mesh.x[0] : (surface ? surface.min[0] : 0),
      y: state.mesh.y && state.mesh.y.length ? state.mesh.y[0] : (surface ? surface.min[1] : 0),
      z: state.mesh.z && state.mesh.z.length ? state.mesh.z[0] : (surface ? surface.min[2] : 0),
    };
  }

  function surfaceBounds() {
    if (!state.surface || !state.surface.bodies.length) return null;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    state.surface.bodies.forEach((body) => {
      for (let i = 0; i < body.nodeCount; i += 1) {
        const x = body.points[i * 3];
        const y = body.points[i * 3 + 1];
        const z = body.points[i * 3 + 2];
        min[0] = Math.min(min[0], x);
        min[1] = Math.min(min[1], y);
        min[2] = Math.min(min[2], z);
        max[0] = Math.max(max[0], x);
        max[1] = Math.max(max[1], y);
        max[2] = Math.max(max[2], z);
      }
    });
    return Number.isFinite(min[0]) ? { min, max } : null;
  }

  function numericTokens(text) {
    const matches = text.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eEdD][+-]?\d+)?/g) || [];
    const values = new Float64Array(matches.length);
    for (let i = 0; i < matches.length; i += 1) values[i] = Number(matches[i].replace(/[dD]/, "E"));
    return values;
  }

  function requestDraw() {
    if (state.framePending) return;
    state.framePending = true;
    requestAnimationFrame(() => {
      state.framePending = false;
      draw();
    });
  }

  function draw() {
    const canvas = el.viewport;
    const rect = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.floor(rect.width * dpr)), height = Math.max(1, Math.floor(rect.height * dpr));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, rect.width, rect.height);

    if (!state.bounds) {
      empty(ctx, rect, "Load a case or drop surface/grid files");
      return;
    }

    if (el.showAxes.checked) drawAxesAndTicks(ctx, rect);
    if (el.showMeshBounds.checked) drawMeshBounds(ctx, rect);
    if (el.showFullMesh.checked || el.meshPreview.checked) drawGridLayer(ctx, rect);
    if (el.showDenseRegion.checked) drawDenseRegion(ctx, rect);
    if (el.showAmrRegions.checked) drawAmrRegions(ctx, rect);
    window.drawPicarSurface(ctx, rect, state.surface, state.bounds, {
      mode: state.viewMode, angleX: state.angleX, angleY: state.angleY, upAxis: state.upAxis,
      zoom: state.zoom, panX: state.panX, panY: state.panY,
    }, document.getElementById("geometryPanel").classList.contains("active") ? state.selectedBodies : null,
    el.showSurfacePoints.checked, el.showSurfaceLines.checked,
    el.showSurfaceFaces.checked, el.showSurfaceOutlines.checked);
    drawFortMotion(ctx, rect);
    drawProbes(ctx, rect);
  }

  function drawFortMotion(ctx, rect) {
    if (!el.showFortMotion.checked || !state.motion || !state.surface) return;
    const body = state.surface.bodies[state.motion.bodyId - 1];
    if (!body) return;
    state.motion.frames.forEach((frame) => {
      drawMotionFramePoints(ctx, rect, body, frame.points, frame.highlight);
    });
  }

  function drawMotionFramePoints(ctx, rect, body, points, highlight) {
    ctx.save();
    ctx.globalAlpha = highlight ? 0.92 : 0.16;
    ctx.fillStyle = window.PicarBodyPalette[body.plotColor];
    const radius = highlight ? 1.15 : 0.65;
    for (let i = 0; i < body.nodeCount; i += 1) {
      const offset = i * 3;
      if (offset + 2 >= points.length) break;
      const p = projectPoint(rect, points[offset], points[offset + 1], points[offset + 2]);
      ctx.fillRect(p.x - radius, p.y - radius, radius * 2, radius * 2);
    }
    ctx.restore();
  }

  function drawProbes(ctx, rect) {
    if (!el.showProbes.checked || !state.probes) return;
    const markers = sample(state.probes.markers, MAX_DRAWN_PROBES);
    const fluids = sample(state.probes.fluids, MAX_DRAWN_PROBES);

    ctx.save();
    ctx.globalAlpha = 0.82;
    markers.forEach((probe) => {
      const p = projectPoint(rect, probe.point[0], probe.point[1], probe.point[2]);
      drawProbeMarker(ctx, p, "#b11654");
    });
    fluids.forEach((probe) => {
      const p = projectPoint(rect, probe.point[0], probe.point[1], probe.point[2]);
      drawFluidProbe(ctx, p, "#0f7b68");
    });
    const selected = state.probeEditing ? selectedProbe() : null;
    if (selected) {
      const p = projectPoint(rect, selected.probe.point[0], selected.probe.point[1], selected.probe.point[2]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#f59f00";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (state.probeEditing && state.probeTarget) {
      const target = state.probeTarget;
      const p = projectPoint(rect, target.point[0], target.point[1], target.point[2]);
      drawProbeEditTarget(ctx, p, "#1976d2");
    }
    ctx.restore();
  }

  function drawProbeEditTarget(ctx, point, color) {
    const radius = 5;
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(point.x, point.y - radius);
    ctx.lineTo(point.x + radius, point.y);
    ctx.lineTo(point.x, point.y + radius);
    ctx.lineTo(point.x - radius, point.y);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(point.x - radius - 2, point.y);
    ctx.lineTo(point.x + radius + 2, point.y);
    ctx.moveTo(point.x, point.y - radius - 2);
    ctx.lineTo(point.x, point.y + radius + 2);
    ctx.stroke();
  }

  function drawProbeMarker(ctx, point, color) {
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = "#ffffff";
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.arc(point.x, point.y, 3.8, 0, Math.PI * 2);
    ctx.stroke();
  }

  function drawFluidProbe(ctx, point, color) {
    const radius = 3.4;
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(point.x - radius, point.y);
    ctx.lineTo(point.x + radius, point.y);
    ctx.moveTo(point.x, point.y - radius);
    ctx.lineTo(point.x, point.y + radius);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(point.x - radius, point.y);
    ctx.lineTo(point.x + radius, point.y);
    ctx.moveTo(point.x, point.y - radius);
    ctx.lineTo(point.x, point.y + radius);
    ctx.stroke();
  }

  function drawMeshBounds(ctx, rect) {
    const box = meshDomainBox();
    if (!box) return;
    drawBoxFaces(ctx, rect, box, "rgba(80, 78, 84, 0.025)");
    drawBoxEdges(ctx, rect, box, "#68656d", 1);
  }

  function drawDenseRegion(ctx, rect) {
    const dense = state.mesh.denseBox || inferDenseBox();
    if (!dense) return;
    if (isPlaneView() || Math.abs((dense.z1 ?? 0) - (dense.z0 ?? 0)) < 1e-12) {
      drawDenseRegionPlane(ctx, rect, dense);
      return;
    }
    const zFallback = state.mesh.z && state.mesh.z.length ? [state.mesh.z[0], state.mesh.z[state.mesh.z.length - 1]] : [0, 0];
    const z0 = dense.z0 === dense.z1 ? zFallback[0] : dense.z0;
    const z1 = dense.z0 === dense.z1 ? zFallback[1] : dense.z1;
    const box = { x0: dense.x0, x1: dense.x1, y0: dense.y0, y1: dense.y1, z0, z1 };
    drawBoxFaces(ctx, rect, box, "rgba(55, 116, 155, 0.07)");
    drawBoxEdges(ctx, rect, box, "#37749b", 1.15);
  }

  function drawDenseRegionPlane(ctx, rect, dense) {
    const axes = planeAxes(isPlaneView() ? state.viewMode : "xy");
    const d0 = dense[`${axisKey(axes.d)}0`] ?? state.bounds.min[axes.d];
    const u0 = dense[`${axisKey(axes.u)}0`];
    const u1 = dense[`${axisKey(axes.u)}1`];
    const v0 = dense[`${axisKey(axes.v)}0`];
    const v1 = dense[`${axisKey(axes.v)}1`];
    if (![u0, u1, v0, v1].every(Number.isFinite)) return;
    const points = [
      planePoint(axes, u0, v0, d0),
      planePoint(axes, u1, v0, d0),
      planePoint(axes, u1, v1, d0),
      planePoint(axes, u0, v1, d0),
    ].map((point) => projectPoint(rect, point[0], point[1], point[2]));
    ctx.fillStyle = "rgba(55, 116, 155, 0.07)";
    ctx.strokeStyle = "#37749b";
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    points.slice(1).forEach((point) => ctx.lineTo(point.x, point.y));
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  function displayedAmrBlock(block) {
    const { x, y, z } = state.mesh;
    const preview = previewAmrBoxes.get(block.id);
    if (preview) return preview.before;
    if (!amrProjectionCache || amrProjectionCache.draft !== state.amr ||
        amrProjectionCache.x !== x || amrProjectionCache.y !== y || amrProjectionCache.z !== z) {
      amrProjectionCache = { draft: state.amr, x, y, z,
        boxes: window.PicarAmrProjection.projectBlocks(state.amr, state.mesh) };
    }
    return amrProjectionCache.boxes.get(block.id) || block;
  }

  function drawAmrRegions(ctx, rect) {
    if (!state.amr || !state.amr.layers.length) return;
    state.amr.layers.forEach((layer, layerIndex) => {
      const color = amrColors(layerIndex).current;
      layer.blocks.forEach((block) => {
        const box = amrBlockBox(displayedAmrBlock(block));
        drawBoxFaces(ctx, rect, box, amrFillColor(amrColors(layerIndex).fill || color));
        drawBoxEdges(ctx, rect, box, color, 1.2);
      });
    });
    if (state.selectedAmrBlock && document.getElementById("amrPanel").classList.contains("active")) {
      const selected = displayedAmrBlock(state.selectedAmrBlock);
      drawBoxEdges(ctx, rect, amrBlockBox(selected), "#b4400d", 3);
      ctx.save();
      ctx.setLineDash([6, 4]);
      state.amr.layers.forEach((layer, layerIndex) => {
        const color = amrColors(layerIndex).proposed;
        for (const block of layer.blocks) {
          const preview = previewAmrBoxes.get(block.id);
          if (preview?.moved) drawBoxEdges(ctx, rect, amrBlockBox(preview.after), color, 2);
        }
      });
      ctx.restore();
    }
  }

  function amrBlockBox(block) {
    return {
      x0: Math.min(block.start[0], block.end[0]),
      x1: Math.max(block.start[0], block.end[0]),
      y0: Math.min(block.start[1], block.end[1]),
      y1: Math.max(block.start[1], block.end[1]),
      z0: Math.min(block.start[2], block.end[2]),
      z1: Math.max(block.start[2], block.end[2]),
    };
  }

  function amrColors(index) {
    return AMR_PALETTE[index % AMR_PALETTE.length];
  }

  function amrFillColor(color) {
    const hex = color.replace("#", "");
    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, 0.055)`;
  }

  const sampledGridCanvas = document.createElement("canvas");
  let sampledGridCache;

  function drawGridLayer(ctx, rect) {
    const { x, y, z } = state.mesh;
    if (!x?.length || !y?.length || !rect.width || !rect.height) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const key = [rect.width, rect.height, ratio, el.meshPreview.checked, state.viewMode, state.upAxis,
      state.angleX, state.angleY, state.panX, state.panY, state.zoom,
      ...state.bounds.min, ...state.bounds.max, state.bounds.span].join("|");
    if (sampledGridCache?.key !== key || sampledGridCache.x !== x ||
        sampledGridCache.y !== y || sampledGridCache.z !== z || sampledGridCache.boundaries !== state.mesh.gridBoundaries) {
      const layer = sampledGridCanvas;
      const width = Math.max(1, Math.round(rect.width * ratio));
      const height = Math.max(1, Math.round(rect.height * ratio));
      if (layer.width !== width) layer.width = width;
      if (layer.height !== height) layer.height = height;
      const grid = layer.getContext("2d");
      grid.setTransform(width / rect.width, 0, 0, height / rect.height, 0, 0);
      grid.clearRect(0, 0, rect.width, rect.height);
      window.PicarGrid.draw(grid, state.mesh, state.viewMode, p => projectPoint(rect, ...p), rect, el.meshPreview.checked);
      sampledGridCache = { key, x, y, z, boundaries: state.mesh.gridBoundaries };
    }
    ctx.drawImage(sampledGridCanvas, 0, 0, rect.width, rect.height);
  }

  function drawAxesAndTicks(ctx, rect) {
    const labels = [];
    if (isPlaneView()) {
      drawPlaneAxesAndTicks(ctx, rect, labels);
      drawAxisLabels(ctx, rect, labels);
      return;
    }
    const b = state.bounds;
    const box = { x0: b.min[0], x1: b.max[0], y0: b.min[1], y1: b.max[1], z0: b.min[2], z1: b.max[2] };
    drawBoxEdges(ctx, rect, box, "rgba(120, 130, 140, 0.26)", 0.8);
    drawFloorGrid(ctx, rect, box);
    drawAxis(ctx, rect, [box.x0, box.y0, box.z0], [box.x1, box.y0, box.z0], "x", ticks(box.x0, box.x1), 0, labels);
    drawAxis(ctx, rect, [box.x0, box.y0, box.z0], [box.x0, box.y1, box.z0], "y", ticks(box.y0, box.y1), 1, labels);
    drawAxis(ctx, rect, [box.x0, box.y0, box.z0], [box.x0, box.y0, box.z1], "z", ticks(box.z0, box.z1), 2, labels);
    drawAxisLabels(ctx, rect, labels);
  }

  function drawAxisLabels(ctx, rect, labels) {
    const placed = [];
    ctx.save();
    ctx.textAlign = "left";
    // Axis symbols take priority when a direction is foreshortened.
    for (const {text, x, y, symbol} of labels) {
      ctx.font = symbol ? 'italic 18px "Times New Roman", serif' : '13px "Times New Roman", serif';
      const right = x + ctx.measureText(text).width, top = y - (symbol ? 16 : 11);
      if (x < 0 || right > rect.width || top < 0 || y + 3 > rect.height) continue;
      if (placed.some(b => x < b.right + 4 && right + 4 > b.x && top < b.y + 4 && y + 4 > b.top)) continue;
      ctx.fillText(text, x, y);
      placed.push({x, right, top, y});
    }
    ctx.restore();
  }

  function drawPlaneAxesAndTicks(ctx, rect, labels) {
    const b = state.bounds;
    const axes = planeAxes(state.viewMode);
    const uTicks = ticks(b.min[axes.u], b.max[axes.u]);
    const vTicks = ticks(b.min[axes.v], b.max[axes.v]);
    const d0 = b.min[axes.d];
    const corner = (u, v) => planePoint(axes, u, v, d0);
    const u0 = b.min[axes.u];
    const u1 = b.max[axes.u];
    const v0 = b.min[axes.v];
    const v1 = b.max[axes.v];

    ctx.strokeStyle = "rgba(160, 166, 172, 0.22)";
    ctx.lineWidth = 0.7;
    uTicks.forEach((u) => linePoints(ctx, rect, corner(u, v0), corner(u, v1)));
    vTicks.forEach((v) => linePoints(ctx, rect, corner(u0, v), corner(u1, v)));

    ctx.strokeStyle = "rgba(120, 130, 140, 0.42)";
    ctx.lineWidth = 1;
    linePoints(ctx, rect, corner(u0, v0), corner(u1, v0));
    linePoints(ctx, rect, corner(u1, v0), corner(u1, v1));
    linePoints(ctx, rect, corner(u1, v1), corner(u0, v1));
    linePoints(ctx, rect, corner(u0, v1), corner(u0, v0));

    drawPlaneAxis(ctx, rect, axes, u0, v0, u1, v0, axisKey(axes.u), uTicks, axes.u, labels);
    drawPlaneAxis(ctx, rect, axes, u0, v0, u0, v1, axisKey(axes.v), vTicks, axes.v, labels);
  }

  function drawPlaneAxis(ctx, rect, axes, uStart, vStart, uEnd, vEnd, label, tickValues, tickAxis, labels) {
    const d0 = state.bounds.min[axes.d];
    ctx.strokeStyle = "#22282e";
    ctx.fillStyle = "#22282e";
    ctx.lineWidth = 1.1;
    linePoints(ctx, rect, planePoint(axes, uStart, vStart, d0), planePoint(axes, uEnd, vEnd, d0));
    const end = projectPoint(rect, ...planePoint(axes, uEnd, vEnd, d0));
    labels.unshift({text: label, x: end.x + 8, y: end.y - 8, symbol: true});
    tickValues.forEach((value) => {
      const u = tickAxis === axes.u ? value : uStart;
      const v = tickAxis === axes.v ? value : vStart;
      const p = projectPoint(rect, ...planePoint(axes, u, v, d0));
      if (tickAxis === axes.u) ctx.fillRect(p.x, p.y, 1, 4);
      else ctx.fillRect(p.x - 4, p.y, 4, 1);
      labels.push({text: formatTick(value), x: p.x + 5, y: p.y + 14});
    });
  }

  function planePoint(axes, u, v, d) {
    const point = [0, 0, 0];
    point[axes.u] = u;
    point[axes.v] = v;
    point[axes.d] = d;
    return point;
  }

  function axisKey(index) {
    return ["x", "y", "z"][index] || "";
  }

  function drawFloorGrid(ctx, rect, box) {
    ctx.strokeStyle = "rgba(160, 166, 172, 0.26)";
    ctx.lineWidth = 0.7;
    if (state.upAxis === "y") {
      ticks(box.x0, box.x1).forEach((x) => linePoints(ctx, rect, [x, box.y0, box.z0], [x, box.y0, box.z1]));
      ticks(box.z0, box.z1).forEach((z) => linePoints(ctx, rect, [box.x0, box.y0, z], [box.x1, box.y0, z]));
      ticks(box.y0, box.y1).forEach((y) => {
        linePoints(ctx, rect, [box.x0, y, box.z0], [box.x1, y, box.z0]);
        linePoints(ctx, rect, [box.x0, y, box.z0], [box.x0, y, box.z1]);
      });
      return;
    }
    ticks(box.x0, box.x1).forEach((x) => linePoints(ctx, rect, [x, box.y0, box.z0], [x, box.y1, box.z0]));
    ticks(box.y0, box.y1).forEach((y) => linePoints(ctx, rect, [box.x0, y, box.z0], [box.x1, y, box.z0]));
    ticks(box.z0, box.z1).forEach((z) => {
      linePoints(ctx, rect, [box.x0, box.y0, z], [box.x1, box.y0, z]);
      linePoints(ctx, rect, [box.x0, box.y0, z], [box.x0, box.y1, z]);
    });
  }

  function drawAxis(ctx, rect, start, end, label, tickValues, axisIndex, labels) {
    ctx.strokeStyle = "#22282e";
    ctx.fillStyle = "#22282e";
    ctx.lineWidth = 1.1;
    linePoints(ctx, rect, start, end);
    const end2 = projectPoint(rect, end[0], end[1], end[2]);
    labels.unshift({text: label, x: end2.x + 8, y: end2.y - 8, symbol: true});
    tickValues.forEach((value) => {
      const p = start.slice();
      p[axisIndex] = value;
      const pp = projectPoint(rect, p[0], p[1], p[2]);
      ctx.fillRect(pp.x, pp.y, 1, 4);
      labels.push({text: formatTick(value), x: pp.x + 5, y: pp.y + 14});
    });
  }

  function drawBoxFaces(ctx, rect, box, fillStyle) {
    const faces = [
      [[box.x0, box.y0, box.z0], [box.x1, box.y0, box.z0], [box.x1, box.y1, box.z0], [box.x0, box.y1, box.z0]],
      [[box.x0, box.y0, box.z1], [box.x1, box.y0, box.z1], [box.x1, box.y1, box.z1], [box.x0, box.y1, box.z1]],
      [[box.x0, box.y0, box.z0], [box.x1, box.y0, box.z0], [box.x1, box.y0, box.z1], [box.x0, box.y0, box.z1]],
      [[box.x1, box.y0, box.z0], [box.x1, box.y1, box.z0], [box.x1, box.y1, box.z1], [box.x1, box.y0, box.z1]],
      [[box.x0, box.y1, box.z0], [box.x1, box.y1, box.z0], [box.x1, box.y1, box.z1], [box.x0, box.y1, box.z1]],
      [[box.x0, box.y0, box.z0], [box.x0, box.y1, box.z0], [box.x0, box.y1, box.z1], [box.x0, box.y0, box.z1]],
    ];
    ctx.fillStyle = fillStyle;
    faces.forEach((face) => {
      const first = projectPoint(rect, face[0][0], face[0][1], face[0][2]);
      ctx.beginPath();
      ctx.moveTo(first.x, first.y);
      face.slice(1).forEach((point) => {
        const p = projectPoint(rect, point[0], point[1], point[2]);
        ctx.lineTo(p.x, p.y);
      });
      ctx.closePath();
      ctx.fill();
    });
  }

  function drawBoxEdges(ctx, rect, box, color, width) {
    const corners = [
      [box.x0, box.y0, box.z0], [box.x1, box.y0, box.z0], [box.x1, box.y1, box.z0], [box.x0, box.y1, box.z0],
      [box.x0, box.y0, box.z1], [box.x1, box.y0, box.z1], [box.x1, box.y1, box.z1], [box.x0, box.y1, box.z1],
    ];
    const edges = [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]];
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    edges.forEach(([a, b]) => linePoints(ctx, rect, corners[a], corners[b]));
  }

  function linePoints(ctx, rect, a, b) {
    const pa = projectPoint(rect, a[0], a[1], a[2]);
    const pb = projectPoint(rect, b[0], b[1], b[2]);
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  }

  function projectPoint(rect, x, y, z) {
    const b = state.bounds || { min: [-1, -1, -1], max: [1, 1, 1], span: 2 };
    return window.PicarViewportCore.projectPoint(rect, b, {
      mode: state.viewMode, angleX: state.angleX, angleY: state.angleY, upAxis: state.upAxis,
      zoom: state.zoom, panX: state.panX, panY: state.panY,
    }, x, y, z);
  }

  function cameraBasis() {
    return window.PicarViewportCore.cameraBasis({ angleX: state.angleX, angleY: state.angleY, upAxis: state.upAxis });
  }

  function dot3(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }

  function cross3(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0],
    ];
  }

  function normalize3(v) {
    const length = Math.hypot(v[0], v[1], v[2]) || 1;
    return [v[0] / length, v[1] / length, v[2] / length];
  }

  function projectPlanePoint(rect, x, y, z, bounds) {
    const axes = planeAxes(state.viewMode);
    const values = [x, y, z];
    const u = values[axes.u];
    const v = values[axes.v];
    const d = values[axes.d];
    const u0 = bounds.min[axes.u];
    const u1 = bounds.max[axes.u];
    const v0 = bounds.min[axes.v];
    const v1 = bounds.max[axes.v];
    const du = Math.max(u1 - u0, 1e-12);
    const dv = Math.max(v1 - v0, 1e-12);
    const scale = 0.84 * Math.min(rect.width / du, rect.height / dv) * state.zoom;
    return {
      x: rect.width / 2 + state.panX + (u - 0.5 * (u0 + u1)) * scale,
      y: rect.height / 2 + state.panY - (v - 0.5 * (v0 + v1)) * scale,
      depth: d,
    };
  }

  function planeAxes(mode) {
    if (mode === "xy") return { u: 0, v: 1, d: 2 };
    if (mode === "xz") return { u: 0, v: 2, d: 1 };
    if (mode === "yz") return { u: 1, v: 2, d: 0 };
    return { u: 0, v: 1, d: 2 };
  }

  function isPlaneView() {
    return state.viewMode === "xy" || state.viewMode === "xz" || state.viewMode === "yz";
  }

  function recomputeBounds() {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    const add = (x, y, z) => {
      min[0] = Math.min(min[0], x); min[1] = Math.min(min[1], y); min[2] = Math.min(min[2], z);
      max[0] = Math.max(max[0], x); max[1] = Math.max(max[1], y); max[2] = Math.max(max[2], z);
    };
    if (state.surface) {
      state.surface.bodies.forEach((body) => {
        for (let i = 0; i < body.nodeCount; i += 1) add(body.points[i * 3], body.points[i * 3 + 1], body.points[i * 3 + 2]);
      });
    }
    if (state.motion) {
      state.motion.frames.forEach((frame) => {
        for (let i = 0; i < frame.points.length; i += 3) add(frame.points[i], frame.points[i + 1], frame.points[i + 2]);
      });
    }
    if (state.probes) {
      state.probes.markers.forEach((probe) => add(probe.point[0], probe.point[1], probe.point[2]));
      state.probes.fluids.forEach((probe) => add(probe.point[0], probe.point[1], probe.point[2]));
    }
    if (state.amr) {
      state.amr.layers.forEach((layer) => {
        layer.blocks.forEach((block) => {
          const box = amrBlockBox(displayedAmrBlock(block));
          add(box.x0, box.y0, box.z0);
          add(box.x1, box.y1, box.z1);
        });
      });
    }
    const box = meshDomainBox();
    if (box) {
      add(box.x0, box.y0, box.z0);
      add(box.x1, box.y1, box.z1);
    }
    if (!Number.isFinite(min[0])) {
      state.bounds = null;
      return;
    }
    for (let i = 0; i < 3; i += 1) {
      if (Math.abs(max[i] - min[i]) < 1e-12) {
        min[i] -= 0.5;
        max[i] += 0.5;
      }
    }
    state.bounds = { min, max, span: Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) };
  }

  function meshDomainBox() {
    const { x, y, z } = state.mesh;
    if (!x || !y || x.length === 0 || y.length === 0) return null;
    const z0 = z && z.length ? z[0] : 0;
    const z1 = z && z.length ? z[z.length - 1] : 0;
    return { x0: x[0], x1: x[x.length - 1], y0: y[0], y1: y[y.length - 1], z0, z1 };
  }

  function inferDenseBox() {
    if (!state.mesh.x || !state.mesh.y) return null;
    const xr = inferDenseRange(state.mesh.x);
    const yr = inferDenseRange(state.mesh.y);
    if (!xr || !yr) return null;
    const zr = state.mesh.z && state.mesh.z.length > 2 ? inferDenseRange(state.mesh.z) : null;
    return {
      x0: xr[0],
      x1: xr[1],
      y0: yr[0],
      y1: yr[1],
      z0: zr ? zr[0] : 0,
      z1: zr ? zr[1] : 0,
    };
  }

  function inferDenseRange(values) {
    if (!values || values.length < 2) return null;
    const spacing = [];
    for (let i = 0; i < values.length - 1; i += 1) {
      const delta = values[i + 1] - values[i];
      if (delta > 0 && Number.isFinite(delta)) spacing.push(delta);
    }
    if (!spacing.length) return null;
    const minSpacing = Math.min(...spacing);
    const maxSpacing = Math.max(...spacing);
    if (maxSpacing / minSpacing <= DENSE_UNIFORM_RATIO) return [values[0], values[values.length - 1]];
    const threshold = minSpacing + Math.max(2e-8, minSpacing * DENSE_SPACING_TOLERANCE);
    let bestStart = 0;
    let bestEnd = 0;
    let start = -1;
    for (let i = 0; i < values.length - 1; i += 1) {
      const isDense = values[i + 1] - values[i] <= threshold;
      if (isDense && start < 0) start = i;
      if ((!isDense || i === values.length - 2) && start >= 0) {
        const end = isDense && i === values.length - 2 ? i : i - 1;
        if (end - start > bestEnd - bestStart) {
          bestStart = start;
          bestEnd = end;
        }
        start = -1;
      }
    }
    return [values[bestStart], values[Math.min(bestEnd + 1, values.length - 1)]];
  }

  function sample(values, maxCount) {
    if (!values || values.length <= maxCount) return values || [];
    const step = Math.max(1, Math.ceil(values.length / maxCount));
    const out = [];
    for (let i = 0; i < values.length; i += step) out.push(values[i]);
    if (out[out.length - 1] !== values[values.length - 1]) out.push(values[values.length - 1]);
    return out;
  }

  function ticks(min, max) {
    if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
    const span = max - min;
    if (Math.abs(span) < 1e-12) return [min];
    const step = niceStep(span / 4);
    const start = Math.ceil(min / step) * step;
    const values = [];
    for (let value = start; value <= max + step * 1e-10 && values.length < 7; value += step) {
      values.push(Math.abs(value) < step * 1e-10 ? 0 : value);
    }
    return values;
  }

  function niceStep(raw) {
    const power = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-12)));
    const unit = raw / power;
    if (unit <= 1) return power;
    if (unit <= 2) return 2 * power;
    if (unit <= 5) return 5 * power;
    return 10 * power;
  }

  function formatTick(value) {
    if (value === 0) return "0";
    return Math.abs(value) >= 100 || Math.abs(value) < 0.01 ? value.toExponential(1) : Number(value.toPrecision(4)).toString();
  }

  function numId(id, fallback = 0) {
    return numValue(document.getElementById(id), fallback);
  }

  function intId(id, fallback = 0) {
    return Math.max(0, Math.floor(numId(id, fallback)));
  }

  function numValue(input, fallback = 0) {
    const value = Number(input && input.value);
    return Number.isFinite(value) ? value : fallback;
  }

  function formatControlNumber(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "0";
    return Number(number.toPrecision(10)).toString();
  }

  function formatShort(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return "0";
    return Number(number.toPrecision(5)).toString();
  }

  function isFiniteNumber(value) {
    return Number.isFinite(Number(value));
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch]));
  }

  function fit() {
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;
    requestDraw();
  }

  function resetView() {
    state.viewMode = "iso";
    Object.assign(state, inletView);
    state.zoom = 1;
    state.panX = 0;
    state.panY = 0;
    setActiveViewButton(el.isoView);
    requestDraw();
  }

  function topView() {
    state.viewMode = "top";
    state.angleX = Math.PI / 2;
    state.angleY = -Math.PI / 2;
    setActiveViewButton(el.topView);
    requestDraw();
  }

  function isoView() {
    state.viewMode = "iso";
    Object.assign(state, inletView);
    setActiveViewButton(el.isoView);
    requestDraw();
  }

  function planeView(mode) {
    state.viewMode = mode;
    setActiveViewButton({ xy: el.xyView, xz: el.xzView, yz: el.yzView }[mode]);
    fit();
  }

  function setActiveViewButton(activeButton) {
    [el.topView, el.isoView, el.xyView, el.xzView, el.yzView].forEach((button) => {
      if (button) button.classList.toggle("active", button === activeButton);
    });
    requestDraw();
  }

  function startDrag(event) {
    event.preventDefault();
    state.dragging = true;
    state.dragMode = event.ctrlKey || isPlaneView() ? "pan" : "rotate";
    el.viewport.classList.toggle("panning", state.dragMode === "pan");
    state.lastX = event.clientX;
    state.lastY = event.clientY;
  }

  function drag(event) {
    if (!state.dragging) return;
    const dx = event.clientX - state.lastX;
    const dy = event.clientY - state.lastY;
    const shouldPan = state.dragMode === "pan" || event.ctrlKey || isPlaneView();
    el.viewport.classList.toggle("panning", shouldPan);
    if (shouldPan) {
      state.panX += dx;
      state.panY += dy;
    } else {
      state.angleY += dx * 0.008;
      state.angleX += dy * 0.008;
      state.angleX = Math.max(-1.55, Math.min(1.55, state.angleX));
    }
    state.lastX = event.clientX;
    state.lastY = event.clientY;
    requestDraw();
  }

  function zoom(event) {
    event.preventDefault();
    state.zoom *= event.deltaY < 0 ? 1.12 : 0.89;
    state.zoom = Math.max(0.05, Math.min(80, state.zoom));
    requestDraw();
  }

  function amrSummary() {
    const count = amr => {
      const layers = amr?.layers || [];
      const blocks = layers.reduce((sum, layer) => sum + layer.blocks.length, 0);
      return `${layers.length} ${layers.length === 1 ? "layer" : "layers"}, ${blocks} ${blocks === 1 ? "block" : "blocks"}`;
    };
    if (state.amrDirty) return `AMR draft: ${count(state.amr)} · Saved: ${count(state.savedAmr)}`;
    if (state.amr) return `Saved AMR: ${count(state.amr)}`;
    if (state.savedAmr?.ok) return `AMR unloaded · Saved: ${count(state.savedAmr)}`;
    return "";
  }

  function updateStats() {
    const lines = [];
    if (state.surface) {
      const nodes = state.surface.bodies.reduce((sum, body) => sum + body.nodeCount, 0);
      const elems = state.surface.bodies.reduce((sum, body) => sum + body.elemCount, 0);
      lines.push(`surface bodies: ${state.surface.bodies.length}`);
      lines.push(`surface nodes : ${nodes}`);
      lines.push(`surface elems : ${elems}`);
    }
    if (state.mesh.x && state.mesh.y) {
      lines.push(`mesh x/y/z    : ${state.mesh.x.length} / ${state.mesh.y.length} / ${state.mesh.z ? state.mesh.z.length : 0}`);
      lines.push(`dense region  : ${state.mesh.denseBox ? "available" : "not found in mesh input"}`);
    }
    const amr = amrSummary();
    if (amr) lines.push(amr);
    if (state.probes) {
      lines.push(
        `probes        : marker ${state.probes.plottedMarkerCount}/${state.probes.markerCount}, fluid ${state.probes.fluidCount}`
      );
      if (state.probes.unmatchedMarkerCount) lines.push(`probe warnings : ${state.probes.unmatchedMarkerCount} marker probes unresolved`);
    }
    if (state.fort && state.fort.files && state.fort.files.length) {
      const okCount = state.fort.files.filter((item) => item.ok && item.node_match !== false).length;
      lines.push(`fort files    : ${okCount} / ${state.fort.files.length} matched`);
    }
    if (state.motion) {
      lines.push(`fort preview  : body ${state.motion.bodyId}, frame ${state.motion.frame}, snapshots ${state.motion.frames.length}`);
    }
    setStatus(lines.join("\n") || "ready");
  }

  function empty(ctx, rect, text) {
    ctx.fillStyle = "#66737f";
    ctx.font = "14px Segoe UI, Arial";
    ctx.textAlign = "center";
    ctx.fillText(text, rect.width / 2, rect.height / 2);
  }

  function onDrag(event) {
    event.preventDefault();
    el.dropzone.classList.add("dragging");
  }

  function offDrag(event) {
    event.preventDefault();
    el.dropzone.classList.remove("dragging");
  }

  function isSentinel(values, i) {
    return values[i] < -5 && values[i + 1] < -5 && values[i + 2] < -5;
  }

  function setStatus(text) {
    el.stats.textContent = text;
    el.subtitle.textContent = text.split("\n")[0] || "ready";
  }

  function formatReport(report) {
    const lines = [`case: ${report.case_dir}`];
    if (report.surface) lines.push(`surface bodies: ${report.surface.bodies.length}`);
    if (report.mesh) lines.push(`mesh axes: ${report.mesh.axes.map((a) => `${a.axis}:${a.count}`).join(" ")}`);
    if (report.fort && report.fort.files && report.fort.files.length) {
      const okCount = report.fort.files.filter((item) => item.ok && item.node_match !== false).length;
      lines.push(`fort files: ${okCount}/${report.fort.files.length} matched`);
    }
    const amr = amrSummary();
    if (amr) lines.push(amr);
    if (report.probes && report.probes.exists) {
      lines.push(`probes: marker ${report.probes.plotted_marker_count || 0}/${report.probes.marker_count || 0}, fluid ${report.probes.fluid_count || 0}`);
    }
    lines.push(`dense region: ${report.mesh && report.mesh.dense_box ? "available" : "not found"}`);
    lines.push(`saved case validation: ${report.validation.length ? "FAIL" : "PASS"}`);
    report.validation.forEach((item) => lines.push(`- ${item}`));
    return lines.join("\n");
  }

  function updateCommands() {
    const caseDir = el.caseDir.value || "path/to/case";
    el.commands.textContent = [
      `python case_editor/run_case_editor.py --case-dir "${caseDir}" report`,
      `python case_editor/run_case_editor.py --case-dir "${caseDir}" sync --dry-run`,
      `python case_editor/run_case_editor.py --case-dir "${caseDir}" sync`,
      `python -m mesh.run_mesh_tools --case-dir "${caseDir}" inspect`,
      `python geometry/unstructure_surface/run_surface_tools.py --case-dir "${caseDir}" inspect --roundtrip`,
    ].join("\n\n");
  }

  async function fetchText(url) {
    const res = await fetch(url);
    const text = await res.text();
    if (!res.ok) throw new Error(readResponseError(text, res.statusText));
    return text;
  }

  async function fetchJson(url) {
    return JSON.parse(await fetchText(url));
  }

  async function postJson(url, payload) {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const text = await res.text();
    let data = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = {};
    }
    if (!res.ok || data.ok === false) throw new Error(data.error || readResponseError(text, res.statusText));
    return data;
  }

  function readResponseError(text, fallback) {
    const value = String(text || "").trim();
    if (!value) return fallback || "Request failed";
    try {
      const data = JSON.parse(value);
      if (data.error) return data.error;
      if (data.message) return data.message;
    } catch {
      // Fall through to HTML/text cleanup.
    }
    const title = value.match(/<p>Message:\s*([^<]+)<\/p>/i);
    if (title) return title[1].trim();
    return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  }

  function cleanErrorMessage(err) {
    return readResponseError(err && err.message ? err.message : String(err), "Request failed");
  }
}());
