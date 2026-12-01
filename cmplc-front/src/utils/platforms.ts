export const PLATFORM_ALIASES: Readonly<Record<string, string>> = {
  "M6000及以上": "M6000",
};

export const PLATFORM_SEPARATOR_RE = /[、,，]/;

export const canonicalPlatformName = (value: string | null | undefined) => {
  const cleaned = (value || "").trim();
  if (!cleaned) return "";
  return PLATFORM_ALIASES[cleaned] ?? cleaned;
};

export const parsePlatformList = (value: string | null | undefined) =>
  Array.from(
    new Set(
      (value || "")
        .split(PLATFORM_SEPARATOR_RE)
        .map((item) => canonicalPlatformName(item))
        .filter(Boolean),
    ),
  );

export const serializePlatformList = (values: string[]) =>
  Array.from(new Set(values.map((item) => canonicalPlatformName(item)).filter(Boolean))).join("、");

export const certificateHasPlatform = (platform: string | null | undefined, selectedPlatform: string) =>
  parsePlatformList(platform).includes(canonicalPlatformName(selectedPlatform));
