import { TwoFactorForm } from "./two-factor-form";

export const metadata = { title: "Two-step check" };

export default function TwoFactorPage() {
  return (
    <div className="grid gap-5">
      <div>
        <h1 className="text-[26px] font-bold tracking-tight">Two-step check</h1>
        <p className="mt-1 text-[14px] text-mute">Enter the 6-digit code from your authenticator app.</p>
      </div>
      <TwoFactorForm />
    </div>
  );
}
