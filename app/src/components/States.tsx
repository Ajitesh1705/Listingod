import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { color, space, type } from "@/theme/tokens";
import { Button } from "./Button";

/**
 * Empty, loading and error states, in one place so they can't drift apart.
 *
 * Rules, applied everywhere:
 *  - Errors never apologise and are never vague. They say what happened and what
 *    to do about it.
 *  - An empty screen is an invitation to act, so it carries the action.
 *  - Loading copy is calm and specific. No spinners captioned "Please wait".
 */

export function LoadingState({ message }: { message: string }) {
  return (
    <View style={styles.centred} accessibilityRole="progressbar">
      <ActivityIndicator color={color.accent} />
      <Text style={styles.body}>{message}</Text>
    </View>
  );
}

/**
 * `compact` is for an empty state sitting inside a larger screen, where a
 * full-height block with a title-sized heading would out-shout the page's own
 * title. Full size is for when empty IS the screen.
 */
export function EmptyState({
  title,
  body,
  actionLabel,
  onAction,
  compact = false,
}: {
  title: string;
  body: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}) {
  return (
    <View style={compact ? styles.compact : styles.centred}>
      <Text style={compact ? styles.compactTitle : styles.title}>{title}</Text>
      <Text style={styles.body}>{body}</Text>
      {actionLabel && onAction ? (
        <Button label={actionLabel} onPress={onAction} style={styles.action} />
      ) : null}
    </View>
  );
}

export function ErrorState({
  title = "That didn't go through",
  message,
  onRetry,
  retryLabel = "Try again",
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <View style={styles.centred}>
      <Text style={[styles.title, { color: color.flag }]}>{title}</Text>
      <Text style={styles.body}>{message}</Text>
      {onRetry ? (
        <Button
          label={retryLabel}
          variant="secondary"
          onPress={onRetry}
          style={styles.action}
        />
      ) : null}
    </View>
  );
}

/** Inline variant for errors that belong next to a control rather than replacing a screen. */
export function InlineError({ message }: { message: string }) {
  return (
    <View style={styles.inline}>
      <Text style={styles.inlineText}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  centred: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.xl,
    paddingVertical: space.xxxl,
    gap: space.md,
  },
  compact: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space.lg,
    paddingVertical: space.xl,
    gap: space.sm,
  },
  compactTitle: { ...type.heading, color: color.inkMuted, textAlign: "center" },
  title: { ...type.title, color: color.ink, textAlign: "center" },
  body: {
    ...type.body,
    color: color.inkMuted,
    textAlign: "center",
    maxWidth: 320,
  },
  action: { marginTop: space.sm, alignSelf: "stretch", maxWidth: 320 },
  inline: {
    backgroundColor: color.flagWash,
    borderLeftWidth: 2,
    borderLeftColor: color.flag,
    padding: space.md,
    gap: space.xs,
  },
  inlineText: { ...type.small, color: color.flag },
});
