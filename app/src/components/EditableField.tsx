import { useState } from "react";
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeSyntheticEvent,
  type TextInputContentSizeChangeEventData,
} from "react-native";
import { MIN_TAP, border, color, radius, space, type } from "@/theme/tokens";

/**
 * A care-label field the seller can correct. Label in printed monospace above,
 * value below — the same anatomy as the read-only `TagField`, so an editable
 * listing and a published one read as the same object.
 *
 * `needsReview` is the whole point of the screen: the model tells us which
 * values it inferred rather than read, and those get a flag rule and a specific
 * prompt. A flag says what to check, never just "please review".
 */

interface EditableFieldProps {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: "default" | "numeric" | "decimal-pad";
  needsReview?: boolean;
  /** Shown under a flagged field: what specifically to confirm. */
  reviewPrompt?: string;
  /** Model confidence 0-1, rendered as printed data rather than a progress bar. */
  confidence?: number;
  /** Blocking validation message from a marketplace adapter. */
  problem?: string;
}

export function EditableField({
  label,
  value,
  onChangeText,
  placeholder,
  multiline = false,
  keyboardType = "default",
  needsReview = false,
  reviewPrompt,
  confidence,
  problem,
}: EditableFieldProps) {
  const flagged = needsReview || Boolean(problem);

  /**
   * A multiline input keeps its fixed height and quietly clips, so the
   * description — the longest thing on the screen and the one the seller most
   * needs to read — ends mid-sentence. Grow to fit the content instead.
   */
  const [height, setHeight] = useState(0);
  const onContentSizeChange = (
    event: NativeSyntheticEvent<TextInputContentSizeChangeEventData>,
  ) => setHeight(event.nativeEvent.contentSize.height);

  return (
    <View style={[styles.root, flagged && styles.rootFlagged]}>
      <View style={styles.labelRow}>
        <Text style={[styles.label, flagged && { color: color.flag }]}>
          {label}
        </Text>
        {confidence !== undefined ? (
          <Text style={styles.confidence}>
            {Math.round(confidence * 100)}% sure
          </Text>
        ) : null}
      </View>

      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={color.inkFaint}
        multiline={multiline}
        keyboardType={keyboardType}
        onContentSizeChange={multiline ? onContentSizeChange : undefined}
        style={[
          styles.input,
          multiline && styles.inputMultiline,
          multiline && height > 0 && { height: height + space.lg },
          flagged && styles.inputFlagged,
        ]}
        accessibilityLabel={label}
        accessibilityHint={reviewPrompt ?? problem}
      />

      {problem ? (
        <Text style={styles.problem}>{problem}</Text>
      ) : needsReview && reviewPrompt ? (
        <Text style={styles.prompt}>{reviewPrompt}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xs },
  rootFlagged: {
    borderLeftWidth: border.emphasis,
    borderLeftColor: color.flag,
    paddingLeft: space.sm,
    marginLeft: -space.sm - border.emphasis,
  },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.sm,
  },
  label: { ...type.label, color: color.inkMuted },
  confidence: { ...type.label, color: color.inkFaint },
  input: {
    minHeight: MIN_TAP,
    backgroundColor: color.white,
    borderWidth: border.hairline,
    borderColor: color.line,
    borderRadius: radius.control,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    ...type.body,
    color: color.ink,
  },
  inputMultiline: { minHeight: 110, textAlignVertical: "top" },
  inputFlagged: { borderColor: color.flag },
  prompt: { ...type.small, color: color.flag },
  problem: { ...type.small, color: color.flag, fontFamily: type.bodyStrong.fontFamily },
});
