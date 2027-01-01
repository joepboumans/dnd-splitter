/** Deep equality for plain JSON-like state, with keys in the order the Session writes them. */
export function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}
