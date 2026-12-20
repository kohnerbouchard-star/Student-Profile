# Econovaria Supabase Auth Email Branding V1

## Purpose

This catalog defines the visual design for Econovaria authentication email. It covers signup confirmation, password recovery, magic links, invitations, email changes, reauthentication codes, password and email change notifications, phone changes, MFA enrollment changes, and linked-identity changes.

The repository-owned direct Resend signup delivery and the hosted Supabase Auth templates use the same dark security design, scanner-safe review language, sender identity, and staging distinction.

## Brand system

- Background: `#020617`
- Card surface: `#0f172a`
- Border: `#334155`
- Primary action: `#f97316`
- Security accent: `#93c5fd`
- Sender display name: `Econovaria Security`
- Sender address: an environment-specific mailbox on a domain already verified in Resend
- Wordmark: text-based `ECONOVARIA`, with no remote font or image dependency
- Layout: 600 px table-based transactional email with responsive mobile padding

External images, tracking parameters, scripts, forms, and embedded browser content are prohibited. Authentication email is deliberately separate from marketing email.

## Scanner-safe active flows

The active signup, password-recovery, and magic-link templates do not expose `{{ .ConfirmationURL }}` directly. They use `{{ .TokenHash }}` and send the recipient to an explicit review page. The token is consumed only after a user action on that page.

Production routes:

- Signup and pending-account review: `admin-email-verification`
- Password recovery: `/auth/recovery-start.html`

Staging routes remain bound to the staging Supabase project. Every staging message contains an unmistakable `STAGING ENVIRONMENT — TEST ACCOUNT MESSAGE` banner, and the direct signup subject is prefixed with `[STAGING]`.

Verify that Resend click and open tracking are disabled before any approved SMTP change. Delivery, bounce, and complaint telemetry may remain enabled.

## Repository authority

- Manifest: `backend/supabase/auth-email-template-manifest.json`
- Hosted templates: `backend/supabase/auth-email-templates/*.html`
- Direct signup mailer: `backend/src/domains/auth/application/staffSignupVerificationEmail.ts`
- Template compiler: `scripts/build-supabase-auth-email-config.mjs`
- Hosted-config verifier: `scripts/verify-supabase-auth-email-config.mjs`
- Rollback snapshotter: `scripts/snapshot-supabase-auth-email-config.mjs`
- Hosted template tests: `scripts/auth-email-template-contract.test.mjs`
- Direct delivery tests: `scripts/staff-signup-email-brand-contract.test.mjs`

The template compiler produces only reviewed `mailer_subjects_*`, `mailer_templates_*`, and `mailer_notifications_*_enabled` fields.

## Validation and hosted configuration

The [Auth email contract](../../config/ci/suites/admin-auth-email-contract.yml)
runs through Domain validation. It tests the templates and direct mailer,
builds both payloads, checks for a common source digest and distinct rendered
digests, and retains sanitized evidence. It does not configure hosted SMTP,
install templates or send mail. The former dedicated staging and production
workflows and SMTP bootstrap have been retired.

Follow the [release runbook](release-pipeline.md#one-release-owner) for
application releases. Hosted mail settings require separate authorization.
Before any change, confirm the exact project and sender, a verified Resend
domain with sending enabled, disabled tracking, custom SMTP host, port and
username, and a sanitized before-state snapshot for recovery. Keep provider
keys and SMTP passwords out of source, logs and evidence.

Compare the hosted templates with the reviewed payload byte for byte. Verify
[clean staging account flows](clean-staging-account-flows.md) on desktop and
mobile. Preserve the exact source digest, setup checks and staging results
before considering production.
