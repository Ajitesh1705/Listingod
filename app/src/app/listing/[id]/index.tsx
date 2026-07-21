import { Image, Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import type { Listing, MappedListing, MarketplaceKey } from "@listingflow/shared";
import { MARKETPLACE_LABELS } from "@listingflow/shared";
import { Button } from "@/components/Button";
import { StatusChip } from "@/components/Chip";
import { Screen } from "@/components/Screen";
import { ErrorState, LoadingState } from "@/components/States";
import { TagCard, TagField, TagRule } from "@/components/Tag";
import { fetchItem, fetchJobs, validateItem } from "@/lib/api";
import { border, color, radius, space, type } from "@/theme/tokens";

/**
 * The full record of a listing, read-only: everything the seller confirmed, plus
 * the copy each marketplace actually received.
 *
 * That second half matters — the same listing goes out as three different pieces
 * of writing, and until you can see them side by side you have to take the
 * adapters' word for it.
 */
export default function ListingDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const { data: item, isPending, error, refetch } = useQuery({
    queryKey: ["item", id],
    queryFn: () => fetchItem(id),
  });

  const { data: jobs = [] } = useQuery({
    queryKey: ["jobs", id],
    queryFn: () => fetchJobs(id),
  });

  const published = jobs.map((job) => job.marketplace);
  const { data: mapping } = useQuery({
    queryKey: ["validate", id, published],
    queryFn: () => validateItem(id, published),
    enabled: published.length > 0,
  });

  if (isPending) {
    return (
      <Screen eyebrow="Listing">
        <LoadingState message="Loading the listing" />
      </Screen>
    );
  }

  if (error || !item?.listing) {
    return (
      <Screen eyebrow="Listing">
        <ErrorState
          title="Nothing to show yet"
          message={
            error?.message ??
            item?.extractionError ??
            "This item doesn't have a listing on it."
          }
          onRetry={() => void refetch()}
        />
      </Screen>
    );
  }

  const listing = item.listing;

  return (
    <Screen
      eyebrow="Listing"
      title={listing.title}
      footer={
        <>
          <Button
            label="Edit this listing"
            onPress={() => router.push(`/listing/${id}/review`)}
          />
          <Button
            label="Back to items"
            variant="quiet"
            onPress={() => router.replace("/(tabs)/dashboard")}
          />
        </>
      }
    >
      {item.photos.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.photoRow}>
            {item.photos.map((photo) => (
              <Image key={photo.id} source={{ uri: photo.url }} style={styles.photo} />
            ))}
          </View>
        </ScrollView>
      ) : null}

      {jobs.length > 0 ? (
        <TagCard>
          <TagRule label="Where it went" />
          {jobs.map((job) => (
            <View key={job.id} style={styles.jobRow}>
              <StatusChip
                marketplace={job.marketplace}
                status={job.status}
                simulated={job.simulated}
              />
              {job.externalUrl && !job.simulated ? (
                <Text
                  style={styles.link}
                  accessibilityRole="link"
                  onPress={() => void Linking.openURL(job.externalUrl!)}
                >
                  {job.externalUrl}
                </Text>
              ) : job.status === "live" ? (
                <Text style={styles.simNote}>
                  Simulated — nothing was published to{" "}
                  {MARKETPLACE_LABELS[job.marketplace]}. Reference {job.externalId}
                </Text>
              ) : null}
              {job.error ? <Text style={styles.error}>{job.error}</Text> : null}
            </View>
          ))}
        </TagCard>
      ) : null}

      <TagCard>
        <TagRule label="Description" />
        <Text style={styles.body}>{listing.description}</Text>
      </TagCard>

      <TagCard>
        <TagRule label="Read from the label" />
        <TagField label="Brand" value={listing.brand.value} />
        <TagField
          label="Size"
          value={`${listing.size.as_labelled}${
            listing.size.normalized && listing.size.normalized !== listing.size.as_labelled
              ? `  ·  ${listing.size.normalized}`
              : ""
          }`}
        />
        <TagField label="Composition" value={listing.material.value} />
      </TagCard>

      <TagCard>
        <TagRule label="The garment" />
        <TagField label="Type" value={listing.garment_type} />
        <TagField
          label="Category"
          value={`${listing.category} · ${listing.subcategory}`}
        />
        <TagField
          label="Colour"
          value={
            listing.color_secondary
              ? `${listing.color_primary} / ${listing.color_secondary}`
              : listing.color_primary
          }
        />
        <TagField label="Condition" value={CONDITION_LABELS[listing.condition]} />
        <TagField label="Condition notes" value={listing.condition_notes} />
        {listing.defects.length > 0 ? (
          <TagField
            label="Disclosed flaws"
            value={listing.defects.map((d) => `· ${d}`).join("\n")}
          />
        ) : null}
        <Measurements listing={listing} />
      </TagCard>

      <TagCard>
        <TagRule label="Price" />
        <Text style={styles.price}>
          £{listing.pricing.suggested}
          <Text style={styles.priceRange}>
            {"  "}range £{listing.pricing.low}–£{listing.pricing.high}
          </Text>
        </Text>
        <TagField label="Why this price" value={listing.pricing.reasoning} />
      </TagCard>

      <TagCard>
        <TagRule label="Search terms" />
        <TagField label="Style" value={listing.style_tags.join(", ") || "—"} />
        <TagField label="Keywords" value={listing.keywords.join(", ") || "—"} />
      </TagCard>

      {mapping?.mapped.length ? (
        <>
          <Text style={styles.sectionNote}>
            The same item, rewritten for each marketplace's own limits and register.
          </Text>
          {mapping.mapped.map((mapped) => (
            <PlatformCopy key={mapped.marketplace} mapped={mapped} />
          ))}
        </>
      ) : null}
    </Screen>
  );
}

