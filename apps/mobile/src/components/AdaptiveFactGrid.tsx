import React from "react";
import { StyleSheet, View, useWindowDimensions } from "../localization/react-native";
import { fitAdaptiveColumns } from "../theme/adaptiveColumns";
import { spacing } from "../theme/tokens";

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  slot: { minWidth: 0 },
});

export function AdaptiveFactGrid({
  testID,
  estimatedWidth,
  minimum,
  children,
}: {
  testID: string;
  estimatedWidth: number;
  minimum: { base: number; text: number };
  children: (inline: boolean) => React.ReactNode;
}) {
  const { fontScale } = useWindowDimensions();
  const [measurement, setMeasurement] = React.useState<{ estimate: number; width: number }>();
  const width = measurement?.estimate === estimatedWidth ? measurement.width : estimatedWidth;
  const columns = fitAdaptiveColumns(width, fontScale, minimum, spacing.xs);
  const slotWidth = Math.max(0, Math.floor((width - (columns - 1) * spacing.xs) / columns));
  return (
    <View
      testID={testID}
      onLayout={({ nativeEvent: { layout } }) => setMeasurement((previous) =>
        previous?.estimate === estimatedWidth && previous.width === layout.width
          ? previous
          : { estimate: estimatedWidth, width: layout.width },
      )}
      style={styles.grid}
    >
      {React.Children.map(children(columns === 1), (child) => (
        <View style={[styles.slot, { width: columns === 1 ? "100%" : slotWidth }]}>{child}</View>
      ))}
    </View>
  );
}
