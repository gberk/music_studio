---
scope:
  - specs/
---

Update the relevant spec files in `specs/` to reflect the behaviors described in the change order.

**Spec phase rules — read carefully:**
- ONLY create or modify files inside `specs/`. Do not touch `src/`, tests, config, or any other files.
- Specs describe observable behavior: what the system does from the outside, not how it is implemented.
- Do not include implementation details (method signatures, internal structure, algorithm choices).
- Write in present tense. Describe inputs, outputs, and edge cases.
- If a spec file already exists for the affected area, update it. Only create a new spec file if no relevant one exists.
