# Belt: agent notes

Conventions live in the "FIXED CONTEXT" prompt and in LOGBOOK.md. Short version:

- pnpm workspaces, TypeScript strict, Vite, Vitest, Playwright. No framework in `apps/demo`.
- `packages/engine` has zero runtime dependencies. Public API only through `packages/engine/src/index.ts`.
- No WebGL/WebGPU/3D libs. The ribbon is an SVG `<path>`; panels use computed `matrix3d`.
- Animate only `transform` and `opacity`. One shared rAF loop. Native scroll only.
- Feature-detect, never user-agent sniff. Placeholder copy and art only.
- File names kebab-case, functions camelCase, types PascalCase.
- New feature or bug: GitHub issue first (branch `issue-<n>-<slug>`, commit `Closes #<n>`).
- Run checks once at the end of a phase, right before pushing.
