import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import type { MarketplaceKey } from "@listingflow/shared";
import { MARKETPLACES, MARKETPLACE_LABELS } from "@listingflow/shared";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { Screen } from "@/components/Screen";
import { TagCard, TagField, TagRule } from "@/components/Tag";
import { API_URL, fetchMe } from "@/lib/api";
import { useSession } from "@/lib/store";
import { border, color, space, type } from "@/theme/tokens";

/**
 * PROD: each "Connect" runs the platform's OAuth flow and stores the resulting
 * token server-side against the user. eBay has a real one (sell.inventory scope).
 * Vinted and Depop do not offer third-party listing OAuth at all — that reality
 * is stated here rather than hidden behind a button that would never work.
 */

const CONNECTION_NOTES: Record<MarketplaceKey, string> = {
  ebay: "Real OAuth in production — eBay publishes a Sell/Inventory API.",
  vinted: "No public listing API. Real publishing needs a partnership or a hand-off.",
  depop: "No public listing API. Same as Vinted.",
};

export default function Settings() {
  const router = useRouter();
  const email = useSession((s) => s.email);
  const signOut = useSession((s) => s.signOut);
  const me = useQuery({ queryKey: ["me"], queryFn: fetchMe });

  return (
    <Screen eyebrow="Settings" title="Account">
      <TagCard>
        <TagRule label="Signed in as" />
        <TagField label="Email" value={email ?? me.data?.email ?? "—"} />
        <TagField label="Items" value={String(me.data?.stats.itemCount ?? 0)} />
      </TagCard>

      <TagCard>
        <TagRule label="Connected marketplaces" />
        <Text style={styles.note}>
          Connecting is stubbed in this demo — publishing is simulated for all
          three. Only eBay has a real listing API to connect to.
        </Text>
        {MARKETPLACES.map((key) => (
          <View key={key} style={styles.connection}>
            <View style={styles.connectionHead}>
              <Text style={styles.connectionName}>{MARKETPLACE_LABELS[key]}</Text>
              <Chip label="Simulated" tone="neutral" />
            </View>
            <Text style={styles.connectionNote}>{CONNECTION_NOTES[key]}</Text>
            <Button
              label={`Connect ${MARKETPLACE_LABELS[key]}`}
              variant="quiet"
              onPress={() => undefined}
              disabled
            />
          </View>
        ))}
      </TagCard>

      <TagCard sunk>
        <TagRule label="Backend" />
        <TagField label="API" value={API_URL} />
        <Text style={styles.note}>
          The OpenAI key lives only on the server. This app never holds one.
        </Text>
      </TagCard>

      <Button
        label="Sign out"
        variant="secondary"
        onPress={async () => {
          await signOut();
          router.replace("/onboarding");
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  connection: {
    gap: space.sm,
    paddingTop: space.md,
    borderTopWidth: border.hairline,
    borderTopColor: color.line,
  },
  connectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space.sm,
  },
  connectionName: { ...type.bodyStrong, color: color.ink },
  connectionNote: { ...type.small, color: color.inkMuted },
  note: { ...type.small, color: color.inkMuted },
});
