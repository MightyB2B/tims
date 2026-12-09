/** A link a person pasted: only http(s), and no user name or password in it. Stored and shown, never fetched. */
export function isSafeHttpUrl(s: string): boolean {
  try {
    const u = new URL(s);
    return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password;
  } catch {
    return false;
  }
}
