import { useRef, useState } from "react";
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import * as Haptics from "expo-haptics";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { Screen } from "@/components/Screen";
import { EmptyState, InlineError } from "@/components/States";
import { TagCard, TagField, TagRule } from "@/components/Tag";
import { ApiError, createItem } from "@/lib/api";
import { compressAll, type SourcePhoto } from "@/lib/images";
import { useCapture } from "@/lib/store";
import {
  MIN_TAP,
  border,
  color,
  radius,
  space,
  type,
} from "@/theme/tokens";

const MAX_PHOTOS = 8;

export default function Capture() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);

  const [photos, setPhotos] = useState<SourcePhoto[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [busy, setBusy] = useState<"shooting" | "uploading" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reset = useCapture((s) => s.reset);

  const full = photos.length >= MAX_PHOTOS;

  function add(next: SourcePhoto[]) {
    setError(null);
    setPhotos((current) => [...current, ...next].slice(0, MAX_PHOTOS));
  }

  async function shoot() {
    if (busy || full) return;
    setBusy("shooting");
    try {
      const shot = await cameraRef.current?.takePictureAsync({ quality: 1 });
      if (shot) {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        add([{ uri: shot.uri, width: shot.width, height: shot.height }]);
      }
    } catch {
      setError("The camera didn't return a photo. Try again.");
    } finally {
      setBusy(null);
    }
  }

  async function pickFromLibrary() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: MAX_PHOTOS - photos.length,
      quality: 1,
    });
    if (result.canceled) return;
    add(
      result.assets.map((asset) => ({
        uri: asset.uri,
        width: asset.width,
        height: asset.height,
      })),
    );
  }

  /** Compress on device, then upload. Extraction starts server-side immediately. */
  async function generate() {
    if (photos.length === 0 || busy) return;
    setBusy("uploading");
    setError(null);
    try {
      const compressed = await compressAll(photos);
      const { itemId } = await createItem(compressed);
      setPhotos([]);
      reset();
      router.push(`/generating/${itemId}`);
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Couldn't upload those photos. Check your connection and try again.",
      );
    } finally {
      setBusy(null);
    }
  }

  if (cameraOpen) {
    return (
      <CameraShutter
        cameraRef={cameraRef}
        count={photos.length}
        busy={busy === "shooting"}
        full={full}
        onShoot={shoot}
        onDone={() => setCameraOpen(false)}
      />
    );
  }

  return (
    <Screen
      eyebrow="Step 01 / Capture"
      title="New item"
      subtitle="Photograph the garment. More angles make a better listing."
      footer={
        <Button
          label={photos.length > 0 ? `Generate listing (${photos.length})` : "Generate listing"}
          onPress={generate}
          loading={busy === "uploading"}
          disabled={photos.length === 0}
          hint={photos.length === 0 ? "Add at least one photo first." : undefined}
        />
      }
    >
      {/* Persistent, not dismissible: the label shot is what makes brand, size
          and composition real rather than guessed. */}
      <TagCard>
        <TagRule label="For best results" />
        <TagField
          label="Include"
          value="A photo of the care or brand label"
        />
        <Text style={styles.nudgeBody}>
          Brand, size and fabric are read straight off the label. Without one
          they get flagged for you to fill in by hand.
        </Text>
      </TagCard>

      {error ? <InlineError message={error} /> : null}

      {photos.length === 0 ? (
        <View style={styles.emptyBox}>
          <EmptyState
            compact
            title="No photos yet"
            body="Start with the front of the garment, then the label."
          />
        </View>
      ) : (
        <View style={styles.strip}>
          <Text style={styles.stripLabel}>
            {photos.length} of {MAX_PHOTOS} photos
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.thumbRow}>
              {photos.map((photo, index) => (
                <Thumb
                  key={photo.uri}
                  uri={photo.uri}
                  index={index}
                  onRemove={() =>
                    setPhotos((current) =>
                      current.filter((p) => p.uri !== photo.uri),
                    )
                  }
                />
              ))}
            </View>
          </ScrollView>
        </View>
      )}

      <View style={styles.actions}>
        <Button
          label="Take photo"
          variant="secondary"
          onPress={async () => {
            if (!permission?.granted) {
              const next = await requestPermission();
              if (!next.granted) {
                setError(
                  "Camera access is off. Turn it on in Settings, or add photos from your library instead.",
                );
                return;
              }
            }
            setCameraOpen(true);
          }}
          disabled={full}
          hint={full ? `That's the ${MAX_PHOTOS}-photo limit.` : undefined}
          style={styles.action}
        />
        <Button
          label="Add from library"
          variant="quiet"
          onPress={pickFromLibrary}
          disabled={full}
          style={styles.action}
        />
      </View>
    </Screen>
  );
}

