---
name: Quiet Fluency
colors:
  surface: '#f6fafc'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f0f4f6'
  surface-container: '#eaeef1'
  surface-container-high: '#e4e9eb'
  on-surface: '#171c1e'
  on-surface-variant: '#414849'
  outline: '#727879'
  outline-variant: '#c1c8c9'
  primary: '#062326'
  primary-container: '#1e383c'
  on-primary: '#ffffff'
  secondary: '#4f6165'
  secondary-fixed: '#d2e6ea'
  on-secondary-fixed: '#0c1e22'
  tertiary: '#8c6a54'
  success: '#1f6f4a'
  error: '#ba1a1a'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  surface-overlay: 'rgba(246, 250, 252, 0.94)'
  surface-overlay-strong: 'rgba(246, 250, 252, 0.97)'
  primary-border: 'rgba(6, 35, 38, 0.16)'
  primary-border-strong: 'rgba(6, 35, 38, 0.28)'
  secondary-fixed-wash: 'rgba(210, 230, 234, 0.55)'
fonts:
  display: Newsreader
  body: Manrope
---

# Quiet Fluency

Tài liệu này là nguồn sự thật duy nhất cho hệ thiết kế Quiet Fluency. `apps/web/src/styles/styles.css` triển khai các token trong frontmatter; `pnpm check:design` báo lỗi khi token trong mã lệch tài liệu, khi mã dùng màu/font literal ngoài `:root`, hoặc khi phần prose nhắc mã màu không có trong bộ token. Sửa giá trị ở đây và token tương ứng trong `styles.css` trong cùng một thay đổi.

## Brand & Style

This design system embodies an editorial, academic, and calm digital sanctuary for language acquisition. Moving deliberately away from the gamified, over-stimulating, high-dopamine conventions of contemporary ed-tech, the visual language mirrors the serene focus of a private reading room or high-end sound studio.

The aesthetic is grounded in **Minimalism with Tonal Layering**: quiet, structured, and profoundly intentional. It leverages ample negative space, precise optical alignments, and tactile restraint. The target audience comprises ambitious adult professionals, academics, and polyglots who require high utility, cognitive clarity, and a mature environment devoid of juvenile illustrations or aggressive primary colors. The emotional response sought is composure, quiet confidence, sustained focus, and unhurried progress.

## Colors

The palette is anchored in muted oceanic depth, stone neutrals, and tactile earth accents:

- **Primary (`--color-primary`, `#062326` — Deep Petrol):** Used for focal brand moments, active controls, focus rings, and confident navigational elements.
- **Primary Container (`--color-primary-container`, `#1e383c`):** Fill for solid primary buttons, the brand mark, and icon wells; the primary button shifts to `--color-primary` on hover.
- **Secondary (`--color-secondary`, `#4f6165` — Slate Sage):** Supporting structural color for passive labels, secondary copy, and contextual markers.
- **Secondary Fixed (`--color-secondary-fixed`, `#d2e6ea`):** Ambient container for pills, learner bubbles, and icon wells.
- **Tertiary (`--color-tertiary`, `#8c6a54` — Muted Raw Umber):** Reserved for corrective feedback, pronunciation accents, saved vocabulary tags, and delicate milestones. It introduces organic, bookish warmth without disrupting composure.
- **Success (`--color-success`, `#1f6f4a`):** Ready status indicators only.
- **Error (`--color-error`, `#ba1a1a`):** Failed states and unavailable status indicators.

### Surface Architecture

- **Base Canvas (`--color-surface`, `#f6fafc`):** A softened, low-fatigue foundation that avoids cold sterile glare.
- **Lowest (`--color-surface-container-lowest`, `#ffffff`):** Cards, inputs, and floating sheets.
- **Low (`--color-surface-container-low`, `#f0f4f6`):** Secondary buttons, transcript cards, and quiet section backgrounds.
- **Container (`--color-surface-container`, `#eaeef1`):** Hover washes and muted pills.
- **High (`--color-surface-container-high`, `#e4e9eb`):** Reserved for denser layering where a quiet inset is needed.
- **High-Contrast Text (`--color-on-surface`, `#171c1e`):** Ensures pristine AA/AAA contrast ratios against light surfaces.
- **Secondary Text (`--color-on-surface-variant`, `#414849`):** Metadata, helper copy, and inactive states.
- **Outlines (`--color-outline`, `#727879`; `--color-outline-variant`, `#c1c8c9`):** Input boundaries and quiet dividers.
- **Overlays (`--color-surface-overlay`, `--color-surface-overlay-strong`):** Translucent surface for the sticky header and bottom navigation.
- **Tinted borders (`--color-primary-border`, `--color-primary-border-strong`):** 16% and 28% primary for secondary/ghost button borders and hover edges.
- **Accent wash (`--color-secondary-fixed-wash`):** 55% secondary-fixed radial wash on the authentication shell; never used as a solid fill.

