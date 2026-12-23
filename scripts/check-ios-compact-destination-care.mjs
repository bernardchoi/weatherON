import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const src = readFileSync("apps/mobile/src/screens/DestinationCareScreen.tsx", "utf8");
const ast = ts.createSourceFile("DestinationCareScreen.tsx", src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function find(predicate, node = ast) {
  return predicate(node) ? node : ts.forEachChild(node, child => find(predicate, child));
}
const variable = key => find(n => ts.isVariableDeclaration(n) && n.name.getText(ast) === key)?.initializer?.getText(ast);
const evaluate = (value, bindings) => new Function(...Object.keys(bindings), "return " + value)(...Object.values(bindings));

const summaryList = find(n => ts.isJsxElement(n) && n.openingElement.attributes.getText(ast).includes('testID="destination-summary-controls"'));
assert.ok(summaryList?.getText(ast).includes('index > 0'), "separator only between rows");
assert.ok(summaryList?.getText(ast).includes('renderSummaryChips(false).map'), "all three controls in one fixed list");
assert.match(variable("renderSummaryChips"), /key="origin"[\s\S]+key="time"[\s\S]+key="mode"/);
assert.match(variable("renderSummaryChips"), /onNavigate\("H2"\)/);
assert.match(variable("renderSummaryChips"), /setArrivalEditorOpen\(true\)/);
assert.match(variable("renderSummaryChips"), /setTransportSelectorOpen\(true\)/);
assert.match(src, /iosSummaryList: \{ flexDirection: "column" \}/);
assert.match(src, /iosSummaryRow: \{ minHeight: 44,[^\n]+paddingVertical: 4/);

const view = find(n => ts.isFunctionDeclaration(n) && n.name?.text === "SummaryChip");
const js = ts.transpileModule(view.getText(ast), { compilerOptions: { jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2022 } }).outputText;
const React = { createElement: (type, props, ...children) => ({ type, props, children }) };
const styles = new Proxy({}, { get: (_target, prop) => prop });
const row = new Function("Platform", "React", "FeedbackPressable", "Text", "View", "Image", "styles", js + "\nreturn SummaryChip;")(
  { OS: "ios" }, React, "button", "text", "view", "image", styles,
);
for (const [careInnerWidth, fontScale, stacked] of [[280, 1, true], [340, 1, false], [460, 1.4, true], [640, 2, true]]) {
  const stackedText = evaluate(variable("summaryStackedText"), { careInnerWidth, fontScale });
  assert.equal(stackedText, stacked);
  const longAddress = "서울특별시 용산구 예시로 123 아주 긴 건물 이름 123동";
  let pressed = 0;
  const tree = row({ icon: 1, label: "출발지", value: longAddress, color: "blue", theme: { subtle: "gray", text: "black" },
    accessibilityLabel: longAddress + ", 출발지 변경", onPress: () => pressed++, minHeight: 66, inline: false, stackedText });
  assert.equal(tree.props.accessibilityRole, "button");
  assert.match(tree.props.accessibilityLabel, /출발지 변경/);
  assert.equal(tree.children[1].props.style.includes("iosSummaryTextStacked"), stacked);
  assert.equal(tree.children[1].children[1].children[0], longAddress);
  assert.equal(tree.children[1].children[1].props.numberOfLines, undefined, "address not truncated");
  tree.props.onPress();
  assert.equal(pressed, 1);
}

const wheel = ts.transpileModule("const settleWheel = " + variable("settleWheel"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
const values = [];
const settle = new Function("options", "selectedValue", "rowHeight", "onSelect", wheel + "\nreturn settleWheel;")(
  Array.from({length:12}, (_, i) => String(i*5).padStart(2, "0")), "20", 48, value => values.push(value),
);
for (const offset of [4*48, 6*48-1, -10, 12*48]) settle(offset);
assert.deepEqual(values, ["30", "00", "55"], "Wheel settles on the nearest minute and clamps at both ends");
const alertCopy = variable("alertTimingCopy");
const copy = (ios, departureReady, overrides = {}) => {
  const alertBlocker = evaluate(variable("alertBlocker"), {
    ios, destinationCareEnabled: true, permissionReady: true, smartCareEnabled: true,
    alertPreferences: { destination: true }, ...overrides,
  });
  return evaluate(alertCopy, { ios, departureReady, alertBlocker, alertTime: "16:30", departureTime: "17:30" });
};
assert.equal(copy(true, true), "조건 충족 시 16:30 알림");
assert.equal(copy(true, false), "출발 시간 설정 필요");
assert.equal(copy(true, true, {destinationCareEnabled:false}), "알림 꺼짐");
assert.equal(copy(true, true, {permissionReady:false}), "알림 권한 필요");
assert.equal(copy(true, true, {smartCareEnabled:false}), "스마트 알림 꺼짐");
assert.equal(copy(true, true, {alertPreferences:{destination:false}}), "출발 알림 꺼짐");
assert.equal(copy(false, true), "16:30 알림 · 17:30 출발");
const careSwitch = find(n => ts.isJsxElement(n) && n.openingElement.attributes.getText(ast).includes('accessibilityLabel="목적지 케어"'));
assert.ok(careSwitch && careSwitch.parent.getText(ast).startsWith('ios &&'), "Only the iOS care switch is relabelled");
assert.match(careSwitch.getText(ast), /accessibilityHint="출발 알림 · 남은 시간 안내"/);
assert.match(careSwitch.getText(ast), /accessibilityValue=\{\{ text: translateText\(alertTimingCopy\) \}\}/);
assert.match(careSwitch.getText(ast), /onPress=\{onToggleDestinationCare\}/);
assert.match(careSwitch.getText(ast), />목적지 케어<\/Text>/);
assert.match(careSwitch.getText(ast), />출발 알림 · 남은 시간 안내<\/Text>/);
const alertSchedule = find(n => ts.isJsxElement(n) && n.openingElement.attributes.getText(ast).includes('detailPanelOpen ? "알림 일정 닫기"'));
assert.match(alertSchedule.getText(ast), /\{alertTimingCopy \? <Text/, "Timing and blocker status stay visible even while collapsed");
for (const [lang, expected] of [["en", "Departure alerts · Time remaining"], ["ja", "出発通知・残り時間の案内"]]) {
  const catalog = JSON.parse(readFileSync(`apps/mobile/src/localization/locales/${lang}.json`, "utf8"));
  assert.equal(catalog["출발 알림 · 남은 시간 안내"], expected);
  assert.ok(catalog["목적지 케어"], "Accessible switch label remains localized");
}
const decision = (targetTimeReady, arrivalFeasible) => evaluate(variable("showDepartureDecision"),
  { ios: true, departureReady: false, targetTimeReady, selectedDestinationTravelEstimate: { arrivalFeasible } });
assert.equal(decision(true, undefined), false, "pending route already reported in the journey");
assert.equal(decision(false, false), false, "preserve the single specific infeasibility message");
assert.equal(decision(false, undefined), true, "retain actionable invalid-time warning");
assert.match(src, /\(!ios \|\| transportMode === "auto"\) \? <Text/);
assert.match(src, /조회 경로 중 최단 기준/);
assert.match(src, /시간은 목적지 현지 시각 기준이에요/);
assert.match(src, /카카오맵에는 출발시각이 자동 반영되지 않아요/);
assert.match(src, /자동 카운트다운/);
console.log("PASS: iOS fixed three rows, long address, large text, tap handlers, route and reminder copy. Native rendering still needs device QA.");
