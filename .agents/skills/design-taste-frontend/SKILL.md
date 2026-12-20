---
name: design-taste-frontend
description: Open-source Taste Skill adaptation (Leonxlnx/taste-skill) for SUMDE BETTA. Enforces editorial typography, restrained color systems, custom designed interactive controls (never raw default <select> dropdowns), purposeful motion, layout discipline, and multi-viewport verification across all frontend pages and workspaces.
---

# Design Taste Frontend (`taste-skill` Standard for SUMDE BETTA)

Adapted from the open-source **`Leonxlnx/taste-skill`** (`design-taste-frontend`) framework and calibrated to SUMDE BETTA's dual product architecture:
1. **Storefront & VIP Gallery** (`/`, `/produk`, `/event`, `/checkout`, `/customer/**`) — luxury editorial showcase.
2. **Internal Operations Workspaces** (`/admin/**`, `/tasks/**`, `/finance/**`) — crisp, high-craft operational ERP surfaces.

Use this skill alongside [anti-ai-slop-ui](../anti-ai-slop-ui/SKILL.md) whenever creating, redesigning, or auditing any UI page, component, modal, table, or form.

---

## 1. Architectural Dials (Calibrated by Surface)

| Surface | `DESIGN_VARIANCE` | `VISUAL_DENSITY` | `MOTION_INTENSITY` | Aesthetic Direction |
| :--- | :--- | :--- | :--- | :--- |
| **Storefront / VIP Gallery** | 5–7 (Curated asymmetry, editorial hero + showcase) | 3–4 (Airy whitespace, uncluttered gallery) | 5–6 (Smooth `cubic-bezier(0.16, 1, 0.3, 1)` transitions) | Editorial luxury, obsidian/warm light surfaces, photography-first |
| **Admin / Tasks / Finance** | 2–3 (Predictable, high-clarity structural grids) | 6–7 (Compact scannable ERP density without crowding) | 3–4 (Snappy 140–220ms state feedback, zero decorative loops) | Filament/Linear-grade precision, emerald/orange/brand-scoped accents |

---

## 2. Mandatory UI Craft Rules (Never Skip)

### A. Custom Designed Interactive Controls (Ban Default Native `<select>`)
- **NEVER use raw browser-default `<select>`** in user-facing or internal workspace UI. Even with `appearance: none`, native `<select>` opens an unstyled OS popup menu that breaks visual consistency, Light/Dark parity, and mobile ergonomics.
- **ALWAYS use a designed custom dropdown component** (`FinanceSelect` in `/finance`, `OrderSelect` in `/admin/orders`, `LiveSelect` in `/admin/tiktok-live`, `CourierSelect` in `/admin/generate-resi`, `SearchableSelect` in `/checkout`):
  - **Desktop (`>= 768px`)**: Elevated floating `listbox` popover with subtle border, crisp shadow, active checkmark, keyboard navigation (`ArrowUp`/`ArrowDown`/`Enter`/`Escape`/`Tab`), viewport clamping, auto-flip upward near viewport bottom, and portal rendering so scrollable modals/tables never clip the menu.
  - **Mobile (`<= 767px`)**: Transform into a tactile **Bottom Sheet** with blurred backdrop, drag handle, sheet title + close button, optional search input for 6+ options, body scroll lock, and `>= 44px` tap targets.
  - **Active Filter Signal**: Toolbar filter dropdowns must visually indicate when a non-default filter is active (subtle accent border/tint), while keeping placeholder states muted.

### B. Typography & Numeric Discipline
- **Intentional Type Roles**:
  - Display / headings: `Plus Jakarta Sans` (`var(--font-main)`), tight tracking (`-0.015em` to `-0.025em`), clear hierarchy.
  - UI / body: `Inter` (`var(--font-inter)`), comfortable line-height (`1.4`–`1.6`).
  - Financial amounts, counts, IDs, and tables: `font-variant-numeric: tabular-nums;` (`ui-monospace` only for order IDs/codes).
