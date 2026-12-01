export const PLATFORM_ALIASES: Readonly<Record<string, string>> = {
  "M6000及以上": "M6000",
};

const PLATFORM_ALIASES_LOWER: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(PLATFORM_ALIASES).map(([key, value]) => [key.toLowerCase(), value]),
);

export const PLATFORM_SEPARATOR_RE = /[、,，]/;

export const getPlatformAliasTarget = (value: string | null | undefined): string | null => {
  const cleaned = (value || "").trim().toLowerCase();
  if (!cleaned) return null;
  return PLATFORM_ALIASES_LOWER[cleaned] ?? null;
};

export const canonicalPlatformName = (value: string | null | undefined) => {
  const cleaned = (value || "").trim();
  if (!cleaned) return "";
  return PLATFORM_ALIASES_LOWER[cleaned.toLowerCase()] ?? cleaned;
};

export const parsePlatformList = (value: string | null | undefined, catalog?: readonly string[]) => {
  const catalogByLower = new Map<string, string>();
  if (catalog) {
    for (const item of catalog) {
      const canonical = canonicalPlatformName(item);
      if (canonical && !catalogByLower.has(canonical.toLowerCase())) {
        catalogByLower.set(canonical.toLowerCase(), canonical);
      }
    }
  }
  const result: string[] = [];
  const seenLower = new Set<string>();
  for (const part of (value || "").split(PLATFORM_SEPARATOR_RE)) {
    const canonical = canonicalPlatformName(part);
    const lowered = canonical.toLowerCase();
    if (!canonical || seenLower.has(lowered)) continue;
    seenLower.add(lowered);
    result.push(catalogByLower.get(lowered) ?? canonical);
  }
  return result;
};

export const serializePlatformList = (values: string[], catalog?: readonly string[]) => {
  const catalogByLower = new Map<string, string>();
  if (catalog) {
    for (const item of catalog) {
      const canonical = canonicalPlatformName(item);
      if (canonical && !catalogByLower.has(canonical.toLowerCase())) {
        catalogByLower.set(canonical.toLowerCase(), canonical);
      }
    }
  }
  const result: string[] = [];
  const seenLower = new Set<string>();
  for (const item of values) {
    const canonical = canonicalPlatformName(item);
    const lowered = canonical.toLowerCase();
    if (!canonical || seenLower.has(lowered)) continue;
    seenLower.add(lowered);
    result.push(catalogByLower.get(lowered) ?? canonical);
  }
  return result.join("、");
};

export const mergePlatformOptions = (catalog: readonly string[], selected: readonly string[]) => {
  const result: string[] = [];
  const seenLower = new Set<string>();
  for (const item of [...catalog, ...selected]) {
    const canonical = canonicalPlatformName(item);
    const lowered = canonical.toLowerCase();
    if (!canonical || seenLower.has(lowered)) continue;
    seenLower.add(lowered);
    result.push(canonical);
  }
  return result;
};

export const certificateHasPlatform = (platform: string | null | undefined, selectedPlatform: string) => {
  const target = canonicalPlatformName(selectedPlatform).toLowerCase();
  if (!target) return false;
  return parsePlatformList(platform).some((item) => item.toLowerCase() === target);
};
