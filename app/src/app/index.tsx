import { Redirect } from "expo-router";
import { useSession } from "@/lib/store";

/** The session has already been restored in the root layout, so this is a straight fork. */
export default function Index() {
  const token = useSession((s) => s.token);
  return <Redirect href={token ? "/(tabs)/capture" : "/onboarding"} />;
}
