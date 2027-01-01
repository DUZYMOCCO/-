// Seconds remaining in one 220 ms slash. Atlas cells are independent of gear.
export const SLASH_DURATION = 0.22;
export const SLASH_CONTACT = 0.16;
export const SLASH_FOLLOW = 0.106;
export const SLASH_RECOVER = 0.055;

export function heroSlashCell(remaining) {
  if (!(remaining > 0)) return -1;
  if (remaining > SLASH_CONTACT) return 0;
  if (remaining > SLASH_FOLLOW) return 1;
  if (remaining > SLASH_RECOVER) return 2;
  return 3;
}
