/** Terabase pairs with one decimal, e.g. 44.2. */
export function formatTbp(bases: number): string {
  return (bases / 1e12).toLocaleString('en-US', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })
}
