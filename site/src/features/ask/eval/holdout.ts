// Held-out eval cases (issue #115): about 20% of the questions, never used to write prompt
// examples or rules, so the score on them shows whether prompt tuning overfits the eval set.
// Every fifth single-turn question (s005, s010, …) and every fifth conversation (m05, m10, …).

/** True for a held-out case id (`s010`, `m05`, or a turn id such as `m05#2`). */
export function isHoldout(id: string): boolean {
  const m = /^[sm](\d+)/.exec(id)
  return m !== null && Number(m[1]) % 5 === 0
}
