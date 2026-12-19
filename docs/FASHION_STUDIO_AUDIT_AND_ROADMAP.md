# VESTRA Fashion Studio — Audit & Development Roadmap

**Status:** Initial repository/code audit  
**Baseline:** `main` at `feb7b69554ec9b0a9b7004f13e6add64f708b2c9`  
**Working branch:** `feature/vestra-fashion-studio-evolution`  
**Scope:** Fashion design workflow only; preserve the wider VESTRA multi-disciplinary platform.

> This is a source-code audit, not a claim that every feature has passed browser/device QA. A component, button, or API integration in source is not proof of a working end-to-end workflow.

## 1. Product direction

VESTRA Fashion Studio should become an integrated educational fashion-design workspace inspired by professional garment workflows, not a clone of CLO 3D.

The target workflow is:

1. Create or import a design concept.
2. Edit garment components and layers.
3. Draft and refine 2D pattern pieces with measurements and sewing metadata.
4. Match pattern edges and define seams.
5. Assemble pattern pieces into a 3D garment on a configurable avatar.
6. Simulate fabric behavior using documented physical parameters.
7. Inspect fit, stress, and strain as decision-support visualizations.
8. Use AI to assist with ideation, critique, material suggestions, and pattern guidance.
9. Try on a garment virtually where supported.
10. Produce a technical pack and publish student work to the fashion community.

The studio remains one specialty inside VESTRA CREATIVE STUDIO. Do not remove or narrow other specialties such as digital design, electronics, or future labs.

## 2. Repository baseline and preservation rules

- Repository: `ibrhimdd/vestra-art-lab`
- Baseline branch: `main`
- Baseline commit inspected: `feb7b69554ec9b0a9b7004f13e6add64f708b2c9`
- Work must happen on `feature/vestra-fashion-studio-evolution`.
- Do not rewrite or replace existing working modules wholesale.
- Prefer additive, isolated changes and shared data contracts.
- Do not merge into `main` until build, tests, and a review of the diff pass.
- Keep Firestore for project metadata and references; do not introduce paid Firebase file storage. Continue using external media hosting / URLs according to existing project conventions.
- Keep AI provider configuration server-side; never expose provider secrets in browser code.

## 3. Initial source audit

The following findings are based on inspection of the current `main` source files.

| Area | Existing implementation observed | Initial status | Gap / next action |
|---|---|---|---|
| Fashion editor | `FashionDesignStudioSection.jsx`; component catalog, editable design elements, layers, vector/SVG workflows, save/export behavior | Present; needs validation | Improve component-to-pattern metadata and ensure save/reopen round-trip |
| Pattern drafting | `PatternDraftingStudio.jsx`; measurement-driven SVG pattern pieces and editable geometry | Partial | Validate drafting formulas, edge lengths, notches, seam allowances, grading, units, and DXF interoperability |
| 3D fitting room | `Fashion3DStudio.jsx`; React Three Fiber scene, mannequin, garment preview, pattern-piece surface projection | Partial | Current projection is not equivalent to sewn 3D garment assembly; implement seam relationships and actual garment topology |
| Cloth simulation | `clothPhysicsSolver.js`; custom constraints and runtime controls for gravity, damping, stiffness, and wind | Prototype | Calibrate stretch/shear/bending behavior, stability, collision handling, and measurable fabric presets |
| Materials | Fabric preset controls in 3D studio | Partial | Add structured physical properties and explain whether values are measured, sourced, or illustrative |
| AI ideation | `IdeaGeneratorSection.jsx` calls `/api/creative-assistant` and supports saving ideas | Present; scope limited | Add fashion-aware structured outputs and links to design/pattern workflow |
| Design analysis | `DesignAnalyzerSection.jsx` has local image analysis and AI review path | Present; requires QA | Verify supported formats, image transfer, failure states, and fashion-specific rubric |
| Virtual try-on | `VirtualTryOnSection.jsx` includes camera/upload and Decart integration path | Integration present; runtime unverified | Test credentials, consent, browser permissions, latency, errors, and result persistence |
| Showroom | `FashionShowroomSection.jsx` renders a curated sample catalog and 3D fitting view | Prototype | Replace static catalog as the only source with real student submissions and moderation |
| Technical pack | No complete production-pack workflow confirmed in inspected files | Not confirmed / planned | Add exportable spec sheet, measurements, materials, construction details, and pattern references |
| Fit maps | No complete pressure/stress/strain analysis workflow confirmed in inspected files | Not confirmed / planned | Add only after garment assembly and simulation provide meaningful data |
| Education assessment | No complete fashion-specific rubric flow confirmed in inspected files | Not confirmed / planned | Add learning outcomes, rubric, feedback, and evidence of iteration |

### Important accuracy notes

