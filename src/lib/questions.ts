/** The values match the Queer Era rubric. */
export const ANSWERS = ["yes", "no", "sometimes", "unsure"] as const;
export type Answer = (typeof ANSWERS)[number];
/** What a place can hold: an answer, or nothing yet. */
export type AnswerValue = Answer | "not_set";

export const ANSWER_LABELS: Record<AnswerValue, string> = {
  yes: "Yes",
  no: "No",
  sometimes: "Sometimes",
  unsure: "Unsure",
  not_set: "Not answered yet",
};

/**
 * The five questions used for filters, needs and town goals. The full list is in
 * rubric.ts, and these keys are part of it.
 */
export const QUESTIONS = [
  {
    key: "step_free_entrance",
    label: "Step-free entrance",
    ask: "Can you get in without a step?",
    help: "A ramp or level entrance counts. If only a side door is step-free, choose Sometimes.",
  },
  {
    key: "stair_free_internal",
    label: "Stair-free inside",
    ask: "Can you get around inside without stairs?",
    help: "If some floors or rooms need stairs, choose Sometimes.",
  },
  {
    key: "has_restrooms",
    label: "Has restrooms",
    ask: "Does it have restrooms?",
    help: "Visitors can use a restroom here with at least one sit-down toilet. If there are only urinals, choose No.",
  },
  {
    key: "accessible_restroom",
    label: "Accessible restroom",
    ask: "Is there an accessible restroom?",
    help: "Look for a wide door, grab bars and room to turn a wheelchair.",
  },
  {
    key: "all_gender_restrooms",
    label: "All-gender restroom",
    ask: "Is there an all-gender restroom?",
    help: "Anyone can use it, whatever their gender.",
  },
] as const;

/** The ones shown on small place cards. */
export const CARD_QUESTIONS = QUESTIONS.filter((q) =>
  ["step_free_entrance", "accessible_restroom", "all_gender_restrooms"].includes(q.key),
);

export type QuestionKey = (typeof QUESTIONS)[number]["key"];
/** Answers by rubric key. A missing key means nobody has answered. */
export type Answers = Partial<Record<string, Answer>>;

export const RESTROOM_KEYS: readonly QuestionKey[] = [
  "has_restrooms",
  "accessible_restroom",
  "all_gender_restrooms",
];
