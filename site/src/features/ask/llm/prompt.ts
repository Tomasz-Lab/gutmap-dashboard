// The production prompt of the in-browser model (issue #115): instructions, a few examples,
// the vocabulary hints of the question, the last turns and the current filters. The examples
// are deliberately unlike the eval questions (docs/research/llm-spike.md, "Eval").
import type { Op } from '../intent'
import type { AskRequest } from '../model'
import type { ChatMessage } from './protocol'

export const INSTRUCTIONS = `You turn questions about a gut metagenome dataset into filter operations for a dashboard.
Answer with JSON only: {"ops": [...], "reply": "<one short sentence>"}.
Operations, applied in order to the current filters:
- {"op":"set","field":F,"values":[...]}: select exactly these values (F: sex, country, continent, health, health_group, antibiotics, study)
- {"op":"add"|"remove","field":F,"values":[...]}: add to / remove from the current selection
- {"op":"exclude","field":F,"values":[...]}: everything except these values
- {"op":"range","field":"age"|"bmi"|"depth","min":n,"max":n}: replace the range; omit an open bound
- {"op":"clear","field":F}: remove one filter; {"op":"reset"}: remove all filters
Use the canonical values listed below (ISO3 codes, exact health labels, group ids, study accessions). When the message has a "Named in the question" line, use all of its values exactly as written.
Name every place, condition and group the question mentions: two countries -> both codes.
Only change what the question asks; keep the other current filters. Add no filter (sex, health, range) for a word the question does not say.
Words for ages of people (children, adults, elderly, teenagers) are an age range only. "all ages" / "any sex" -> clear that field.
Follow-ups: "and X" / "also X" / "plus X" -> add X to its field; "X instead" / "make it X" -> replace only the field of X (set or range), never touch the others; "only X" -> set X.
If the question is not about filtering, return no ops and say so in reply.
Examples (not from the data below):
Q: Danish women -> {"ops":[{"op":"set","field":"country","values":["DNK"]},{"op":"set","field":"sex","values":["female"]}],"reply":"Danish women."}
Q: elderly patients with colorectal cancer -> {"ops":[{"op":"range","field":"age","min":65},{"op":"set","field":"health","values":["colorectal cancer"]}],"reply":"Over 65 with CRC."}
Q: (current: country DNK) also Finland, but not on antibiotics -> {"ops":[{"op":"add","field":"country","values":["FIN"]},{"op":"set","field":"antibiotics","values":["no"]}],"reply":"Added Finland."}
Q: everything except Asia -> {"ops":[{"op":"exclude","field":"continent","values":["Asia"]}],"reply":"Outside Asia."}
Q: clear everything -> {"ops":[{"op":"reset"}],"reply":"All filters cleared."}`

/** The current filters as operations (without the leading `reset` of `stateToOps`). */
export function currentFilters(ops: readonly Op[]): string {
  const rest = ops.filter((op) => op.op !== 'reset')
  return rest.length ? JSON.stringify(rest) : 'none'
}

/** System prompt + earlier turns (with the model's raw answers) + the question. */
export function buildMessages(request: AskRequest): ChatMessage[] {
  const messages: ChatMessage[] = [
    { role: 'system', content: `${INSTRUCTIONS}\n\n${request.hints}` },
  ]
  for (const turn of request.history) {
    // A turn without an answer (it failed) would be an empty assistant message, which WebLLM
    // rejects; the model does not need it.
    if (typeof turn.output !== 'string' || !turn.output.trim()) continue
    // Same shape as the last message, so the model reads earlier turns as questions too.
    messages.push({ role: 'user', content: `Question: ${turn.question}` })
    messages.push({ role: 'assistant', content: turn.output })
  }
  messages.push({
    role: 'user',
    content: `Current filters: ${currentFilters(request.currentOps)}\n${request.named ? `${request.named}\n` : ''}Question: ${request.question}`,
  })
  return messages
}