- A 2D SVG pattern projected onto a mannequin is a useful preview, but it is not a sewn garment simulation.
- A visually animated cloth surface is not automatically physically accurate. Fabric properties need units, calibration, and test evidence.
- Fit/stress maps must not imply medical or industrial accuracy unless validated against appropriate measurements.
- The Decart integration path is not proof that a live camera try-on currently succeeds in production.
- The showroom's sample garments are not yet proof of a full student publishing/community workflow.
- Browser/mobile QA remains outstanding; the source audit alone cannot certify usability.

## 4. Prioritized implementation plan

### Phase 0 — Audit, contracts, and regression safety

**Deliverables**
- This document.
- Map entry points, component ownership, API routes, and persistence models.
- Define a shared garment/pattern data contract before connecting modules.
- Add regression checks for existing editor, pattern drafting, 3D preview, and showroom.
- Capture current behavior and known limitations.

**Acceptance**
- Existing routes and specialty navigation remain intact.
- Existing design projects can still open and save.
- No existing feature is removed as part of the fashion work.

### Phase 1 — Connect the existing fashion tools

**Priority: first implementation milestone**

1. Define a versioned `FashionDesignDocument` contract.
2. Normalize garment type, units, body measurements, pattern-piece IDs, material IDs, layer visibility, and design metadata.
3. Ensure selected editor components can carry stable IDs and optional pattern metadata.
4. Ensure pattern pieces sent to the 3D room preserve identity, size, measurements, and geometry.
5. Ensure 3D changes do not silently overwrite the 2D source pattern.
6. Add explicit save/load and validation states.

**Acceptance**
- A design can be created, saved, reopened, and edited without losing component IDs or pattern metadata.
- A selected pattern piece reaches the 3D room with the same ID and measurement metadata.
- Unsupported/incompatible pattern pieces produce a clear explanation rather than silently disappearing.
- Existing projects without the new schema remain readable through a backward-compatible adapter.

### Phase 2 — Pattern engineering

**Deliverables**
- Explicit units and measurement validation.
- Pattern piece metadata: grainline, cut quantity, mirrored/cut-on-fold state, seam allowance, notches, darts, and construction notes.
- Edge identifiers and edge-length comparison.
- Sewing-line pairing and mismatch warnings.
- More robust grading rules and size tables.
- Import/export investigation for SVG and DXF.

**Acceptance**
- Pattern pieces can be inspected independently and maintain stable geometry.
- Paired sewing edges report length differences and invalid joins.
- Exported files reopen in a supported vector/CAD workflow.
- Grading changes are reproducible and covered by fixtures/tests.

### Phase 3 — True 3D garment assembly and simulation

**Deliverables**
- Seam graph connecting selected pattern edges.
- Garment mesh generation from pattern geometry.
- Avatar placement and collision handling.
- Stable simulation controls and quality/performance presets.
- Fabric parameters separated from visual color/roughness.
- Clear distinction between preview, educational approximation, and validated physical output.

**Acceptance**
- A simple test garment (e.g. basic top) can be assembled from multiple pattern pieces.
- Seams remain connected during simulation.
- Mesh does not visibly explode or invert under supported presets.
- Mobile/desktop performance is measured and graceful fallback exists.

### Phase 4 — Fit and material intelligence

**Deliverables**
- Structured material library with source, units, and confidence/measurement notes.
- Fit visualization based on defined geometric or physical measures.
- Stress/strain maps only where solver outputs support them.
- Avatar measurement profiles and fit comparison.

**Acceptance**
- Every map has a documented meaning and scale.
- No unsupported claims of industrial-grade accuracy.
- Fit results can be reproduced for the same input and settings.

### Phase 5 — Fashion-aware AI assistant

**Deliverables**
- Structured fashion brief and concept suggestions.
- Image critique with explainable observations.
- Material and construction suggestions.
- Pattern guidance clearly labeled as a draft requiring review.
- Context handoff to editor, pattern room, and material library.

**Acceptance**
- AI outputs are schema-validated before entering project data.
- AI never silently replaces a student's work.
- Provider errors and cost/usage limits are visible and handled safely.

### Phase 6 — Virtual try-on

**Deliverables**
- Verify and harden existing Decart integration.
- Camera consent and upload privacy states.
- Clear input/output constraints and error recovery.
- Save result URLs and metadata without storing large media in Firestore.

**Acceptance**
- Tested on supported Android and desktop browsers.
- Camera access is opt-in and can be stopped.
- API key remains server-side.
- Failed requests do not lose the student's project.

### Phase 7 — Technical pack and student fashion community

**Deliverables**
- Technical pack export (PDF first): flat views, measurements, materials, pattern-piece index, construction notes, and version.
- Student submissions with author, timestamp, media URL, and moderation status.
- Likes/comments with authorization and abuse controls.
- Search/filter and responsive gallery.

