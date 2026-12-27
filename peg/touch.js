const stage = $("stage"),
  panelPage = document.querySelector("aside");
const mobile = () => getComputedStyle($("up")).display !== "none";
window.addEventListener(
  "scroll",
  () => {
    document.querySelector("nav").style.visibility =
      mobile() && scrollY > innerHeight * 0.55 ? "hidden" : "";
  },
  { passive: true },
);
const turned = () => stage.classList.contains("turned");
const axes = (x, y) => (turned() ? [y, -x] : [x, y]);
let autoTurn = true;
function orient() {
  stage.classList.toggle(
    "turned",
    mobile() && innerHeight > innerWidth * 1.24 && autoTurn && b.w > b.h,
  );
}
orient();
window.addEventListener("resize", orient);
new MutationObserver(() => {
  if (boardSize !== $("size").textContent) {
    boardSize = $("size").textContent;
    orient();
  }
}).observe($("size"), { childList: true });
actions.turn = () => {
  autoTurn = stage.classList.toggle("turned");
};
actions.down = () =>
  window.scrollTo({
    top: document.documentElement.scrollHeight,
    behavior: "smooth",
  });
actions.up = () => window.scrollTo({ top: 0, behavior: "smooth" });
// The draw loop updates the size text; keep a manual orientation until the board changes.
let boardSize = $("size").textContent;
function pinch(el, read, apply) {
  const points = new Map();
  let initial,
    scrolling = false,
    first;
  const pair = () => {
    const [[x, y], [u, v]] = [...points.values()];
    return [(x + u) / 2, (y + v) / 2, Math.max(1, Math.hypot(x - u, y - v))];
  };
  el.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType !== "touch") return;
      points.set(e.pointerId, [e.clientX, e.clientY]);
      el.setPointerCapture(e.pointerId);
      if (points.size === 1) {
        first = [e.clientX, e.clientY, scrollY];
        return;
      }
      e.stopImmediatePropagation();
      scrolling = false;
      if (points.size === 2) initial = [...pair(), ...read()];
    },
    true,
  );
  el.addEventListener(
    "pointermove",
    (e) => {
      if (!points.has(e.pointerId)) return;
      points.set(e.pointerId, [e.clientX, e.clientY]);
      if (initial) {
        e.stopImmediatePropagation();
        if (points.size !== 2) return;
        const [x, y, d] = pair(),
          [x0, y0, d0, s, ox, oy] = initial;
        const [dx, dy] = axes(x - x0, y - y0);
        apply((s * d) / d0, ox + dx, oy + dy);
        return;
      }
      const dx = e.clientX - first[0],
        dy = e.clientY - first[1];
      if (
        !scrolling &&
        mobile() &&
        !document.body.classList.contains("big") &&
        Math.abs(dy) > 18 &&
        Math.abs(dy) > Math.abs(dx) * 2 &&
        el.dataset.zoomed !== "yes" &&
        !mode
      ) {
        scrolling = true;
        read();
      }
      if (scrolling) {
        e.stopImmediatePropagation();
        window.scrollTo(0, first[2] - dy);
      }
    },
    true,
  );
  function end(e) {
    if (!points.delete(e.pointerId)) return;
    if (initial || scrolling) e.stopImmediatePropagation();
    if (!points.size) {
      if (scrolling)
        window.scrollTo({
          top:
            scrollY > innerHeight * 0.18
              ? document.documentElement.scrollHeight
              : 0,
          behavior: "smooth",
        });
      initial = null;
      scrolling = false;
    }
  }
  for (const t of ["pointerup", "pointercancel", "lostpointercapture"])
    el.addEventListener(t, end, true);
}
pinch(
  svg,
  () => {
    drag = null;
    const u = Math.hypot(svg.getScreenCTM().a, svg.getScreenCTM().b);
    return [z, -pan[0] * u, -pan[1] * u];
  },
  (s, x, y) => {
    z = Math.max(1, Math.min(12, s));
    view();
    const u = Math.hypot(svg.getScreenCTM().a, svg.getScreenCTM().b);
    pan = z === 1 ? [0, 0] : [-x / u, -y / u];
    view();
  },
);
document.addEventListener("click", (e) => {
  if (!mobile()) return;
  const target = e.target.closest("button");
  const a = target?.dataset.a || target?.id || "";
  if (/^(part\d+|wire\d+|net\d+|move|jump|bare|full)$/.test(a)) actions.up();
});
