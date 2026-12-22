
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
const playAsset = fs.readFileSync("assets/brand/ambient-b-platform-20261008/android/store/WeatherON-Ambient-B-Play-512.png");
assert.deepEqual(png, playAsset);
console.log("Android Ambient parity: complete shared icon map, distinct place marks, layout boundary, and launcher/Play assets passed.");