- **No Uncontrolled Wrapping**: Always apply `min-width: 0` on flex/grid children and `overflow-wrap: anywhere` on long references/notes so narrow mobile screens (`320px–375px`) never overflow horizontally.
- **No Duplicate Section Headers**: Never stack a full card title + subtitle directly beneath an identical page header title + subtitle. Keep headings singular and purposeful.

### C. Color, Surfaces & Light/Dark Mode Parity
- **Ban Pure Black & AI Neon**: Never use `#000000` backgrounds, generic purple/cyan AI gradients, or heavy glowing box-shadows (`0 0 25px rgba(...)`).
- **Neutral Layering**: Use tiered off-white/slate surfaces in light mode (`#F8FAFC` canvas, `#FFFFFF` elevated cards, `#E2E8F0` 1px hairlines) and rich charcoal/navy-slate surfaces in dark mode (`#090B10` canvas, `#12151E` cards, `#232836` borders).
- **Mandatory Theme Parity**: Every surface, dropdown popover, bottom sheet, tooltip, chart axis, and modal MUST have explicit Light + `[data-theme="dark"]` parity via CSS variables or `:global([data-theme="dark"])` rules.

### D. Navbar & Navigation Efficiency
- **Minimal Global Topbar**: The top navbar holds strictly essential global controls (sidebar toggle, brand/context identity, theme toggle if enabled, `WorkspaceSwitcher`, profile menu).
- **Contextual Actions Stay with Their Controls**: Actions tied to a specific period, filter, or table (e.g., *Ekspor Excel*, *+ Catat Pengeluaran*, *Cairkan ke Bank*) belong in the contextual page/filter toolbar, NOT crammed into the global navbar.
- **Zero Overflow at `320px`**: Brand text and icon controls must compact cleanly (`<= 380px`) without truncating or pushing action buttons off-screen.

### E. Forms, Modals & Responsive Data Views
- **Labels Above Inputs**: Form labels always sit cleanly above inputs (`flex-direction: column; gap: 0.35rem`), never placeholder-only.
- **Tables on Mobile (`< 768px`)**: Wide multi-column tables (`> 3–4` columns) MUST switch cleanly to structured **Mobile Cards** (`.mobileCardList`) below `768px` (or `640px` for compact tables) so mobile users never fight horizontal scrolling to find row actions.
- **Desktop Table Hygiene**: Right-align numeric/currency columns (`text-align: right; font-variant-numeric: tabular-nums;`), left-align text, allow multi-word `<th>` headers to wrap neatly, and cap long text cells (`max-width` + `overflow-wrap: anywhere`).
- **Modals**: Centered dialog on desktop (`>= 640px`), bottom sheet with sticky header/footer and `env(safe-area-inset-bottom)` on mobile (`< 640px`).

### F. Motion Discipline
- Use crisp deceleration easing (`cubic-bezier(0.16, 1, 0.3, 1)`) at `140ms–240ms` for popovers, drawers, sheets, and hover states.
- Never add infinite floating animations, bouncing badges, or unrequested decorative motion.

---

## 3. Pre-Finish Viewport & Taste Audit Gate

Before declaring any UI task complete, verify ALL of the following:
1. [ ] **Custom Dropdowns**: Are all `<select>` controls replaced with designed custom dropdowns (desktop floating popover + mobile bottom-sheet, Light/Dark parity)?
2. [ ] **All Breakpoints Checked**: Does the layout hold cleanly at `320px`, `375px`, `640px`, `768px`, `1024px` (with open sidebar!), and `1280px+` without horizontal scroll or clipped numbers?
3. [ ] **Navbar Efficiency**: Are global topbar items minimal and free of misplaced report/CRUD buttons?
4. [ ] **No Duplicate Copy**: Are redundant headers/subtitles or repeated action buttons removed?
5. [ ] **Anti-Slop Cleanliness**: Zero inline `style={{...}}`, zero raw emojis, zero camelCase CSS properties, zero dead/non-functional buttons.
6. [ ] **Theme Parity**: Checked both Light and `[data-theme="dark"]` (including popovers, chart ticks, and active filter states).
