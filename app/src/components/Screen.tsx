import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { color, space, type } from "@/theme/tokens";

/**
 * Page chrome. The eyebrow is set in the care-label register — it names the step
 * you're on, which matters in a linear flow where the seller is being carried
 * from capture to published.
 */

interface ScreenProps {
  children: ReactNode;
  /** Small monospace step marker, e.g. "STEP 02 / CAPTURE". */
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  scroll?: boolean;
  /** Sticky footer, for the one primary action on the screen. */
  footer?: ReactNode;
  contentStyle?: ViewStyle;
}

export function Screen({
  children,
  eyebrow,
  title,
  subtitle,
  scroll = true,
  footer,
  contentStyle,
}: ScreenProps) {
  const insets = useSafeAreaInsets();

  const header =
    eyebrow || title || subtitle ? (
      <View style={styles.header}>
        {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
        {title ? (
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
        ) : null}
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
    ) : null;

  const body = (
    <>
      {header}
      {children}
    </>
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {scroll ? (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[
            styles.content,
            { paddingBottom: footer ? space.xl : insets.bottom + space.xl },
            contentStyle,
          ]}
          keyboardShouldPersistTaps="handled"
        >
          {body}
        </ScrollView>
      ) : (
        <View style={[styles.content, styles.flex, contentStyle]}>{body}</View>
      )}

      {footer ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>
          {footer}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.paperSunk },
  flex: { flex: 1 },
  scroll: { flex: 1 },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.lg,
    gap: space.lg,
  },
  header: { gap: space.xs },
  eyebrow: { ...type.label, color: color.inkFaint },
  title: { ...type.display, color: color.ink },
  subtitle: { ...type.body, color: color.inkMuted },
  footer: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    backgroundColor: color.paper,
    borderTopWidth: 1,
    borderTopColor: color.line,
    gap: space.sm,
  },
});
