import { expect, it } from "vitest";
import { classify, predict } from "@/ml/classify";
import model from "@/ml/model.json";
import expected from "@/ml/expected.json";

it("gives the same probabilities as scikit-learn", () => {
  for (const { text, probabilities } of expected) {
    predict(model, text).forEach((value, index) => expect(value).toBeCloseTo(probabilities[index]!, 2));
  }
});

it("says other when it does not recognise anything", () => {
  const attempt = { passed: false, durationMs: 1, status: null, error: "zzz", consoleErrors: [], failedRequests: [] };
  expect(classify(model, "qqq", attempt)).toBe("other");
});
