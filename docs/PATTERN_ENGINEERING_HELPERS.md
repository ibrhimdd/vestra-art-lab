# VESTRA Pattern Engineering Helpers

This incremental module adds three pure, testable helpers for the next pattern-engineering milestone:

- `validatePatternPiece`: checks the currently supported pattern metadata fields.
- `compareSeamLengths`: compares two externally measured edge lengths using an explicit tolerance.
- `estimateMarkerLayout`: estimates fabric use using rectangular bounding boxes and a simple shelf-packing heuristic.

## Important limits

The marker estimator is **not polygon nesting** and is not a production cutting plan. It does not account for actual SVG contour geometry, fabric nap, print direction, stretch, defects, or manufacturing constraints. Seam comparison only compares lengths supplied by a caller; it does not extract lengths from SVG curves. These helpers are groundwork for a future UI integration, not a claim that the UI already exposes these workflows.

All dimensions passed to one calculation must use the same unit. No existing saved project format is changed.
