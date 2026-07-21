import { StyleSheet, Text, View } from "react-native";
import type { JobStatus, MarketplaceKey } from "@listingflow/shared";
import { MARKETPLACE_LABELS } from "@listingflow/shared";
import { border, color, radius, space, type } from "@/theme/tokens";

/**
 * Status is carried by the word, not the colour — colour alone fails for
 * colour-blind users and in bright sunlight, which is where people photograph
 * clothes. `live` is the only state that gets the success colour.
 */

const JOB_COPY: Record<JobStatus, { text: string; tone: Tone }> = {
  queued: { text: "Queued", tone: "neutral" },
  publishing: { text: "Publishing", tone: "working" },
  live: { text: "Live", tone: "live" },
  failed: { text: "Failed", tone: "flag" },
};

type Tone = "neutral" | "working" | "live" | "flag";

export function StatusChip({
  marketplace,
  status,
  simulated = false,
}: {
  marketplace: MarketplaceKey;
  status: JobStatus;
  /** Marked in the chip itself — a simulated "Live" must never read as a real one. */
  simulated?: boolean;
}) {
  const { text, tone } = JOB_COPY[status];
  const suffix = simulated && status === "live" ? " (sim)" : "";
  return (
    <Chip
      label={`${MARKETPLACE_LABELS[marketplace]} · ${text}${suffix}`}
      tone={tone}
      accessibilityLabel={`${MARKETPLACE_LABELS[marketplace]}: ${text}${
        simulated && status === "live" ? ", simulated" : ""
      }`}
    />
  );
}

export function Chip({
  label,
  tone = "neutral",
  accessibilityLabel,
}: {
  label: string;
  tone?: Tone;
  accessibilityLabel?: string;
}) {
  return (
    <View
      style={[styles.chip, TONES[tone].container]}
      accessibilityLabel={accessibilityLabel ?? label}
    >
      <Text style={[styles.label, TONES[tone].label]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const TONES = {
  neutral: {
    container: { backgroundColor: color.paperSunk, borderColor: color.line },
    label: { color: color.inkMuted },
  },
  working: {
    container: { backgroundColor: color.accentWash, borderColor: color.accent },
    label: { color: color.accent },
  },
  live: {
    container: { backgroundColor: color.liveWash, borderColor: color.live },
    label: { color: color.live },
  },
  flag: {
    container: { backgroundColor: color.flagWash, borderColor: color.flag },
    label: { color: color.flag },
  },
} as const;

const styles = StyleSheet.create({
  chip: {
    borderWidth: border.hairline,
    borderRadius: radius.chip,
    paddingHorizontal: space.sm,
    paddingVertical: 3,
    alignSelf: "flex-start",
  },
  label: { ...type.label },
});
