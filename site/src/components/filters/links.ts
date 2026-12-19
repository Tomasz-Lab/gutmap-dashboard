/** ENA browser page of an accession (BioProject / study), used as a study's source link. */
export function enaBrowserUrl(accession: string): string {
  return `https://www.ebi.ac.uk/ena/browser/view/${encodeURIComponent(accession)}`
}
