# Contributing

FlowProof is preparing its initial release. Contributions should improve the reliability of explicit flow evidence, keep the public API small, and include reproducible behavior.

## Before changing code

Check existing issues and pull requests for overlapping work. For a larger feature or a contract/schema change, explain the use case and proposed behavior in an issue before implementation.

A useful issue includes the package and Playwright versions, a minimal manifest, a synthetic test, the expected outcome, the actual outcome, and the command needed to reproduce it. Remove credentials, private application code, request bodies, real personal data, and internal URLs.

## Development

Use the runtime and dependency versions declared in package.json and the lockfile. From the checkout:

```sh
npm ci
npm run build
npm test
```

Run any additional checks defined in package.json that apply to the change. Report the commands you actually ran and their results. Mark unavailable browser/platform checks as NOT_RUN with a reason; do not describe local success as upstream CI success.

For a behavioral fix, demonstrate the defect with a focused synthetic regression test that fails for the intended reason before the fix and passes after it. Keep related positive/control behavior intact. For a feature, specify its acceptance criteria independently of the implementation.

## Evidence invariants

Changes must preserve these properties:

- No required assertion can be satisfied by an empty callback.
- Obligations stay within one test attempt; retries, tests, repeats, and projects cannot complete each other's gaps.
- Runner, fixture teardown, and reporter failures cannot become verified flow results.
- The CLI validates and recomputes a report from its manifest and run evidence.
- Unknown or incomplete data fails conservatively.
- Reports remain deterministic and omit raw assertion values and failure text.
- Public examples use synthetic data.

Schema and CLI exit-code changes need explicit documentation, migration impact, and tests for invalid inputs. Performance changes need a relevant measurement instead of a claim.

## Pull requests

Keep the diff focused. Describe the problem, its user impact, the implementation decision, and the observed validation results. Mention relevant limitations and compatibility changes. English and Turkish sections are welcome; matching technical facts matter more than length.

Include the source and license of any reused third-party material. Do not copy private application code or tests into this repository.

AI-assisted contributions are accepted when the assistance is disclosed briefly and the author can explain and validate the change. Agent review must not be described as human review. Invented reproduction results, copied fixes presented as original discoveries, concealed sources, and artificial activity are unacceptable.

## Review and release

A change needs an independent review and the maintainer's release decision. Passing tests alone do not establish that the assertions express the correct application behavior. Public release notes must distinguish implemented behavior, verified behavior, known limitations, and work not run.

For sensitive reports, follow SECURITY.md.
