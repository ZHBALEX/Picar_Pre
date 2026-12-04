// Sidebar sorting needs pointer coordinates even when the browser captures a
// touch or suppresses native HTML drag-and-drop in an embedded browser.
window.PicarPointerDrag = {
  bind(container, { source, over, drop, clear }) {
    let gesture = null;
    let suppressClick = false;
    let scrollFrame = 0;
    const sidebar = container.closest(".sidebar");

    function hit(event) {
      const element = document.elementFromPoint(event.clientX, event.clientY);
      return element && container.contains(element) ? element : null;
    }

    function scroll() {
      scrollFrame = 0;
      if (!gesture?.active || !sidebar) return;
      const { last, element } = gesture;
      const rect = sidebar.getBoundingClientRect();
      if (last.clientX < rect.left || last.clientX > rect.right) return;
      const edge = 28;
      const dy = last.clientY < rect.top + edge ? -9 : last.clientY > rect.bottom - edge ? 9 : 0;
      if (!dy) return;
      const before = sidebar.scrollTop;
      sidebar.scrollTop += dy;
      if (sidebar.scrollTop !== before) {
        over(element, hit(last), last);
        scrollFrame = requestAnimationFrame(scroll);
      }
    }

    function finish(event, commit) {
      if (!gesture || (event?.pointerId != null && event.pointerId !== gesture.id)) return;
      const { element, id, active } = gesture;
      gesture = null;
      cancelAnimationFrame(scrollFrame);
      scrollFrame = 0;
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", end, true);
      window.removeEventListener("pointercancel", cancel, true);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", keydown);
      if (container.hasPointerCapture(id)) container.releasePointerCapture(id);
      if (active) {
        suppressClick = true;
        element.classList.remove("picar-drag-source");
        try {
          if (commit && container.contains(element)) drop(element, hit(event), event);
        } finally {
          clear();
        }
      }
    }

    function move(event) {
      if (event.pointerId !== gesture?.id) return;
      if (!container.contains(gesture.element)) return finish(event, false);
      if (!gesture.active) {
        if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < 4) return;
        gesture.active = true;
        container.setPointerCapture(event.pointerId);
        gesture.element.classList.add("picar-drag-source");
      }
      event.preventDefault();
      gesture.last = event;
      over(gesture.element, hit(event), event);
      if (!scrollFrame && sidebar) scrollFrame = requestAnimationFrame(scroll);
    }

    function end(event) { finish(event, true); }
    function cancel(event) { finish(event, false); }
    function keydown(event) { if (event.key === "Escape") finish(null, false); }

    container.addEventListener("pointerdown", event => {
      if (!event.isPrimary || event.button !== 0 || gesture) return;
      suppressClick = false;
      const element = source(event.target, event);
      if (!element) return;
      gesture = { element, id: event.pointerId, x: event.clientX, y: event.clientY, active: false };
      window.addEventListener("pointermove", move, { capture: true, passive: false });
      window.addEventListener("pointerup", end, true);
      window.addEventListener("pointercancel", cancel, true);
      window.addEventListener("blur", cancel);
      window.addEventListener("keydown", keydown);
    });
    container.addEventListener("dragstart", event => {
      if (gesture) event.preventDefault();
    }, true);
    container.addEventListener("click", event => {
      if (!suppressClick || event.detail === 0) return;
      suppressClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
  },
};
