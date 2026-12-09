/**
 * Password rules after NIST SP 800-63B-4: length and a blocklist, never composition rules or expiry.
 * 15+ characters when the password is the only factor, 8+ once two-step sign-in is on, 128 max.
 * Pure module (no server imports) so it can be unit-tested.
 */
export function checkPasswordPolicy(password: string, opts: { username?: string; hasSecondFactor?: boolean } = {}): string | null {
  const min = opts.hasSecondFactor ? 8 : 15;
  const length = [...password].length;
  if (length < min) return `Use at least ${min} characters.${opts.hasSecondFactor ? "" : " Tip: a few unrelated words works well."}`;
  if (length > 128) return "Use 128 characters or fewer.";

  const lower = password.toLowerCase();
  if (opts.username && lower.includes(opts.username.toLowerCase())) return "Don't include your username.";
  if (/^(.)\1+$/.test(password)) return "That password is too easy to guess.";
  if (lower.includes("tims") && length < 20) return "Don't build the password around the app's name.";

  const squashed = lower.replace(/[^a-z0-9]/g, "");
  if (COMMON.has(lower) || COMMON.has(squashed) || isSequence(squashed) || isRepeat(squashed)) return COMMON_MSG;

  // A common word padded with digits, a keyboard run or a repeated character is still a common password.
  if (COMMON.has(squashed.replace(/^\d+|\d+$/g, ""))) return CLOSE_MSG;
  for (const word of STEMS) {
    if (squashed.startsWith(word) && weakPadding(squashed.slice(word.length))) return CLOSE_MSG;
    if (squashed.endsWith(word) && weakPadding(squashed.slice(0, -word.length))) return CLOSE_MSG;
  }
  return null;
}

const COMMON_MSG = "That password is on a list of common passwords. Choose another.";
const CLOSE_MSG = "That password is too close to a common password.";

function weakPadding(rest: string) {
  return rest.length < 6 || /^\d+$/.test(rest) || isSequence(rest) || isRepeat(rest) || STEMS.includes(rest);
}

function isRepeat(s: string) {
  // "abcabcabc", "2024202420242024": a short chunk repeated
  for (let n = 1; n <= Math.min(6, s.length / 2); n++) if (s.slice(0, n).repeat(Math.ceil(s.length / n)).slice(0, s.length) === s) return true;
  return false;
}

function isSequence(s: string) {
  if (s.length < 6) return false;
  const runs = ["abcdefghijklmnopqrstuvwxyz", "0123456789", "qwertyuiopasdfghjklzxcvbnm", "1qaz2wsx3edc4rfv5tgb", "zaq1xsw2cde3vfr4bgt5"];
  return runs.some((q) => {
    const loop = q + q;
    return loop.includes(s) || [...loop].reverse().join("").includes(s);
  });
}

// A compact offline list of the most common passwords and the words they're built from.
// A larger breached-password list can be dropped in later; nothing is ever sent off the server.
const COMMON = new Set(
  `123456 123456789 12345678 password qwerty123 qwerty 1q2w3e4r 111111 123123 1234567890 000000 iloveyou
  password1 password123 passw0rd letmein welcome welcome1 admin admin123 administrator root toor changeme
  monkey dragon football baseball sunshine princess shadow master superman batman trustno1 starwars
  qwertyuiop asdfghjkl zxcvbnm abc123 abcd1234 secret secret123 login hello hello123 freedom whatever
  nintendo playstation xbox360 gameboy pokemon minecraft fortnite
  correcthorsebatterystaple thequickbrownfox passwordpassword passwordpassword1 qwertyqwerty
  1234512345 1234567812345678 letmeinletmein iloveyouiloveyou`.split(/\s+/),
);
const STEMS = ["password", "passw0rd", "qwerty", "letmein", "welcome", "iloveyou", "admin", "changeme", "secret", "monkey", "dragon", "football", "nintendo", "pokemon"];
