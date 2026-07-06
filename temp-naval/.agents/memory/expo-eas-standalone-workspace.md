---
name: Expo EAS build in a pnpm monorepo
description: Why an Expo artifact needs its own isolated package manager config to build via EAS
---

An Expo/React Native artifact living inside the pnpm monorepo (e.g. `artifacts/<name>/`) needs to be buildable standalone by EAS's cloud build, which does not know about the root workspace.

Required inside the artifact directory itself:
- A local `pnpm-workspace.yaml` with `packages: ["."]` so pnpm treats the artifact as its own workspace root.
- A local `.npmrc` with `registry=https://registry.npmjs.org` and `ignore-workspace-root-check=true`.
- A clean, artifact-local `pnpm-lock.yaml` (regenerate if the existing lockfile references any internal/private registry URLs — that indicates contamination from the root workspace's registry config and will break EAS builds).

**Why:** EAS build failed previously because a `package-lock.json` contained URLs pointing at a Replit-internal package firewall host, which is unreachable from EAS's build environment.
**How to apply:** If an Expo artifact's EAS build fails with registry/network errors, check for stray root-workspace-derived lockfiles or missing local pnpm-workspace.yaml/.npmrc, not just dependency issues.
