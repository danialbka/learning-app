# Tasks

## Scope
- Build a learning-style generator app per `implementation.md` with template, options, versions, copy/export, and mock LLM.

## Todo
1. Scaffold Next.js + Tailwind (done)
2. Initialize shadcn/ui and add components (done)
3. Implement template editor + placeholder detection + values inputs + lock toggle
4. Build Style Options panel (tone/add-ons/constraints)
5. Add version count stepper and Generate button
6. Create API route `/api/generate` with mock generation; support OpenAI if key exists
7. Wire UI to API; render versions list with per-item Copy; Export .txt/.md
8. Persist template, values, options, versionCount, versions in localStorage

## Acceptance
- Placeholders parsed from `{{name}}` style; unresolved list shown.
- Options summary reflects checkboxes.
- Generate N distinct versions honoring options.
- Copy per-version works; Export all works.
- State survives reload via localStorage.


