// Run with Node and Inkscape 1.4. Icon Composer owns the paths, layer order
// and sRGB endpoints. Keep masks outside the artwork for both app stores.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const root = join(import.meta.dirname, "..");
const ios = join(root, "apps/mobile/ios/WeatherON");
const composer = join(ios, "WeatherON-Ambient-B.icon");
const output = join(root, "assets/brand/ambient-ab");
const icon = JSON.parse(readFileSync(join(composer, "icon.json")));
const layers = icon.groups.flatMap(group => group.layers).reverse();

// Light falls from the upper left in the static artwork. Coordinates are in
// the 1000-unit source SVG, before the launcher's adaptive safe-zone transform.
const light = {
  "00-background": [240, 0, 730, 1000],
  "10-sun": [592, 176, 779, 475],
  "20-cloud": [365, 285, 510, 700],
  "30-fold-under": [265, 700, 276, 751],
  "40-fold": [508, 613, 585, 808],
};
// Preserve saturation through the middle of a static gradient where the
// dynamic glass material normally supplies the reflected light.
const midtones = {
  "10-sun": { light: "#FFCA02", dark: "#FFD000" },
  "20-cloud": { light: "#008DD7", dark: "#D2EBFB" },
  "40-fold": { light: "#33E4C8", dark: "#34E8D5" },
};

function color(value) {
  const [r, g, b, a] = value.replace("extended-srgb:", "").split(",").map(Number);
  assert.equal(a, 1);
  return "#" + [r, g, b].map(c => Math.round(c * 255).toString(16).padStart(2, "0")).join("");
}

function artwork(appearance) {
  return layers.map(layer => {
    const { name } = layer;
    const svg = readFileSync(join(composer, "Assets", layer["image-name"]), "utf8");
    const path = name === "00-background" ? "M0 0H1000V1000H0Z" : svg.match(/ d="([^"]+)"/)[1];
    const { value } = layer["fill-specializations"].find(s => (s.appearance ?? "light") === appearance);
    const [start, end] = value["linear-gradient"].map(color);
    return { name, path, start, mid: midtones[name]?.[appearance], end, coords: light[name] };
  });
}

function writeVector(folder, kind, shapes) {
  const adaptive = kind === "foreground" ? 'android:translateX="16" android:translateY="16" android:scaleX="0.076" android:scaleY="0.076"' : 'android:scaleX="0.108" android:scaleY="0.108"';
  const paths = shapes.map(({ path, start, mid, end, coords: [x, y, x2, y2] }) => `    <path android:pathData="${path}">
      <aapt:attr name="android:fillColor">
        <gradient android:type="linear" android:startX="${x}" android:startY="${y}" android:endX="${x2}" android:endY="${y2}"
          android:startColor="${start}"${mid ? ` android:centerColor="${mid}"` : ""} android:endColor="${end}" />
      </aapt:attr>
    </path>`);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `weatheron_ambient_b_${kind}.xml`), `<vector xmlns:android="http://schemas.android.com/apk/res/android" xmlns:aapt="http://schemas.android.com/aapt"
    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
  <group ${adaptive}>
${paths.join("\n")}
  </group>
</vector>
`);
}

function render(shapes, filename, size, transparent = false) {
  // Static exports simulate a fine lit edge and a single shadow behind
  // the symbol. The .icon uses native specular lighting and group shadows.
  const fills = shapes.map(({ name, start, mid, end, coords: [x, y, x2, y2] }) =>
    `<linearGradient id="g-${name}" gradientUnits="userSpaceOnUse" x1="${x}" y1="${y}" x2="${x2}" y2="${y2}">
      <stop stop-color="${start}"/>
      ${mid ? `<stop offset=".5" stop-color="${mid}"/>` : ""}
      <stop offset="1" stop-color="${end}"/>
    </linearGradient>`);
  const [background, ...symbol] = shapes.map(({ path, name }) =>
    `<path d="${path}" fill="url(#g-${name})"/>`);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="0 0 1000 1000">
    <defs>${fills.join("")}
      <filter id="blur" x="-20%" y="-30%" width="140%" height="160%"><feGaussianBlur stdDeviation="24"/></filter>
      <linearGradient id="edge" x1="0%" y1="0%" x2="30%" y2="100%">
        <stop stop-color="white"/><stop offset=".3" stop-color="white" stop-opacity=".87"/>
        <stop offset=".8" stop-color="white" stop-opacity=".12"/>
        <stop offset="1" stop-color="white" stop-opacity="0"/>
      </linearGradient>
    </defs>
    ${transparent ? "" : background}
    <g fill="#004C71" filter="url(#blur)" opacity=".22" transform="translate(0 25)">
      ${shapes.slice(1).map(s => `<path d="${s.path}"/>`).join("")}
    </g>
    <g stroke="url(#edge)" stroke-width="4" stroke-linejoin="round">${symbol.join("")}</g>
  </svg>`;
  execFileSync("inkscape", ["--pipe", "--export-type=png", "--export-overwrite",
    `--export-width=${size}`, `--export-height=${size}`, `--export-filename=${filename}`,
    "--export-png-color-mode=" + (transparent || size === 512 ? "RGBA_8" : "RGB_8")
  ], { input: svg });
}

for (const mode of ["light", "dark"]) {
  const shapes = artwork(mode);
  const folder = join(output, "android/res", mode === "light" ? "drawable" : "drawable-night");
  writeVector(folder, "background", shapes.slice(0, 1));
  writeVector(folder, "foreground", shapes.slice(1));
  const filename = join(output, `icon-${mode}-1024.png`);
  render(shapes, filename, 1024);
  const suffix = mode === "dark" ? "-Dark" : "";
  copyFileSync(filename, join(ios, "Images.xcassets/AppIcon.appiconset", `App-Icon${suffix}-1024x1024@1x.png`));
  render(shapes, join(output, `mark-${mode}.png`), 512, true);
  if (mode === "light") {
    const play = join(output, "play-512.png");
    render(shapes, play, 512);
    copyFileSync(play, join(root, "assets/store/android-app-icon-512.png"));
  }
}
