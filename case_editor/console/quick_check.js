(function () {
  const byId = id => document.getElementById(id);
  const dialog = byId("checkDialog"), image = byId("checkImage"), status = byId("checkStatus");
  const copy = byId("copyCheck"), save = byId("saveCheck");
  let url, blob, filename, request;
  dialog.addEventListener("close", () => {
    request?.abort();
    if (url) URL.revokeObjectURL(url);
    url = null;
    blob = null;
    image.removeAttribute("src");
  });
  byId("quickCheck").onclick = async () => {
    dialog.showModal();
    image.hidden = true;
    copy.disabled = save.disabled = true;
    byId("checkText").textContent = "";
    status.textContent = "Reading saved solver inputs and grid coordinates…";
    const current = request = new AbortController();
    try {
      const response = await fetch("/api/quick-check", {method: "POST", signal: current.signal,
        headers: {"Content-Type": "application/json"}, body: JSON.stringify({case_dir: byId("caseDir").value.trim()})});
      const sheet = await response.json();
      if (!response.ok) throw Error(sheet.error || "Quick check failed");
      if (current.signal.aborted) return;
      blob = new Blob([Uint8Array.from(atob(sheet.png), char => char.charCodeAt(0))], {type:"image/png"});
      image.src = url = URL.createObjectURL(blob);
      filename = sheet.case + "_quick_check.png";
      image.hidden = false;
      copy.disabled = !(navigator.clipboard?.write && window.ClipboardItem);
      save.disabled = false;
      status.textContent = sheet.issues.length ? sheet.issues.join(" · ") : "Saved inputs checked. No issues reported.";
      if (copy.disabled) status.textContent += " Use Download PNG in this browser.";
      byId("checkText").textContent = [sheet.case, ...sheet.settings.map(row => row.join("   ")),
        "Axis / nodes / domain / dense extent / intervals / spacing", ...sheet.grid.map(row => row.join("   ")),
        "Face / velocity code / velocity / pressure code / pressure", ...sheet.boundaries.map(row => row.join("   "))].join("\n");
    } catch (error) {
      if (!current.signal.aborted) status.textContent = error.message;
    }
  };
  copy.onclick = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({"image/png":blob})]);
      status.textContent = "Figure copied.";
    } catch (error) { status.textContent = "Clipboard unavailable. Use Download PNG. " + error.message; }
  };
  save.onclick = () => {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
  };
})();
