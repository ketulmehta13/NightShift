"""Compares a small text model with the fixed rules, on projects the model has never seen.

Writes ml/results.json and ml/model.json. The site uses the rules, because the model did worse
on Demo Notes, a separate app that `npm run eval` measures.
"""
import json
from pathlib import Path

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, f1_score
from sklearn.model_selection import LeaveOneGroupOut
from sklearn.pipeline import make_pipeline

ROOT = Path(__file__).parent
MODEL = ROOT / "model.json"
MIN_CONFIDENCE = 0.5  # Chosen before looking at any result.


def build():
    return make_pipeline(
        TfidfVectorizer(token_pattern=r"[a-z0-9_]+", ngram_range=(1, 2), min_df=3, sublinear_tf=True),
        LogisticRegression(C=10, class_weight="balanced", max_iter=5000),
    )


def decide(model, texts, rules):
    """A login problem found by the rules stays one, because those may never be published while open."""
    classes = model.named_steps["logisticregression"].classes_
    chosen = []
    for row, rule in zip(model.predict_proba(texts), rules):
        best = row.argmax()
        chosen.append("login" if rule == "login" else classes[best] if row[best] >= MIN_CONFIDENCE else "other")
    return chosen


def main():
    rows = [json.loads(line) for line in (ROOT / "problems.jsonl").read_text(encoding="utf8").splitlines()]
    texts, labels, rules, projects = (
        [row[key] for row in rows] for key in ("text", "label", "rules", "project")
    )
    groups = sorted(set(labels))

    guesses = [""] * len(rows)
    for train, test in LeaveOneGroupOut().split(texts, labels, projects):
        model = build().fit([texts[i] for i in train], [labels[i] for i in train])
        for i, guess in zip(test, decide(model, [texts[i] for i in test], [rules[i] for i in test])):
            guesses[i] = guess

    def score(predicted):
        report = classification_report(labels, predicted, labels=groups, output_dict=True, zero_division=0)
        return {
            "macroF1": round(f1_score(labels, predicted, labels=groups, average="macro", zero_division=0), 3),
            "byGroup": {group: round(report[group]["f1-score"], 3) for group in groups},
        }

    results = {
        "problems": len(rows),
        "projects": len(set(projects)),
        "rules": score(rules),
        "model": score(guesses),
        "sentToOther": guesses.count("other"),
    }
    (ROOT / "results.json").write_text(json.dumps(results, indent=2) + "\n", encoding="utf8", newline="\n")
    print(json.dumps(results, indent=2))

    model = build().fit(texts, labels)
    words, regression = model.named_steps["tfidfvectorizer"], model.named_steps["logisticregression"]
    vocabulary = sorted(words.vocabulary_, key=words.vocabulary_.get)
    weights = {
        "classes": list(regression.classes_),
        "minConfidence": MIN_CONFIDENCE,
        "intercepts": [round(float(value), 4) for value in regression.intercept_],
        # Each term has its IDF, then one weight for every class.
        "terms": {
            term: [round(float(words.idf_[i]), 4), *(round(float(row[i]), 4) for row in regression.coef_)]
            for i, term in enumerate(vocabulary)
        },
    }
    MODEL.write_text(json.dumps(weights, separators=(",", ":")) + "\n", encoding="utf8", newline="\n")
    samples = range(0, len(rows), 37)
    expected = [
        {"text": texts[i], "probabilities": [round(float(p), 4) for p in model.predict_proba([texts[i]])[0]]}
        for i in samples
    ]
    (ROOT / "expected.json").write_text(json.dumps(expected) + "\n", encoding="utf8", newline="\n")


if __name__ == "__main__":
    main()
