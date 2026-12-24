# FLUX Documentation Maintenance Guide

Keeping documentation synchronized with source code prevents stale UI screenshots, mismatched API docs, and misleading hardware claims. Every feature PR that changes user-facing workflows, hardware support, SDK behavior, or platform quotas must update all relevant documentation artifacts in the same branch before merge.

## 1. Change Impact Checklist

Whenever you modify one of the areas below, update all mapped files in the same commit series:

| Area Modified | Required Documentation Updates |
| --- | --- |
| **Workspace UI / New Feature** | Update matching article in `apps/web/src/lib/docs/content/`, add/update contextual `<Link href="/docs/...">` in component, update `docs/AUDIT_PHASE_11.md`, add entry to `changelog.ts`. |
| **Widgets (`phase04-validation.ts` / `widget-registry.ts`)** | Add or update the corresponding entry in `apps/web/src/lib/docs/content/widgets.ts` and `dashboard-studio.ts`. |
| **Hardware Builder Pins / Components (`hardware-builder.ts`)** | Update `hardware-builder.ts` and any affected tutorials in `tutorials.ts`. |
| **Environment Variables / Migrations / Edge Functions** | Update `apps/web/src/lib/docs/content/developer-reference.ts`, `docs/SETUP.md`, `.env.example`, and `docs/ARCHITECTURE.md`. |
| **Quota & Capacity Constants (`iot-validation.ts`, `phase06-validation.ts`, `cloud-compile-quota.ts`)** | Update `apps/web/src/lib/docs/content/platform-limits.ts` and `README.md`. |
| **FluxClient SDK (`firmware/sdk/FluxClient/`)** | Update standalone `FluxClient` repo + release tag (never overwrite `0.1.0`), update `apps/web/src/lib/docs/content/fluxclient-sdk.ts`, and update `app/page.tsx` / `app/docs/page.tsx` only after verifying release URLs. |
| **Visual Redesign / Major New Screen** | Recapture sanitized PNG screenshots (no real user emails, tokens, passwords, or private UUIDs) into `apps/web/public/showcase/` and `docs/screenshots/`. |

## 2. Accuracy & Claim Discipline

1. **Honest verification labels:** Distinguish clearly between **Production Verified**, **Development Preview**, **Hardware Verified (ESP32-WROOM)**, **Pending Physical Verification**, and **Planned Roadmap**. Never promote a feature to verified before genuine end-to-end execution or physical bench confirmation is recorded.
2. **SDK & Registry claims:** Never claim Arduino Library Manager search indexing is active until confirmed live in the official registry index.
3. **NVS / Hardware security:** Document that ESP32 NVS credential separation avoids cloud-build secret exposure, and explicitly clarify that Flash/NVS encryption is not hardware-enabled by default in FLUX's starter configuration.
4. **Copy hygiene:** Keep user-facing documentation in plain, product-focused engineering language. Do not leak internal development phase numbers (`Phase 01`–`Phase 11`) or implementation jargon into user-facing `/docs/**` articles. Reserve internal tracking exclusively for `docs/PHASE_*_REPORT.md` and `docs/AUDIT_*.md`.

## 3. Verification Before Merge

Run the full verification suite after documentation or UI edits:

```bash
npm --prefix apps/web run typecheck
npm --prefix apps/web run lint
npm --prefix apps/web run test
npm --prefix apps/web run build
npx --prefix apps/web playwright test e2e/phase05.spec.ts e2e/phase07.spec.ts e2e/phase11.spec.ts
```

Verify zero broken links across `/docs`, `sitemap.xml`, contextual help links, `360px` mobile horizontal overflow, dark/light themes, and sanitized images before committing.
