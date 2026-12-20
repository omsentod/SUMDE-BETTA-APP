---
name: better-motion
description: Open-source motion & trendy interface craft skill (adapted from jakubkrehel/skills better-motion + better-ui and modern SaaS icon-rail navigation patterns). Invoke when designing or upgrading animated sidebars, drawers, gliding active indicators, micro-interactions, and responsive layout transitions.
---

# Better Motion & Trendy Interface Craft (`jakubkrehel/skills` Standard)

Adapted from the open-source **`jakubkrehel/skills`** (`better-motion` & `better-ui`) framework and modern SaaS navigation systems (Linear, Raycast, Vercel, Mercury) for SUMDE BETTA.

Use this skill alongside [design-taste-frontend](../design-taste-frontend/SKILL.md) and [anti-ai-slop-ui](../anti-ai-slop-ui/SKILL.md) when building animated navigation shells, sidebars, tabs, drawers, and interactive micro-transitions.

---

## 1. Core Motion Laws (`better-motion`)

### A. Interruptible Transitions Over Hard Timelines
- **Prefer CSS transitions** (or zero-bounce springs) on interactive state changes (hover, drawer open/close, sidebar rail collapse, active pill glide) so rapid clicks cleanly reverse mid-flight instead of restarting keyframes from zero.
- **No Bounce Springs**: Motion springs/curves must settle cleanly without childish rubber overshoot (`bounce: 0`).
- **Canonical CSS Curve**: `cubic-bezier(0.2, 0, 0, 1)` (fast decisive take-off, calm precision deceleration into rest) or `cubic-bezier(0.16, 1, 0.3, 1)`.

### B. Duration Scales with Element Size
| Element Category | Target Duration | Exit Duration |
| :--- | :--- | :--- |
| **Tooltips, icon scale, label nudges** | `150ms – 180ms` | `120ms` |
| **Dropdowns, popovers, hover washes** | `200ms – 250ms` | `150ms` |
| **Gliding active tab / sidebar pill** | `350ms – 400ms` | — |
| **Sidebars, drawers, bottom sheets** | `350ms – 450ms` | `250ms – 300ms` |

### C. Reduced Motion Safety
- Always pair animated components with `@media (prefers-reduced-motion: reduce)` resetting durations/transforms gracefully.

---

## 2. Trendy Youthful Animated Sidebar Pattern

When building or upgrading a workspace sidebar (`/finance`, `/tasks`, `/admin`), apply this modern architecture:

1. **Dual Desktop Modes (`Expanded` ↔ `Compact Icon Rail`)**:
   - **Expanded (`248px–264px`)**: Grouped nav links with icon-box containers (`30px`), crisp labels, counts, and a compact summary/status widget at the footer.
   - **Compact Icon Rail (`72px–76px`)**: Smooth width transition (`350ms cubic-bezier(0.2, 0, 0, 1)`). Never collapse desktop sidebar to `0px` invisibility when an icon rail is cleaner—keep icons centered, show unread dots cleanly on icon corners, and reveal portal-rendered **floating glass tooltips** on hover/focus (`150ms`) so items never clip inside scrollable containers.
   - Support a quick keyboard shortcut (e.g. `[` outside form inputs) + subtle edge collapse handle alongside the topbar toggle.

2. **Fluid Gliding Active Pill Indicator**:
   - Measure the active item's vertical offset/height inside its nav list (`useLayoutEffect` setting CSS custom properties `--pill-y`, `--pill-h` via DOM ref — zero inline `style={{...}}` in JSX).
   - Animate a shared background pill (`transform: translateY(...)`, `height`) with `380ms cubic-bezier(0.2, 0, 0, 1)` so selecting a new route/tab glides the active highlight fluidly across items instead of blinking abruptly.

3. **Tactile Icon Micro-Interactions**:
   - Wrap icons in subtle rounded containers (`border-radius: 8px`).
   - On hover: crisp `translateX(2px–3px)` on label + subtle `scale(1.06)` on icon box.
   - On active item: saturated brand/workspace gradient on icon box + subtle ambient accent shadow.
   - On click (`:active`): subtle tactile press (`scale(0.98)`).

4. **Frosted Mobile Drawer (`< 1024px`)**:
   - Translucent blurred backdrop (`backdrop-filter: blur(6px)`), smooth slide-in (`350ms cubic-bezier(0.2, 0, 0, 1)`), subtle staggered entrance on items (`20ms` step capped at `160ms`), body scroll lock, and `Escape` close.

5. **High-Contrast Footer Asset / Status Card**:
   - Keep a compact visual anchor card at the sidebar bottom with a live status indicator dot (subtle pulse only, never flashy rainbow gradients) and tabular numeric readout, morphing into an icon trigger when in compact rail mode.
