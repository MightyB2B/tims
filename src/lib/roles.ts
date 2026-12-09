export const ROLES = ["owner", "editor", "viewer"] as const;
export type Role = (typeof ROLES)[number];

const RANK: Record<Role, number> = { viewer: 1, editor: 2, owner: 3 };

/** True when `role` is at least `min`. Unknown roles get nothing (deny by default). */
export function hasRole(role: string | null | undefined, min: Role): boolean {
  if (!role || !Object.hasOwn(RANK, role)) return false;
  return RANK[role as Role] >= RANK[min];
}

export const ROLE_LABEL: Record<Role, string> = { owner: "Owner", editor: "Editor", viewer: "Viewer" };
export const ROLE_HELP: Record<Role, string> = {
  owner: "Everything, including users and settings",
  editor: "Create and change inventory",
  viewer: "Look only",
};
