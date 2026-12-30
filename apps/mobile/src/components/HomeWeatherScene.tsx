import React, { memo, useId } from "react";
import Svg, { Circle, Defs, G, LinearGradient, Path, Stop } from "react-native-svg";
import { View } from "../localization/react-native";
import type { HomeMascotState } from "../utils/homeMascotState";

type Props = Pick<HomeMascotState, "weather" | "daylight"> & {
  size: number;
  dark: boolean;
};

// The art follows the mascot's measured slot, including when accessibility text
// moves it onto a new row. The character's feet land at y=179 in these units.
export const HomeWeatherScene = memo(function HomeWeatherScene({ size, dark, weather, daylight }: Props) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  if (weather === "neutral") return null;
  const wet = weather === "rain" || weather === "storm";
  const snow = weather === "snow";
  const clear = weather === "clear";
  const night = daylight === "night";
  const dusk = daylight === "twilight";
  const cloud = dark ? "#82B3D2" : "#FFFFFF";
  const ground = snow ? dark ? "#84BCDE" : "#FFFFFF"
    : wet ? dark ? "#3983A3" : "#8ACBE8"
    : dark ? "#388E83" : "#74D9AD";
  const shade = dark ? "#0C2538" : snow || wet ? "#478DBB" : "#199980";
  return (
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ position: "absolute", top: -size / 9, left: 0 }}>
      <Svg width={size} height={size * 7 / 6} viewBox="0 -20 180 210">
        <Defs>
          <LinearGradient id={id + "sun"} x1="0%" y1="0%" x2="25%" y2="100%">
            <Stop offset="0" stopColor={dusk ? "#FFE687" : "#FFEA71"} />
            <Stop offset="1" stopColor={dusk ? "#FF815A" : "#FFAA23"} />
          </LinearGradient>
          <LinearGradient id={id + "hill"} x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0" stopColor={ground} />
            <Stop offset="1" stopColor={ground} stopOpacity={0.12} />
          </LinearGradient>
        </Defs>

        {clear && night ? (
          <G fill={dark ? "#FFDF89" : "#8267C6"}>
            <Path d="M115 1A30 30 0 1 0 147 43A32 32 0 0 1 115 1Z" />
            <Path d="M145 6Q146 16 155 16Q146 17 145 27Q144 17 135 16Q144 15 145 6M48 10Q49 17 56 18Q49 19 48 26Q47 19 40 18Q47 17 48 10" />
            <Circle cx={67} cy={38} r={2} /><Circle cx={166} cy={49} r={2.5} />
          </G>
        ) : clear && daylight !== "unknown" ? (
          <G>
            <Circle cx={115} cy={34} r={50} fill="#FFD763" opacity={0.15} />
            <Circle cx={115} cy={34} r={40} fill="#FFE8A2" opacity={0.42} />
            <Circle cx={115} cy={34} r={32} fill={'url(#' + id + 'sun)'} />
            <Path d="M115 -12V-6M148 1L144 5M161 34H155M82 1L86 5M69 34H75" stroke="#FFB83C" strokeWidth={3.4} strokeLinecap="round" />
          </G>
        ) : null}

        {!wet && <G fill={cloud} opacity={dark ? 0.65 : 0.94}>
          <Path d="M15 55C4 55 3 39 16 38C19 20 44 18 51 35C64 30 72 43 69 48C80 48 81 55 73 55Z" />
          <Path d="M124 65C115 65 115 55 126 54C128 44 139 40 148 46C161 34 176 46 173 56Q185 62 173 65Z" />
          {!clear && <Path d="M44 36C40 22 53 9 68 15C80 -13 120 -8 126 13C151 10 158 36 141 36Z" />}
        </G>}
        {wet && <Path d="M4 26Q5 7 25 10C34 -9 51 -12 66 -2C75 -17 113 -15 118 0C140 -6 151 4 151 12Q172 10 175 29Z" fill={cloud} opacity={0.65} />}
        {wet && <Path d="M16 43L12 55M33 60L29 72M21 98L17 110M145 89L141 101M169 109L165 121M42 121L39 130M150 56L147 65M67 24L63 36"
          stroke={dark ? "#87CFFF" : "#3187D4"} strokeWidth={3.6} strokeLinecap="round" />}
        {snow && [[20,79],[33,113],[50,64],[143,36],[134,97],[161,80],[151,122]].map(([cx,cy]) =>
          <Circle key={cx} cx={cx} cy={cy} r={3.5} fill={cloud} />)}
        {weather === "fog" && <Path d="M8 81H48M21 92H41M138 108H171" stroke={cloud} strokeWidth={5} strokeLinecap="round" />}

        <Path d="M3 171C23 170 23 143 49 144C76 143 93 167 119 155S150 141 178 171Z" fill={ground} opacity={0.53} />
        <Path d="M1 172Q48 158 97 165T179 172C187 188 -7 188 1 172Z" fill={'url(#' + id + 'hill)'} />
        <Path d="M52 177C52 169 128 169 128 177S52 186 52 177Z" fill={shade} opacity={0.43} />
        {wet ? <Path d="M15 172Q34 175 49 172M133 170Q144 173 161 170" stroke={cloud} strokeWidth={2.5} strokeLinecap="round" fill="none" />
          : !snow && <G>
            <Path d="M34 169Q13 151 34 163Q36 141 40 164Q56 153 43 169ZM141 169Q127 151 143 162Q145 139 150 163Q168 149 151 169Z"
              fill={dark ? "#62C5AF" : "#22AE89"} />
            <Circle cx={147} cy={147} r={4} fill="#FFB635" />
            <Circle cx={36} cy={152} r={3} fill="#FFF7C2" />
          </G>}
      </Svg>
    </View>
  );
});
