# Security and responsible reporting

## Reporting

Do not place credentials, private application data, or sensitive exploit details in a public issue or pull request.

If the repository's Security tab offers **Report a vulnerability**, use that private reporting channel. Its availability must be checked on the repository; this document does not imply it is enabled. If no private channel is available, open a brief issue asking the maintainer to provide one, without sensitive technical details.

For an ordinary functional defect, use a public issue with a minimal synthetic reproduction.

## Supported versions

The initial release is being prepared. No production support lifetime or response SLA is promised. After the first release, the latest published minor line is the initial maintenance target; support for older releases will be stated explicitly.

## Data and execution boundaries

FlowProof is a test helper, evidence reducer, and local reporter. It does not certify the application's security or protect against a malicious test author.

Run tests only against systems you own or are authorized to test. Use dedicated test accounts and synthetic data. The bundled example is intended for an isolated local environment.

Reports contain the supplied manifest and technical execution outcomes. Keep secrets and personal information out of flow IDs, assertion IDs, descriptions, supplied metadata, artifact names, and published examples.

FlowProof does not automatically collect request/response bodies, cookies, full DOM snapshots, screenshots, video, or traces. Playwright's own reporters and artifacts are configured separately and can still contain sensitive information. Review artifacts before sharing them.

## Package and CI practices

Release validation includes the packed package contents, the dependency lockfile, a clean consumer installation, and the declared test matrix. A clean scan alone does not prove that every file is appropriate for public distribution.

Consumers should pin a reviewed version and use the least privileges required by their test workflow. The FlowProof Action does not need a token that can write to a repository to check a local report.

Use official package-publishing authentication and protect release permissions. Never paste registry tokens, browser sessions, or one-time authentication codes into issues, example configuration, or reports.

## Evidence integrity

The CLI validates and re-evaluates the manifest and run data rather than relying on a stored passed flag. This guards against inconsistent reports; it is not an attestation system and does not authenticate an untrusted report's origin.
