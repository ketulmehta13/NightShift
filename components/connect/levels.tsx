const levels = [
  {
    name: "1. Quick check",
    needs: "Needs a link. No account.",
    text: "Opens one page, times it, and looks for broken links and missing labels.",
  },
  {
    name: "2. Nightly watch",
    needs: "Needs a GitHub login and proof that the site is yours.",
    text: "Repeats that check every night and keeps the history. It can see that something broke, but not why.",
  },
  {
    name: "3. Test and fix",
    needs: "Needs your repository. Fixing also needs your own AI key.",
    text: "Uses the site like a visitor. When a step breaks, it looks for the cause in the code, tests a fix and opens a pull request. You decide whether to merge it.",
  },
];

export function Levels() {
  return (
    <>
      <ol className="mt-4 divide-y border-y">
        {levels.map((level) => (
          <li key={level.name} className="py-4">
            <p className="text-xl font-bold">{level.name}</p>
            <p className="mt-1 max-w-prose">{level.text}</p>
            <p className="mt-1 text-sm text-muted-foreground">{level.needs}</p>
          </li>
        ))}
      </ol>
      <p className="mt-4 max-w-prose font-semibold">
        Finding the cause and fixing it always needs the repository. A link alone is not enough.
      </p>
    </>
  );
}
