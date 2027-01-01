# Naming the kind of problem

Fixed rules name each problem, for example "API error". This folder checks whether a small text model does it better.

- `projects.ts` describes ten invented websites. They share one template, but differ in words, addresses and error messages.
- `make-data.ts` breaks each website in 20 ways, runs the real check, and writes `problems.jsonl`. The label is the fault that was planted. Before each fault, the same step must pass on the healthy website.
- `train.py` trains on nine websites and tests on the tenth, ten times, and writes `results.json`. The model is TF-IDF with logistic regression. Its weights go to `model.json`, and `classify.ts` uses them without Python.

## Result: the rules stay

| | Rules | Model |
| --- | --- | --- |
| Macro F1 on the ten invented websites, each unseen in training | 0.48 | 0.87 |
| Demo Notes, kinds named correctly out of 27 | 16 | 8 |

The first line looks good only because the ten websites share a template. Demo Notes does not, and there the model did worse. It learned the template, so it is not used on the site. Real, labelled incidents from several projects would be needed to try again.

## How it works

`npm run eval` measures the Demo Notes line.

Labels follow the cause, not what the visitor sees. A missing page that returns status 200 is still a broken link, and a request that ends in 401 is a login problem.

The labels come from faults that we wrote, not from real incidents, so real websites will give lower scores.

```
npx tsx ml/make-data.ts
pip install -r ml/requirements.txt
python ml/train.py
```
