# Design.md — Orqen Design System (Figma Source of Truth)

## 1. Design Direction: "Botanical Precision Studio"
Orqen's visual identity is defined by the exact Figma Workflow Studio design (`Frame 2:2`).
It is a warm, refined, high-density developer canvas featuring warm parchment neutrals, crisp hairline borders, botanical forest-green accents, and clean dot-grid canvas topography.

---

## 2. Color Palette & Exact Figma Tokens

```css
:root {
  /* Surfaces & Backgrounds */
  --bg-app: #f7f8f5;             /* Outer frame backdrop */
  --bg-nav: #f3f4f0;             /* Left navigation (216px) */
  --bg-header: #fdfffc;          /* Top workflow header (96px) */
  --bg-canvas: #f1f4ee;          /* Central workflow canvas */
  --bg-panel: #fdfffc;           /* Step inspector (320px) & execution monitor (266px) */
  --bg-card: #fdfffc;            /* Workflow step card fill */
  --bg-hover: #eaece5;           /* Active nav item / hover state */

  /* Typography */
  --text-main: #252e29;          /* Deep forest slate for headings and titles */
  --text-secondary: #576558;     /* Explanations, details, secondary text */
  --text-muted: #747f70;         /* Uppercase badges, metadata, timestamps */
  --text-faint: #9ea89b;         /* Subtle shortcut hints, divider icons */

  /* Dividers & Borders */
  --border-main: #e3e7df;        /* Main frame structural dividers */
  --border-subtle: #eaeee7;      /* Inner card dividing lines */
  --border-card: #d8e0d0;        /* Node card stroke */
  --border-selected: #648453;    /* Active selected node border (2px) */

  /* Accents */
  --accent-forest: #365a43;      /* Primary "Run workflow" CTA, active pills */
  --accent-forest-hover: #2b4935;
  --accent-olive: #49633e;
  --accent-sage: #c9d2c2;        /* Canvas connectors & arrowheads */
  --accent-badge: #eef2ea;       /* Badge backgrounds */

  /* Status Colors */
  --status-success: #365a43;     /* Green check indicators */
  --status-warning: #c28828;     /* Condition evaluation */
  --status-error: #a8423f;       /* Failure states */
}
```

---

## 3. Typography (Inter & JetBrains Mono)
- **Brand Logo ("orqen")**: `Inter Semi Bold`, 30px, letter-spacing -5%
- **Workflow Header Title**: `Inter Semi Bold`, 25px, letter-spacing -3%
- **Step Card Heading**: `Inter Semi Bold`, 13px
- **Step Badge**: `Inter Medium`, 10px uppercase (`01 · TRIGGER`, `02 · CONDITION`, `03 · ACTION`)
- **Metadata & Telemetry**: `JetBrains Mono`, 11px / 12px

---

## 4. Layout Dimensions from Figma (1600 × 1040)
- **Left Navigation (`Workspace navigation`)**: 216px wide
- **Top Header (`Workflow header`)**: 96px high
- **Editor Sub-Toolbar (`Editor toolbar`)**: 76px high (or 56px compact)
- **Canvas Dot Grid (`Workflow canvas`)**: 20px × 20px grid spacing with `#c9d2c2` dots
- **Right Inspector (`Step configuration`)**: 320px wide
- **Bottom Monitor (`Execution monitor`)**: 266px high
