const { copyFile, mkdir, writeFile } = require("node:fs/promises");
const path = require("node:path");
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require("@expo/config-plugins");

const brand = "../../assets/brand/ambient-ab/android/res";
const vectorLayers = ["background", "foreground", "monochrome"];

module.exports = function withWeatheronAndroidAmbientIcon(config) {
  config = withAndroidManifest(config, (config) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);
    application.$["android:icon"] = "@mipmap/weatheron_ambient_launcher";
    application.$["android:roundIcon"] = "@mipmap/weatheron_ambient_launcher_round";
    application["meta-data"] ??= [];
    for (const name of ["expo.modules.notifications.default_notification_icon", "com.google.firebase.messaging.default_notification_icon"]) {
      const meta = { $: { "android:name": name, "android:resource": "@drawable/weatheron_status_icon" } };
      const index = application["meta-data"].findIndex((item) => item.$["android:name"] === name);
      if (index === -1) application["meta-data"].push(meta);
      else application["meta-data"][index] = meta;
    }
    return config;
  });
  return withDangerousMod(config, ["android", async (config) => {
    const root = config.modRequest.projectRoot;
    const source = path.resolve(root, brand);
    const target = path.join(root, "android/app/src/main/res");

    for (const dir of ["drawable", "drawable-night"]) {
      await mkdir(path.join(target, dir), { recursive: true });
      for (const layer of vectorLayers) {
        if (dir === "drawable-night" && layer === "monochrome") continue;
        const name = `weatheron_ambient_b_${layer}.xml`;
        await copyFile(path.join(source, dir, name), path.join(target, dir, name));
      }
    }

    // The manifest already refers to these names. Expo supplies their API 24/25
    // bitmap fallbacks; these overrides add the approved adaptive/themed layers.
    for (const version of [26, 33]) {
      const dir = `mipmap-anydpi-v${version}`;
      await mkdir(path.join(target, dir), { recursive: true });
      for (const name of ["ic_launcher", "ic_launcher_round", "weatheron_ambient_launcher", "weatheron_ambient_launcher_round"]) {
        await copyFile(path.join(source, dir, "weatheron_ambient_b.xml"), path.join(target, dir, `${name}.xml`));
      }
    }
    // Android 7.1 launchers may ask for roundIcon before adaptive icons exist.
    await mkdir(path.join(target, "values"), { recursive: true });
    await writeFile(path.join(target, "values/weatheron_launcher_fallback.xml"),
      '<resources><item type="mipmap" name="ic_launcher_round">@mipmap/ic_launcher</item><item type="mipmap" name="weatheron_ambient_launcher">@mipmap/ic_launcher</item><item type="mipmap" name="weatheron_ambient_launcher_round">@mipmap/ic_launcher</item></resources>\n');
    return config;
  }]);
};
