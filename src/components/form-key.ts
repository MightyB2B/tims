let n = 0;
const seen = new WeakMap<object, string>();

/**
 * A key that changes each time a form action answers. Giving it to the <form> remounts it with the
 * values the action sent back, which keeps <select>s right: React's reset after an action restores
 * their first default instead.
 */
export function formKey(state: object | undefined | null): string {
  if (!state) return "new";
  let k = seen.get(state);
  if (!k) {
    k = `s${++n}`;
    seen.set(state, k);
  }
  return k;
}
