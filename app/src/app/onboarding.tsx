import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { Button } from "@/components/Button";
import { InlineError } from "@/components/States";
import { TagCard, TagField, TagRule } from "@/components/Tag";
import { ApiError, signup } from "@/lib/api";
import { useSession } from "@/lib/store";
import { MIN_TAP, border, color, radius, space, type } from "@/theme/tokens";

/**
 * One field, one tap. Everything that could be asked later is asked later —
 * the metric is time to first published listing, and every question before the
 * camera is time spent not listing.
 */
export default function Onboarding() {
  const router = useRouter();
  const signIn = useSession((s) => s.signIn);

  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim());

  async function start() {
    if (!valid || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await signup(email.trim());
      await signIn(result.token, result.email);
      router.replace("/(tabs)/capture");
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Couldn't start your account. Check your connection and try again.",
      );
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.content}>
        <View style={styles.brand}>
          <Text style={styles.eyebrow}>Aistetic</Text>
          <Text style={styles.wordmark}>ListingFlow</Text>
          <Text style={styles.pitch}>
            Photograph an item. Get a finished listing. Publish it.
          </Text>
        </View>

        {/* The signature tag, used here as the product's own label. */}
        <TagCard>
          <TagRule label="What you get" />
          <TagField label="From" value="One photo of a garment" />
          <TagField
            label="To"
            value="Title, description, size, condition, price — on eBay, Vinted and Depop"
          />
          <TagField label="Time" value="About a minute" />
        </TagCard>

        <View style={styles.form}>
          <Text style={styles.label}>Email</Text>
          <TextInput
            value={email}
            onChangeText={(next) => {
              setEmail(next);
              if (error) setError(null);
            }}
            placeholder="you@example.com"
            placeholderTextColor={color.inkFaint}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            returnKeyType="go"
            onSubmitEditing={start}
            editable={!submitting}
            style={styles.input}
            accessibilityLabel="Email address"
          />
          {error ? <InlineError message={error} /> : null}

          <Button
            label="Start free — no card"
            onPress={start}
            loading={submitting}
            disabled={!valid}
            hint={
              email.length > 0 && !valid
                ? "That email address isn't complete yet."
                : undefined
            }
          />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.paperSunk },
  content: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: space.lg,
    gap: space.xl,
  },
  brand: { gap: space.xs },
  eyebrow: { ...type.label, color: color.inkFaint },
  wordmark: { ...type.display, fontSize: 38, lineHeight: 42, color: color.ink },
  pitch: { ...type.body, color: color.inkMuted, marginTop: space.xs },
  form: { gap: space.sm },
  label: { ...type.label, color: color.inkMuted },
  input: {
    minHeight: MIN_TAP,
    backgroundColor: color.paper,
    borderWidth: border.hairline,
    borderColor: color.line,
    borderRadius: radius.control,
    paddingHorizontal: space.md,
    ...type.body,
    color: color.ink,
  },
});
