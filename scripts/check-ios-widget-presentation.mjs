// Run the production Foundation-backed models and size decisions without WidgetKit or a simulator.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const root = "apps/mobile/ios/WeatherONWidget";
const widget = readFileSync(join(root, "WeatherONWidget.swift"), "utf8");
function production(start, end) {
  const from = widget.indexOf(start);
  const to = widget.indexOf(end, from + 1);
  assert.ok(from >= 0 && to > from, `Cannot locate ${start}`);
  return widget.slice(from, to);
}
for (const lang of ["ko", "en", "ja"]) {
  const strings = readFileSync(join(root, `${lang}.lproj/Localizable.strings`), "utf8");
  for (const [key] of widget.matchAll(/"(?:widget\.[a-z.-]+|guidance\.unknown)"/g)) {
    assert.ok(strings.includes(key), `Missing ${key} in ${lang}`);
  }
}
const file = String.raw`import Foundation
${production("private let homeDeepLink", "private extension WeatherONLocationSnapshot {")}
${production("private struct WeatherONWidgetLayout", "private extension WeatherONEntry {")}
${production("private func weatherONTemperature(", "private func weatherONConditionLabel(")}
${production("private func compactHour(", "private extension WeatherONLocationSnapshot {")}

private func decode(_ json: String) throws -> WeatherONLocationSnapshot {
  try JSONDecoder().decode(WeatherONLocationSnapshot.self, from: Data(json.utf8))
}
do {
  let empty = try decode("{}")
  precondition(empty.temperatureC == nil && empty.feelsLikeC == nil && empty.rainProbabilityPct == nil)
  precondition(empty.windMs == nil && empty.humidityPct == nil && empty.condition == "unknown")
  precondition(weatherONTemperature(empty.temperatureC, unit: "fahrenheit") == "—")
  let zero = try decode(#"{"temperatureC":0,"windMs":0,"humidityPct":0,"rainProbabilityPct":0,"condition":"clear"}"#)
  precondition(zero.temperatureC == 0 && zero.windMs == 0 && zero.humidityPct == 0 && zero.rainProbabilityPct == 0)
  precondition(weatherONTemperature(zero.temperatureC, unit: "fahrenheit") == "32°F")
  let unavailable = try decode(#"""
  {"temperatureC":0,"feelsLikeC":0,"humidityPct":0,"rainProbabilityPct":0,"windMs":0,"condition":"clear",
   "temperatureAvailable":false,"feelsLikeAvailable":false,"humidityAvailable":false,"conditionAvailable":false,
   "rainProbabilityAvailable":false,"windAvailable":false,"weatherStale":true,"preparationUnavailable":true,
   "observedAt":"local","weatherValidInstant":"2026-10-01T07:00:00Z",
   "hourly":[{"temperatureC":0,"condition":"clear","rainProbabilityPct":0,
              "temperatureAvailable":false,"conditionAvailable":false,"rainProbabilityAvailable":false},
             {"temperatureC":0,"condition":"clear","rainProbabilityPct":0}]}
  """#)
  precondition(unavailable.temperatureC == nil && unavailable.rainProbabilityPct == nil)
  precondition(unavailable.feelsLikeC == nil && unavailable.windMs == nil && unavailable.humidityPct == nil)
  precondition(unavailable.condition == "unknown" && unavailable.weatherStale && unavailable.preparationUnavailable)
  precondition(unavailable.observedAt == "2026-10-01T07:00:00Z")
  precondition(unavailable.hourly[0].condition == "unknown" && unavailable.hourly[0].temperatureC == nil)
  precondition(unavailable.hourly[0].rainProbabilityPct == nil && unavailable.hourly[1].rainProbabilityPct == 0)
  let restored = try JSONDecoder().decode(WeatherONLocationSnapshot.self, from: JSONEncoder().encode(unavailable))
  precondition(unavailable == restored)
  let now = ISO8601DateFormatter().date(from:"2026-10-01T08:00:00Z")!
  let cases: [(String, WeatherONPlan)] = [
    ("{}", .unavailable),
    (#"{"departureTime":"25:01"}"#, .unavailable),
    (#"{"departureTime":"2026-10-01T08:00:00Z"}"#, .unavailable),
    (#"{"departureTime":"13:00"}"#, .scheduled),
    (#"{"departureAt":"bad","departureTime":"13:00"}"#, .unavailable),
    (#"{"departureAt":"2026-10-01T08:00:00Z"}"#, .passed),
    (#"{"departureAt":"2026-10-01T08:00:01Z"}"#, .scheduled),
    (#"{"departureAt":"2026-10-01T08:00:01Z","routeStale":true}"#, .stale),
    (#"{"departureAt":"2026-10-01T09:00:01Z","routeExpiresAt":"2026-10-01T08:00:00Z"}"#, .stale),
    (#"{"departureAt":"2026-10-01T09:00:01Z","routeExpiresAt":"bad"}"#, .stale),
    (#"{"departureAt":"2026-10-01T09:00:01Z","routeExpiresAt":"2026-10-01T08:00:01.000Z"}"#, .scheduled)
  ]
  for (input, expected) in cases {
    let value = try decode(input)
    precondition(WeatherONPlan(value, at: now) == expected, input)
  }
  for (small, wide, large) in [(141,292,311),(148,321,324),(155,329,345),(158,338,354),(169,360,376),(170,364,382),(180,382,394)] {
    for mark in [0,15] {
      for lines in [1,2] {
        let footer = lines * 12
        let s = WeatherONWidgetLayout(width: CGFloat(small), height: CGFloat(small - 10 - footer - mark))
        let m = WeatherONWidgetLayout(width: CGFloat(wide), height: CGFloat(small - 12 - footer))
        let l = WeatherONWidgetLayout(width: CGFloat(wide), height: CGFloat(large - 12 - footer))
        precondition(s.width - 2*s.inset >= 115 && s.height >= 92)
        precondition(m.width - 2*m.inset >= 262)
        precondition(m.tightMedium || m.height >= 124)
        precondition((l.width - 2*l.inset - 12 - 3*CGFloat(l.forecastCount - 1)) / CGFloat(l.forecastCount) >= 55)
        precondition(!l.showsOutfitDetail || l.height >= 284)
      }
    }
  }
}
print("Widget models, route boundaries, three locales and 84 widget size/attribution inputs passed. No native rendering.")
`;
const dir = mkdtempSync(join(tmpdir(), "weatheron-presentation-"));
try {
  const source = join(dir, "main.swift");
  writeFileSync(source, file);
  execFileSync("swift", ["-module-cache-path", join(dir, "cache"), source], { stdio: "inherit" });
} finally {
  rmSync(dir, { recursive: true, force: true });
}
