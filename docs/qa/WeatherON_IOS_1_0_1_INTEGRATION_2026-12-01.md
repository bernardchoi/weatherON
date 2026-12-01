# WeatherON iOS 1.0.1 release candidate integration

Base: remote main `814765a28ddb42b54a42cff969c4fb6550afdec4`; current public iOS 1.0 (87) is maintained during preparation.

| Source | Disposition |
| --- | --- |
| `fix/ios-outfit-attribution-layout` at `7f015eb` | Merge `3ea9090d`: weather-provider footer on supported screens, centered outfit photos, measured fallback when advice won't fit beside photos. |
| `fix/android-home-ambient` at `45dfa40` | Merge `81d2e924`: Android-only current-weather mascot and compact outfit card. The shared HomeScreen conflict retains the iOS advice layout and both platforms' weather scoping. Android release/package not changed. |
| `fix/home-premise-route` at `97c4383`, `fix/wardrobe-heavy-rain` at `d8320a6` | Already ancestors of the base main; no repeat merge. |
| Older local outfit-motion and weekday-feedback work folders | User-facing changes already integrated by `53bbf1cd` / `f2794276`; newer baseline and tests retained. |
| Local store/review drafts, tool configuration and production Worker logging patch | Not candidate inputs. Production Worker logging had a separate deployment; do not deploy the Worker or copy server baselines in this app release. |

Mac preflight: TypeScript, platform versions, Android product quality and Android Home JSX, iOS release signing/native modules/launch/reliability, correctness and review regressions, account lifecycle, outfit snapshot/forecast/advice, localization/native exports, Home viewport source matrix, provider footer and departure interactions passed. JSX and static checks do not substitute for iPhone QA.

Release gates: verify remote Source checks and the Xcode Cloud source SHA against main, confirm the archive version and new build number, test on the internal TestFlight iPhone (compact Home, text scaling, provider credits and departure), then submit the exact build to App Review. Use the existing store availability; correct public English and Japanese app names without changing Korean. Do not label the candidate as publicly released before Apple status and listing are verified.