function Thumb({
  uri,
  index,
  onRemove,
}: {
  uri: string;
  index: number;
  onRemove: () => void;
}) {
  return (
    <View style={styles.thumb}>
      <Image source={{ uri }} style={styles.thumbImage} />
      <Text style={styles.thumbIndex}>{String(index + 1).padStart(2, "0")}</Text>
      <Pressable
        onPress={onRemove}
        style={styles.thumbRemove}
        accessibilityRole="button"
        accessibilityLabel={`Remove photo ${index + 1}`}
        hitSlop={8}
      >
        <Text style={styles.thumbRemoveText}>Remove</Text>
      </Pressable>
    </View>
  );
}

/** Full-bleed camera. Chrome kept to the shutter and a count — nothing to read. */
function CameraShutter({
  cameraRef,
  count,
  busy,
  full,
  onShoot,
  onDone,
}: {
  cameraRef: React.RefObject<CameraView | null>;
  count: number;
  busy: boolean;
  full: boolean;
  onShoot: () => void;
  onDone: () => void;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.cameraRoot}>
      <CameraView ref={cameraRef} style={StyleSheet.absoluteFill} facing="back" />
      <View style={[styles.cameraTop, { paddingTop: insets.top + space.md }]}>
        <Text style={styles.cameraHint}>
          {full ? "Photo limit reached" : "Front, back, label, any flaws"}
        </Text>
      </View>
      <View style={[styles.cameraBar, { paddingBottom: insets.bottom + space.lg }]}>
        <Text style={styles.cameraCount}>
          {String(count).padStart(2, "0")} taken
        </Text>
        <Pressable
          onPress={onShoot}
          disabled={busy || full}
          style={({ pressed }) => [
            styles.shutter,
            pressed && styles.shutterPressed,
            (busy || full) && styles.shutterInert,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Take photo"
        >
          <View style={styles.shutterInner} />
        </Pressable>
        <Pressable
          onPress={onDone}
          style={styles.cameraDone}
          accessibilityRole="button"
          accessibilityLabel="Done taking photos"
          hitSlop={8}
        >
          <Text style={styles.cameraDoneText}>Done</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  nudgeBody: { ...type.small, color: color.inkMuted },
  emptyBox: {
    borderWidth: border.hairline,
    borderColor: color.line,
    borderStyle: "dashed",
    borderRadius: radius.tag,
    backgroundColor: color.paper,
  },
  strip: { gap: space.sm },
  stripLabel: { ...type.label, color: color.inkMuted },
  thumbRow: { flexDirection: "row", gap: space.sm },
  thumb: {
    width: 104,
    backgroundColor: color.paper,
    borderWidth: border.hairline,
    borderColor: color.line,
    borderRadius: radius.tag,
    padding: space.sm,
    gap: space.xs,
  },
  thumbImage: {
    width: "100%",
    height: 104,
    borderRadius: radius.chip,
    backgroundColor: color.paperSunk,
  },
  thumbIndex: { ...type.label, color: color.inkFaint },
  thumbRemove: { minHeight: 24, justifyContent: "center" },
  thumbRemoveText: { ...type.label, color: color.flag },
  actions: { gap: space.sm },
  action: {},

  cameraRoot: { flex: 1, backgroundColor: "#000" },
  cameraTop: {
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
    alignItems: "center",
  },
  cameraHint: {
    ...type.label,
    color: color.white,
    backgroundColor: "rgba(0,0,0,0.45)",
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.chip,
    overflow: "hidden",
  },
  cameraBar: {
    marginTop: "auto",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
  },
  cameraCount: { ...type.label, color: color.white, width: 72 },
  shutter: {
    width: 72,
    height: 72,
    borderRadius: radius.full,
    borderWidth: 3,
    borderColor: color.white,
    alignItems: "center",
    justifyContent: "center",
  },
  shutterPressed: { opacity: 0.7 },
  shutterInert: { opacity: 0.35 },
  shutterInner: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    backgroundColor: color.white,
  },
  cameraDone: {
    width: 72,
    minHeight: MIN_TAP,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  cameraDoneText: { ...type.bodyStrong, color: color.white },
});
