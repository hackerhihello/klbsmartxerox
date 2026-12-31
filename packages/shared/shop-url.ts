export function slugFromName(name: string): string {
  const compact = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 48);
  if (!compact) return "shop";
  if (
    compact.length < 3 ||
    ["admin", "owner", "demo", "assets", "api", "privacy"].includes(compact)
  )
    return "shop-" + compact;
  return compact;
}

export function pathSlugFrom(path: string): string {
  return /^\/([a-z0-9-]{3,48})\/?$/i.exec(path)?.[1].toLowerCase() ?? "";
}
