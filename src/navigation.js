// Browser entries contain only an opaque tab id and an index.
export function navigation(read, restore, canLeave) {
  const h = window.history,
    tab = crypto.randomUUID(),
    stack = [];
  let index = 0,
    undo = false;
  h.scrollRestoration = "manual";
  const write = (replace) =>
    h[replace ? "replaceState" : "pushState"]({ tab, index }, "");
  function save() {
    stack[index] = { ...read(), y: scrollY };
  }
  save();
  write(true);
  function move(route, replace = false) {
    if (!canLeave(route)) return false;
    save();
    if (!replace) {
      index++;
      stack.length = index;
    }
    stack[index] = route;
    write(replace);
    restore(route, false);
    return true;
  }
  function back(count = 1) {
    if (index) h.go(-Math.min(index, typeof count === "number" ? count : 1));
    else move({ page: 0 }, true);
  }
  window.addEventListener("popstate", (e) => {
    if (undo) {
      undo = false;
      return;
    }
    const to = e.state?.tab === tab ? e.state.index : 0;
    const target = stack[to] || { page: 0 };
    if (!canLeave(target)) {
      undo = true;
      h.go(index - to);
      return;
    }
    save();
    const previous = index;
    index = to;
    restore(target, to < previous);
  });
  return { move, back };
}
