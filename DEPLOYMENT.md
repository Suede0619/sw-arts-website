# GitHub Pages deployment

GitHub is the selected source and prototype-hosting platform. Hosting baseline: October 19, 2026.

| Item | Value |
|---|---|
| Repository | https://github.com/Suede0619/sw-arts-website |
| Website | https://suede0619.github.io/sw-arts-website/ |
| Source branch | `main` |
| Published artifact | `dist/`. Buildless HTML/CSS/JavaScript |
| Workflow | [.github/workflows/pages.yml](.github/workflows/pages.yml) |
| Run history and results | https://github.com/Suede0619/sw-arts-website/actions |
| Visitor access | Public. No sign-in. Prototype requests no search indexing |

## Publication and checks

GitHub Actions publishes this Pages site. Push intended source changes to `main`. The workflow installs locked development dependencies, runs syntax/data checks and browser tests, and publishes only the static `dist/` artifact after they pass. The workflow pins actions to source commits. Do not include source masters, private records, environment files or credentials in the artifact.

Browser checks use the actual `/sw-arts-website/` path on a local server. This catches broken relative images, data loading, links and shared plans before publication. After a successful Pages workflow, verify the public HTML, catalog/assets and the key browser flows at the website address. Confirm both workflow success and the public page before reporting publication.

To rerun the current commit, use the workflow's **Run workflow** control. To roll back, revert the intended change on `main`, commit and push. The workflow republishes that source. Avoid force-pushing repository history. Record actual published commit and verification in the separate [ART session handoff](https://github.com/Suede0619/taosarts/blob/main/SouthwestArts/SESSION_STATE.md).

## Prototype and final website

The prototype and later approved production build belong in this **same repository**. GitHub hosting is the requested direction for both. **GitHub Pages prohibits using its hosting to run an ecommerce business or a site primarily facilitating commercial transactions.** This design demonstration has no real offers, payment processing or bookings. Do not turn the Pages deployment into the live selling service. Choose a compatible commercial host that deploys from this GitHub repository before production. A separate API does not resolve the Pages ecommerce restriction. [Official GitHub Pages usage rules](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits).

Preserve the prototype with the `prototype-v0.1.0` Git tag before replacing it. The full production build still follows prototype review. Publication of a demo does not authorize real commerce. The production hosting choice and public domain remain open. This document authorizes no hosting purchase or extra deployment.

GitHub Pages serves static files and cannot run our privileged server operations. Live AI, payment creation/webhooks, inventory holds, private customer information and seller operations require secured backend services. Keep all secret keys there. Reconcile the final hosting choice with the earlier proposed Next.js/server stack before implementing production. [GitHub Pages documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages).

## Prototype boundaries and prior hosting attempt

The prototype labels concierge, viewing and checkout simulations. It connects no payment, booking, email or model service and supplies no rights-cleared sale inventory. See [ASSETS.md](ASSETS.md).

The earlier Sites registration `appgprj_6ad65ca64d54819198c8b45f3a72e475` has no saved version or deployed URL (verified October 19, 2026). The project pushed no source there and excludes that host. The repository contains no Sites manifest. No deletion operation was available, so the unused registration remains unpublished. Do not deploy it or recreate it.

## Review guides and forms

The [testing guides](https://suede0619.github.io/sw-arts-website/team-review/) use the existing Pages preview. For a role, share its HTML guide. The browser guide and its form open website links in separate tabs or windows. Page jumps stay in the form. Answers stay in the current tab until the reviewer downloads a copy. The built-in viewer uses the local PDF.js distribution. A standalone PDF reader controls its own link behavior.

The ART document repository owns the guide text and blank PDFs. In the ART checkout, stage only approved public changes. With markdown-it-py and beautifulsoup4 available, run `python3 ArtSouthwest/tools/review_guides.py` at the ART root. The script reads the ART Git index and writes the HTML and blank forms into the independent website checkout. It leaves the reader and styles in place. Check that both repositories contain matching blank copies and no saved responses. Review and commit the two sets of changes separately.

In the website checkout, run `npm ci`, `npm run build:review` and `npm run dev`. Open `/team-review/` on that local server. The Pages job runs the same build before publishing. The guide files stay outside the production catalog.
