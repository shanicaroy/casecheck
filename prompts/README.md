# Prompts

Every model-facing prompt, one file per step. The app loads these at run time and sends them as the
system prompt; it never edits them. Change the wording here without touching `src/`.

- `read-screenshot.md` — step 1 for a screenshot instead of a link (cheap model, with vision). Transcribes
  one section of a full-page screenshot, word for word, leaving out the site's own interface. Used when
  a host such as Behance doesn't let tools read its pages.
- `classify.md` — step 2, Classify (cheap model). Describes what the page is.
- `checks.md` — step 4, Run checks (strong model, with vision). Produces the twelve findings. The
  rubric text is appended to it. The plan's emphasis and questions are passed in the user message,
  so changing how hard a dimension is pressed is a plan change, not a prompt change.
- `verify.md` — step 5, Self-verify (cheap model), asked once per finding after the code check.
- `report.md` — step 6, Report (strong model). Writes the review from surviving findings only; the
  weakest part is chosen by code first (see src/steps/report.ts, chooseWeakest).
- `plan.md` — step 3, Plan (cheap model). Decides how hard each rubric dimension is pressed, and
  on what question, for this case and this target level. The rubric text is appended to it.

The shape of the answer each prompt must produce (the JSON schema) lives next to the step's code in
`src/steps/`, because the code that reads the answer depends on it.
