import { and, asc, desc, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { invite, passkey, user as userTable } from "@/db/schema";
import { Card, PageHead, Pill } from "@/components/ui";
import { dateTime, shortDate } from "@/lib/labels";
import { ROLE_LABEL, ROLES } from "@/lib/roles";
import { requireUser } from "@/lib/session";
import { setRoleAction } from "./actions";
import { InviteForm, RevokeInvite, UserActions } from "./forms";

export const metadata = { title: "Users" };

const AVATAR = ["#16a34a", "#0ea5e9", "#f59e0b", "#8b5cf6", "#ef4444", "#14b8a6"];

export default async function UsersPage() {
  const me = await requireUser("owner");
  const [users, keys, invites] = await Promise.all([
    db.select().from(userTable).orderBy(asc(userTable.createdAt)),
    db.select({ userId: passkey.userId }).from(passkey),
    db.select().from(invite).where(and(eq(invite.kind, "invite"), isNull(invite.usedAt), gt(invite.expiresAt, new Date()))).orderBy(desc(invite.createdAt)),
  ]);
  const keyCount = new Map<string, number>();
  for (const k of keys) keyCount.set(k.userId, (keyCount.get(k.userId) ?? 0) + 1);

  return (
    <>
      <PageHead title="Users" sub="Invite-only. Nobody can sign up on their own." />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card title="People" aside={`${users.length}`}>
          <ul className="grid gap-3">
            {users.map((u, i) => {
              const methods = [u.twoFactorEnabled ? "TOTP" : null, keyCount.get(u.id) ? `${keyCount.get(u.id)} passkey${keyCount.get(u.id)! > 1 ? "s" : ""}` : null].filter(Boolean).join(" + ");
              const isSelf = u.id === me.id;
              return (
                <li key={u.id} className="grid gap-3 rounded-xl border border-line p-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="grid size-9 place-items-center rounded-full text-[14px] font-semibold text-white" style={{ background: u.disabled ? "#94a3b8" : AVATAR[i % AVATAR.length] }}>
                      {(u.username ?? u.name).slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0 leading-tight">
                      <b className="font-medium">{u.username}</b> {isSelf ? <span className="text-[12px] text-mute">(you)</span> : null}
                      <span className="block text-[12.5px] text-mute">
                        {methods || "Password only"} · joined {shortDate(u.createdAt)}
                      </span>
                    </div>
                    <span className="ml-auto flex items-center gap-2">
                      {u.disabled ? <Pill tone="bad">Disabled</Pill> : null}
                      {isSelf ? (
                        <Pill tone="ok">{ROLE_LABEL[u.role]}</Pill>
                      ) : (
                        <form action={setRoleAction.bind(null, u.id)} className="flex gap-1.5">
                          <select name="role" defaultValue={u.role} aria-label={`Role for ${u.username}`} className="min-h-9 rounded-lg border border-line bg-bg px-2 text-[13px]">
                            {ROLES.map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LABEL[r]}
                              </option>
                            ))}
                          </select>
                          <button className="min-h-9 rounded-lg border border-line px-2.5 text-[13px] hover:bg-panel">Save</button>
                        </form>
                      )}
                    </span>
                  </div>
                  <UserActions id={u.id} disabled={u.disabled} isSelf={isSelf} />
                </li>
              );
            })}
          </ul>
        </Card>
        <div className="grid content-start gap-4">
          <Card title="Invite someone">
            <InviteForm />
          </Card>
          <Card title="Open invites" aside={`${invites.length}`}>
            {invites.length ? (
              <ul className="grid gap-1 text-[14px]">
                {invites.map((i) => (
                  <li key={i.id} className="flex items-center gap-2">
                    <Pill>{ROLE_LABEL[i.role]}</Pill>
                    <span className="truncate">{i.note ?? "No note"}</span>
                    <span className="ml-auto whitespace-nowrap text-[12.5px] text-mute">until {dateTime(i.expiresAt)}</span>
                    <RevokeInvite id={i.id} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-mute">No open invites.</p>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
