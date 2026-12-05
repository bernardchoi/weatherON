# Korean land warning zones
Baseline: WeatherON main 7a7985f80a1c2b6cc9e9ec55a3311fc51bdb59f7. Reviewed 2026-12-04.

## Source of truth
- [KMA land and marine warning zone directory](https://www.weather.go.kr/w/forecast/guide/wrn-area.do)
- [KMA subdivision maps and administrative tables](https://www.weather.go.kr/w/resources/pdf/warning_zone_detailed_guide.pdf)
- [Incheon post-reform administrative inventory](https://www.incheon.go.kr/IC040102)
- [Example archived KMA notice: Ganghwa + Yeongjong](https://www.weather.go.kr/w/special-report/list.do?date=2026-10-18&kind=met&prevKind=met&prevStn=108&reportId=met%3A202610181200%3A78&stn=108)
- [Kakao keyword search address fields](https://developers.kakao.com/docs/ko/kakaomap/rest-api)

The scope is KMA's **land** area selection for the heavy-rain and heat warnings that the app already displays. It does not add other hazards or marine warnings. The nationwide table fixture includes 299 displayed land rows, including aggregates and duplicates; it is not a count of unique regions. Each row has a representative address and expected match state. Named subdivisions are resolved by municipality and their actual district/township, not by substring, a nearby bounding box, or reuse of a district name from another province. A known nonmember does not receive an alert; missing evidence for a relevant named boundary must not be treated as a clear. Confirmed alerts still display when a different candidate is unresolved.

The current and pre-reform Incheon names are accepted. The old Incheon Jung-gu needs specific township/dong evidence where necessary. The old Gwangju/Jeonnam names and the new combined address are distinguished from Gyeonggi Gwangju. Islands and named exclusion rules need the official township/village when the parent is not sufficient. Non-unique names such as Goseong require their province. Road addresses still display as before; the proxy passes the administrative prefix of Kakao's existing land-lot result without a street/parcel number, and the mobile path has a fallback for the old response. This adds no external request and does not fetch or store a second full address.

## Remaining precision
Some Jeju and Gurye boundaries depend on elevation. Do not use a city centroid, an assumed elevation, or a phone altitude for a saved potential destination. Require an authoritative coordinate-to-zone dataset or validated elevation/boundary evidence for those cases. Once available, cover the Jeju 200 m and 600 m edges and Gurye 300 m edge. Until then the app reports that a relevant alert could not be confirmed when the address does not settle the boundary. Some islands likewise cannot be recovered from a coarse address alone. Verify with an actual signed-in device and a real current feed before rollout; the tests drive captured/constructed bulletin forms and mocked geocoding/service responses.

When KMA revises the directory, update the national fixture and production rules together and rerun:
- `node scripts/check-kma-alert-ingestion.mjs`
- `node scripts/check-weather-condition-states.mjs`
- `node scripts/check-japan-weather-alerts.mjs`

The targeted Kakao regression above runs against the shared proxy core. Separately, the full Worker regression already fails on the unchanged baseline in its global timezone-cache count (expected one upstream request, saw two). This patch does not change that cache.
