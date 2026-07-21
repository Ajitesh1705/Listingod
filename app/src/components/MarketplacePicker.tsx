import { Pressable, StyleSheet, Text, View } from "react-native";
import type { MarketplaceKey, ValidationResult } from "@listingflow/shared";
import { MARKETPLACES, MARKETPLACE_LABELS } from "@listingflow/shared";
import { MIN_TAP, border, color, radius, space, type } from "@/theme/tokens";

/**
 * Marketplace toggles, each carrying its own validation verdict inline.
 *
 * The point: the seller finds out a platform will reject the listing here, while
 * they're already editing it — not after tapping Publish. Every blocker names
 * the field and what to do, because a failure the seller can't act on is just an
 * apology.
 */

interface Props {
  selected: MarketplaceKey[];
  results: Record<string, ValidationResult | undefined>;
  validating: boolean;
  onToggle: (marketplace: MarketplaceKey) => void;
}

export function MarketplacePicker({
  selected,
  results,
  validating,
  onToggle,
}: Props) {
  return (
    <View style={styles.list}>
      {MARKETPLACES.map((key) => {
        const on = selected.includes(key);
        const result = results[key];
        return (
          <View key={key} style={[styles.row, on && styles.rowOn]}>
            <Pressable
              onPress={() => onToggle(key)}
              accessibilityRole="switch"
              accessibilityState={{ checked: on }}
              accessibilityLabel={MARKETPLACE_LABELS[key]}
              style={styles.head}
            >
              <View style={[styles.box, on && styles.boxOn]}>
                {on ? <View style={styles.boxMark} /> : null}
              </View>
              <Text style={[styles.name, on && styles.nameOn]}>
                {MARKETPLACE_LABELS[key]}
              </Text>
              <Text style={styles.verdict}>
                {!on
                  ? "Off"
                  : validating && !result
                    ? "Checking"
                    : result?.ok
                      ? "Ready"
                      : result
                        ? `${result.missing.length} to fix`
                        : ""}
              </Text>
            </Pressable>

            {on && result ? (
              <View style={styles.detail}>
                {result.missing.map((problem) => (
                  <Text key={problem.field} style={styles.missing}>
                    {problem.message}
                  </Text>
                ))}
                {result.warnings.map((warning) => (
                  <Text key={warning.field} style={styles.warning}>
                    {warning.message}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.sm },
  row: {
    backgroundColor: color.paper,
    borderWidth: border.hairline,
    borderColor: color.line,
    borderRadius: radius.control,
    overflow: "hidden",
  },
  rowOn: { borderColor: color.ink },
  head: {
    minHeight: MIN_TAP,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
  },
  box: {
    width: 20,
    height: 20,
    borderRadius: radius.chip,
    borderWidth: border.hairline,
    borderColor: color.line,
    alignItems: "center",
    justifyContent: "center",
  },
  boxOn: { borderColor: color.accent, backgroundColor: color.accent },
  boxMark: {
    width: 8,
    height: 8,
    borderRadius: 1,
    backgroundColor: color.white,
  },
  name: { ...type.bodyStrong, color: color.inkMuted, flex: 1 },
  nameOn: { color: color.ink },
  verdict: { ...type.label, color: color.inkMuted },
  detail: {
    borderTopWidth: border.hairline,
    borderTopColor: color.line,
    backgroundColor: color.paperSunk,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    gap: space.xs,
  },
  missing: { ...type.small, color: color.flag },
  warning: { ...type.small, color: color.inkMuted },
});
