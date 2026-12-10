import { hasRole, type Role } from "./roles";

/** Where an Owner without two-step sign-in is sent. The account page must allow them, or this would redirect to itself. */
export const TWO_STEP_SETUP_PATH = "/account?require2fa=1";

export type AccessOptions = {
  /** Let an Owner who hasn't turned on two-step sign-in through. Only the account page and its actions set this. */
  allowPendingTwoStep?: boolean;
};

export type AccessDecision = "ok" | "sign-in" | "two-step" | "denied";

/** The Owner must use two-step sign-in before the rest of TIMS opens. */
export function needsTwoStep(user: { role: string; twoFactorEnabled: boolean }) {
  return user.role === "owner" && !user.twoFactorEnabled;
}

/**
 * Who may see a page or run an action. Pure, so it's testable without a request.
 * Checked in every page and action rather than in the shared layout, because layouts
 * don't re-render on client-side navigation.
 */
export function decideAccess(user: { role: string; twoFactorEnabled: boolean } | null, min: Role, opts: AccessOptions = {}): AccessDecision {
  if (!user) return "sign-in";
  if (needsTwoStep(user) && !opts.allowPendingTwoStep) return "two-step";
  if (!hasRole(user.role, min)) return "denied";
  return "ok";
}

/** Where `requireUser` sends someone it turns away. */
export const ACCESS_REDIRECT: Record<Exclude<AccessDecision, "ok">, string> = {
  "sign-in": "/login",
  "two-step": TWO_STEP_SETUP_PATH,
  denied: "/?denied=1",
};
