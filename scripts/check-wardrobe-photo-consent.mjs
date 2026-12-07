import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = ts.transpileModule(readFileSync("apps/mobile/src/components/WardrobePhotoRegistration.tsx", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true },
}).outputText;
const photo = { previewUri: "file:///preview.jpg" };
const savedUri = "file:///wardrobe-photos/example.jpg";
const version = "wardrobe-photo-ios-1";
const looks = { name: "셔츠", category: "top", seasons: ["summer"], purposes: ["daily"], weatherTags: ["dry"] };
const existingItem = { ...looks, id: "existing", imageUrl: savedUri };
const wait = () => new Promise(resolve => setImmediate(resolve));
const send = "사진 보내고 분석";
const save = "내 옷장에 추가";

function screen(os, existing, { fail = false, canceled = false } = {}) {
  let slot = 0;
  const slots = [];
  let effects = [];
  const react = {
    useState(initial) {
      const i = slot++;
      if (!(i in slots)) slots[i] = typeof initial === "function" ? initial() : initial;
      return [slots[i], value => { slots[i] = typeof value === "function" ? value(slots[i]) : value; }];
    },
    useRef(initial) {
      const i = slot++;
      return slots[i] ??= { current: initial };
    },
    useCallback(fn) { return fn; },
    useEffect(fn) {
      const i = slot++;
      if (!(i in slots)) {
        slots[i] = true;
        effects.push(fn);
      }
    },
    createElement(type, props, ...children) { return { type, props, children }; },
  };
  const calls = { analyze: 0, saved: [], persist: 0, preset: 0, removed: [], cancel: 0, picks: [] };
  const mocks = {
    react,
    "expo-crypto": { randomUUID: () => "example" },
    "../localization/react-native": { Platform: { OS: os }, StyleSheet: { create: x => x }, View: "View", Text: "Text", Image: "Image" },
    "../theme/tokens": { radius: {}, spacing: {} },
    "../theme/AppThemeContext": { useAppTheme: () => ({}) },
    "../theme/responsiveLayout": { useResponsiveLayout: () => ({}) },
    "../utils/outfitLabels": { getOutfitTagLabel: x => x, getWardrobeCategoryLabel: x => x },
    "../assets": { getOutfitImageSource: x => x },
    "../ambientAssets": { ambientUiIcons: {} },
    "./AppScreen": { AppScreen: "AppScreen" },
    "./AppButton": { AppButton: "AppButton" },
    "../providers/wardrobePhoto": {
      analyzeWardrobePhoto: async () => {
        calls.analyze += 1;
        if (fail) throw new Error("offline");
        return { ...looks, quality: "good", confidence: 1, issues: [], decision: "accept", policyVersion: version };
      },
      isPermanentWardrobePhotoRejection: () => false,
      pickAndPrepareWardrobePhoto: async source => { calls.picks.push(source); return canceled ? null : photo; },
      removePreparedWardrobePhoto: uri => { calls.removed.push(uri); },
      persistWardrobePhoto: async () => { calls.persist += 1; return { imageUrl: savedUri }; },
      WARDROBE_PHOTO_POLICY_VERSION: version,
    },
  };
  const exports = {};
  new Function("exports", "require", source)(exports, name => mocks[name] ?? {});
  const render = () => {
    slot = 0;
    effects = [];
    const root = exports.WardrobePhotoRegistration({
      existingItem: existing,
      onSave: async item => { calls.saved.push(item); },
      onChoosePreset: () => { calls.preset += 1; },
      onCancel: () => { calls.cancel += 1; },
    });
    effects.forEach(effect => effect());
    return root;
  };
  function getButton(label) {
    function visit(value) {
      if (!value || typeof value !== "object") return undefined;
      if (value.type === "AppButton" && value.props?.label === label) return value;
      return visit(value.props?.footer) ?? (value.children ?? []).map(visit).find(Boolean);
    }
    return visit(render());
  }
  return { calls, getButton, render, async press(label) {
    const button = getButton(label);
    assert.ok(button && !button.props.disabled, label);
    button.props.onPress();
    await wait();
  } };
}

for (const os of ["ios", "android"]) {
  for (const label of ["사진 촬영", "앨범에서 선택"]) {
    const app = screen(os);
    await app.press(label);
    assert.equal(app.calls.analyze, 0);
    assert.match(JSON.stringify(app.render()), /Cloudflare Workers AI/);
    assert.equal(app.getButton(save), undefined);
    await app.press(send);
    assert.equal(app.calls.analyze, 1);
    await app.press(save);
    assert.equal(app.calls.analyze, 1);
    assert.equal(app.calls.saved[0].imageUrl, savedUri);
  }
  const canceled = screen(os, undefined, { canceled: true });
  await canceled.press("앨범에서 선택");
  assert.equal(canceled.getButton(send), undefined);
  assert.equal(canceled.calls.analyze, 0);
  const close = screen(os);
  await close.press("앨범에서 선택");
  close.render().props.onBack();
  assert.equal(close.calls.analyze, 0);
  assert.deepEqual(close.calls.removed, [photo.previewUri]);
  const failed = screen(os, undefined, { fail: true });
  await failed.press("앨범에서 선택");
  await failed.press(send);
  assert.equal(failed.getButton(save), undefined);
  assert.equal(failed.calls.analyze, 1);
  const retry = failed.getButton(send);
  retry.props.onPress();
  retry.props.onPress();
  await wait();
  assert.equal(failed.calls.analyze, 2, "retry must be explicit and concurrent retry must not duplicate the send");
}
const ios = screen("ios");
await ios.press("앨범에서 선택");
await ios.press("사진 없이 아이템 고르기");
assert.equal(ios.calls.preset, 1);
assert.equal(ios.calls.persist, 0);
assert.equal(ios.calls.analyze, 0);
assert.deepEqual(ios.calls.removed, [photo.previewUri]);
const iosEdit = screen("ios", existingItem);
await iosEdit.press("앨범에서 선택");
await iosEdit.press("새 사진 없이 옷 정보 수정");
await iosEdit.press("변경 내용 저장");
assert.equal(iosEdit.calls.saved[0].id, existingItem.id);
assert.equal(iosEdit.calls.saved[0].imageUrl, existingItem.imageUrl);
assert.equal(iosEdit.calls.persist, 0);
assert.equal(iosEdit.calls.analyze, 0);
const android = screen("android");
await android.press("앨범에서 선택");
await android.press("보내지 않고 직접 입력");
assert.match(JSON.stringify(android.render()), /사진을 분석 서버로 보내지 않고 저장하고, 옷 정보는 직접 입력해요/);
await android.press(save);
assert.equal(android.calls.persist, 1);
assert.equal(android.calls.analyze, 0);
console.log("Wardrobe photo: both pickers, explicit send/retry, cancel, iOS existing/preset flow and Android local save passed.");
