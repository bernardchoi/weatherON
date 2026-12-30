// Shared native surfaces. Weather illustrations keep their own sun, cloud and rain colors.
export const brandPalettes = {
  light: {
    sky: "#145E9F", skyLite: "#145E9F", success: "#106642", warm: "#B43F28",
    background: "#E9F6F8", backgroundAlt: "#D7EEFC", surface: "#FFFFFF", elevated: "#EDF6FB",
    text: "#102F43", muted: "#2D5067", border: "#C9DFEA", materialTint: "#A8D2E6",
    sun: "#FFC650", fold: "#4B9EAD", wordmarkOn: "#00504E",
    action: "#006E68", actionLabel: "#00504E", selected: "#CEFAED",
  },
  dark: {
    sky: "#58BFFF", skyLite: "#D8F3FF", success: "#5DE2C2", warm: "#FF9A66",
    background: "#102B38", backgroundAlt: "#183B51", surface: "#1A3945", elevated: "#23485A",
    text: "#F4FBFF", muted: "#D6EBFA", border: "#365969", materialTint: "#B6D0DA",
    sun: "#FFCC59", fold: "#4097AA", wordmarkOn: "#A6FFEE",
    action: "#5CE6CE", actionLabel: "#A6FFEE", selected: "#164C51",
  },
} as const;
