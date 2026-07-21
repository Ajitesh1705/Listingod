import { useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { JobView, ValidationResult } from "@listingflow/shared";
import { MARKETPLACE_LABELS } from "@listingflow/shared";
import { Button } from "@/components/Button";
import { StatusChip } from "@/components/Chip";
import { Screen } from "@/components/Screen";
import { ErrorState, InlineError, LoadingState } from "@/components/States";
import { TagCard, TagRule } from "@/components/Tag";
import { ApiError, fetchItem, fetchJobs, publishItem } from "@/lib/api";
import { useReview } from "@/lib/store";
import { border, color, radius, space, type } from "@/theme/tokens";

/**
 * The last step. The button says "Publish" and what comes back says "Published"
 * — same verb throughout, so the seller never has to work out whether the thing
 * they asked for is the thing that happened.
 */
export default function Publish() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const selected = useReview((s) => s.selectionFor(id));

  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<ValidationResult[]>([]);
  const [publishRequested, setPublishRequested] = useState(false);

  const { data: item, isPending } = useQuery({
    queryKey: ["item", id],
    queryFn: () => fetchItem(id),
  });

  // Always fetched, not just after tapping Publish: re-opening an item that is
  // already live must show that it is live, not offer to publish it again.
  const { data: jobs = [] } = useQuery({
    queryKey: ["jobs", id],
    queryFn: () => fetchJobs(id),
    // Stop polling once every job has reached a terminal state.
    refetchInterval: (query) => {
      const rows = query.state.data ?? [];
      const settled = rows.every(
        (job) => job.status === "live" || job.status === "failed",
      );
      return rows.length > 0 && settled ? false : 1000;
    },
  });

  const publish = useMutation({
    mutationFn: () => publishItem(id, selected),
    onMutate: () => {
      setError(null);
      setBlocked([]);
    },
    onSuccess: () => {
      setPublishRequested(true);
      void queryClient.invalidateQueries({ queryKey: ["items"] });
    },
    onError: (cause) => {
      if (cause instanceof ApiError && cause.status === 422) {
        const results = (cause.body as { results?: ValidationResult[] })?.results;
        setBlocked(results ?? []);
        return;
      }
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Couldn't start publishing. Check your connection and try again.",
      );
    },
  });

  if (isPending) {
    return (
      <Screen eyebrow="Step 04 / Publish">
        <LoadingState message="Loading the listing" />
      </Screen>
    );
  }

  if (!item?.listing) {
    return (
      <Screen eyebrow="Step 04 / Publish">
        <ErrorState
          title="Nothing to publish"
          message="This item has no listing yet."
          onRetry={() => router.replace("/(tabs)/capture")}
          retryLabel="Back to capture"
        />
      </Screen>
    );
  }

  const started = publishRequested || jobs.length > 0;
  const settled =
    started &&
    jobs.length > 0 &&
    jobs.every((job) => job.status === "live" || job.status === "failed");
  const liveCount = jobs.filter((job) => job.status === "live").length;

  return (
    <Screen
      eyebrow="Step 04 / Publish"
      title={settled ? (liveCount > 0 ? "Published" : "Nothing went live") : "Ready to publish"}
      subtitle={
        settled
          ? liveCount > 0
            ? `Live on ${liveCount} of ${jobs.length} marketplace${jobs.length === 1 ? "" : "s"}.`
            : "Every marketplace rejected this listing. The reasons are below."
          : `${item.listing.title}`
      }
      footer={
        settled ? (
          <>
            <Button
              label="List another item"
              onPress={() => router.replace("/(tabs)/capture")}
            />
            <Button
              label="See the full listing"
              variant="secondary"
              onPress={() => router.replace(`/listing/${id}`)}
            />
            <Button
              label="See all items"
              variant="quiet"
              onPress={() => router.replace("/(tabs)/dashboard")}
            />
          </>
        ) : (
          <>
            {error ? <InlineError message={error} /> : null}
            <Button
              label={started ? "Publishing" : `Publish to ${selected.length}`}
              onPress={() => publish.mutate()}
              loading={publish.isPending || (started && !settled)}
              disabled={selected.length === 0 || started}
              hint={
                selected.length === 0
                  ? "Go back and choose a marketplace."
                  : undefined
              }
            />
          </>
        )
      }
    >
      {blocked.length > 0 ? (
        <TagCard>
          <TagRule label="Blocked" />
          {blocked.map((result) => (
            <View key={result.marketplace} style={styles.blockedRow}>
              <Text style={styles.blockedName}>
                {MARKETPLACE_LABELS[result.marketplace]}
              </Text>
              {result.missing.map((problem) => (
                <Text key={problem.field} style={styles.blockedText}>
                  {problem.message}
                </Text>
              ))}
            </View>
          ))}
          <Button
            label="Back to the listing"
            variant="secondary"
            onPress={() => router.back()}
          />
        </TagCard>
      ) : null}

      <TagCard>
        <TagRule label={started ? "Status" : "Publishing to"} />
        {started ? (
          jobs.length === 0 ? (
            <Text style={styles.pending}>Queueing…</Text>
          ) : (
            jobs.map((job) => <JobRow key={job.id} job={job} />)
          )
        ) : (
          selected.map((key) => (
            <Text key={key} style={styles.target}>
              {MARKETPLACE_LABELS[key]}
            </Text>
          ))
        )}
      </TagCard>
    </Screen>
  );
}

function JobRow({ job }: { job: JobView }) {
  return (
    <View style={styles.job}>
      <StatusChip
        marketplace={job.marketplace}
        status={job.status}
        simulated={job.simulated}
      />
      {job.status === "live" && job.externalUrl && !job.simulated ? (
        <Text
          style={styles.link}
          onPress={() => void Linking.openURL(job.externalUrl!)}
          accessibilityRole="link"
        >
          View on {MARKETPLACE_LABELS[job.marketplace]} ↗
        </Text>
      ) : job.status === "live" && job.simulated ? (
        // No link: nothing exists at the other end. Say so plainly rather than
        // offering a URL that 404s.
        <Text style={styles.simNote}>
          Simulated — no listing exists on {MARKETPLACE_LABELS[job.marketplace]}.
          Reference {job.externalId}
        </Text>
      ) : null}
      {job.status === "failed" && job.error ? (
        <Text style={styles.jobError}>{job.error}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  blockedRow: { gap: space.xs },
  blockedName: { ...type.label, color: color.flag },
  blockedText: { ...type.small, color: color.ink },
  job: {
    gap: space.xs,
    paddingVertical: space.sm,
    borderBottomWidth: border.hairline,
    borderBottomColor: color.line,
  },
  jobError: { ...type.small, color: color.flag },
  link: { ...type.small, color: color.accent },
  simNote: { ...type.small, color: color.inkMuted },
  target: { ...type.mono, color: color.ink },
  pending: { ...type.mono, color: color.inkMuted },
});
