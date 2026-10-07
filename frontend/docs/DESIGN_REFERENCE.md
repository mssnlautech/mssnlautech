# MSSN LAUTECH Web Platform — Design Reference Notes

**Reference point:** [mssnlagos.net](https://mssnlagos.net)

**Purpose:** a working reference for the build team to consult for ideas and conventions. Nothing in this document is a mandate to replicate mssnlagos.net — it is one input among several the team should weigh, not the design system to follow.

---

## 1. Important Caveat

The palette below is drawn from conventions typical of this site genre (Islamic-org / nonprofit Elementor templates), not from a pixel-level extraction of mssnlagos.net's live CSS. If this palette direction is of interest, take a screenshot of the live site and confirm exact hex values against it — treat the table below as illustrative, not ground truth.

## 2. Color Palette (illustrative reference)

> **Superseded:** the official MSSN LAUTECH brand colors are in [§7.1](#71-brand-colors). The table below is kept only as a record of the reference site's palette.

| Hex (indicative) | Role                    | Used for                                                          |
| ---------------- | ----------------------- | ----------------------------------------------------------------- |
| `#0B5D3B`        | Primary — Islamic green | Header/nav background, section headers, primary buttons           |
| `#C9A22A`        | Accent — gold           | CTAs, stat numbers, Qur'an-verse text, borders (use sparingly)    |
| `#FFFFFF`        | Base background         | Page background, card backgrounds                                 |
| `#1A1A1A`        | Body text               | Primary text color on light backgrounds                           |
| `#E7F1EC`        | Light neutral           | Section dividers, subtle card backgrounds                         |

**Observation from the reference site:** green tends to dominate (nav, headers, primary actions), gold appears as a sparing accent rather than a large fill, and white/light-neutral backgrounds offset the green. This is a pattern worth being aware of, not a rule to enforce.

## 3. Layout Structure Observed on mssnlagos.net

For reference, the homepage on mssnlagos.net follows this section order. Treat it as one example of how a site in this space can be organized, not a scaffold the team is required to reproduce:

- **Hero** — full-width media slider, Qur'an verse overlay (Arabic + translation), single primary CTA, slide navigation arrows
- **About strip** — short org description + "Read More" link to a full about page
- **Programs / activities grid** — 3-column card layout grouped by cadence or category, each card an icon + bulleted list
- **Animated stat counters** — count-up-on-scroll for key organizational numbers
- **Organs / sub-unit directory** — card grid with photo, name, one-line description, linking to a dedicated page per unit
- **Giving / campaign banner** — large fundraising number + CTA
- **News & Blogs** — 3-card row: image, title, excerpt, date
- **Newsletter signup** — single email input strip
- **Footer** — org blurb, sitemap links, support links (FAQ/Privacy/Terms), contact info, social icons

## 4. Component Conventions Observed

### Cards

- White background, subtle shadow or thin border, rounded corners
- Icon or image at top, heading in primary green, body text in dark neutral
- Consistent card component reused across Programs, Organs, and News — do not create bespoke card styles per section

### Buttons

- Primary CTA: green fill, white text, gold used only for a hover/accent state or a secondary CTA — never two competing gold buttons on one screen

### Typography

- Headings: bold, primary green, clear size hierarchy (hero > section header > card title)
- Body: dark neutral, high-contrast against white/light backgrounds
- Arabic text (Qur'an verses, khutbah excerpts) should use a dedicated Arabic-supporting font stack, right-to-left where applicable, distinct from the Latin body font

### Imagery

- Photography-led (event photos, exec headshots) rather than illustration-led — the reference site favors real photos over icons/illustrations for people and places

## 5. Note on Site Structure

mssnlagos.net splits sub-units onto separate subdomains (e.g. `cohi.mssnlagos.net`, `event.mssnlagos.net`). This is worth knowing about, but is not necessarily the right call at MSSN LAUTECH's scale — a single Next.js app with routes per directorate (e.g. `/directorate/dawah`) would avoid the deployment overhead of managing multiple subdomains. This is a decision for the build team to make, not one this document settles.

## 6. If This Direction Is Adopted — Section-to-Component Mapping

Should the team choose to draw on the mssnlagos.net structure, here is how it would map onto the PRD's Phase 1 scope. This section is conditional, not prescriptive:

- **Hero** → static content, no CMS dependency for v1
- **About strip** → static page
- **Programs grid** → static data array, no backend needed
- **Executive Directory & Directorate pages** → same card-grid component as Programs, populated per PRD section 3.1
- **News & Blogs** → MDX-based for v1 (PRD section 3.2), migrate to a CMS only if non-technical executives need to self-publish
- **Stat counters** → cosmetic, build last
- **Giving banner** → stub for v1 until payment gateway (PRD 3.4) is live

---

## 7. Decided Conventions

Unlike sections 1–6, these are team decisions, not reference observations.

### 7.1 Brand Colors

The official MSSN LAUTECH brand identity colors:

| Hex       | Name (working) | On white | On `#0D5239` | On `#1A1A1A` |
| --------- | -------------- | -------- | ------------ | ------------ |
| `#0D5239` | Deep green     | 9.20 ✅  | —            | 1.89 ❌      |
| `#00913E` | Green          | 4.10 ⚠️  | 2.24 ❌      | 4.24 ⚠️      |
| `#C1DC01` | Lime           | 1.55 ❌  | 5.92 ✅      | 11.19 ✅     |
| `#E5FF2D` | Neon lime      | 1.12 ❌  | 8.18 ✅      | 15.48 ✅     |

Figures are WCAG 2 contrast ratios. ✅ passes AA for body text (≥ 4.5), ⚠️ passes only for large text/UI elements (≥ 3), ❌ fails.

What the contrast figures mean in practice:

- **Deep green `#0D5239`** is the only brand color readable as text on white — use it for headings, links and primary buttons on light backgrounds.
- **Green `#00913E`** falls just short for body text on white; use it for large text, icons, borders and fills, not small text.
- **Lime `#C1DC01` and neon lime `#E5FF2D`** are unreadable on white. Use them as accents on deep green or dark surfaces (e.g. highlight text, badges, CTAs on a deep-green hero), or as fills with dark text on top — never as text on a light background.

Exact role assignments (primary, accent, etc.) are for the design pass to settle.

### 7.2 Typography, Icons & Components

| Area          | Decision                          | Notes                                                                                                                                                                                  |
| ------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Font (Latin)  | **Clash Display**                 | By Indian Type Foundry, distributed free via [Fontshare](https://www.fontshare.com/fonts/clash-display). Self-host the `.woff2` files via `next/font/local`.                          |
| Font (body)   | _To be decided_                   | Clash Display is a display face built for headings; long-form body text (articles, CBT questions) may need a companion text font.                                                    |
| Font (Arabic) | _To be decided_                   | Clash Display has no Arabic glyphs; Qur'an verses and khutbah excerpts need a separate Arabic font (see §4 Typography).                                                              |
| Icons         | **Hugeicons (free)**              | `@hugeicons/react` with `@hugeicons/core-free-icons`. Use one icon set across the platform — no mixing with other icon libraries.                                                    |
| UI components | **shadcn/ui**                     | Build shared components (cards, buttons, forms, dialogs) on shadcn/ui and theme them with the brand colors in §7.1, not per-section custom styles (see §4).                           |
