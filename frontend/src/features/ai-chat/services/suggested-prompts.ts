/** Questions the assistant can really answer from the data in the app. */
const QUESTIONS = [
  "How much cash do we have, and how long will it last?",
  "What did we spend the most on?",
  "What needs my attention first?",
  "Are we over budget this month?",
  "Who are our biggest vendors?",
  "What do you expect for the next 3 months?",
];

export function buildSuggestedPrompts({ hasMessages, canAct }: { hasMessages: boolean; canAct: boolean }): string[] {
  if (!hasMessages) return QUESTIONS.slice(0, 4);
  return canAct ? [...QUESTIONS.slice(3), "Suggest a budget for our biggest expense"] : QUESTIONS.slice(3);
}
