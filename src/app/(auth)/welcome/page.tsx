import { WelcomeForm } from "./welcome-form";

export const metadata = { title: "Welcome" };

/** Redeems setup, invite and reset links. The token lives in the URL #fragment, so it never reaches server logs. */
export default function WelcomePage() {
  return <WelcomeForm />;
}
