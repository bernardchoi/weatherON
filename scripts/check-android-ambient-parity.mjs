
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import ts from "typescript";

const source = p => fs.readFileSync("apps/mobile/src/" + p, "utf8");
function loadTs(p, requires) {
  const result = { exports: {} };
  vm.runInNewContext(ts.transpileModule(source(p), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, {
    exports: result.exports,
    require: key => key in requires ? requires[key] : key.endsWith(".png") ? key : {},
  });
  return result.exports;
}

function loadUi(platform) {
  const rn = { Platform: { OS: platform } };
  const ambient = loadTs("ambientAssets.ts", { "./filledV3Assets": {} });
  return loadTs("assets.ts", { "react-native": rn, "./ambientAssets": ambient });
}

const ios = loadUi("ios");
const android = loadUi("android");
assert.deepEqual(Object.keys(ios.uiIconAssets).sort(), Object.keys(android.uiIconAssets).sort());
assert.notEqual(ios.brandAssets.iconPrimary, android.brandAssets.iconPrimary);
for (const [name, asset] of Object.entries(android.uiIconAssets)) {
  assert.ok(asset.includes("/filled-surface-v3-20261015/") || asset.includes("/android-ambient-ui/"), name);
  const file = path.resolve("apps/mobile/src", asset);
  assert.ok(fs.existsSync(file), file);
  const png = fs.readFileSync(file);
  assert.equal(png.toString("hex", 0, 8), "89504e470d0a1a0a");
  assert.ok(png.readUInt32BE(16) >= 96 && png.readUInt32BE(20) >= 96, file);
}
const distinct = Object.entries(android.uiIconAssets).filter(([name]) => name.startsWith("place"));
assert.equal(new Set(distinct.map(([, asset]) => asset)).size, distinct.length);
const navigator = source("navigation/AppNavigator.tsx");
assert.ok(navigator.includes('const native = Platform.OS === "ios" || Platform.OS === "android"'));
assert.ok(navigator.includes('const readingAmbient = native && ambientReadingRouteIds.includes(route)'));
assert.ok(navigator.includes('fullHomeAmbient && Platform.OS === "android") ? ambientReadingTheme'));
assert.ok(navigator.includes('enabled={native && !launchVisible}'));
assert.ok(navigator.includes('useSideNavigation = native && navigationContainer.useSideNavigation && showPrimaryNavigation'));
assert.match(source("components/AmbientSurfaceBackground.tsx"), /android && moving && !scrolling && !theme.reducedTransparency/);
const destinationList = source("screens/DestinationListScreen.tsx");
assert.match(destinationList, /const visibleCards = ambient && selectedCard/);
assert.doesNotMatch(destinationList, /visibleCards\.some\([^\n]+\) \? <GoogleMapsAttribution/);
const summary = destinationList.slice(destinationList.indexOf("function AmbientDestinationSummary("), destinationList.indexOf("function DestinationCard("));
assert.match(summary, /const attribution = Platform\.OS === "android"\s+\? <GoogleMapsAttribution provider=\{item\.place\.provider === "google" \? "google" : item\.routeProvider\}/);
assert.equal((summary.match(/\{content\}\{attribution\}/g) ?? []).length, 2);
assert.match(source("screens/WeatherDetailScreen.tsx"), /<AdaptiveFactGrid/);

const manifest = fs.readFileSync("apps/mobile/android/app/src/main/AndroidManifest.xml", "utf8");
const plugin = fs.readFileSync("apps/mobile/plugins/withWeatheronAndroidAmbientIcon.js", "utf8");
for (const [attribute, resource] of [["icon", "weatheron_ambient_launcher"], ["roundIcon", "weatheron_ambient_launcher_round"]]) {
  assert.ok(manifest.includes('android:' + attribute + '="@mipmap/' + resource + '"'));
  assert.ok(plugin.includes('["android:' + attribute + '"] = "@mipmap/' + resource + '"'));
  assert.ok(plugin.includes('name="' + resource + '">@mipmap/ic_launcher</item>'));
}
const png = fs.readFileSync("assets/store/android-app-icon-512.png");
assert.equal(png.readUInt32BE(16), 512);
assert.equal(png.readUInt32BE(20), 512);
assert.ok(png.length < 1024*1024);
const playAsset = fs.readFileSync("assets/brand/ambient-ab/play-512.png");
assert.deepEqual(png, playAsset);

// Expo can regenerate native resources, so validate the source as well as
// the checked-in fallback. An older icon must not reappear on prebuild.
const expo = JSON.parse(fs.readFileSync("apps/mobile/app.json", "utf8")).expo;
const iosRoot = "apps/mobile/ios/WeatherON";
const composer = iosRoot + "/WeatherON-Ambient-B.icon";
const layers = JSON.parse(fs.readFileSync(composer + "/icon.json", "utf8")).groups.flatMap(group => group.layers);
assert.equal(expo.icon, expo.ios.icon.light);
assert.equal(path.resolve("apps/mobile/src", android.brandAssets.iconPrimary), path.resolve("apps/mobile", expo.android.icon));
assert.equal(layers.length, 5);
assert.match(fs.readFileSync(iosRoot + ".xcodeproj/project.pbxproj", "utf8"), /ASSETCATALOG_COMPILER_APPICON_NAME = "WeatherON-Ambient-B"/);
for (const mode of ["light", "dark"]) {
  const light = mode === "light";
  const fallback = fs.readFileSync(path.join("apps/mobile", expo.ios.icon[mode]));
  assert.deepEqual([fallback.readUInt32BE(16), fallback.readUInt32BE(20), fallback[25]], [1024, 1024, 2], "RGB without alpha");
  const file = light ? "App-Icon-1024x1024@1x.png" : "App-Icon-Dark-1024x1024@1x.png";
  assert.deepEqual(fallback, fs.readFileSync(iosRoot + "/Images.xcassets/AppIcon.appiconset/" + file));
  const drawable = "assets/brand/ambient-ab/android/res/" + (light ? "drawable" : "drawable-night");
  for (const layer of layers) {
    const isBackground = layer.name === "00-background";
    const xml = fs.readFileSync(drawable + "/weatheron_ambient_b_" + (isBackground ? "background" : "foreground") + ".xml", "utf8");
    const { value } = layer["fill-specializations"].find(s => (s.appearance ?? "light") === mode);
    const stops = value["linear-gradient"];
    assert.equal(stops.length, 2);
    for (const stop of stops) {
      const components = stop.split(":")[1].split(",").map(Number);
      assert.equal(components.pop(), 1);
      const hex = components.map(c => Math.round(c * 255).toString(16).padStart(2, "0")).join("");
      assert.ok(xml.includes("#" + hex), layer.name + " " + mode + " gradient");
    }
    if (!isBackground) {
      const svg = fs.readFileSync(composer + "/Assets/" + layer["image-name"], "utf8");
      assert.ok(xml.includes(svg.match(/ d="([^"]+)"/)[1]), layer.name + " path");
    }
  }
}
console.log("Android Ambient parity: shared map, place marks, layout, day/night launcher gradients and Play assets passed.");
