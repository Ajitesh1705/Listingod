import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";
import { MIN_TAP, border, color, radius, space, type } from "@/theme/tokens";

/**
 * One action colour, used sparingly. A screen with two primary buttons has no
 * primary button.
 *
 * Labels are verbs and stay the same verb through the flow — "Publish" produces
 * "Published", never "Success".
 */

type Variant = "primary" | "secondary" | "quiet";

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
  loading?: boolean;
  /** Explains what's blocking, shown under the button when disabled. */
  hint?: string;
  style?: ViewStyle;
}

export function Button({
  label,
  onPress,
  variant = "primary",
  disabled = false,
  loading = false,
  hint,
  style,
}: ButtonProps) {
  const inert = disabled || loading;

  return (
    <View style={style}>
      <Pressable
        onPress={onPress}
        disabled={inert}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: inert, busy: loading }}
        style={({ pressed }) => [
          styles.base,
          styles[variant],
          pressed && !inert && styles[`${variant}Pressed`],
          // A faded accent reads as a broken control. A disabled button gets its
          // own flat treatment so it looks switched off, not half-rendered.
          disabled && styles.disabled,
        ]}
      >
        {loading ? (
          <ActivityIndicator
            size="small"
            color={variant === "primary" ? color.white : color.ink}
          />
        ) : (
          <Text
            style={[
              styles.label,
              styles[`${variant}Label`],
              disabled && styles.disabledLabel,
            ]}
          >
            {label}
          </Text>
        )}
      </Pressable>
      {hint && inert ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: MIN_TAP,
    borderRadius: radius.control,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderWidth: border.hairline,
  },
  primary: { backgroundColor: color.accent, borderColor: color.accent },
  primaryPressed: {
    backgroundColor: color.accentSunk,
    borderColor: color.accentSunk,
  },
  secondary: { backgroundColor: color.paper, borderColor: color.ink },
  secondaryPressed: { backgroundColor: color.paperSunk },
  quiet: { backgroundColor: "transparent", borderColor: color.line },
  quietPressed: { backgroundColor: color.paperSunk },
  disabled: { backgroundColor: color.paperSunk, borderColor: color.line },
  disabledLabel: { color: color.inkFaint },
  label: { ...type.bodyStrong },
  primaryLabel: { color: color.white },
  secondaryLabel: { color: color.ink },
  quietLabel: { color: color.inkMuted },
  hint: {
    ...type.small,
    color: color.inkMuted,
    marginTop: space.sm,
    textAlign: "center",
  },
});
