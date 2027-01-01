# Home & Me public website

Sanitized static deployment source for [homeandme.sg](https://homeandme.sg). Backend source, customer files and credentials are intentionally excluded. Only the files listed in `deploy/public-pages.txt` are published; every other page stays in the repository but is not on the site.

## Live design request

- The public journey is live (`HNM_LIVE` in `journey/config.js`): floor plan and details, design, theme, then send. The Designing and Your design pages read progress and results from the enquiry service.
- Floor plan upload is on (`HNM_PLAN_UPLOAD` in `journey/config.js`): one PDF of up to 10 MB. The enquiry service, which is not in this repository, has its own upload switch.
- The floor plan and enquiry leave the browser only through `journey/send.js`, after the customer ticks the consent box and taps Send. If the enquiry cannot be sent, the page offers WhatsApp instead.
- Quotes come from the contractor, not the site. Paid extras are not on sale and the site takes no payment.

## Project Atelier (not public)

`ProjectJourney.html` and the root `config.js` belong to an earlier workflow that is no longer published. They do not control the live design request.

- The committed `config.js` has no API URL and keeps analysis, geometry review, 3D, rendering, quotation, payment and demo fallback disabled.
- `ProjectJourney.html` therefore renders a static, truthful service-status page. It cannot upload, analyse, correct, model, quote or accept payment in the committed configuration.
- A controlled environment may provide a private HTTPS API URL and enable tested flags only after the corresponding backend contract and dependency gates pass.
- Capability flags are dependency-ordered: analysis → geometry review → live 3D → rendering → quotation → payment. Enabling an earlier stage never exposes later stages implicitly.
- Retired pages, including the old intake, detector, Studio, account and checkout pages, are not published. On the live site their addresses show `404.html`.

When the service is off, Project Atelier renders a display-only release dossier rather than a dead demo. It separates controlled contract checks from customer availability at every receipt gate. The raw ten-plan correction-burden panel is labelled as a failed strict-3D finding and not an independent accuracy benchmark; the functional positive is separately labelled as an original 110 m² synthetic engineering fixture. The dossier cannot create a project, upload a plan or unlock any capability, and flags alone cannot label a stage released without an exact production service handshake.

## Current proof boundary

This section covers the Project Atelier workflow and its evidence, not the live design request.

The repository contains deterministic geometry, topology, model-artifact, render-request and service-workflow contract tests. At model review, the browser can display only the authenticated service's manifest-bound GLB and ordered reference PNGs: one whole-unit overview plus exactly one PNG for every canonical room in the dynamic coverage ledger. SHA-256, byte size, MIME type, ordered role/view/room/name/function bindings and binary structure must verify, and the GLB-selected scene must embed the exact geometry, layout and scene-manifest hashes, before approval unlocks. Canonical room names alone label the cards; review guidance is generated locally and unbound server label/cue overrides are rejected. Existing four-angle model records remain readable only when both dynamic fields are absent, but require regeneration before approval because they carry no complete-room ledger; a partial dynamic response fails closed. The viewer is review-only and does not generate substitute measured geometry. These tests prove fail-closed state transitions and immutable bindings in code; they are not evidence that a public customer service or a complete renovation workflow is deployed.

`ReviewedReferences.html` is a separate static evidence gallery, no longer published, for one reviewed synthetic whole-unit fixture rendered with Scandinavian Calm, Warm Contemporary and Modern Luxe procedural palettes. It pins the exact proof-manifest SHA-256, verifies every published JSON, PNG and GLB byte before revealing the gallery, and has no external assets or stale/demo fallback. The source manifest's `local-review-only` and not-deployed fields record its generation-time state; the Pages gallery is a separate static evidence presentation. It demonstrates a controlled renderer/topology workflow reference only. It is not detector accuracy, HDB-likeness, an as-built survey, product selection or evidence that public 3D is enabled; all service flags remain off in the root `config.js`.

No end-to-end held-out real HDB floor plan has yet passed the full public path from authorised source through exact wall/door/window correction, scale and vertical review, approved layout, decoded model, deterministic render and final human acceptance. The site must not claim complete detection, measured 3D, photoreal output, live pricing, checkout, payment or contractor fulfilment until that evidence exists and the relevant service flags are explicitly enabled.

Backend proof, customer data, credentials and private research must remain outside the public Pages source.

## Frontend checks

```bash
node --check journey-api.js
node --check journey-service-workflow.js
node --check journey-model-artifacts.js
node --check project-journey-model.js
node --check project-journey.js
node --check three-d-stage.js
node --test tests/*.test.mjs
```

The private legacy ASP.NET archive is maintained separately and must never be published through GitHub Pages.
