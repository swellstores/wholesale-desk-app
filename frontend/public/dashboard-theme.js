// Draws the page in what the dashboard shows: light, dark, or a theme with colors, fonts and corners of its own, also
// when it changes while the page is open. The message stays in window.swellTheme for Swell UI and dates
// (components/admin/theme.ts).
const root = document.documentElement;
let drawn = [];

function show({ scheme, dashboard = "", ui = {} }) {
  root.dataset.theme = scheme;
  root.dataset.dashboard = dashboard;
  // what this theme leaves out goes back to the standard look (/.swell/ui/v1/dashboard.css)
  for (const name of drawn) root.style.removeProperty(name);
  // on a canvas that isn't the standard one, what has no card of its own gets one (app/globals.css)
  const standard = getComputedStyle(root).getPropertyValue("--swell-dashboard-canvas");
  root.toggleAttribute("data-own-canvas", (ui.tokens?.canvas ?? standard) !== standard);
  drawn = Object.keys(ui.tokens ?? {}).map((name) => `--swell-dashboard-${name}`);
  for (const [name, value] of Object.entries(ui.tokens ?? {})) root.style.setProperty(`--swell-dashboard-${name}`, value);

  const fonts = ui.fonts?.startsWith("https://fonts.googleapis.com/") ? ui.fonts : "";
  const link = document.getElementById("theme-fonts");
  if ((link?.getAttribute("href") ?? "") === fonts) return;
  link?.remove();
  if (fonts) document.head.append(Object.assign(document.createElement("link"), { id: "theme-fonts", rel: "stylesheet", href: fonts }));
}

addEventListener("message", ({ source, data }) => {
  // only the page around this one, the dashboard
  if (source !== parent || data?.type !== "swell:theme") return;
  window.swellTheme = data;
  show(data);
  dispatchEvent(new Event("swell-theme"));
});
parent.postMessage({ type: "swell:theme:get" }, "*");
