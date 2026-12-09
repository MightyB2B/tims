import "server-only";
import { hash, verify } from "@node-rs/argon2";

export { checkPasswordPolicy } from "./password-policy";

// OWASP Password Storage Cheat Sheet: Argon2id with m=19 MiB, t=2, p=1.
const ARGON2 = { algorithm: 2 /* Argon2id */, memoryCost: 19456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(password: string) {
  return hash(password, ARGON2);
}

export async function verifyPassword({ hash: stored, password }: { hash: string; password: string }) {
  try {
    return await verify(stored, password);
  } catch {
    return false; // malformed hash: fail closed
  }
}
