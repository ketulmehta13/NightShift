import type { CheckAttempt } from "@/lib/schemas/incoming-report";
import type { Group } from "@/lib/problems/describe-problem";
import { problemText } from "./problem-text";

export type Model = {
  classes: string[];
  minConfidence: number;
  intercepts: number[];
  /** For each term: its IDF, then one weight for every class. */
  terms: Record<string, number[]>;
};

/** The same sums as scikit-learn: TF-IDF with single words and pairs, then logistic regression. */
export function predict(model: Model, text: string): number[] {
  const words = text.match(/[a-z0-9_]+/g) ?? [];
  const counts = new Map<string, number>();
  const add = (term: string) => {
    if (Object.hasOwn(model.terms, term)) counts.set(term, (counts.get(term) ?? 0) + 1);
  };
  words.forEach((word, index) => {
    add(word);
    if (index > 0) add(`${words[index - 1]} ${word}`);
  });

  const values = [...counts].map(([term, count]) => ({ term, value: (1 + Math.log(count)) * model.terms[term]![0]! }));
  const length = Math.hypot(...values.map(({ value }) => value)) || 1;
  const scores = model.intercepts.map((intercept, index) =>
    values.reduce((sum, { term, value }) => sum + (value / length) * model.terms[term]![index + 1]!, intercept),
  );
  const highest = Math.max(...scores);
  const powers = scores.map((score) => Math.exp(score - highest));
  const total = powers.reduce((sum, power) => sum + power, 0);
  return powers.map((power) => power / total);
}

/** The most likely group, or "other" when the model is not sure. */
export function classify(model: Model, step: string, attempt: CheckAttempt): Group {
  const chances = predict(model, problemText(step, attempt));
  const best = chances.indexOf(Math.max(...chances));
  return chances[best]! >= model.minConfidence ? (model.classes[best] as Group) : "other";
}
