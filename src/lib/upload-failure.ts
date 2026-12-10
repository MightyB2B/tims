/**
 * Safari (macOS) can stall partway through an upload over HTTP/3, and the request then never reaches
 * TIMS: the browser reports a network error ("Load failed") instead of a response. Chrome is not affected.
 */
export function isSafari(userAgent: string) {
  return /Safari\//.test(userAgent) && !/Chrome\/|Chromium\/|CriOS\/|FxiOS\/|EdgiOS\/|Edg\/|OPR\/|Android/.test(userAgent);
}

/** The message for an upload that never got an answer from the server. */
export function uploadFailedMessage(userAgent: string) {
  return isSafari(userAgent)
    ? "The upload didn't reach TIMS. Safari sometimes stalls when uploading photos here. Please use Google Chrome if this message appears."
    : "The upload didn't reach TIMS. Check your connection and try again.";
}

/** A network failure, as opposed to an error the server sent back. Browsers raise these as TypeError. */
export function isNetworkFailure(err: unknown) {
  return err instanceof TypeError;
}
