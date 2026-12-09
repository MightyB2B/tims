"use client";
import { createAuthClient } from "better-auth/react";
import { passkeyClient } from "@better-auth/passkey/client";

/** Browser-side client, used only for WebAuthn (passkey) ceremonies, which must run in the browser. */
export const authClient = createAuthClient({ plugins: [passkeyClient()] });
