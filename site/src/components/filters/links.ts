/** ENA browser page of an accession (BioProject / study), used as a study's source link. */
export function enaBrowserUrl(accession: string): string {
  return `https://www.ebi.ac.uk/ena/browser/view/${encodeURIComponent(accession)}`
}

/** PubMed page of a publication. */
export function pubmedUrl(pmid: string): string {
  return `https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(pmid)}/`
}
