import rawClassifier from "@/ml/results.json";
import rawResults from "@/eval/results.json";
import { countRightNames, resultsSchema, summarise } from "@/eval/results";

// Both files are written by the evaluation scripts. Nothing here is typed in by hand.
const results = resultsSchema.parse(rawResults);

export const finalTest = summarise(results, "test");
export const development = summarise(results, "development");
export const rightNames = countRightNames(results);
export const classifier = rawClassifier;
export const checkedAt = results.checkedAt ? new Date(results.checkedAt) : null;
export const models = [...new Set(results.fixes.flatMap((fix) => fix.model ?? []))];
/** Every planted bug in the final test has a repair result. */
export const isComplete = finalTest.fixesMeasured === finalTest.bugs;