## Typography

The typographic hierarchy juxtaposes the editorial prestige of **Newsreader** (`--font-display`) with the engineered precision of **Manrope** (`--font-body`).

- **Newsreader (Editorial Voice):** Used for primary headings, prompt passages, spoken transcript playback, and pronunciation guides. Its italic variations signal phonetic spelling, stress patterns, and speaker turns.
- **Manrope (System Voice):** Engineered for UI feedback, controls, analytics, grammar tags, and secondary metadata. Its neutral proportions offer effortless scanning and legibility across low-contrast surfaces.
- **Labels:** UI labels use sentence case, a minimum of 12px (`--text-label`) and letter spacing no wider than 0.02em. Do not ship 11px uppercase labels with wide tracking.
- **Scale:** `--text-display` and `--text-headline` are 1.75rem on mobile, 2rem from 640px, and 2.25rem from 1024px; `--text-headline-sm` is 1.375rem, `--text-body-lg` 1.125rem, `--text-body` 1rem, `--text-body-sm` 0.875rem, and `--text-label` 0.75rem.

## Layout & Spacing

The system implements a controlled **Fluid Grid** architecture built around an 8px rhythmic foundation (`--space-1` to `--space-8`):

- **Desktop (>= 1024px):** 12-column layout with 24px (`--gutter`) gutters and 48px (`--margin`) margins, capped at `--content-width` (68rem) for standard views and `--reading-width` (47.5rem) for audio conversation sessions.
- **Tablet (640px – 1023px):** 8-column fluid layout with 20px gutters and 32px margins.
- **Mobile (< 640px):** 4-column layout with 16px gutters and 20px margins.

Vertical composition prioritizes generous breathing space around conversation flows, preventing cognitive overwhelm during active speech decoding and oral response loops.

## Elevation & Depth

Visual hierarchy relies on **Tonal Layers** combined with **Low-Contrast Outlines** rather than conventional drop shadows.

- **Stacking Logic:** Surfaces rise by transitioning from `--color-surface` to the container tones (`--color-surface-container-low`, `--color-surface-container`, `--color-surface-container-high`).
- **Outlines:** Elevation tiers are defined by `--border-hairline`, a crisp border tinted at 12% of `--color-primary`.
- **Audio Overlays & Drawers:** High-priority floating sheets employ `--shadow-ambient`, a gentle ambient shadow tinted with `--color-primary-container` at 6% opacity, grounding interactive conversation bars without harsh contrast breaks.

## Shapes

The interface embraces a **Soft (Level 1)** architectural discipline:

- Base controls, text fields, cards, and dialogue bubbles carry a `--radius` (4px) or `--radius-lg` (8px for larger containers) corner.
- Pronunciation tags, waveform pills, and audio playheads utilize `--radius-xl` (12px) restrained pill bounds only when communicating explicit state isolation or tactile playback actions.
- Avoid large, playful bubbly radiuses to preserve an authoritative, adult learning atmosphere.

## Components

- **Buttons:**
  - *Primary:* Solid `--color-primary-container` with `--color-on-primary` text, `--radius` corner, no drop shadow. Hover shifts to `--color-primary`.
  - *Secondary / Ghost:* Bordered at 16% of `--color-primary` with `--color-primary` text; secondary buttons rest on `--color-surface-container-low`, ghost buttons stay transparent, and hover introduces a `--color-surface-container` wash.
- **Chips & Tags:**
  - Compact height, bordered with hairline strokes. Pills use `--color-secondary-fixed` with `--color-on-secondary-fixed` text; muted pills use `--color-surface-container` with `--color-on-surface-variant` text.
- **Speech Input & Waveforms:**
  - The recording trigger is a weighted petrol circular anchor containing a minimalist audio indicator. Active recording state uses `--color-tertiary`.
- **Conversation & Transcript Cards:**
  - Transcript cards use `--color-surface-container-low`; bubbles use `--color-secondary-fixed` for the learner and `--color-surface-container-lowest` for the companion, both with `--border-hairline`. Spoken words are rendered in Newsreader with interactive tapping targets for inline pronunciation breakdown and phoneme stress highlights.
- **Form Fields:**
  - Flat `--color-surface-container-lowest` canvas with a 1px `--color-outline` border (4.27:1 against the page surface, above the 3:1 minimum for input boundaries). Focus state replaces generic glow effects with a 1.5px `--color-primary` outline.
- **Status Indicators:**
  - Dots use `--color-tertiary` by default, `--color-success` when ready, and `--color-error` when unavailable.
- **Checkboxes & Radios:**
  - Sharp, compact indicators with a subtle 2px border radius. Filled entirely with `--color-primary` when active.
