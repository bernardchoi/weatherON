import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import ts from "typescript";
const base = "1a258866e016bef65dd794be5981b7900909bf07";
const original = file => execFileSync("git", ["show", base + ":" + file], {encoding:"utf8"});
function load(file, platform, baseline=false, cache=new Map()) {
  if(cache.has(file)) return cache.get(file);
  const exports={};cache.set(file,exports);
  const source=baseline?original(file):fs.readFileSync(file,"utf8");
  const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function("exports","require",code)(exports,id=>{
    if(id==="../localization/react-native")return {Platform:{OS:platform}};
    assert.ok(id.startsWith("."),id);
    return load(path.posix.join(path.posix.dirname(file),id+".ts"),platform,baseline,cache);
  });
  return exports;
}
const old=load("apps/mobile/src/theme/tokens.ts","android",true);
const next=load("apps/mobile/src/theme/tokens.ts","android");
const iosAmbient=load("apps/mobile/src/theme/ambientSurface.ts","ios");
const ios=load("apps/mobile/src/theme/tokens.ts","ios");
const nextAmbient=load("apps/mobile/src/theme/ambientSurface.ts","android");
function sameOldFields(a,b,label){for(const [key,value]of Object.entries(a))assert.deepEqual(b[key],value,label+"."+key);}
for(const mode of ["light","dark"])for(const reduce of [false,true])for(const dynamic of [false,true]){
  const a=old.resolveAppTheme(mode,null,reduce,dynamic),b=next.resolveAppTheme(mode,null,reduce,dynamic);
  sameOldFields(a,b,"Android "+mode+" reduce="+reduce+" dynamic="+dynamic);
  const iosTheme=ios.resolveAppTheme(mode,null,reduce,dynamic);
  assert.deepEqual(nextAmbient.ambientPalette(b),iosAmbient.ambientPalette(iosTheme));
  assert.equal(nextAmbient.ambientBaseGradient(b),iosAmbient.ambientBaseGradient(iosTheme));
  for(const screen of [nextAmbient.ambientHomeTheme(b),nextAmbient.ambientReadingTheme(b)]) {
    const palette=nextAmbient.ambientPalette(b);
    for(const key of ['background','text','muted','border','actionFill','clear','gold','onAccent'])
      assert.equal(screen[key],iosTheme[key],"Native brand "+mode+" "+key);
    assert.equal(screen.card,palette.surface);
    assert.equal(screen.wordmarkOn,palette.wordmarkOn);
    assert.equal(screen.reducedTransparency,b.reducedTransparency);
    assert.equal(screen.dynamicColorEnabled,b.dynamicColorEnabled);
  }
  for(const role of ["surfacePassive","surfaceSelected","accentTint","accentBorder","infoTint","successTint","outlineSoft","outlineStrong","imagePlaceholder","scrim","glassHighlight","glassBorder","glassBorderStrong"])
    assert.equal(next.semanticColor(b,role),old.semanticColor(a,role),"Android semantic "+role);
}
assert.deepEqual(next.appColors,old.appColors);
// The original PR's no-churn assertion applies to that revision, not every subsequent feature.
const brandRevision = file => execFileSync("git", ["show", "1a6f3958:" + file], {encoding:"utf8"});
const preserved=[
"apps/mobile/src/components/AmbientBaseFlow.tsx","apps/mobile/src/components/AmbientReadingSurface.tsx",
"apps/mobile/src/components/AmbientSurfaceBackground.tsx","apps/mobile/src/components/AmbientWeatherLayer.tsx",
"apps/mobile/src/components/AmbientTouchLayer.tsx","apps/mobile/src/components/AmbientSurfaceTexture.tsx",
"apps/mobile/src/components/HomeAmbientHost.tsx","apps/mobile/src/components/AppAmbientSurface.tsx",
"apps/mobile/src/components/WeatherBackground.tsx","apps/mobile/src/utils/ambientTouch.ts",
"apps/mobile/src/theme/responsiveLayout.ts","apps/mobile/src/navigation/AppNavigator.tsx",
"apps/mobile/src/state/useWeatherOnAppState.ts","apps/mobile/src/theme/androidMaterial.ts"
];
const subsequentlyChanged = new Set(["HomeAmbientHost.tsx", "AmbientSurfaceBackground.tsx", "AmbientWeatherLayer.tsx", "responsiveLayout.ts", "AppNavigator.tsx", "useWeatherOnAppState.ts"]);
for (const file of preserved) {
  assert.equal(brandRevision(file), original(file), file + " changed during the branding PR");
  if (!subsequentlyChanged.has(path.basename(file))) {
    assert.equal(fs.readFileSync(file,"utf8"), original(file), file + " changed outside the reviewed revisions");
  }
}
const native="apps/mobile/ios/WeatherON/LiquidGlassNavigationView.swift";
assert.equal(brandRevision(native),original(native).replace(
"UIColor(red: 35/255, green: 55/255, blue: 80/255, alpha: 1) : UIColor(red: 233/255, green: 241/255, blue: 248/255, alpha: 1)",
"UIColor(red: 26/255, green: 57/255, blue: 69/255, alpha: 1) : UIColor(red: 221/255, green: 239/255, blue: 242/255, alpha: 1)"),
"Native file may only change the opaque material colors");
const home="apps/mobile/src/screens/HomeScreen.tsx";
const styleSource=s=>s.slice(s.indexOf("const styles = StyleSheet.create("));
assert.equal(styleSource(brandRevision(home)),styleSource(original(home)),"Home styles/font sizes/spacing");
assert.equal(ios.appThemes.light.background,"#E9F6F8");
assert.equal(ios.appThemes.dark.background,"#102B38");
assert.equal(ios.appThemes.light.card, "#FFFFFF");
assert.ok(fs.readFileSync(native,"utf8").includes("UIColor(red: 26/255, green: 57/255, blue: 69/255, alpha: 1) : UIColor.white"));
console.log("PASS current iOS and Android palettes, opaque native colors, and original branding change scope.");

// Dependency lock may add SVG and its dependencies, but must not re-resolve existing packages.
const oldLock=JSON.parse(original("package-lock.json"));
const lock=JSON.parse(brandRevision("package-lock.json"));
for(const [key,value]of Object.entries(oldLock.packages)) {
  if(key==="apps/mobile") {
    const expected=JSON.parse(JSON.stringify(value));expected.dependencies["react-native-svg"]="15.15.4";
    assert.deepEqual(lock.packages[key],expected,"only SVG dependency may change mobile workspace lock");
  } else assert.deepEqual(lock.packages[key],value,"existing package lock preserved: "+key);
}
const currentLock = JSON.parse(fs.readFileSync("package-lock.json","utf8"));
assert.equal(currentLock.packages["node_modules/react-native-svg"].version, currentLock.packages["apps/mobile"].dependencies["react-native-svg"]);
const component=fs.readFileSync("apps/mobile/src/components/IosHomeWordmark.tsx","utf8");
assert.ok(component.includes('width = 180'));
assert.ok(component.includes('width={width} height={30}'));
assert.ok(component.includes('preserveAspectRatio="xMinYMid meet"'));
assert.ok(component.includes('accessibilityLabel="WeatherON"'));
assert.ok(fs.readFileSync(home,"utf8").includes('Platform.OS === "ios"\n  ? require("../components/IosHomeWordmark")'));
console.log("PASS selected02 SVG is lazily evaluated on iOS only; 180x30 slot and accessibility identity; existing lock entries unchanged.");
