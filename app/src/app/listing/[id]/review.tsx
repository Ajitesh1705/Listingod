import { useEffect, useMemo, useState } from "react";
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Listing, MarketplaceKey, ValidationResult } from "@listingflow/shared";
import { CONDITIONS, issuesByField, parsePrice, validateListing } from "@listingflow/shared";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { EditableField } from "@/components/EditableField";
import { MarketplacePicker } from "@/components/MarketplacePicker";
import { Screen } from "@/components/Screen";
import { ErrorState, InlineError, LoadingState } from "@/components/States";
import { TagCard, TagRule } from "@/components/Tag";
import { ApiError, fetchItem, saveListing, validateItem } from "@/lib/api";
import { useReview } from "@/lib/store";
import { border, color, radius, space, type } from "@/theme/tokens";

/**
 * Where the seller confirms what the model read. Everything is editable, and
 * anything the model flagged is pulled out visually with a specific question
 * attached — "Check this against the label", not "please review".
 */
export default function Review() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();

  const selected = useReview((s) => s.selectionFor(id));
  const toggle = useReview((s) => s.toggle);

  const { data: item, isPending, error, refetch } = useQuery({
    queryKey: ["item", id],
    queryFn: () => fetchItem(id),
  });

  /** Local draft so typing never round-trips to the server. */
  const [draft, setDraft] = useState<Listing | null>(null);
  const [priceText, setPriceText] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  useEffect(() => {
    if (item?.listing && !draft) {
      setDraft(item.listing);
      setPriceText(String(item.listing.pricing.suggested));
    }
  }, [item?.listing, draft]);

  const validation = useQuery({
    queryKey: ["validate", id, selected, draft],
    queryFn: () => validateItem(id, selected),
    enabled: Boolean(draft) && selected.length > 0,
  });

  const resultsByMarketplace = useMemo(() => {
    const map: Record<string, ValidationResult | undefined> = {};
    for (const result of validation.data?.results ?? []) {
      map[result.marketplace] = result;
    }
    return map;
  }, [validation.data]);

  const save = useMutation({
    mutationFn: (listing: Listing) => saveListing(id, listing),
    onSuccess: (updated) => {
      queryClient.setQueryData(["item", id], updated);
      void queryClient.invalidateQueries({ queryKey: ["items"] });
      router.push(`/listing/${id}/publish`);
    },
    onError: (cause) =>
      setSaveError(
        cause instanceof ApiError
          ? cause.message
          : "Couldn't save those edits. Check your connection and try again.",
      ),
  });

  if (isPending) {
    return (
      <Screen eyebrow="Step 03 / Review">
        <LoadingState message="Loading the listing" />
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen eyebrow="Step 03 / Review">
        <ErrorState message={error.message} onRetry={() => void refetch()} />
      </Screen>
    );
  }

  if (!draft) {
    return (
      <Screen eyebrow="Step 03 / Review">
        <ErrorState
          title="No listing on this item"
          message={
            item?.extractionError ??
            "This item hasn't produced a listing yet. Go back and take new photos."
          }
          onRetry={() => router.replace("/(tabs)/capture")}
          retryLabel="Take new photos"
        />
      </Screen>
    );
  }

  const set = <K extends keyof Listing>(key: K, value: Listing[K]) =>
    setDraft({ ...draft, [key]: value });

  // Same rules the server enforces on PATCH — imported from shared, not restated.
  const fieldIssues = validateListing(draft);
  const priceUnparsed = priceText !== null && parsePrice(priceText) === null;
  const problems = issuesByField(fieldIssues);
  if (priceUnparsed) {
    problems.set("pricing.suggested", "That isn't a number. Enter an amount like 24.50.");
  }
  const blockedBySelf = problems.size > 0;

  const flaggedCount = [
    draft.brand.needs_review,
    draft.size.needs_review,
    draft.material.needs_review,
  ].filter(Boolean).length;

  const blocking = selected
    .map((key) => resultsByMarketplace[key])
    .filter((result): result is ValidationResult => Boolean(result) && !result!.ok);

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 24}
    >
      <Screen
        eyebrow="Step 03 / Review"
        title="Check the listing"
        subtitle={
          flaggedCount > 0
            ? `${flaggedCount} field${flaggedCount === 1 ? "" : "s"} need${flaggedCount === 1 ? "s" : ""} your eye. The rest was read straight off the photos.`
            : "Everything was read cleanly. Change anything that isn't right."
        }
        footer={
          <>
            {saveError ? <InlineError message={saveError} /> : null}
            <Button
              label="Save and continue"
              onPress={() => {
                setSaveError(null);
                save.mutate(draft);
              }}
              loading={save.isPending}
              disabled={selected.length === 0 || blockedBySelf}
              hint={
                blockedBySelf
                  ? `${problems.size} field${problems.size === 1 ? "" : "s"} above still need${problems.size === 1 ? "s" : ""} fixing.`
                  : selected.length === 0
                    ? "Choose at least one marketplace below."
                    : undefined
              }
            />
          </>
        }
      >
        {item?.photos.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.photoRow}>
              {item.photos.map((photo) => (
                <Image
                  key={photo.id}
                  source={{ uri: photo.url }}
                  style={styles.photo}
                />
              ))}
            </View>
          </ScrollView>
        ) : null}

        <TagCard>
          <TagRule label="The listing" />
          <EditableField
            label={`Title · ${draft.title.length}/80`}
            value={draft.title}
            onChangeText={(v) => set("title", v)}
            problem={problems.get("title")}
          />
          <EditableField
            label="Description"
            value={draft.description}
            onChangeText={(v) => set("description", v)}
            multiline
            problem={problems.get("description")}
          />
        </TagCard>

        <TagCard>
          <TagRule label="Read from the label" />
          <EditableField
            label="Brand"
            value={draft.brand.value}
            onChangeText={(v) => set("brand", { ...draft.brand, value: v })}
            needsReview={draft.brand.needs_review}
            confidence={draft.brand.confidence}
            reviewPrompt="Check this against the brand label."
            problem={problems.get("brand.value")}
          />
          <EditableField
            label="Size as labelled"
            value={draft.size.as_labelled}
            onChangeText={(v) => set("size", { ...draft.size, as_labelled: v })}
            needsReview={draft.size.needs_review}
            confidence={draft.size.confidence}
            reviewPrompt="Check this against the size on the label."
            problem={problems.get("size.as_labelled")}
          />
          <EditableField
            label="Size normalised"
            value={draft.size.normalized}
            onChangeText={(v) => set("size", { ...draft.size, normalized: v })}
          />
          <EditableField
            label="Composition"
            value={draft.material.value}
            onChangeText={(v) => set("material", { ...draft.material, value: v })}
            needsReview={draft.material.needs_review}
            confidence={draft.material.confidence}
            reviewPrompt="Check the fabric percentages on the care label."
          />
        </TagCard>

        <TagCard>
          <TagRule label="The garment" />
          <EditableField
            label="Type"
            value={draft.garment_type}
            onChangeText={(v) => set("garment_type", v)}
            problem={problems.get("garment_type")}
          />
          <EditableField
            label="Category"
            value={draft.subcategory}
            onChangeText={(v) => set("subcategory", v)}
            problem={problems.get("subcategory")}
          />
          <EditableField
            label="Colour"
            value={draft.color_primary}
            onChangeText={(v) => set("color_primary", v)}
            problem={problems.get("color_primary")}
          />
          <ConditionPicker
            value={draft.condition}
            onChange={(v) => set("condition", v)}
          />
          <EditableField
            label="Condition notes"
            value={draft.condition_notes}
            onChangeText={(v) => set("condition_notes", v)}
            multiline
            problem={problems.get("condition_notes")}
          />
          {draft.defects.length > 0 ? (
            <View style={styles.defects}>
              <Text style={styles.defectsLabel}>Disclosed flaws</Text>
              {draft.defects.map((defect) => (
                <Text key={defect} style={styles.defect}>
                  · {defect}
                </Text>
              ))}
            </View>
          ) : null}
        </TagCard>

        <TagCard>
          <TagRule label="Price" />
          <EditableField
            label={`Asking price (${draft.pricing.currency})`}
            value={priceText ?? ""}
            keyboardType="decimal-pad"
            onChangeText={(v) => {
              setPriceText(v);
              const parsed = parsePrice(v);
              if (parsed !== null) {
                set("pricing", { ...draft.pricing, suggested: parsed });
              }
            }}
            problem={problems.get("pricing.suggested")}
          />
          <View style={styles.reasoning}>
            <Text style={styles.reasoningLabel}>Why this price</Text>
            <Text style={styles.reasoningBody}>{draft.pricing.reasoning}</Text>
            <Text style={styles.range}>
              Range £{draft.pricing.low} – £{draft.pricing.high}
            </Text>
          </View>
        </TagCard>

        <TagCard>
          <TagRule label="Publish to" />
          <MarketplacePicker
            selected={selected}
            results={resultsByMarketplace}
            validating={validation.isFetching}
            onToggle={(marketplace) => toggle(id, marketplace)}
          />
          {blocking.length > 0 ? (
            <Text style={styles.blockingNote}>
              Fix the fields above and these clear on their own.
            </Text>
          ) : null}
        </TagCard>
      </Screen>
    </KeyboardAvoidingView>
  );
}

