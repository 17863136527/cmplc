export const parsePlatformList = (value: string | null | undefined) =>
  (value || "")
    .split(/[、,，]/)
    .map((item) => item.trim())
    .filter(Boolean);

export const serializePlatformList = (values: string[]) => Array.from(new Set(values)).join("、");

export const certificateHasPlatform = (platform: string | null | undefined, selectedPlatform: string) =>
  parsePlatformList(platform).includes(selectedPlatform);
