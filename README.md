# Home & Me public website

Source of [homeandme.sg](https://homeandme.sg), a static site on GitHub Pages. Backend code, customer files and credentials never belong in this repository: it is public.

**Merging to `main` publishes the site.** Only the files listed in `deploy/public-pages.txt` go live.

## What lives where

| Place | What it holds |
| --- | --- |
| `index.html`, `404.html`, `ContactUs.dc.html`, `Legal.dc.html`, `ai-assistants.html` | The live pages outside the design request. `support.js` runs the `.dc.html` pages |
| `journey/` | The live design request: floor plan, design, theme, send, progress and result |
| `journey/instant/` | The instant floor plan to 3D page. It runs in the visitor's browser |
| `assets/site/` | Styles, script and picture of the home page and guides. Logos are in `assets/images/` |
| `assets/designs/`, `journey/assets/layouts/` | Design pictures, and the floor plans and rooms of each design's four layouts |
| `assets/portfolio/`, `assets/concepts/` | Older design pictures. Only those on the public list are live |
| `guides/`, `Renovation Guides.dc.html`, `guide-navigation.js` | Renovation guides, not on the public list |
| `deploy/` | The public list, blocked pictures, and page text waiting for the assistant plugin |
| `scripts/` | Site build, link and asset version checks, invented floor plans for testing |
| `tests/` | Automatic checks, run on every pull request |
| `docs/` | Notes on how enquiries reach the team |

`assets/renders/`, `assets/home/`, `assets/visualise/`, `assets/how-it-works/` and the two `portfolio-*.json` lists belong to retired pages. No live page uses them.

Retired pages are deleted, not kept beside the live ones. Git history has every old version.

## Live design request

- Switches are in `journey/config.js`: `HNM_LIVE` for the journey, `HNM_PLAN_UPLOAD` for floor plan upload (one PDF of up to 10 MB). The enquiry service, which is not in this repository, has its own upload switch.
- The floor plan and enquiry leave the browser only through `journey/send.js`, after the customer ticks the consent box and taps Send. If sending fails, the page offers WhatsApp.
- Quotes come from the contractor. The site takes no payment.

## Checks

```bash
node --test tests/*.test.mjs          # all tests
node scripts/build-public-pages.mjs   # builds the site into _site/
```