/** Condition is a closed set, so it's a choice rather than a text field. */
function ConditionPicker({
  value,
  onChange,
}: {
  value: Listing["condition"];
  onChange: (value: Listing["condition"]) => void;
}) {
  const LABELS: Record<Listing["condition"], string> = {
    new_with_tags: "New with tags",
    excellent: "Excellent",
    good: "Good",
    fair: "Fair",
  };

  return (
    <View style={styles.conditionBlock}>
      <Text style={styles.conditionLabel}>Condition</Text>
      <View style={styles.conditionRow} accessibilityRole="radiogroup">
        {CONDITIONS.map((option) => (
          <Pressable
            key={option}
            onPress={() => onChange(option)}
            accessibilityRole="radio"
            accessibilityLabel={LABELS[option]}
            accessibilityState={{ selected: option === value }}
            hitSlop={6}
            style={({ pressed }) => pressed && styles.conditionPressed}
          >
            <Chip
              label={LABELS[option]}
              tone={option === value ? "working" : "neutral"}
            />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  photoRow: { flexDirection: "row", gap: space.sm },
  photo: {
    width: 96,
    height: 120,
    borderRadius: radius.tag,
    borderWidth: border.hairline,
    borderColor: color.line,
    backgroundColor: color.paper,
  },
  defects: { gap: space.xs },
  defectsLabel: { ...type.label, color: color.flag },
  defect: { ...type.small, color: color.ink },
  reasoning: {
    backgroundColor: color.paperSunk,
    borderRadius: radius.chip,
    padding: space.md,
    gap: space.xs,
  },
  reasoningLabel: { ...type.label, color: color.inkMuted },
  reasoningBody: { ...type.small, color: color.ink },
  range: { ...type.mono, color: color.inkMuted },
  conditionBlock: { gap: space.sm },
  conditionLabel: { ...type.label, color: color.inkMuted },
  conditionRow: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  conditionPressed: { opacity: 0.6 },
  blockingNote: { ...type.small, color: color.inkMuted },
});
