---
name: feature
description: Create a structured Markdown backlog item for a requested feature or change.
---

# Feature backlog item

Help the user capture a change as a backlog item, not implement it unless they also request implementation.

1. Discuss the requested change and ask focused questions when the goal, acceptance criteria, risks, or author are unclear. Do not invent an author, decisions, or completed risk assessment. Mark unresolved details as needing refinement.
2. Create one new Markdown file in `backlog/` without overwriting existing files. Use `YYYY-MM-DD-short-descriptive-slug.md` with the current UTC date; add a unique suffix if necessary.
3. Use the structure below. Write meaningful acceptance criteria and risks when supported by the discussion; otherwise mark them as to be defined or assessed. Keep the scope concise and note dependencies and open questions.
4. Tell the user the file path. Do not commit, push, or create a pull request unless explicitly asked.

```markdown
# Feature title

- **Status:** Needs refinement
- **Author:** Name
- **Date:** YYYY-MM-DD (UTC)
- **Source:** VS Code

## What is the change?

Describe the requested change and its scope.

## Why?

Describe the problem or benefit.

## Acceptance criteria

- Describe observable outcomes.

## Risk assessment

Describe potential risks, impact, and mitigations, or mark as to be assessed.

## Dependencies and open questions

List dependencies and unresolved decisions, or state that none are known.
```
