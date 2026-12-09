import { desc, eq, gt, and } from "drizzle-orm";
import { db } from "@/db";
import { passkey, session } from "@/db/schema";
import { Alert, Card, PageHead, Pill } from "@/components/ui";
import { dateTime } from "@/lib/labels";
import { ROLE_HELP, ROLE_LABEL } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { ChangePasswordForm, Passkeys, SessionList, TwoFactorManage, TwoFactorSetup } from "./forms";

export const metadata = { title: "Account and security" };

function device(ua: string | null) {
  if (!ua) return "Unknown device";
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Device";
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${browser} on ${os}`;
}

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  // Reachable before two-step sign-in is on: this is where the Owner sets it up (requireUser sends them here).
  const user = await requireUser("viewer", { allowPendingTwoStep: true });
  const sp = await searchParams;
  const [keys, sessions] = await Promise.all([
    db.select({ id: passkey.id, name: passkey.name, createdAt: passkey.createdAt }).from(passkey).where(eq(passkey.userId, user.id)),
    db.select().from(session).where(and(eq(session.userId, user.id), gt(session.expiresAt, new Date()))).orderBy(desc(session.updatedAt)),
  ]);

  return (
    <>
      <PageHead
        title="Account and security"
        sub={
          <span className="flex flex-wrap items-center gap-2">
            Signed in as <b className="text-ink">{user.username}</b> <Pill tone="ok">{ROLE_LABEL[user.role]}</Pill> {ROLE_HELP[user.role]}
          </span>
        }
      />
      {sp.require2fa && !user.twoFactorEnabled ? (
        <div className="mb-5">
          <Alert tone="tst">The Owner account must use two-step sign-in. Set it up below to unlock the rest of TIMS.</Alert>
        </div>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Two-step sign-in" aside={user.twoFactorEnabled ? <Pill tone="ok">On</Pill> : <Pill tone="tst">Off</Pill>}>
          {user.twoFactorEnabled ? <TwoFactorManage canDisable={user.role !== "owner"} /> : <TwoFactorSetup />}
        </Card>
        <Card title="Passkeys" aside={`${keys.length}`}>
          <Passkeys keys={keys.map((k) => ({ id: k.id, name: k.name, createdAt: k.createdAt ? k.createdAt.toISOString() : null }))} />
        </Card>
        <Card title="Password">
          <ChangePasswordForm hasSecondFactor={user.twoFactorEnabled} />
        </Card>
        <Card title="Where you're signed in" aside={`${sessions.length}`}>
          <SessionList
            sessions={sessions.map((s) => ({ id: s.id, current: s.id === user.sessionId, device: device(s.userAgent), ip: s.ipAddress, lastSeen: dateTime(s.updatedAt) }))}
          />
          <p className="mt-3 text-[12.5px] text-mute">Sessions end after 24 hours without activity, and after 30 days no matter what.</p>
        </Card>
      </div>
    </>
  );
}
