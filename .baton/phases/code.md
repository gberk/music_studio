---
scope:
  - src/
---

Implement the changes described in the change order, guided by the approved spec changes.

To see what spec changes were approved, run:

```
git diff <start-tag> -- specs/
```

To see the tests written by the test phase, run:

```
git diff <start-tag> -- "src/__tests__/" "src/**/*.test.ts"
```

(The start tag name is shown in the **Start Tag** section above.)

**Implementation authority:** The change order and approved spec are the primary source of truth. Use the test-phase tests as a reference for expected behavior and API shape, but implement as you see fit — prefer alignment with the spec and CO over literal satisfaction of the tests.

**Verification:** Run `npm test` to confirm your implementation passes the test-phase tests before submitting.

**Test file edits:** You may make minimal edits to test files, but only to align them with your implementation — correcting import paths, exported names, or mock/setup scaffolding. Do not modify assertion bodies: `expect(...)` calls and their arguments must not change. If a test's assertion appears wrong given the spec, leave it and note it in your PR description rather than silently changing it.
