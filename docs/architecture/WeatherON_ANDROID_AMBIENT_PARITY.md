# Android Ambient Surfaces follow-up (build 23 baseline)

- Base: main `6e3fe6aaf3a9e145e85e8f40ff32ca7623b0eefb`. This branch is not a released build.
- Android now resolves the Ambient B reading palette, full Home gradient with bounded native-driver weather effects, and V3 artwork across the shared icon map. Dedicated platform/service icons and Android navigation are not replaced with Apple controls.
- Home, weather details, outfit detail, departure and care settings keep the core reading first. Compact spacing and deduplicated departure summaries remove nonessential height. Explicitly keep scrolling with large text, longer addresses, multiple destinations, or safety messaging instead of dropping information.
- The Android manifest uses dedicated launcher resource IDs for regular and round launchers. API 26/33 use the approved adaptive/themed layers; 24/25 fall back to the Expo-generated Ambient B bitmap. This does not prove what currently installed build 23 draws.
- Play Store 512-pixel art is a separate listing field. The default Korean listing icon was saved as a draft, not sent for review. No release track or iOS settings changed.

## Release gates
Install the next Play-delivered internal build over 23 (no data wipe) and confirm version code, Play installer, regular/round/themed launcher, cold splash, and light/dark appearance. Use at least a 360dp short phone and a wide/folded or split layout; run default and large font, TalkBack, and Reduce Motion. In Home verify clear/rain/fog/snow, stale/no weather, no destination and same/different destinations. In detail screens check 0% versus unknown, long place labels, essential warnings and attributions, and readable 48dp Android actions. Verify widgets separately; no mascot added. Recapture Play screenshots only from the validated candidate.
