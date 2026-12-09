import { redirect } from "next/navigation";
import { Alert } from "@/components/ui";
import { getCurrentUser } from "@/lib/session";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getCurrentUser()) redirect("/");
  const sp = await searchParams;
  const notice = sp.setup ? "Owner account created. Sign in, then turn on two-step sign-in." : sp.joined ? "Account created. Sign in to continue." : sp.reset ? "Password changed. Sign in with your new password." : null;
  return (
    <div className="grid gap-5">
      <h1 className="text-[26px] font-bold tracking-tight">Sign in</h1>
      {notice ? <Alert tone="ok">{notice}</Alert> : null}
      <LoginForm />
    </div>
  );
}
