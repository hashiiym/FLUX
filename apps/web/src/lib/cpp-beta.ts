export function cppBetaEnabled(account: string, config?: string) {
  if (!config?.trim()) return true;
  const ids = new Set(config.split(",").map(id => id.trim()).filter(Boolean));
  return ids.size <= 10 && ids.has(account);
}