const CONDITION_LABELS: Record<Listing["condition"], string> = {
  new_with_tags: "New with tags",
  excellent: "Excellent",
  good: "Good",
  fair: "Fair",
};

function Measurements({ listing }: { listing: Listing }) {
  const rows = Object.entries(listing.measurements).filter(
    (entry): entry is [string, number] => entry[1] !== null,
  );
  return (
    <TagField
      label="Measurements"
      value={
        rows.length > 0
          ? rows.map(([k, cm]) => `${k.replace(/_/g, " ")} ${cm}cm`).join("\n")
          : "Not measured — the photos didn't show a tape."
      }
    />
  );
}

function PlatformCopy({ mapped }: { mapped: MappedListing }) {
  return (
    <TagCard sunk>
      <TagRule label={`As it appears on ${MARKETPLACE_LABELS[mapped.marketplace]}`} />
      <TagField label="Category" value={`${mapped.categoryPath}  (${mapped.categoryId})`} />
      <TagField label="Condition" value={mapped.conditionLabel} />
      <TagField label="Title" value={mapped.title} />
      <View>
        <Text style={styles.copyLabel}>Description</Text>
        <Text style={styles.copyBody}>{mapped.description}</Text>
      </View>
    </TagCard>
  );
}

const styles = StyleSheet.create({
  photoRow: { flexDirection: "row", gap: space.sm },
  photo: {
    width: 110,
    height: 138,
    borderRadius: radius.tag,
    borderWidth: border.hairline,
    borderColor: color.line,
    backgroundColor: color.paper,
  },
  jobRow: {
    gap: space.xs,
    paddingBottom: space.sm,
    borderBottomWidth: border.hairline,
    borderBottomColor: color.line,
  },
  link: { ...type.small, color: color.accent },
  simNote: { ...type.small, color: color.inkMuted },
  error: { ...type.small, color: color.flag },
  body: { ...type.body, color: color.ink },
  price: { ...type.title, color: color.ink },
  priceRange: { ...type.mono, color: color.inkMuted },
  sectionNote: { ...type.small, color: color.inkMuted },
  copyLabel: { ...type.label, color: color.inkMuted, marginBottom: 3 },
  copyBody: { ...type.mono, color: color.ink, fontSize: 12, lineHeight: 18 },
});
