import fs from "node:fs";
import assert from "node:assert/strict";
import ts from "typescript";

const read = path => fs.readFileSync(`apps/mobile/src/${path}.tsx`, "utf8");
const jsx = (type, props, ...children) => ({ type, props: props ?? {}, children });
const exports = {};
const platform = { OS: "ios" };
let language, name, opened;
const react = { createElement: jsx, useContext: () => ({ language }) };
const code = ts.transpileModule(read("components/ProviderAttribution"), {
  compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
}).outputText;
new Function("exports", "require", code)(exports, id => {
  if (id === "react") return react;
  if (id === "react-native") return {
    Image: "Image", Text: "Text", View: "View", Pressable: "Pressable", Platform: platform,
    Linking: { openURL: url => { opened = url; } },
  };
  if (id.includes("LocalizationProvider")) return {};
  if (id.includes("AppThemeContext")) return { useAppTheme: () => ({ name, muted: "#adc4cc" }) };
  if (id.includes("googleMapsContent")) return {};
  if (id.endsWith(".png")) return id;
  throw Error(`Unexpected import: ${id}`);
});
for (const source of [undefined, "fallback", "kma", "open-meteo"]) {
  assert.equal(exports.WeatherAttributionFooter({ appleSource: source }), null);
}
for (language of ["ko", "ja", "en"]) for (name of ["light", "dark"]) {
  const onLayout = () => {};
  const component = exports.WeatherAttributionFooter({ appleSource: "weatherkit", appleModified: true, openMeteoTimezone: true, onLayout });
  const footer = component.type(component.props);
  assert.equal(footer.props.style.marginTop, 4);
  assert.equal(footer.props.onLayout, onLayout);
  const [brandRow, caption] = footer.children;
  assert.equal(brandRow.props.style.flexWrap, "wrap");
  assert.equal(caption.props.numberOfLines, undefined);
  assert.ok(caption.children.join("").includes("Open-Meteo"));
  assert.ok(caption.children.join("").includes("Apple"));
  const [openMeteo, credit] = brandRow.children;
  const timezone = openMeteo.type(openMeteo.props);
  assert.equal(timezone.props.style.flexWrap, "wrap");
  assert.equal(timezone.children[0], null);
  for (const [index, label, url] of [
    [1, "Open-Meteo", "https://open-meteo.com/"],
    [2, "CC BY 4.0", "https://creativecommons.org/licenses/by/4.0/"],
  ]) {
    const link = timezone.children[index];
    assert.equal(link.props.accessibilityRole, "link");
    assert.equal(link.props.style.minHeight, 44);
    assert.equal(link.children[0].children[0], label);
    link.props.onPress();
    assert.equal(opened, url);
  }
  const [link] = credit.type(credit.props).children;
  assert.equal(link.props.accessibilityRole, "link");
  assert.equal(link.props.style.minHeight, 44);
  assert.equal(link.children[0].props.style.height, 14);
  assert.ok(link.children[0].props.source.endsWith(`apple-weather-${name}.png`));
  link.props.onPress();
  assert.equal(opened, "https://developer.apple.com/weatherkit/data-source-attribution/");
  assert.equal(exports.AppleWeatherAttribution({ source: "weatherkit" }).children[1], false);
}

platform.OS = "android";
const nonIos = exports.WeatherAttributionFooter({ appleSource: "weatherkit", appleModified: true, openMeteoTimezone: true });
assert.equal(nonIos.props.style.marginTop, "auto");
assert.ok(nonIos.children[0].type(nonIos.children[0].props).children[0]);
assert.ok(nonIos.children[1].type(nonIos.children[1].props).children[1]);
platform.OS = "ios";

const appleOnly = exports.WeatherAttributionFooter({ appleSource: "weatherkit" });
assert.equal(appleOnly.children[0], null);
const meteoOnly = exports.WeatherAttributionFooter({ openMeteoTimezone: true });
assert.equal(meteoOnly.children[1], null);

for (const [screen, scrollEnd] of [
  ["HomeScreen", "</AmbientHomeScrollView>"], ["DestinationListScreen", "</ScrollView>"],
  ["DestinationCareScreen", "</ScrollView>"], ["DestinationGuideScreen", "</ScrollView>"],
  ["WeatherDetailScreen", "</ScrollView>"],
]) {
  const source = read(`screens/${screen}`);
  assert.match(source, new RegExp(`<WeatherAttributionFooter[^]*?openMeteoTimezone[^]*?/>[^<>]*${scrollEnd}`), `${screen}: source links are the final scroll content`);
  assert.equal((source.match(/<WeatherAttributionFooter\b/g) ?? []).length, 1);
  assert.doesNotMatch(source, /<OpenMeteoTimezoneAttribution\b/);

}
for (const screen of ["OutfitScreen", "OutfitDetailScreen", "IosRainForecastScreen"]) {
  assert.match(read(`screens/${screen}`), /scrollFooter=\{<AppleWeatherFooter\b/);
}
assert.match(read("components/AppScreen"), /\{scrollFooter\}\s*<\/ScrollView>/);
console.log("PASS: shared Apple Weather and Open-Meteo footers, legal links, touch targets, locales and conditional providers.");
