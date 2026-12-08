/** A group's photo, or its initials on a tinted circle when it has none. */
export function GroupAvatar({
  name,
  photoUrl,
  className,
  letters = 2,
}: {
  name: string;
  photoUrl?: string | null;
  /** Size, shape, tint and text size of the circle. */
  className: string;
  /** How many initials to show when there is no photo. */
  letters?: 1 | 2;
}) {
  const initials =
    (name || "?")
      .trim()
      .split(/\s+/)
      .map((w) => w[0] ?? "")
      .join("")
      .slice(0, letters)
      .toUpperCase() || "?";
  if (photoUrl) {
    return <img src={photoUrl} alt="" loading="lazy" decoding="async" className={`${className} shrink-0 rounded-full object-cover`} />;
  }
  return <span className={`${className} grid shrink-0 place-items-center rounded-full`}>{initials}</span>;
}
