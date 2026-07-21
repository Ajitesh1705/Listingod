import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { type Href, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import type { ItemSummary } from "@listingflow/shared";
import { StatusChip } from "@/components/Chip";
import { Screen } from "@/components/Screen";
import { EmptyState, ErrorState, LoadingState } from "@/components/States";
import { TagCard, TagField, TagRule } from "@/components/Tag";
import { fetchItems, fetchMe } from "@/lib/api";
import { border, color, radius, space, type } from "@/theme/tokens";

/**
 * Everything the seller has listed, with the activation metric at the top.
 *
 * Time from signup to first live listing is the number this product is built
 * around, so it is stated plainly and first — not buried in an analytics screen.
 */
export default function Dashboard() {
  const router = useRouter();

  const me = useQuery({ queryKey: ["me"], queryFn: fetchMe });
  const { data: items, isPending, error, refetch } = useQuery({
    queryKey: ["items"],
    queryFn: fetchItems,
    // Something is usually mid-flight when this screen is open.
    refetchInterval: 4000,
  });

  if (isPending) {
    return (
      <Screen eyebrow="Items">
        <LoadingState message="Loading your items" />
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen eyebrow="Items">
        <ErrorState message={error.message} onRetry={() => void refetch()} />
      </Screen>
    );
  }

  const stats = me.data?.stats;

  return (
    <Screen eyebrow="Items" title="Your listings">
      <TagCard>
        <TagRule label="Activation" />
        <View style={styles.metricRow}>
          <View style={styles.metric}>
            <Text style={styles.metricValue}>
              {stats?.timeToFirstLiveSeconds != null
                ? formatDuration(stats.timeToFirstLiveSeconds)
                : "—"}
            </Text>
            <Text style={styles.metricLabel}>Signup to first live</Text>
          </View>
          <View style={styles.metricDivider} />
          <View style={styles.metric}>
            <Text style={styles.metricValue}>{stats?.liveListingCount ?? 0}</Text>
            <Text style={styles.metricLabel}>Live listings</Text>
          </View>
        </View>
        {stats?.timeToFirstLiveSeconds == null ? (
          <TagField
            label="Not yet"
            value="Publish your first item and the clock stops."
          />
        ) : null}
      </TagCard>

      {items.length === 0 ? (
        <View style={styles.emptyBox}>
          <EmptyState
            title="Nothing listed yet"
            body="Photograph an item and you'll have a finished listing in about a minute."
            actionLabel="Photograph an item"
            onAction={() => router.push("/(tabs)/capture")}
          />
        </View>
      ) : (
        items.map((item) => (
          <ItemRow
            key={item.id}
            item={item}
            onPress={() => router.push(destinationFor(item))}
          />
        ))
      )}
    </Screen>
  );
}

/** Sends the seller wherever the item actually is in the flow. */
function destinationFor(item: ItemSummary): Href {
  if (item.status === "extracting" || item.status === "uploaded") {
    return `/generating/${item.id}`;
  }
  // Already published? Show the record. Otherwise carry on where they left off.
  if (item.jobs.length > 0) return `/listing/${item.id}`;
  return `/listing/${item.id}/review`;
}

function ItemRow({
  item,
  onPress,
}: {
  item: ItemSummary;
  onPress: () => void;
}) {
  const working = item.status === "extracting" || item.status === "uploaded";
  const failed = item.status === "extraction_failed";

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={item.title ?? "Item still processing"}
      style={({ pressed }) => pressed && styles.pressed}
    >
      <TagCard sunk={working}>
        <View style={styles.row}>
          {item.thumbnailUrl ? (
            <Image source={{ uri: item.thumbnailUrl }} style={styles.thumb} />
          ) : (
            <View style={[styles.thumb, styles.thumbEmpty]} />
          )}
          <View style={styles.rowBody}>
            <Text style={styles.itemTitle} numberOfLines={2}>
              {item.title ??
                (working
                  ? "Reading the photos…"
                  : failed
                    ? "Couldn't read this item"
                    : "Untitled item")}
            </Text>
            {failed ? (
              <Text style={styles.failed}>Tap to write it yourself</Text>
            ) : null}
            <View style={styles.chips}>
              {item.jobs.length === 0 ? (
                <Text style={styles.notPublished}>
                  {working ? "Processing" : "Not published"}
                </Text>
              ) : (
                item.jobs.map((job) => (
                  <StatusChip
                    key={job.id}
                    marketplace={job.marketplace}
                    status={job.status}
                    simulated={job.simulated}
                  />
                ))
              )}
            </View>
          </View>
        </View>
      </TagCard>
    </Pressable>
  );
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

const styles = StyleSheet.create({
  metricRow: { flexDirection: "row", alignItems: "stretch", gap: space.lg },
  metric: { flex: 1, gap: space.xs },
  metricDivider: { width: border.hairline, backgroundColor: color.line },
  metricValue: { ...type.metric, color: color.ink },
  metricLabel: { ...type.label, color: color.inkMuted },
  emptyBox: {
    minHeight: 240,
    borderWidth: border.hairline,
    borderColor: color.line,
    borderStyle: "dashed",
    borderRadius: radius.tag,
    backgroundColor: color.paper,
  },
  pressed: { opacity: 0.7 },
  row: { flexDirection: "row", gap: space.md },
  thumb: {
    width: 68,
    height: 84,
    borderRadius: radius.chip,
    borderWidth: border.hairline,
    borderColor: color.line,
    backgroundColor: color.paperSunk,
  },
  thumbEmpty: { borderStyle: "dashed" },
  rowBody: { flex: 1, gap: space.sm },
  itemTitle: { ...type.heading, color: color.ink },
  failed: { ...type.small, color: color.flag },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  notPublished: { ...type.label, color: color.inkFaint },
});
