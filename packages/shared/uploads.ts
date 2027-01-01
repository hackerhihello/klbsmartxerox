export const maxUploadMB = 100;
export function checkSources(sizes: number[], limit: number) {
  if (
    !Array.isArray(sizes) ||
    !sizes.length ||
    sizes.length > 20 ||
    sizes.some((n) => !Number.isSafeInteger(n) || n < 1 || n > limit * 1000000)
  )
    throw Error(
      limit + " MB maximum per file. Choose up to 20 non-empty files.",
    );
}
