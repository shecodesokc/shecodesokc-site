## What changes

Describe the request and affected pages/files. Keep unrelated changes out.

## Evidence and permissions

- Public sources / approved details:
- Image or personal-information publication permission, if applicable:
- Screenshots for visible changes (no private data):

## Checks actually run

- [ ] `node scripts/check.mjs` passed (tests plus static build, no event refresh).
- [ ] Changed pages checked at narrow and wide widths, including keyboard/link behavior.
- [ ] No-JavaScript behavior checked where relevant (profiles are the documented exception).
- [ ] Diff reviewed: no credentials, private submissions, generated output or unrelated feed refresh.

Not run / failed / blocked checks and exact reasons:

## Maintainer review

- [ ] This changes instructions/skills, workflows/scripts/dependencies, forms/auth/database behavior, infrastructure or public-data exposure. (Check if applicable; explain the risk below.)
- Required reviewer / remaining decision:
- Deployment impact: merging can trigger the existing deploy workflow when enabled. This PR does not authorize new credentials, migrations, DNS changes or service activation.

Open as a **draft** until the evidence and required review are ready. Green CI is not deployment verification.
