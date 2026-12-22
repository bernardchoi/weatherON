import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

// Execute screen actions with native controls as inert JSX nodes. No device account is used.
const flatten = styles => Object.assign({}, ...[styles].flat(Infinity).filter(Boolean));
function nodes(tree) {
  if (!tree || typeof tree !== "object") return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return [tree, ...nodes(tree.children)];
}
const dimensions = { width: 320, fontScale: 1, screenHorizontalPadding: 16 };
let state;
const useState = initial => [state === undefined ? initial : state, next => { state = next; }];
function load(component, file) {
  const ast = ts.createSourceFile(file, readFileSync("apps/mobile/src/" + file + ".tsx", "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const src = ast.statements.filter(n => !ts.isImportDeclaration(n)).map(n => n.getText(ast).replace(/^export /, "")).join("\n");
  const code = ts.transpileModule(src, { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText;
  return vm.runInNewContext(code + "\n" + component, {
    React: { useState, createElement: (type, props, ...children) => ({type, props: props ?? {}, children}) },
    useState, useReducedMotion: () => true, useAppTheme: () => ({}),
    useWindowDimensions: () => dimensions, useResponsiveLayout: () => dimensions,
    Platform: { OS: "android" }, StyleSheet: { create: x => x },
    uiIconAssets: {}, ambientScreenIconOverrides: {}, ambientUiIcons: {}, spacing: {}, radius: {}, pageStyles: {},
    ...Object.fromEntries(["AppScreen","View","Text","Image","Modal","Pressable","FeedbackPressable","ScrollView","ProviderBrandIcon","ActivityIndicator"].map(key => [key,key])),
    useConfirmedOptionFeedback: () => ({request() {}}), androidMaterialRipple() {}, androidMaterialSurface() {}, androidMaterialColor: (_, role) => role,
  });
}

const segment = load("SegmentControl", "screens/GlobalSettingsScreen");
for (const fontScale of [1, 1.3, 1.6, 2]) {
  dimensions.fontScale = fontScale;
  let selected;
  const options = ["System","Light","Dark"].map(label => ({label, active: label === "Dark", onPress: () => { selected = label; }}));
  const render = () => segment({label:"Theme", options, fullWidth:true});
  for (const width of [145, 420, 145]) {
    render().props.onLayout({nativeEvent:{layout:{width}}});
    const control = render();
    assert.equal(flatten(control.props.style).flexDirection, width === 145 ? "column" : "row");
    const buttons = nodes(control).filter(n => n.type === "FeedbackPressable");
    assert.deepEqual(buttons.map(n => n.props.accessibilityState.selected), [false,false,true]);
    assert.ok(buttons.every(n => flatten(n.props.style).minHeight >= 48));
    buttons[1].props.onPress();
    assert.equal(selected, "Light");
  }
}
const account = load("AccountManagementScreen", "screens/AccountManagementScreen");
for (const provider of ["google", "kakao", "naver", "line", undefined]) {
  state = undefined;
  let calls = 0;
  const render = (accountAuthStatus = "authenticated") => account({
    accountLinked:true, termsRequiredAccepted:true, accountProfile:{provider}, accountAuthStatus,
    onDeleteAccount:async () => { calls++; }, onSignOutAccount:async () => { throw Error("unexpected sign-out"); },
  });
  const profile=nodes(render());
  assert.equal(profile.find(n => n.type === "ProviderBrandIcon")?.props.provider, provider);
  if (!provider) assert.ok(profile.some(n => n.children.includes("연결된 계정")));
  const open = profile.find(n => n.props.accessibilityLabel === "회원 탈퇴");
  open.props.onPress();
  const modal = nodes(render()).find(n => n.type === "Modal");
  assert.ok(modal.props.visible);
  assert.equal(modal.props.animationType, "none");
  const scroll = nodes(modal).find(n => n.type === "ScrollView");
  assert.ok(scroll);
  const buttons = nodes(scroll).filter(n => n.type === "Pressable");
  assert.equal(buttons.length, 2);
  assert.ok(buttons.every(n => flatten(n.props.style).minHeight >= 48));
  assert.ok(nodes(scroll).some(n => n.type === "Text" && n.children[0]?.includes("되돌릴 수 없어요")));
  modal.props.onRequestClose();
  assert.equal(state, null);
  assert.equal(calls, 0);
  open.props.onPress();
  const processing = nodes(render("signing-out")).find(n => n.type === "Modal");
  processing.props.onRequestClose();
  assert.equal(state, "delete");
  assert.ok(nodes(processing).filter(n => n.type === "Pressable").every(n => n.props.disabled));
  buttons[1].props.onPress();
  assert.equal(calls, 1);
}
const panel = load("WeatherStatusPanel","components/WeatherStatusPanel");
let retried = 0, mode;
const actions = nodes(panel({status:"error",retryable:true,onRetry:()=>retried++,onSetMode:value=>mode=value})).filter(n=>n.type==="Pressable");
assert.equal(actions.length,2);
for(const action of actions) {
  assert.ok(flatten(action.props.style).minHeight >= 48);
  action.props.onPress();
}
assert.equal(retried,1);
assert.equal(mode,"fallback");
console.log("Android settings: option resizing, account confirmation and cancellation, weather retry and fallback actions passed.");
