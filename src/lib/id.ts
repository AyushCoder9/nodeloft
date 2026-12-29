const ABC = "abcdefghijkmnpqrstuvwxyz23456789";
export function newId(size = 12): string {
  const bytes = crypto.getRandomValues(new Uint8Array(size));
  let s = "";
  for (const b of bytes) s += ABC[b % ABC.length];
  return s;
}
