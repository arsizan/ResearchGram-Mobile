import { Redirect } from "expo-router";

import { useSession } from "@/providers/SessionProvider";

// 6 Dec 2026: the first screen: the Feed when signed in, otherwise the login
// (after logging in the app opens the Feed, as the website does since 3 Dec).
export default function Index() {
  const { session } = useSession();
  return <Redirect href={session ? "/feed" : "/login"} />;
}
