# Health status vocabulary

> **Status: draft for owner review (issue #11).**
> This vocabulary currently covers **only the labels present in the synthetic data**
> (`data/synthetic/metadata_synthetic.csv`, 28 distinct non-empty values, 27 once case is ignored). The real gutMAP
> metadata have many more free-text health labels (~130). Every one of them must be added to
> `pipeline/src/pipeline/vocab/health.csv` (and to this page) before the pipeline can process
> real data: the pipeline fails on any unmapped value, by design. Whether the list of real
> raw labels may be committed to this public repository is for the owner to decide.

## How it works

- Source of truth: `pipeline/src/pipeline/vocab/health.csv` with columns `raw,label,group`.
- The raw `health_status` value is matched **case-insensitively, with surrounding and repeated
  whitespace ignored** (`Healthy control` and `healthy  control` are the same).
- Output columns (see `docs/data/output-schema.md`):
  - `health_status_raw` — the original value, unchanged (null if empty);
  - `health_label` — canonical label;
  - `health_group` — one of the groups below.
- Empty or missing → label `unknown`, group `unknown`.
- Any other value not in the vocabulary stops the pipeline with a list of the unmapped values.
- A label belongs to exactly one group (checked when the vocabulary is loaded).
- `health.json` (dashboard lookup) lists the groups in the order below and every label with
  its group.

## Groups (display order)

| id | Display label | Definition |
| --- | --- | --- |
| `healthy` | Healthy / control | Subjects described by the study as healthy or as controls. |
| `population` | Population-based (not screened) | General-population cohorts. Not screened for disease, so they are **not** counted as healthy. |
| `metabolic` | Metabolic & cardiovascular | Obesity / overweight, diabetes (type 1, type 2, prediabetes), metabolic syndrome, hypertension. |
| `gi_ibd` | IBD, gastrointestinal & liver | IBD (Crohn's disease, ulcerative colitis) and other non-cancer gut and liver disease. |
| `infection` | Infection | Infectious disease (viral, bacterial), including *C. difficile*. |
| `cancer` | Cancer & precancerous lesions | Cancer of any site and precancerous lesions such as colorectal adenoma. |
| `neurological` | Neurological & psychiatric | Neurological, neurodegenerative and psychiatric / eating disorders. |
| `infant_preterm` | Infant / preterm | Samples characterised by infancy or prematurity rather than by a disease. |
| `other_disease` | Other disease | Diseases that fit none of the groups above. |
| `unknown` | Unknown | Missing health status. |

## Mapping (synthetic labels)

| Raw value (case-insensitive) | Label | Group |
| --- | --- | --- |
| healthy | healthy | healthy |
| healthy control | healthy | healthy |
| control | control | healthy |
| population-based | population-based cohort | population |
| hypertension | hypertension | metabolic |
| metabolic syndrome | metabolic syndrome | metabolic |
| overweight | overweight | metabolic |
| obese | obesity | metabolic |
| prediabetes | prediabetes | metabolic |
| type 1 diabetes | type 1 diabetes | metabolic |
| type 2 diabetes | type 2 diabetes | metabolic |
| inflammatory bowel disease | inflammatory bowel disease | gi_ibd |
| ulcerative colitis | ulcerative colitis | gi_ibd |
| crohn's disease | Crohn's disease | gi_ibd |
| cirrhosis | liver cirrhosis | gi_ibd |
| hiv | HIV infection | infection |
| covid-19 | COVID-19 | infection |
| clostridioides difficile infection | Clostridioides difficile infection | infection |
| colorectal cancer | colorectal cancer | cancer |
| adenoma | colorectal adenoma | cancer |
| melanoma | melanoma | cancer |
| multiple sclerosis | multiple sclerosis | neurological |
| parkinson | Parkinson's disease | neurological |
| anorexia nervosa | anorexia nervosa | neurological |
| preterm infant | preterm infant | infant_preterm |
| healthy preterm | healthy preterm infant | infant_preterm |
| cystic fibrosis | cystic fibrosis | other_disease |
| *(empty)* | unknown | unknown |

## Decisions for the owner to confirm

1. **`population-based` is its own group**, not "healthy": these cohorts are not screened
   for disease, so mixing them into healthy controls would bias "healthy" selections.
2. **`control` keeps its own label** (group `healthy`), separate from `healthy`: in
   case–control studies "control" may mean "without the studied disease", not fully healthy.
   `healthy control` is merged into `healthy`.
3. **Type 1 diabetes is in `metabolic`** (with type 2 and prediabetes) although it is
   autoimmune; the alternative is `other_disease`.
4. **Hypertension is in `metabolic`**, hence the group name "Metabolic & cardiovascular".
5. **Cirrhosis is in `gi_ibd`**, hence the group name includes "liver".
6. **Colorectal adenoma is in `cancer`** (precancerous lesion).
7. **Anorexia nervosa is in `neurological`**, hence "Neurological & psychiatric".
8. **`healthy preterm` is in `infant_preterm`**, not `healthy`: prematurity is the defining
   feature for these samples. Infants with a disease (e.g. an infant with an infection) should
   go to the disease group; age-based filtering uses the age columns.
9. **Cystic fibrosis is in `other_disease`** (genetic, multi-organ).

## Adding a label

1. Add a row to `pipeline/src/pipeline/vocab/health.csv` (`raw` in lower case, single spaces).
2. Add the same row to the mapping table above.
3. Run `uv run pytest`; the vocabulary checks catch duplicates, unknown groups and labels in
   two groups.
