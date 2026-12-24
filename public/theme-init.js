// Blocking by design: set the canvas color before the app or stylesheet paints.
(() => {
  let mode;
  try {
    mode = localStorage.getItem("Praxis:theme");
  } catch {}
  const dark =
    mode === "dark" ||
    (mode !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  const root = document.documentElement;
  root.classList.toggle("dark", dark);
  root.style.backgroundColor = dark ? "#111e21" : "#f4f6f4";
  root.style.colorScheme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]').content = dark
    ? "#1d3033"
    : "#ffffff";
})();
