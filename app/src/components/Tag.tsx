import type { ReactNode } from "react";
import { StyleSheet, Text, View, type ViewStyle } from "react-native";
import { border, color, radius, space, tag, type } from "@/theme/tokens";

/**
 * The signature element: a garment swing tag. Hairline border, punched hole at
 * the top, printed-label field labels. Every listing in the app is presented on
 * one of these, which is what makes the product look like it belongs to resale
 * rather than to generic SaaS.
 */

interface TagCardProps {
  children: ReactNode;
  /** Muted stock, for tags that aren't the focus (e.g. an item still processing). */
  sunk?: boolean;
  style?: ViewStyle;
}

export function TagCard({ children, sunk = false, style }: TagCardProps) {
  return (
    <View
      style={[
        styles.card,
        sunk && { backgroundColor: color.paperSunk },
        style,
      ]}
    >
      <TagHole />
      <View style={styles.cardBody}>{children}</View>
    </View>
  );
}

/**
 * The punched hole. Rendered as a ring rather than a cut-out — a real hole would
 * need the parent background, and the ring reads correctly on both paper tones.
 */
function TagHole() {
  return (
    <View style={styles.holeRow} pointerEvents="none">
      <View style={styles.hole} />
    </View>
  );
}

/**
 * A printed field on the tag: monospace label above its value, the way a care
 * label sets COMPOSITION above 80% COTTON.
 */
interface FieldProps {
  label: string;
  value: ReactNode;
  /** Draws the needs-review treatment: flag rule and colour. */
  flagged?: boolean;
  style?: ViewStyle;
}

export function TagField({ label, value, flagged = false, style }: FieldProps) {
  return (
    <View style={[styles.field, flagged && styles.fieldFlagged, style]}>
      <Text style={[styles.fieldLabel, flagged && { color: color.flag }]}>
        {label}
      </Text>
      {typeof value === "string" ? (
        <Text style={styles.fieldValue}>{value}</Text>
      ) : (
        value
      )}
    </View>
  );
}

/** A care-label style rule with the section name set into it. */
export function TagRule({ label }: { label?: string }) {
  if (!label) return <View style={styles.rule} />;
  return (
    <View style={styles.ruleRow}>
      <Text style={styles.ruleLabel}>{label}</Text>
      <View style={styles.ruleLine} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: color.paper,
    borderWidth: border.hairline,
    borderColor: color.line,
    borderRadius: radius.tag,
    paddingTop: tag.headerPadding,
    paddingBottom: space.lg,
    paddingHorizontal: space.lg,
  },
  cardBody: {
    gap: space.md,
  },
  holeRow: {
    position: "absolute",
    top: tag.holeInset - tag.holeSize / 2,
    left: 0,
    right: 0,
    alignItems: "center",
  },
  hole: {
    width: tag.holeSize,
    height: tag.holeSize,
    borderRadius: radius.full,
    borderWidth: border.hairline,
    borderColor: color.line,
    backgroundColor: color.paperSunk,
  },
  field: {
    gap: 3,
  },
  fieldFlagged: {
    borderLeftWidth: border.emphasis,
    borderLeftColor: color.flag,
    paddingLeft: space.sm,
    marginLeft: -space.sm - border.emphasis,
  },
  fieldLabel: {
    ...type.label,
    color: color.inkMuted,
  },
  fieldValue: {
    ...type.body,
    color: color.ink,
  },
  rule: {
    height: border.hairline,
    backgroundColor: color.line,
  },
  ruleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
  },
  ruleLabel: {
    ...type.label,
    color: color.inkFaint,
  },
  ruleLine: {
    flex: 1,
    height: border.hairline,
    backgroundColor: color.line,
  },
});
