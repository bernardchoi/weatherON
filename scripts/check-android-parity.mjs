// Source and component checks for the Android experience and its shared iOS contracts.
// Native device and exported-web layout checks have separate runtime requirements.
const checks = [
  "android-product-quality", "android-account", "android-settings",
  "android-ambient-parity", "android-home-ambient", "home-return", "home-ambient-host",
  "ambient-motion", "native-navigation", "ios-resizable-layout",
  "android-weather-detail-readability", "weather-condition-states", "ios-daily-forecast",
  "ios-rain-interaction", "umbrella-recommendation-window", "home-leaving-now",
  "android-outfit-readability", "wardrobe-layout", "android-destination-care-layout",
  "outfit-departure-presentation-contracts", "place-search-english", "place-search-distance",
  "android-widget", "android-live-update",
];
for (const check of checks) {
  await import(`./check-${check}.mjs`);
}
console.log(`Passed ${checks.length} Android and shared component checks.`);
