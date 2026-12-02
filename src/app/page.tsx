import { Dashboard } from "@/components/dashboard";
import { SignIn } from "@/components/sign-in";
import { getAccess } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function Home() {
  const access = await getAccess();
  return access ? <Dashboard operator={access === "operator"} /> : <SignIn />;
}