**Acceptance**
- A student can publish only their own permitted project.
- Author and timestamp are server-derived.
- Uploads use the approved external media service.
- Moderation and access rules are tested.

## 5. Proposed shared data contract (initial draft)

This is a design contract, not yet a migration. Implement with a version field and adapters for legacy documents.

```ts
type FashionDesignDocument = {
  schemaVersion: 1;
  id: string;
  title: string;
  ownerId: string;
  garmentType: "top" | "shirt" | "jacket" | "dress" | "skirt" | "trousers" | "coat";
  units: "cm" | "mm" | "in";
  bodyProfileId?: string;
  measurements?: Record<string, number>;
  layers: FashionLayer[];
  patternPieces: PatternPiece[];
  seams: SeamPair[];
  materials: FabricMaterial[];
  media?: { previewUrl?: string; sourceImageUrl?: string };
  updatedAt?: string;
};

type PatternPiece = {
  id: string;
  name: string;
  kind: string;
  path: string;
  size?: string;
  grainline?: { x1: number; y1: number; x2: number; y2: number };
  seamAllowance?: number;
  notches?: Array<{ id: string; x: number; y: number; kind?: string }>;
  darts?: Array<{ id: string; path: string }>;
  cutQuantity?: number;
  cutOnFold?: boolean;
  materialId?: string;
};

type SeamPair = {
  id: string;
  pieceAId: string;
  edgeAId: string;
  pieceBId: string;
  edgeBId: string;
  status: "draft" | "validated" | "mismatch";
};

type FabricMaterial = {
  id: string;
  name: string;
  source: string;
  massPerArea?: number;
  stretch?: { warp?: number; weft?: number; bias?: number };
  bending?: { warp?: number; weft?: number };
  thickness?: number;
  visual?: { color?: string; roughness?: number; textureUrl?: string };
  confidence: "measured" | "manufacturer-data" | "illustrative";
};
```

## 6. Technical references

Use official documentation as the primary reference and record the exact feature/page used during implementation.

### CLO workflow references
- CLO Help Center — Fit 3D Garments: https://support.clo3d.com/hc/en-us/articles/115013660447-How-do-you-fit-3D-Garments-in-CLO
- CLO Help Center — Virtual fabric accuracy and physical properties: https://support.clo3d.com/hc/en-us/articles/115013660747-How-accurate-are-virtual-fabrics
- CLO official site: https://www.clo3d.com/

### Current rendering stack
- React Three Fiber introduction: https://r3f.docs.pmnd.rs/
- React Three Fiber installation and React compatibility: https://r3f.docs.pmnd.rs/getting-started/installation
- React Three Fiber first scene: https://r3f.docs.pmnd.rs/getting-started/your-first-scene
- Three.js documentation: https://threejs.org/docs/

### Engineering references to evaluate before adoption
- Seam/pattern exchange: investigate DXF/AAMA/ASTM compatibility and document the chosen subset before coding.
- Cloth solver: compare the current custom solver against a constraint-based solver with explicit stretch, shear, and bend terms; do not add a dependency until browser compatibility, licensing, maintenance, and performance are reviewed.
- Virtual try-on: use the provider's current official API docs and verify the deployed API contract before changing the integration.

## 7. Test matrix

| Test | Desktop | Android/mobile | Evidence |
|---|---|---|---|
| Editor create/edit/save/reopen | Required | Required | Project fixture + screenshots |
| Pattern edit/export | Required | Required | SVG/DXF round-trip fixture |
| Pattern-to-3D handoff | Required | Required | Matching piece IDs + screenshot |
| 3D scene load and controls | Required | Required | Browser console + interaction test |
| Simulation stability | Required | Required | Fixed test scene + recorded settings |
| AI concept/analyzer | Required | Required | Validated request/response fixtures |
| Virtual try-on | Required | Required | Successful and failed session logs |
| Showroom publishing | Required | Required | Authenticated student test |
| Accessibility and RTL | Required | Required | Keyboard, labels, contrast, RTL checks |

## 8. Definition of done for each phase

A phase is complete only when:
- The implementation is additive and backward compatible.
- Build passes.
- Relevant automated tests pass.
- Manual desktop and mobile checks are recorded.
- No secrets or private user media are exposed.
- Documentation is updated with limitations and known issues.
- A pull request is reviewed before merge to `main`.

## 9. Immediate next task

Start with **Phase 1 — Connect the existing fashion tools**. Before editing the editor or 3D solver, inspect the complete props, save/load shapes, and Firestore project schema. Implement the smallest shared contract and adapters first. Do not start a full cloth-solver rewrite before the pattern-to-3D data flow is reliable.
