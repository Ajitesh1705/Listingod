import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

/**
 * The bearer token, kept in the device keychain. It is the app's only credential
 * — there is no OpenAI key here and there never should be.
 *
 * PROD: when auth becomes real, this stores a short-lived access token and a
 * refresh token, and gains a refresh path. The read/write surface stays as is.
 */

const TOKEN_KEY = "listingflow.token";
const EMAIL_KEY = "listingflow.email";

/**
 * SecureStore is native-only. The web build exists for quick review in a browser,
 * not as a target, so it falls back to localStorage — which is not secure storage
 * and is fine only because the token is a demo stub.
 */
const isWeb = Platform.OS === "web";

async function read(key: string): Promise<string | null> {
  if (isWeb) return globalThis.localStorage?.getItem(key) ?? null;
  return SecureStore.getItemAsync(key);
}

async function write(key: string, value: string | null): Promise<void> {
  if (isWeb) {
    if (value === null) globalThis.localStorage?.removeItem(key);
    else globalThis.localStorage?.setItem(key, value);
    return;
  }
  if (value === null) await SecureStore.deleteItemAsync(key);
  else await SecureStore.setItemAsync(key, value);
}

export const getToken = () => read(TOKEN_KEY);
export const getEmail = () => read(EMAIL_KEY);

export async function saveSession(token: string, email: string): Promise<void> {
  await Promise.all([write(TOKEN_KEY, token), write(EMAIL_KEY, email)]);
}

export async function clearSession(): Promise<void> {
  await Promise.all([write(TOKEN_KEY, null), write(EMAIL_KEY, null)]);
}
