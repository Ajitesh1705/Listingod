import { useEffect, useRef } from "react";
import { Animated, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { Button } from "@/components/Button";
import { Screen } from "@/components/Screen";
import { ErrorState } from "@/components/States";
import { TagCard, TagField, TagRule } from "@/components/Tag";
import { fetchItem } from "@/lib/api";
import { color, motion, space, type } from "@/theme/tokens";

/**
 * The wait. Copy stays deliberately boring — no "✨ AI magic in progress".
 * The seller is standing in a room full of clothes; they want to know it's
 * working and roughly how long, not to be entertained.
 *
 * Advances to review on its own the moment the listing is ready.
 */
export default function Generating() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const { data: item, error } = useQuery({
    queryKey: ["item", id],
    queryFn: () => fetchItem(id),
    // Extraction takes roughly 15-30s. Polling faster just burns battery.
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "ready" || status === "extraction_failed" ? false : 1500;
    },
  });

  useEffect(() => {
    if (item?.status === "ready") {
      router.replace(`/listing/${id}/review`);
    }
  }, [item?.status, id, router]);

  if (error) {
    return (
      <Screen eyebrow="Step 02 / Reading">
        <ErrorState
          title="Lost contact with the server"
          message={error.message}
          onRetry={() => router.replace("/(tabs)/capture")}
          retryLabel="Back to capture"
        />
      </Screen>
    );
  }

  if (item?.status === "extraction_failed") {
    return (
      <Screen eyebrow="Step 02 / Reading">
        <ErrorState
          title="Couldn't read this item"
          message={
            item.extractionError ??
            "The photos didn't produce a listing. Retake them with the garment flat and well lit."
          }
          onRetry={() => router.replace("/(tabs)/capture")}
          retryLabel="Take new photos"
        />
        <Button
          label="Write the listing myself"
          variant="quiet"
          onPress={() => router.replace(`/listing/${id}/review`)}
        />
      </Screen>
    );
  }

  return (
    <Screen
      eyebrow="Step 02 / Reading"
      title="Reading the photos"
      subtitle="This usually takes about half a minute."
      scroll={false}
    >
      <TagCard>
        <TagRule label="In progress" />
        <ProgressLine label="Photos received" done />
        <ProgressLine label="Identifying the garment" done={false} active />
        <ProgressLine label="Reading the label" done={false} />
        <ProgressLine label="Pricing" done={false} />
      </TagCard>

      <TagCard sunk>
        <TagField
          label="Note"
          value="You can edit everything on the next screen. Nothing publishes without you."
        />
      </TagCard>
    </Screen>
  );
}

/**
 * The single piece of motion in the app: a slow pulse on the active step, so the
 * screen reads as working rather than hung. Off entirely under reduced motion.
 */
function ProgressLine({
  label,
  done,
  active = false,
}: {
  label: string;
  done: boolean;
  active?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  // `useAnimatedValue` exists in React Native but not in react-native-web, and
  // reaching for it white-screens the web build. This form works on both.
  const pulse = useRef(new Animated.Value(1)).current;
  const loop = useRef<Animated.CompositeAnimation | null>(null);

  useEffect(() => {
    if (!active || reduceMotion) return;
    loop.current = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.35,
          duration: motion.reveal * 2,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: motion.reveal * 2,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.current.start();
    return () => loop.current?.stop();
  }, [active, reduceMotion, pulse]);

  return (
    <View style={styles.step}>
      <Animated.View
        style={[
          styles.marker,
          done && styles.markerDone,
          active && styles.markerActive,
          active && !reduceMotion && { opacity: pulse },
        ]}
      />
      <Text style={[styles.stepLabel, (done || active) && styles.stepLabelOn]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: "row", alignItems: "center", gap: space.md },
  marker: {
    width: 8,
    height: 8,
    borderRadius: 2,
    backgroundColor: color.line,
  },
  markerDone: { backgroundColor: color.live },
  markerActive: { backgroundColor: color.accent },
  stepLabel: { ...type.mono, color: color.inkFaint },
  stepLabelOn: { color: color.ink },
});
