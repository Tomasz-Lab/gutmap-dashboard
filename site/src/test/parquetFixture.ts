import { parquetWriteBuffer } from 'hyparquet-writer'

/** A small `samples.parquet` following the contract (snappy, the writer default). */
export function fixtureParquet(): ArrayBuffer {
  return parquetWriteBuffer({
    columnData: [
      { name: 'run_accession', data: ['SRRSYN1', 'SRRSYN2', 'SRRSYN3'], type: 'STRING' },
      { name: 'study_accession', data: ['PRJSYN1', 'PRJSYN1', 'PRJSYN2'], type: 'STRING' },
      { name: 'country_iso3', data: ['SWE', 'unknown', 'USA'], type: 'STRING' },
      { name: 'sex', data: ['female', 'male', 'unknown'], type: 'STRING' },
      { name: 'paper_pmid', data: ['123', null, '456'], type: 'STRING', nullable: true },
      { name: 'age_years', data: [31.5, null, 2], type: 'FLOAT', nullable: true },
      { name: 'pub_year', data: [2020, 2021, null], type: 'INT32', nullable: true },
      {
        name: 'read_count',
        data: [12_345_678_901n, null, 5n],
        type: 'INT64',
        nullable: true,
      },
      { name: 'extra_note', data: ['a', 'b', null], type: 'STRING', nullable: true },
      { name: 'extra_score', data: [0.5, 1.5, null], type: 'DOUBLE', nullable: true },
    ],
  })
}
