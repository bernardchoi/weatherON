import React, { createContext, useContext, useLayoutEffect, useState } from "react";
import { Platform, View } from "../localization/react-native";
import type { WeatherSnapshot } from "@weatheron/shared";
import type { WeatherLocationPreset } from "../providers/weatherLocations";
import { defaultSeoulWeatherLocation } from "../providers/weatherLocations";
import type { AppTheme } from "../theme/tokens";
import { ambientHomeTheme } from "../theme/ambientSurface";
import { resolveWeatherTimeZone } from "../utils/weatherDaylight";
import { useAmbientDaylight } from "../utils/useIsNightHour";
import { AmbientSurfaceBackground } from "./AmbientSurfaceBackground";

type Interaction = Pick<React.ComponentProps<typeof AmbientSurfaceBackground>, "contentOrigin" | "touchPulse" | "touchContact" | "touchPoint" | "onLowPowerChange" | "readingAreas" | "scrollOffset" | "meteorScrollY" | "scrolling">;
const HomeAmbientContext = createContext<React.Dispatch<React.SetStateAction<Interaction | null>> | null>(null);
type Environment = { enabled: boolean; theme: AppTheme; weather: WeatherSnapshot; location?: (Pick<WeatherLocationPreset, "locationId" | "coordinate"> & { timezone?: string }) | null; reliable: boolean; homeActive?: boolean; fallbackInteraction?: Interaction };

// The decoration, unlike Home's content and touch session, survives tab changes.
// Latest environment comes from the root, never a retained Home React element.
const PersistentHomeAmbient = React.memo(function PersistentHomeAmbient({ enabled, theme, weather, location, reliable, interaction, homeActive = true }: Environment & { interaction: Interaction | null }) {
  const [lowPowerMode, setLowPowerMode] = useState(Platform.OS === "ios");
  const ambientLocation = location?.locationId === weather.locationId ? location
    : weather.locationId === defaultSeoulWeatherLocation.locationId ? defaultSeoulWeatherLocation : null;
  const daylight = useAmbientDaylight({ coordinate: ambientLocation?.coordinate, timeZone: resolveWeatherTimeZone(weather.countryCode, ambientLocation?.timezone ?? weather.timezone) }, enabled);
  useLayoutEffect(() => { if (enabled && Platform.OS === "ios") interaction?.onLowPowerChange?.(lowPowerMode); }, [enabled, interaction?.onLowPowerChange, lowPowerMode]);
  return <AmbientSurfaceBackground {...(enabled ? interaction : null)} onScreen={enabled} quiet={!homeActive} theme={ambientHomeTheme(theme, true)} condition={weather.current.atmosphere?.kind ?? weather.current.condition} windMs={weather.current.windAvailable === false ? 0 : weather.current.windMs} precipitationMm={weather.current.atmosphere ? weather.current.atmosphere.precipitationMm ?? 0 : weather.current.precipitationMm} reliable={reliable && weather.current.atmosphere?.conditionAvailable !== false && !weather.locationUnverified && weather.source !== "fallback"} daylight={daylight} touchPulse={enabled ? interaction?.touchPulse ?? 0 : 0} lowPowerMode={lowPowerMode} onLowPowerChange={setLowPowerMode} />;
}, (previous, next) => !previous.enabled && !next.enabled);

export function HomeAmbientHost({ backgroundColor, children, fallbackInteraction, ...environment }: Environment & { backgroundColor: string; children: React.ReactNode }) {
  const [interaction, setInteraction] = useState<Interaction | null>(null);
  return <HomeAmbientContext.Provider value={setInteraction}>
    <View style={{ flex: 1, backgroundColor }}>
      {Platform.OS === "ios" || Platform.OS === "android" ? <PersistentHomeAmbient {...environment} interaction={environment.homeActive === false ? fallbackInteraction ?? null : interaction} /> : null}
      {children}
    </View>
  </HomeAmbientContext.Provider>;
}

export function HomeAmbientPortal({ enabled, interaction, children }: { enabled: boolean; interaction: Interaction; children: React.ReactNode }) {
  const register = useContext(HomeAmbientContext);
  useLayoutEffect(() => { if (enabled && register) register(interaction); }, [enabled, register, interaction]);
  useLayoutEffect(() => () => { if (enabled && register) register(null); }, [enabled, register]);
  return enabled && register ? null : <>{children}</>;
}
