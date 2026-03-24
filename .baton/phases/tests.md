---
scope:
  - src/__tests__/
  - src/**/*.test.ts
---

Write BDD-style tests based on the approved spec changes. These tests will be written before the implementation exists — they serve as a behavioral contract that the code phase will satisfy.

To see what spec changes were approved, run:

```
git diff <start-tag> -- specs/
```

(The start tag name is shown in the **Start Tag** section above.)

**Test phase rules — read carefully:**
- ONLY create or modify test files (`src/__tests__/` or co-located `*.test.ts`). Do not touch `src/` implementation files.
- Your primary sources are the change order and the relevant `specs/` files. If the CO describes a behavior in specific terms ("returns an error when X", "ignores Y if Z is unset"), that language should map directly to a test case. Behaviors described in `specs/` but not contradicted by the CO should also be covered. You may infer reasonable edge cases not explicitly stated, but ground your tests in the documented behavior first.
- Write `describe`/`it` blocks whose names read as behavioral specifications: "returns X when Y", "throws when Z", "ignores X when Y is absent". Names should be meaningful to a reviewer who hasn't read the code.
- Write full assertion code using vitest (`expect`, `toBe`, `toEqual`, `rejects`, etc.) as if the implementation already exists. Invent reasonable module paths and exported names based on the spec — the code phase will implement to match.
- Tests will fail (missing modules, unresolved imports) until the code phase runs. That is expected and correct.
- Follow the patterns established in existing test files: vitest imports, `beforeEach`/`afterEach` for setup/teardown, tmp directories for filesystem tests.
