# FLARE — Enterprise Design Governance & UI Constitution

## 1. Non-Negotiable UI Rules

1. **Strict Zero-Emoji Policy (`0% Emojis`):**
   * Emoji characters (`\p{Extended_Pictographic}`) are strictly prohibited across all production code (`apps/`, `services/`, `packages/`).
   * Enforced automatically on every lint and CI run via `npm run lint:zero-emoji` (`scripts/lint-zero-emoji.mjs`).
2. **Professional Vector Iconography (`Lucide` + `Phosphor`):**
   * All icons resolve through `@flare/ui-tokens` (`FLARE_ICON_REGISTRY` in `packages/ui-tokens/src/icons.ts`), binding domain semantics (`flare-emit`, `radar-hex`, `heartbeat-quorum`, `nuclear-two-key`, etc.) to `Lucide` (`1.5px / 1.75px` optical stroke) and `Phosphor` (`regular / bold / fill / duotone` weights).
3. **First-Class Dual-Polarity Parity (Night & Day):**
   * Both Consumer surfaces (`apps/mobile`, `apps/web`) and Enterprise Operations (`apps/command-center`) ship with full **Night Mode** and **Day Mode** parity—never an afterthought CSS invert filter.

---

## 2. Semantic Color Polarity Matrix

Defined and WCAG-tested in `packages/ui-tokens/src/themes.ts`:

| Semantic Token | Consumer Night (`Obsidian Carbon`) | Consumer Day (`Alabaster Precision`) | Overwatch Night | Overwatch Day |
| :--- | :--- | :--- | :--- | :--- |
| `canvasBase` | `#07090E` | `#F3F5F8` | `#05070B` | `#F1F5F9` |
| `surface0` | `#0B0E16` | `#FFFFFF` | `#090D14` | `#FFFFFF` |
| `surface1` | `#111622` | `#F8FAFC` | `#0F1520` | `#F8FAFC` |
| `surface2` | `#171D2C` | `#EEF2F6` | `#161E2E` | `#E2E8F0` |
| `textPrimary` | `#F1F5F9` (`>15:1`) | `#0F172A` (`>17:1`) | `#F8FAFC` | `#0F172A` |
| `textSecondary` | `#94A3B8` | `#475569` | `#94A3B8` | `#334155` |
| `accentPrimary` | `#F95A2C` | `#C23B12` (`WCAG AA` white fg) | `#10B981` | `#047857` |
| `accentTelemetry` | `#0EA5E9` | `#0284C7` | `#38BDF8` | `#0369A1` |
| `statusSafe` | `#10B981` | `#059669` | `#10B981` | `#047857` |

---

## 3. Typography, Spacing & Haptics

* **Primary UI Typeface:** `Geist` / `Inter` / `SF Pro Display` with tight `-0.015em` to `-0.025em` display tracking.
* **Live Telemetry & Timers:** `Geist Mono` / `JetBrains Mono` with mandatory `font-variant-numeric: tabular-nums` so countdown timers (`44:12`), live vote splits, and FinOps tickers never cause horizontal layout jitter.
* **Spatial Grid:** Strict `4px` base unit (`4, 8, 12, 16, 20, 24, 32, 48px`).
* **Navigation Architecture:** 3-action spatial bottom dock (`Orbits` | `Emit Flare` | `Vault`) + contextual metro/ring top header—eliminating legacy 5-tab clutter.
