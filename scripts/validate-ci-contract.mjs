#!/usr/bin/env node

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const scriptPath = fileURLToPath(import.meta.url);
const defaultRepositoryRoot = path.resolve(path.dirname(scriptPath), "..");

export const CI_CONTRACT_FILES = Object.freeze([
  ".github/workflows/ci.yml",
  ".github/workflows/docs-pages.yml",
  ".github/workflows/srn-mcp.yml",
  "app/.nvmrc",
  "app/package.json",
  "package.json",
  "server/.nvmrc",
  "server/Dockerfile",
  "server/package.json",
  "server/packages/websocket-gateway/package.json",
  "scripts/setup.ps1",
  "scripts/setup.sh",
  "docs/ci-production-gates.md",
  "docs/_data/navigation.yml",
  // The one line that lets the socket SYNC_ITEMS lane exist on the container
  // topologies at all. Without it the api-gateway signs durable commands with an
  // unconfigured secret, the lane is never advertised, and every step below that
  // claims to exercise it silently tests HTTP instead.
  "server/docker/docker-entrypoint.sh",
  // The socket-sync-lane sign-in and the session-type confirmation that gives it
  // its meaning. A step that runs a spec which no longer checks what it claims is
  // the exact failure mode this validator exists to prevent, so the substance is
  // pinned here alongside the step.
  "e2e/tests/grpc-auth-session.spec.ts",
  "e2e/helpers/session.ts",
  // The Firefox checks, for the same reason: a step that still runs a spec which
  // has stopped asking the question is green and worthless. What each spec must
  // keep asking is pinned beside the step that runs it.
  "e2e/playwright.config.ts",
  "e2e/tests/reduced-motion-mermaid-layout.spec.ts",
  "e2e/tests/socket-lane-file-download.spec.ts",
]);

// Both aggregates are `yarn workspaces foreach ... run lint`, which SKIPS a
// workspace that defines no `lint` script instead of failing on it. That is
// how `@standard-red-notes/websocket-gateway` — every realtime source file in
// it — sat entirely outside eslint while the gate read green for a whole
// review cycle. Pinning one package's script fixed that package; this rule
// closes the shape, so the next workspace cannot repeat it.
//
// A workspace either defines `lint`, or it is listed here with the reason it
// does not. A workspace that exists on disk and is in neither set is an error,
// and so is a stale exemption (removed workspace, or one that has since gained
// a `lint` script) — an exemption list nobody prunes becomes a second hiding
// place.
export const WORKSPACE_LINT_EXEMPTIONS = Object.freeze({
  "app/packages/icons":
    "Generated SVG-to-React output plus a webpack/svgo config; `build` runs tsc over it.",
  "app/packages/releases":
    "Three build scripts that emit release JSON; `build` runs tsc over them.",
  "server/packages/grpc":
    "Generated protobuf stubs under lib/ plus .proto sources; `build` runs tsc over them.",
  mcp: "Root `lint:mcp` runs this workspace's `typecheck` instead of eslint.",
  openclaw:
    "Root `lint:openclaw` runs this workspace's `typecheck` instead of eslint.",
});

const WORKSPACE_MANIFEST_PATTERN =
  /^(?:(?:app|server)\/packages\/[^/]+|mcp|openclaw)\/package\.json$/;

/**
 * Every workspace manifest on disk, so the lint rule below reconciles against
 * what the repository actually contains rather than a list that has to be
 * remembered. Reading happens here; `validateCiContract` stays a pure function
 * of the file map, which is what the test harness mutates.
 */
export function discoverWorkspaceManifests(
  repositoryRoot = defaultRepositoryRoot,
) {
  const manifests = [];
  for (const workspaceRoot of ["app", "server"]) {
    const packagesDirectory = path.join(
      repositoryRoot,
      workspaceRoot,
      "packages",
    );
    if (!existsSync(packagesDirectory)) {
      continue;
    }
    for (const entry of readdirSync(packagesDirectory, {
      withFileTypes: true,
    })) {
      if (!entry.isDirectory()) {
        continue;
      }
      const manifest = `${workspaceRoot}/packages/${entry.name}/package.json`;
      if (existsSync(path.join(repositoryRoot, manifest))) {
        manifests.push(manifest);
      }
    }
  }

  const rootManifest = JSON.parse(
    readFileSync(path.join(repositoryRoot, "package.json"), "utf8"),
  );
  for (const pattern of rootManifest.workspaces ?? []) {
    if (typeof pattern !== "string" || pattern.includes("*")) {
      continue;
    }
    const manifest = `${pattern}/package.json`;
    if (existsSync(path.join(repositoryRoot, manifest))) {
      manifests.push(manifest);
    }
  }

  return manifests.sort();
}

export const CI_PAGES_ACTIONS = Object.freeze({
  attestBuildProvenance: Object.freeze({
    action: "actions/attest-build-provenance",
    sha: "4d101475d8b20a2381f78447822ac1eab6504dd8",
    version: "v4.2.2",
  }),
  cache: Object.freeze({
    action: "actions/cache",
    sha: "55cc8345863c7cc4c66a329aec7e433d2d1c52a9",
    version: "v6.1.0",
  }),
  checkout: Object.freeze({
    action: "actions/checkout",
    sha: "3d3c42e5aac5ba805825da76410c181273ba90b1",
    version: "v7.0.1",
  }),
  configurePages: Object.freeze({
    action: "actions/configure-pages",
    sha: "45bfe0192ca1faeb007ade9deae92b16b8254a0d",
    version: "v6.0.0",
  }),
  deployPages: Object.freeze({
    action: "actions/deploy-pages",
    sha: "368f82528645a54fb793d4d04e342629a3f51346",
    version: "v5.0.1",
  }),
  downloadArtifact: Object.freeze({
    action: "actions/download-artifact",
    sha: "9000827ccba6bdab643e8b6fd33ac0654aef8333",
    version: "v8.0.2",
  }),
  jekyllBuildPages: Object.freeze({
    action: "actions/jekyll-build-pages",
    sha: "44a6e6beabd48582f863aeeb6cb2151cc1716697",
    version: "v1.0.13",
  }),
  loginRegistry: Object.freeze({
    action: "docker/login-action",
    sha: "8aa5831fb8d48d8f76594c7ddde61ae58019f550",
    version: "v4.8.0",
  }),
  setupBuildx: Object.freeze({
    action: "docker/setup-buildx-action",
    sha: "f87e5991a6d7451dcb8d9637bfbc97413f497069",
    version: "v4.4.1",
  }),
  setupNode: Object.freeze({
    action: "actions/setup-node",
    sha: "949feb2413d6458794dcd2491c4babbbce0c15c1",
    version: "v7.1.0",
  }),
  uploadArtifact: Object.freeze({
    action: "actions/upload-artifact",
    sha: "cf430e030ddbb5b0abf93d22962f4752f3646cd9",
    version: "v7.0.2",
  }),
  uploadPagesArtifact: Object.freeze({
    action: "actions/upload-pages-artifact",
    sha: "fc324d3547104276b827a68afc52ff2a11cc49c9",
    version: "v5.0.0",
  }),
  buildPush: Object.freeze({
    action: "docker/build-push-action",
    sha: "c3c9e263c25d99ce0380d002d59b67737d91b0dc",
    version: "v7.4.0",
  }),
});

const approvedActionsByReference = new Map(
  Object.values(CI_PAGES_ACTIONS).map((entry) => [
    `${entry.action}@${entry.sha}`,
    entry.version,
  ]),
);

export function approvedWorkflowAction(name) {
  const entry = CI_PAGES_ACTIONS[name];
  if (!entry) {
    throw new Error(`Unknown CI/Pages action policy key: ${name}`);
  }
  return `${entry.action}@${entry.sha} # ${entry.version}`;
}

export function validateImmutableWorkflowActions(file, workflow) {
  const errors = [];
  for (const [index, line] of workflow.split(/\r?\n/).entries()) {
    if (line.trimStart().startsWith("#")) {
      continue;
    }
    const uses = /^\s*(?:-\s*)?uses:\s+(\S+)/.exec(line)?.[1];
    if (!uses || uses.startsWith("./")) {
      continue;
    }

    const lineNumber = index + 1;
    const external = /^([^\s@]+)@([^\s@]+)$/.exec(uses);
    if (!external) {
      errors.push(
        `${file}:${lineNumber}: unsupported action reference ${uses}`,
      );
      continue;
    }

    const [, , reference] = external;
    if (!/^[0-9a-f]{40}$/.test(reference)) {
      errors.push(
        `${file}:${lineNumber}: mutable external action reference ${uses}`,
      );
      continue;
    }

    const approvedVersion = approvedActionsByReference.get(uses);
    if (!approvedVersion) {
      errors.push(
        `${file}:${lineNumber}: unapproved external action reference ${uses}`,
      );
      continue;
    }

    const versionLabel = /\s+#\s*(\S+)\s*$/.exec(line)?.[1];
    if (versionLabel !== approvedVersion) {
      errors.push(
        `${file}:${lineNumber}: incorrect human version label for ${uses}; expected ${approvedVersion}`,
      );
    }
  }
  return errors;
}

export function loadCiContractFiles(repositoryRoot = defaultRepositoryRoot) {
  const files = new Set([
    ...CI_CONTRACT_FILES,
    ...discoverWorkspaceManifests(repositoryRoot),
  ]);
  return new Map(
    [...files].map((file) => [
      file,
      readFileSync(path.join(repositoryRoot, file), "utf8"),
    ]),
  );
}

// The gates `yarn ci:contracts` is responsible for, in order. They stay
// spelled out in package.json so the script reads as what it runs and the
// release contract can still find its own legs in it.
//
// The safe-logging gate was documented as the check to run before merging a
// change to any logging surface and was run by no CI job, so the first sweep
// after its extractor learnt `logger?.` found seventeen raw error logs that
// had been merged under green pipelines. It is a leg here rather than a step
// of its own so that a red in an earlier leg cannot hide its verdict.
export const CONTRACT_GATE_LEGS = Object.freeze([
  "yarn test:ci-tools",
  "node scripts/validate-ci-contract.mjs",
  "yarn test:release-impact:run",
  "yarn test:release-contract:run",
  "yarn release:contract:run",
  "yarn docs:check",
  "yarn ci:safe-logging",
]);

/**
 * `ci:contracts` must run EVERY gate and report every verdict.
 *
 * It used to be one long `&&` chain, which stops at the first failure. An
 * environmental failure in the first leg therefore left the five release and
 * docs gates unverified while the run showed a single red — a verifier had to
 * execute all six by hand to discover the other five were green. A gate that
 * never ran is not a gate that passed. The only `&&` allowed is the one before
 * the runner: the release-policy install is a genuine prerequisite.
 */
export function validateContractGateAggregate(rootPackage) {
  const errors = [];
  const script = rootPackage.scripts?.["ci:contracts"];
  if (typeof script !== "string") {
    return ["package.json: ci:contracts script is missing"];
  }
  const prefix =
    "yarn release:policy:install && node scripts/run-contract-gates.mjs";
  if (!script.startsWith(prefix)) {
    errors.push(
      `package.json: ci:contracts must start with "${prefix}" so every gate runs and reports, instead of stopping at the first failure`,
    );
  }
  const chained = script.split("&&").length - 1;
  if (chained > 1) {
    errors.push(
      "package.json: ci:contracts chains gates with && again; a chain hides every gate after the first failure",
    );
  }
  for (const leg of CONTRACT_GATE_LEGS) {
    if (!script.includes(`--leg '${leg}'`)) {
      errors.push(`package.json: ci:contracts must run the ${leg} gate`);
    }
  }
  return errors;
}

/**
 * Every workspace is either inside the eslint aggregate or listed as exempt
 * with its reason. `yarn workspaces foreach run lint` skips silently, so a
 * missing script is invisible at the aggregate level — this is where it stops.
 */
export function validateWorkspaceLintCoverage(files) {
  const errors = [];
  const aggregates = [
    [
      "package.json",
      "lint",
      "yarn lint:mcp && yarn lint:openclaw && yarn lint:app && yarn lint:server",
    ],
    [
      "app/package.json",
      "lint",
      "yarn workspaces foreach -A -t --verbose run lint",
    ],
    ["server/package.json", "lint", "yarn workspaces foreach -ptA run lint"],
  ];
  for (const [file, script, expected] of aggregates) {
    let manifest;
    try {
      manifest = JSON.parse(files.get(file) ?? "{}");
    } catch {
      errors.push(`${file}: is not valid JSON`);
      continue;
    }
    if (manifest.scripts?.[script] !== expected) {
      errors.push(
        `${file}: ${script} script must be "${expected}" so no workspace can drop out of the eslint gate`,
      );
    }
  }

  const seen = new Set();
  for (const file of [...files.keys()].sort()) {
    if (!WORKSPACE_MANIFEST_PATTERN.test(file)) {
      continue;
    }
    const workspace = file.slice(0, -"/package.json".length);
    seen.add(workspace);
    let manifest;
    try {
      manifest = JSON.parse(files.get(file) ?? "{}");
    } catch {
      errors.push(`${file}: is not valid JSON`);
      continue;
    }
    const hasLint = typeof manifest.scripts?.lint === "string";
    const exemption = Object.hasOwn(WORKSPACE_LINT_EXEMPTIONS, workspace);
    if (!hasLint && !exemption) {
      errors.push(
        `${file}: no lint script and no WORKSPACE_LINT_EXEMPTIONS entry; "yarn workspaces foreach run lint" would skip this workspace silently`,
      );
    }
    if (hasLint && exemption) {
      errors.push(
        `${file}: defines a lint script, so its WORKSPACE_LINT_EXEMPTIONS entry is stale and must be removed`,
      );
    }
  }

  for (const workspace of Object.keys(WORKSPACE_LINT_EXEMPTIONS)) {
    if (!seen.has(workspace)) {
      errors.push(
        `scripts/validate-ci-contract.mjs: WORKSPACE_LINT_EXEMPTIONS lists ${workspace}, which is not a workspace in this repository`,
      );
    }
    if (!WORKSPACE_LINT_EXEMPTIONS[workspace]) {
      errors.push(
        `scripts/validate-ci-contract.mjs: WORKSPACE_LINT_EXEMPTIONS[${workspace}] must state why the workspace is outside eslint`,
      );
    }
  }

  return errors;
}

function requireFragment(errors, file, text, fragment, description) {
  if (!text.includes(fragment)) {
    errors.push(`${file}: missing ${description}`);
  }
}

export function validateSetupOverwriteContract(shellSetup, powershellSetup) {
  const errors = [];
  for (const [file, source, fragments] of [
    [
      "scripts/setup.sh",
      shellSetup,
      [
        [
          "--force-overwrite) FORCE_OVERWRITE=1",
          "explicit force-overwrite flag",
        ],
        [
          'if [ "$FORCE_OVERWRITE" -ne 1 ]; then',
          "normal-rerun existing-config guard",
        ],
        [
          "normal setup reruns never rotate existing secrets",
          "existing-config reuse diagnostic",
        ],
        [
          "npm run recover:database",
          "one-command accidental-overwrite recovery",
        ],
        [
          "--generate-assistant-subscription-key) GENERATE_ASSISTANT_SUBSCRIPTION_KEY=1",
          "explicit assistant pairing key migration flag",
        ],
        [
          "ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY=${ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY}",
          "fresh-install assistant pairing key persistence",
        ],
        [
          "SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET=${SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET}",
          "fresh-install dedicated durable gRPC HMAC key",
        ],
        [
          "read_syncing_server_internal_grpc_auth_secret",
          "existing-install durable gRPC key validation",
        ],
        [
          "persist_missing_environment_secrets",
          "atomic existing-install secret migration",
        ],
        [
          "ENFORCE_HTTPS_FROM_PROXY=${USE_HTTPS}",
          "fresh-install trusted proxy transport selection",
        ],
        [
          "APP_BIND_ADDRESS=${APP_BIND_ADDRESS}",
          "fresh-install proxy-safe app bind selection",
        ],
        [
          "git -C \"$REPO_ROOT\" rev-parse --verify 'HEAD^{commit}'",
          "exact deployment commit resolution",
        ],
        [
          "status --porcelain=v1 --untracked-files=all",
          "dirty checkout rejection",
        ],
        [
          'export SRN_DEPLOY_REVISION="$revision"',
          "ephemeral deployment revision export",
        ],
        [
          'export SRN_DEPLOY_VERSION="setup-${revision:0:12}"',
          "ephemeral deployment version export",
        ],
        [
          "verify_started_deployment_identity",
          "live app/server identity acceptance",
        ],
        ["./scripts/setup.sh --up", "identity-safe setup rerun instruction"],
      ],
    ],
    [
      "scripts/setup.ps1",
      powershellSetup,
      [
        ["[switch]$ForceOverwrite", "explicit ForceOverwrite switch"],
        ["if (-not $ForceOverwrite)", "normal-rerun existing-config guard"],
        [
          "normal setup reruns never rotate existing secrets",
          "existing-config reuse diagnostic",
        ],
        [
          "npm run recover:database",
          "one-command accidental-overwrite recovery",
        ],
        [
          "[switch]$GenerateAssistantSubscriptionKey",
          "explicit assistant pairing key migration switch",
        ],
        [
          "ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY=$AssistantSubscriptionEncryptionKey",
          "fresh-install assistant pairing key persistence",
        ],
        [
          "SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET=$SyncingServerInternalGrpcAuthSecret",
          "fresh-install dedicated durable gRPC HMAC key",
        ],
        [
          "Get-SyncingServerInternalGrpcAuthSecretState",
          "existing-install durable gRPC key validation",
        ],
        [
          "Add-MissingEnvironmentSecrets",
          "atomic existing-install secret migration",
        ],
        ["[System.IO.File]::Replace", "atomic Windows environment replacement"],
        [
          "ENFORCE_HTTPS_FROM_PROXY=$UseHttps",
          "fresh-install trusted proxy transport selection",
        ],
        [
          "APP_BIND_ADDRESS=$AppBindAddress",
          "fresh-install proxy-safe app bind selection",
        ],
        [
          "rev-parse --verify 'HEAD^{commit}'",
          "exact deployment commit resolution",
        ],
        [
          "status --porcelain=v1 --untracked-files=all",
          "dirty checkout rejection",
        ],
        [
          "$env:SRN_DEPLOY_REVISION = $revision",
          "ephemeral deployment revision export",
        ],
        [
          '$env:SRN_DEPLOY_VERSION = "setup-$($revision.Substring(0, 12))"',
          "ephemeral deployment version export",
        ],
        [
          "Assert-StartedDeploymentIdentity",
          "live app/server identity acceptance",
        ],
        [".\\scripts\\setup.ps1 -Up", "identity-safe setup rerun instruction"],
      ],
    ],
  ]) {
    for (const [fragment, description] of fragments) {
      requireFragment(errors, file, source, fragment, description);
    }
  }

  for (const [file, source, resolvePattern, buildPattern, verifyPattern] of [
    [
      "scripts/setup.sh",
      shellSetup,
      /^\s+resolve_clean_deployment_revision\s*$/gm,
      /\(\s*cd "\$REPO_ROOT" && \$COMPOSE up -d --build\s*\)/g,
      /^\s+verify_started_deployment_identity\s*$/gm,
    ],
    [
      "scripts/setup.ps1",
      powershellSetup,
      /^\s*try \{ \$deploymentRevision = Set-CleanDeploymentRevision \} catch/gm,
      /^\s*(?:Invoke-ComposeCommand -Arguments @\('up', '-d', '--build'\)|if \(\$Compose -eq 'docker compose'\) \{ docker compose up -d --build \})/gm,
      /^\s*try \{ Assert-StartedDeploymentIdentity -Revision \$deploymentRevision \} catch/gm,
    ],
  ]) {
    const positions = (pattern) =>
      [...source.matchAll(pattern)].map((match) => match.index);
    const resolves = positions(resolvePattern);
    const builds = positions(buildPattern);
    const verifies = positions(verifyPattern);
    if (resolves.length !== 3 || builds.length !== 3 || verifies.length !== 3) {
      errors.push(
        `${file}: every one of the three build/start paths must resolve and verify deployment identity`,
      );
      continue;
    }
    for (let index = 0; index < 3; index += 1) {
      if (!(
        resolves[index] < builds[index] && builds[index] < verifies[index]
      )) {
        errors.push(
          `${file}: deployment identity must resolve before build and verify after start`,
        );
        break;
      }
    }
  }
  return errors;
}

function exactNodeVersion(value) {
  const raw = String(value ?? "").trim();
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(raw);
  return match
    ? {
        raw,
        major: Number(match[1]),
        minor: Number(match[2]),
        patch: Number(match[3]),
      }
    : null;
}

function minimumNodeEngine(value) {
  const match = /^>=(\d+)\.(\d+)\.(\d+)$/.exec(String(value ?? "").trim());
  return match
    ? {
        major: Number(match[1]),
        minor: Number(match[2]),
        patch: Number(match[3]),
      }
    : null;
}

function versionAtLeast(version, minimum) {
  return (
    ["major", "minor", "patch"].reduce((result, field) => {
      if (result !== 0) {
        return result;
      }
      return Math.sign(version[field] - minimum[field]);
    }, 0) >= 0
  );
}

function jobBlock(workflow, jobName) {
  const marker = `\n  ${jobName}:`;
  const start = workflow.indexOf(marker);
  if (start < 0) {
    return "";
  }

  const contentStart = start + marker.length;
  const remainder = workflow.slice(contentStart);
  const nextJob = remainder.search(/\r?\n  [A-Za-z0-9_-]+:\r?\n/);
  return nextJob < 0 ? remainder : remainder.slice(0, nextJob);
}

function workflowWithoutJob(workflow, jobName) {
  const marker = `\n  ${jobName}:`;
  const start = workflow.indexOf(marker);
  if (start < 0) {
    return workflow;
  }

  const remainder = workflow.slice(start + marker.length);
  const nextJob = remainder.search(/\r?\n  [A-Za-z0-9_-]+:\r?\n/);
  const end = nextJob < 0 ? workflow.length : start + marker.length + nextJob;
  return `${workflow.slice(0, start)}${workflow.slice(end)}`;
}

function namedStepBlock(job, stepName) {
  const marker = `\n      - name: ${stepName}`;
  const start = job.indexOf(marker);
  if (start < 0) {
    return "";
  }

  const remainder = job.slice(start + marker.length);
  const nextStep = remainder.search(/\r?\n      - (?:name|uses|run):/);
  return nextStep < 0 ? remainder : remainder.slice(0, nextStep);
}

function requireJob(errors, workflow, jobName, fragments) {
  const file = ".github/workflows/ci.yml";
  const block = jobBlock(workflow, jobName);
  if (!block) {
    errors.push(`${file}: missing ${jobName} job`);
    return;
  }

  requireFragment(
    errors,
    file,
    block,
    "timeout-minutes:",
    `${jobName} timeout`,
  );
  for (const [fragment, description] of fragments) {
    requireFragment(errors, file, block, fragment, `${jobName} ${description}`);
  }
}

export function validateMcpReleaseDependencyContract(workflow) {
  const errors = [];
  const file = ".github/workflows/srn-mcp.yml";

  for (const [fragment, description] of [
    ['COREPACK_VERSION: "0.36.0"', "pinned Corepack version"],
    ['YARN_VERSION: "4.19.0"', "root Yarn version"],
  ]) {
    requireFragment(errors, file, workflow, fragment, description);
  }

  const nonPublishingWorkflow = workflowWithoutJob(
    workflow,
    "publish-containers",
  );
  for (const [pattern, description] of [
    [/\bnpm\s+install\b[^\r\n]*--no-package-lock\b/, "unlocked npm install"],
    [/\byarn\s+install\b(?!\s+--immutable\b)/, "non-immutable Yarn install"],
  ]) {
    if (pattern.test(nonPublishingWorkflow)) {
      errors.push(
        `${file}: forbidden ${description} outside publish-containers`,
      );
    }
  }
  for (const line of workflow.split(/\r?\n/)) {
    if (
      /\bnpm\s+(?:install|i)\b/.test(line) &&
      !line.includes('npm install --global "corepack@${COREPACK_VERSION}"')
    ) {
      errors.push(`${file}: forbidden non-Corepack npm install`);
      break;
    }
  }

  const audit = jobBlock(workflow, "audit");
  for (const [fragment, description] of [
    ["needs: impact", "release-impact dependency"],
    [
      "audited_sha: ${{ steps.source.outputs.audited_sha }}",
      "audited SHA output",
    ],
    [
      "lock_sha256: ${{ steps.source.outputs.lock_sha256 }}",
      "audited lock digest output",
    ],
    [
      'npm install --global "corepack@${COREPACK_VERSION}"',
      "pinned Corepack install",
    ],
    [
      'test "$(yarn --version)" = "$YARN_VERSION"',
      "exact Yarn version assertion",
    ],
    ["yarn install --immutable", "immutable root install"],
    [
      'test "$(git rev-parse HEAD)" = "$GITHUB_SHA"',
      "exact audit SHA assertion",
    ],
    ["sha256sum yarn.lock", "audited lock digest"],
    ["yarn deps:security:production", "production dependency audit"],
  ]) {
    requireFragment(errors, file, audit, fragment, `audit ${description}`);
  }

  const dependencyJobs = new Map([
    ["lint", "yarn workspace @standard-red-notes/mcp typecheck"],
    ["format", "yarn workspace @standard-red-notes/mcp format:check"],
    ["test", "yarn workspace @standard-red-notes/mcp build"],
    ["build", "yarn workspace @standard-red-notes/mcp build"],
  ]);
  for (const [jobName, workspaceCommand] of dependencyJobs) {
    const block = jobBlock(workflow, jobName);
    for (const [fragment, description] of [
      ["audit", "audit dependency"],
      [
        'npm install --global "corepack@${COREPACK_VERSION}"',
        "pinned Corepack install",
      ],
      [
        'test "$(yarn --version)" = "$YARN_VERSION"',
        "exact Yarn version assertion",
      ],
      [
        "AUDITED_SHA: ${{ needs.audit.outputs.audited_sha }}",
        "audited SHA input",
      ],
      [
        "AUDITED_LOCK_SHA256: ${{ needs.audit.outputs.lock_sha256 }}",
        "audited lock digest input",
      ],
      ["yarn install --immutable", "immutable root install"],
      [workspaceCommand, "workspace-scoped command"],
    ]) {
      requireFragment(
        errors,
        file,
        block,
        fragment,
        `${jobName} ${description}`,
      );
    }
    const installs = block.split("yarn install --immutable").length - 1;
    if (block && installs !== 1) {
      errors.push(
        `${file}: ${jobName} must perform exactly one immutable root install, found ${installs}`,
      );
    }
  }

  const build = jobBlock(workflow, "build");
  for (const [fragment, description] of [
    [
      "needs: [impact, audit, lint, test, format]",
      "audit-bearing check fan-in",
    ],
    ["--root ..", "repository-root fingerprint boundary"],
    ["--path mcp/dist/index.cjs", "MCP bundle fingerprint input"],
    ["--path yarn.lock", "root lock fingerprint input"],
  ]) {
    requireFragment(errors, file, build, fragment, `build ${description}`);
  }

  const packageJob = jobBlock(workflow, "package");
  for (const [fragment, description] of [
    [
      "needs: [audit, build, decide, identity]",
      "direct audited package fan-in",
    ],
    [
      "AUDITED_SHA: ${{ needs.audit.outputs.audited_sha }}",
      "audited SHA input",
    ],
    [
      "AUDITED_LOCK_SHA256: ${{ needs.audit.outputs.lock_sha256 }}",
      "audited lock digest input",
    ],
    [
      'test "$AUDITED_SHA" = "$GITHUB_SHA"',
      "exact audited package SHA assertion",
    ],
    ["sha256sum yarn.lock", "audited package lock assertion"],
  ]) {
    requireFragment(
      errors,
      file,
      packageJob,
      fragment,
      `package ${description}`,
    );
  }

  const release = jobBlock(workflow, "release");
  for (const [fragment, description] of [
    [
      "needs: [impact, audit, build, decide, identity, package, smoke]",
      "direct audited publication fan-in",
    ],
    ["needs.audit.result == 'success'", "successful audit publication gate"],
    [
      "AUDITED_SHA: ${{ needs.audit.outputs.audited_sha }}",
      "audited SHA input",
    ],
    [
      "AUDITED_LOCK_SHA256: ${{ needs.audit.outputs.lock_sha256 }}",
      "audited lock digest input",
    ],
    [
      'test "$AUDITED_SHA" = "$GITHUB_SHA"',
      "exact audited publication SHA assertion",
    ],
    ["sha256sum yarn.lock", "audited publication lock assertion"],
  ]) {
    requireFragment(errors, file, release, fragment, `release ${description}`);
  }

  const immutableInstalls =
    workflow.split("yarn install --immutable").length - 1;
  if (immutableInstalls !== dependencyJobs.size + 1) {
    errors.push(
      `${file}: audit and dependency jobs must perform exactly ${dependencyJobs.size + 1} immutable root installs, found ${immutableInstalls}`,
    );
  }
  if (
    (workflow.match(/\byarn deps:security:production\b/g) ?? []).length !== 1
  ) {
    errors.push(`${file}: production dependency audit must run exactly once`);
  }
  const corepackInstalls =
    workflow.split('npm install --global "corepack@${COREPACK_VERSION}"')
      .length - 1;
  if (corepackInstalls !== dependencyJobs.size + 1) {
    errors.push(
      `${file}: audit and dependency jobs must perform exactly ${dependencyJobs.size + 1} pinned Corepack installs, found ${corepackInstalls}`,
    );
  }

  return errors;
}

export function validateCiContract(files) {
  const errors = [];
  const file = ".github/workflows/ci.yml";
  const workflow = files.get(file) ?? "";

  for (const actionWorkflow of [
    file,
    ".github/workflows/docs-pages.yml",
    ".github/workflows/srn-mcp.yml",
  ]) {
    errors.push(
      ...validateImmutableWorkflowActions(
        actionWorkflow,
        files.get(actionWorkflow) ?? "",
      ),
    );
  }

  errors.push(
    ...validateMcpReleaseDependencyContract(
      files.get(".github/workflows/srn-mcp.yml") ?? "",
    ),
    ...validateSetupOverwriteContract(
      files.get("scripts/setup.sh") ?? "",
      files.get("scripts/setup.ps1") ?? "",
    ),
  );

  for (const [fragment, description] of [
    ["name: CI", "stable workflow name"],
    ["\n  push:\n    branches: [main]", "push trigger"],
    ["\n  pull_request:\n    branches: [main]", "pull-request trigger"],
    ["schedule:", "scheduled trigger"],
    ["workflow_dispatch:", "manual trigger"],
    ["profile:", "manual validation profile"],
    ["\npermissions:\n  contents: read", "read-only contents permission"],
    [
      "group: ci-${{ github.event_name }}-${{ (github.event_name == 'push' && github.ref == 'refs/heads/main' && github.repository == 'supermarsx/standard-red-notes') && github.run_id || github.event.pull_request.number || github.ref }}",
      "run-isolated protected-main workflow concurrency",
    ],
    [
      "cancel-in-progress: ${{ github.event_name != 'push' || github.ref != 'refs/heads/main' || github.repository != 'supermarsx/standard-red-notes' }}",
      "non-cancelling protected-main publication",
    ],
  ]) {
    requireFragment(errors, file, workflow, fragment, description);
  }

  for (const [pattern, description] of [
    [/continue-on-error\s*:/, "continue-on-error"],
    [/\|\|\s*true/, "silent shell success fallback"],
    // An inline version pin is how CI silently ended up testing
    // @playwright/test@1.61.1 while the manifest said ^1.64.0 and the committed
    // e2e lockfile resolved 1.64.0: three versions of the truth that nothing
    // related to one another. The lockfile is the single source of truth, so a
    // hand-written version here is forbidden outright -- that leaves one
    // number instead of two that have to be kept equal.
    [
      /@playwright\/test@\d/,
      "inline Playwright version pin (install from the committed e2e lockfile instead)",
    ],
    [
      /\bnpm\s+(?:--prefix\s+e2e\s+)?install\b[^\r\n]*\be2e\b|\bnpm\s+--prefix\s+e2e\s+install\b/,
      "mutating npm install for e2e (use npm --prefix e2e ci)",
    ],
  ]) {
    if (pattern.test(workflow)) {
      errors.push(`${file}: forbidden ${description}`);
    }
  }

  // Every e2e dependency install must come from the committed lockfile, in
  // every job that has one, so a future job cannot reintroduce the drift.
  const e2eInstallSteps = (
    workflow.match(/^[^\r\n]*\bnpm\s+--prefix\s+e2e\s+\S+[^\r\n]*$/gmu) ?? []
  ).filter((line) => !line.includes("npm --prefix e2e exec"));
  if (e2eInstallSteps.length === 0) {
    errors.push(`${file}: missing an e2e dependency install step`);
  }
  for (const step of e2eInstallSteps) {
    if (
      !step.includes(
        "npm --prefix e2e ci --no-audit --no-fund --ignore-scripts",
      )
    ) {
      errors.push(
        `${file}: e2e dependencies must be installed with "npm --prefix e2e ci --no-audit --no-fund --ignore-scripts", found: ${step.trim()}`,
      );
    }
  }

  const workflowWithoutContainerPublisher = workflowWithoutJob(
    workflow,
    "publish-containers",
  );
  for (const [pattern, description] of [
    [/contents:\s*write/, "contents write permission"],
    [/packages:\s*write/, "packages write permission"],
    [/id-token:\s*write/, "id-token write permission"],
    [/\b(?:npm|pnpm)\s+publish\b/, "package publishing command"],
    [/\byarn\s+npm\s+publish\b/, "Yarn publishing command"],
    [/\bgh\s+release\s+create\b/, "GitHub release command"],
    [/\bdocker\s+push\b/, "Docker push command"],
    [/push:\s*true/, "image push setting"],
  ]) {
    if (pattern.test(workflowWithoutContainerPublisher)) {
      errors.push(
        `${file}: forbidden ${description} outside publish-containers`,
      );
    }
  }

  requireJob(errors, workflow, "contracts", [
    ["yarn install --immutable", "immutable root install"],
    ["yarn deps:security:production", "production dependency audit"],
    ["yarn ci:contracts", "CI contract command"],
    ["rhysd/actionlint@sha256:", "pinned actionlint image"],
  ]);

  for (const [job, command] of [
    ["check", "yarn check"],
    ["build", "yarn build"],
  ]) {
    const requirements = [
      ["run: yarn install --immutable", "immutable root install"],
      ["working-directory: app", "app workspace install"],
      ["working-directory: server", "server workspace install"],
      [approvedWorkflowAction("cache"), "dependency cache"],
      [command, `${command} command`],
    ];
    if (job === "check") {
      requirements.push(["fetch-depth: 0", "full history checkout"]);
    }
    requireJob(errors, workflow, job, requirements);
    const block = jobBlock(workflow, job);
    const immutableInstalls =
      block.split("run: yarn install --immutable").length - 1;
    if (block && immutableInstalls !== 3) {
      errors.push(
        `${file}: ${job} must perform exactly three immutable workspace installs, found ${immutableInstalls}`,
      );
    }
  }

  // The collaboration tombstone's other guard asserts Lua SOURCE TEXT, so it
  // passes against a rewrite that re-arms the 24 h tombstone by a different
  // shape. Only the real-Redis suite pins the observable PTTL, and it is
  // `describe.skipIf` behind SRN_COLLAB_REDIS_HOST — unset, it reports as a
  // skip and the job still goes green. Exact counts, not presence: a second
  // step carrying the same fragment must not be able to satisfy this.
  const activeCheckBlock = jobBlock(workflow, "check").replace(
    /^\s*#.*$/gm,
    "",
  );
  for (const [fragment, description] of [
    [
      "test/collaborationTombstone.redis.test.ts",
      "real-Redis collaboration tombstone suite",
    ],
    [
      "SRN_COLLAB_REDIS_HOST: 127.0.0.1",
      "opt-in host that un-skips the tombstone suite",
    ],
    ['SRN_COLLAB_REDIS_PORT: "6396"', "throwaway Redis port for that suite"],
  ]) {
    const count = activeCheckBlock.split(fragment).length - 1;
    if (count !== 1) {
      errors.push(
        `${file}: check must contain exactly 1 active ${description}, found ${count}`,
      );
    }
  }

  // `yarn check` typechecks api-gateway and home-server against the
  // websocket-gateway's EMITTED declarations (`dist/gateway.d.ts`), which are
  // gitignored. If the workspace build stops running first, or stops running
  // before the checks, those packages typecheck against whatever declarations
  // happen to be on disk — stale ones locally, none at all on a clean runner —
  // and `tsc` still exits 0. Pin the order so a green check means the
  // declarations it checked against were built from this commit.
  const checkBlock = jobBlock(workflow, "check");
  const appBuildIndex = checkBlock.indexOf("run: yarn build:all");
  const serverBuildIndex = checkBlock.indexOf("Build server workspaces");
  const coordinatedChecksIndex = checkBlock.indexOf("run: yarn check");
  if (
    appBuildIndex < 0 ||
    serverBuildIndex < 0 ||
    coordinatedChecksIndex < 0 ||
    serverBuildIndex > coordinatedChecksIndex ||
    appBuildIndex > coordinatedChecksIndex
  ) {
    errors.push(
      `${file}: check must build the app and server workspaces before running coordinated checks, so dependent packages never typecheck against stale or missing emitted declarations`,
    );
  }

  requireJob(errors, workflow, "desktop-electron", [
    [approvedWorkflowAction("cache"), "dependency cache"],
    ["sudo apt-get install --yes xvfb", "Xvfb installation"],
    ["libsecret-1-0", "native keychain runtime"],
    ["working-directory: app", "app workspace"],
    ["run: yarn install --immutable", "immutable app install"],
    ["require.resolve('electron/package.json')", "Electron package resolution"],
    [
      'electron_dir="$(dirname "$electron_package")"',
      "Electron package directory",
    ],
    ['node "$electron_dir/install.js"', "explicit Electron installation"],
    [
      'sandbox="$electron_dir/dist/chrome-sandbox"',
      "Electron sandbox resolution",
    ],
    ['sudo chown root:root "$sandbox"', "Electron sandbox ownership"],
    ['sudo chmod 4755 "$sandbox"', "Electron sandbox mode"],
    ["root:root 4755", "verified Electron sandbox metadata"],
    ["run: yarn build:desktop", "desktop artifact build"],
    ["xvfb-run --auto-servernum", "virtual display"],
    [
      "yarn workspace @standardrednotes/desktop ava:electron",
      "guarded real Electron suite",
    ],
  ]);
  const desktopElectronBlock = jobBlock(workflow, "desktop-electron");
  const sandboxOwnership = desktopElectronBlock.indexOf(
    'sudo chown root:root "$sandbox"',
  );
  const electronInstall = desktopElectronBlock.indexOf(
    'node "$electron_dir/install.js"',
  );
  const sandboxExistence = desktopElectronBlock.indexOf('test -f "$sandbox"');
  const sandboxMode = desktopElectronBlock.indexOf(
    'sudo chmod 4755 "$sandbox"',
  );
  const desktopBuild = desktopElectronBlock.indexOf("run: yarn build:desktop");
  const electronSuite = desktopElectronBlock.indexOf(
    "yarn workspace @standardrednotes/desktop ava:electron",
  );
  if (
    electronInstall >= 0 &&
    sandboxExistence >= 0 &&
    electronInstall > sandboxExistence
  ) {
    errors.push(
      `${file}: desktop-electron must install Electron before validating its sandbox`,
    );
  }
  if (
    sandboxOwnership >= 0 &&
    sandboxMode >= 0 &&
    sandboxOwnership > sandboxMode
  ) {
    errors.push(
      `${file}: desktop-electron must set Electron sandbox ownership before mode`,
    );
  }
  if (
    desktopBuild >= 0 &&
    sandboxOwnership >= 0 &&
    desktopBuild > sandboxOwnership
  ) {
    errors.push(
      `${file}: desktop-electron must build before configuring the Electron sandbox`,
    );
  }
  if (sandboxMode >= 0 && electronSuite >= 0 && sandboxMode > electronSuite) {
    errors.push(
      `${file}: desktop-electron must configure the Electron sandbox before running tests`,
    );
  }

  requireJob(errors, workflow, "container-smoke", [
    ["hadolint/hadolint@sha256:", "pinned hadolint image"],
    [approvedWorkflowAction("buildPush"), "BuildKit image builds"],
    ["push: false", "non-publishing image builds"],
    [
      "SRN_DEPLOY_REVISION: ${{ github.sha }}",
      "exact runtime deployment revision",
    ],
    [
      "SRN_DEPLOY_VERSION: ci-${{ github.run_id }}.${{ github.run_attempt }}",
      "bounded runtime deployment version",
    ],
    [
      "node scripts/resolve-deployment-identity.mjs",
      "clean checkout identity resolution",
    ],
    [
      "SRN_DEPLOY_REVISION=${{ github.sha }}",
      "exact image revision build argument",
    ],
    [
      "SRN_DEPLOY_VERSION=ci-${{ github.run_id }}.${{ github.run_attempt }}",
      "image version build argument",
    ],
    [
      "COMPOSE_PROJECT_NAME: srn-ci-${{ github.run_id }}-${{ github.run_attempt }}-smoke",
      "isolated project name",
    ],
    [
      "npm --prefix e2e ci --no-audit --no-fund --ignore-scripts",
      "non-mutating Playwright install from the committed e2e lockfile",
    ],
    [
      "docker compose up -d --no-build --wait --wait-timeout 900",
      "bounded disposable stack startup",
    ],
    [
      "yarn test:email-redis:compose",
      "required durable email queue integration",
    ],
    [
      "yarn test:email-delivery:compose",
      "required queued SMTP delivery integration",
    ],
    ["ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY", "assistant pairing key"],
    ["-e REQUIRE_GATEWAY=1", "required realtime gateway mode"],
    [
      "-e GATEWAY_HTTP=http://127.0.0.1:3000",
      "realtime gateway health endpoint",
    ],
    [
      "-e GATEWAY_WS=ws://127.0.0.1:3000/sockets",
      "realtime gateway WebSocket endpoint",
    ],
    [
      "packages/websocket-gateway/e2e/collab-yjs.e2e.mjs",
      "encrypted two-editor convergence drill",
    ],
    [
      "packages/websocket-gateway/e2e/realtime.e2e.mjs",
      "realtime mint boundary and Redis push drill",
    ],
    [
      "-e GATEWAY_INTERNAL_HTTP=http://127.0.0.1:3000",
      "loopback origin for the internal mint legs",
    ],
    [
      "-e GATEWAY_HTTP=http://app:8080",
      "public front door origin for the refused-mint leg",
    ],
    ["e2e/push-roundtrip.e2e.mjs", "cross-device realtime push round trip"],
    [
      "e2e/sync-items-oversized.e2e.mjs",
      "oversized committed SYNC_ITEMS result drill",
    ],
    ['REQUIRE_SYNC_ITEMS: "1"', "required worker-lane SYNC_ITEMS negotiation"],
    [
      "e2e/collab-end-to-end.e2e.mjs --require-sync-items",
      "two members saving one shared-vault note over the socket sync lane",
    ],
    [
      "echo 'SERVICE_PROXY_TYPE=grpc' >> \"$GITHUB_ENV\"",
      "gRPC service proxy phase switch",
    ],
    [
      "grep -cx 'SERVICE_PROXY_TYPE=grpc'",
      "live assertion that the gateway really took the gRPC branch",
    ],
    [
      "tests/grpc-auth-session.spec.ts --project=chromium --reporter=list,json",
      "gRPC-phase browser sign-in and note round trip",
    ],
    [
      "--report e2e/artifacts/playwright-grpc-auth.json --min-expected 1 --max-skipped 0",
      "zero-skip gRPC sign-in report assertion",
    ],
    ['OPS_LOAD_NOTES: "25"', "bounded note count"],
    ['OPS_LOAD_CLIENTS: "2"', "bounded client count"],
    ['OPS_REDIS_WORKERS: "2"', "bounded Redis workers"],
    [
      "tests/app-opens.spec.ts tests/ops-load.spec.ts --project=chromium",
      "required Playwright and Redis smoke",
    ],
    ["--min-expected 4 --max-skipped 0", "zero-skip report assertion"],
    ["yarn ops:backup-restore", "backup and restore drill"],
    ["yarn ci:docker-hardening", "live hardening validation"],
    ["platforms: linux/amd64", "explicit image build platform"],
    [
      "publication_artifact_id: ${{ steps.publication_upload.outputs.artifact-id }}",
      "immutable container artifact ID output",
    ],
    [
      "publication_artifact_name: ${{ steps.publication_identity.outputs.artifact_name }}",
      "retry-stable container artifact name output",
    ],
    [
      "publication_attempt: ${{ steps.publication_identity.outputs.attempt }}",
      "producer attempt output",
    ],
    [
      "publication_tag: ${{ steps.publication_identity.outputs.tag }}",
      "retry-stable container tag output",
    ],
    [
      "publication_version: ${{ steps.publication_identity.outputs.version }}",
      "retry-stable container version output",
    ],
    [
      "Resolve retry-stable publication handoff identity",
      "producer-owned publication identity",
    ],
    ["id: publication_upload", "container artifact upload identity"],
    [
      "Export the exact tested app and server images",
      "post-hardening exact image export",
    ],
    ["docker save --output", "exact Docker archive export"],
    ["sha256sum images.tar", "container archive checksum"],
    [
      "artifact_name=container-publication-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}",
      "run-bound container handoff artifact",
    ],
    [
      "tag=sha-${GITHUB_SHA}-run-${GITHUB_RUN_ID}.${GITHUB_RUN_ATTEMPT}",
      "producer-owned coordinated image tag",
    ],
    ["{{.Os}}/{{.Architecture}}", "tested image platform assertion"],
    ["compression-level: 0", "non-recompressed Docker archive handoff"],
    ["retention-days: 1", "bounded container handoff retention"],
    ["org.opencontainers.image.revision", "live OCI revision assertion"],
    ["org.opencontainers.image.version", "live OCI version assertion"],
    [
      "/usr/share/srn-deployment/deployment.json",
      "root-owned image marker assertion",
    ],
    [
      "cmp artifacts-app-deployment.json artifacts-server-deployment.json",
      "byte-equal app/server marker assertion",
    ],
    [
      "node scripts/verify-deployment-identity.mjs",
      "same-origin app/server deployment acceptance",
    ],
    [
      "docker compose cp server:/var/lib/server/logs/. artifacts/server-logs",
      "server runtime log diagnostics",
    ],
    [
      "docker compose down --volumes --remove-orphans",
      "isolated volume cleanup",
    ],
    ["if-no-files-found: error", "required diagnostics artifact"],
  ]);

  const containerSmokeBlock = jobBlock(workflow, "container-smoke");
  const activeContainerSmokeBlock = containerSmokeBlock.replace(
    /^\s*#.*$/gm,
    "",
  );
  if (
    activeContainerSmokeBlock.split("platforms: linux/amd64").length - 1 !==
    2
  ) {
    errors.push(
      `${file}: container-smoke must build exactly two linux/amd64 images`,
    );
  }
  if (
    activeContainerSmokeBlock.split("{{.Os}}/{{.Architecture}}").length - 1 !==
    1
  ) {
    errors.push(
      `${file}: container-smoke must prove the platform of both exported images exactly once`,
    );
  }
  for (const [line, description] of [
    [
      "publication_artifact_id: ${{ steps.publication_upload.outputs.artifact-id }}",
      "artifact ID output",
    ],
    [
      "publication_artifact_name: ${{ steps.publication_identity.outputs.artifact_name }}",
      "artifact name output",
    ],
    [
      "publication_attempt: ${{ steps.publication_identity.outputs.attempt }}",
      "producer attempt output",
    ],
    [
      "publication_tag: ${{ steps.publication_identity.outputs.tag }}",
      "producer tag output",
    ],
    [
      "publication_version: ${{ steps.publication_identity.outputs.version }}",
      "producer version output",
    ],
  ]) {
    const count = activeContainerSmokeBlock
      .split(/\r?\n/)
      .filter((candidate) => candidate.trim() === line).length;
    if (count !== 1) {
      errors.push(
        `${file}: container-smoke must contain exactly 1 active ${description}, found ${count}`,
      );
    }
  }
  for (const [fragment, expectedCount, description] of [
    [
      "e2e/push-roundtrip.e2e.mjs",
      2,
      "realtime push round trip under both the default and the gRPC service proxies",
    ],
    [
      // A presence rule stops discriminating the moment its anchor occurs
      // twice. This fragment gained a second copy during t92 when the realtime
      // mint-boundary drill was added, and from that point setting
      // REQUIRE_GATEWAY=0 on EITHER step alone left the other copy satisfying
      // the presence check: the validator stayed green while one drill
      // downgraded itself to a skip and exited 0 on an unreachable stack.
      "-e REQUIRE_GATEWAY=1",
      2,
      "required realtime gateway mode on both the convergence and the mint-boundary drills",
    ],
    [
      "docker compose up -d --no-build --wait --wait-timeout 900",
      2,
      "bounded stack startup for the default phase and the gRPC phase",
    ],
    [
      // The only browser sign-in that runs while SERVICE_PROXY_TYPE=grpc. A
      // second copy anywhere would let one of them be neutered while a presence
      // rule stayed green, which is how the REQUIRE_GATEWAY anchor above lost
      // its teeth, so pin the count rather than the presence.
      "tests/grpc-auth-session.spec.ts",
      1,
      "gRPC-phase browser sign-in drill",
    ],
    [
      // Once as the reporter's output path, once as the report the zero-skip
      // verifier reads. Dropping either half leaves a drill whose skip nobody
      // notices, or a verifier pointed at a file no step writes.
      "playwright-grpc-auth.json",
      2,
      "gRPC sign-in report written and then verified",
    ],
    // THE FIREFOX CHECKS. Every browser step in this job ran Chromium with no
    // motion preference while two defects reached the owner's Firefox: Mermaid
    // diagrams laid out twelve times too large under reduced motion, and socket
    // file downloads that failed in Firefox alone. `firefox` was a declared
    // Playwright project the whole time and no step named it, which is the
    // shape these rules close. They are counts on the block with its comments
    // removed, not presence: this file's presence rules read comments too, and
    // a step that has been commented out still "contains" every word of itself.
    [
      "playwright install --with-deps chromium firefox",
      1,
      "installation of Playwright's Firefox beside Chromium",
    ],
    [
      "--project=firefox --project=chromium --reporter=list,json",
      3,
      "engine and concurrent sync checks in both Firefox and Chromium",
    ],
    [
      // Once in Playwright's Firefox and Chromium, once in stock Firefox. A
      // step that kept its name and its report but lost a spec would satisfy
      // every other rule here.
      "tests/reduced-motion-mermaid-layout.spec.ts tests/socket-lane-file-download.spec.ts",
      2,
      "Mermaid layout and socket file lane specs, together, in the engine check and in the stock Firefox check",
    ],
    [
      // Written by the run, read by the verifier. Either half alone is a check
      // nobody reads or a verifier pointed at a file no step writes.
      "playwright-engines.json",
      2,
      "Firefox and Chromium engine report written and then verified",
    ],
    [
      // A total cannot say which browser ran: twelve passing tests satisfy
      // `--min-expected 12` with none of them in Firefox. These two floors are
      // what make "Firefox ran" a checked fact rather than a flag on a command.
      "--min-expected-in firefox=6",
      2,
      "floor on the engine tests that passed in Firefox",
    ],
    [
      "--min-expected-in chromium=6",
      2,
      "floor on the engine tests that passed in Chromium",
    ],
    [
      "tests/independent-sync-workers.spec.ts tests/concurrent-sync-journal.spec.ts",
      1,
      "native journal and independent collaboration browser checks",
    ],
    [
      "tests/socket-readiness-polling.spec.ts --project=firefox --project=chromium",
      1,
      "socket readiness without animation frames in both browsers",
    ],
    [
      "playwright-socket-readiness.json",
      2,
      "socket readiness report written and then verified",
    ],
    [
      "playwright-parallel-sync.json",
      2,
      "concurrent sync report written and then verified",
    ],
    [
      "--project=stock-firefox --reporter=list,json",
      1,
      "engine check in the runner's stock Firefox",
    ],
    [
      // What lets that step fail the job at all. The browser is whatever the
      // runner image ships; without the preflight the only safe options are to
      // ignore its failures or to let an image update block publication.
      "node helpers/stock-firefox-preflight.mjs",
      1,
      "preflight that tells a stock Firefox that cannot be driven from one that shows the app wrong",
    ],
    [
      "playwright-stock-firefox.json",
      2,
      "stock Firefox engine report written and then verified",
    ],
    [
      "if: steps.stock_firefox.outputs.ran == 'true'",
      1,
      "stock Firefox report assertion bound to the check having run",
    ],
    [
      "--min-expected-in stock-firefox=6",
      1,
      "floor on the engine tests that passed in stock Firefox",
    ],
    ["github.event_name == 'push'", 3, "main-push archive event guard"],
    ["github.ref == 'refs/heads/main'", 3, "main branch archive guard"],
    [
      "github.repository == 'supermarsx/standard-red-notes'",
      3,
      "first-party archive guard",
    ],
  ]) {
    const count = activeContainerSmokeBlock.split(fragment).length - 1;
    if (count !== expectedCount) {
      errors.push(
        `${file}: container-smoke must apply the ${description} exactly ${expectedCount} times, found ${count}`,
      );
    }
  }
  const hardeningIndex = containerSmokeBlock.indexOf(
    "Verify image and live-container hardening",
  );
  const identityIndex = containerSmokeBlock.indexOf(
    "Resolve retry-stable publication handoff identity",
  );
  const exportIndex = containerSmokeBlock.indexOf(
    "Export the exact tested app and server images",
  );
  const handoffIndex = containerSmokeBlock.indexOf(
    "Upload the exact tested container bundle",
  );
  if (
    hardeningIndex < 0 ||
    identityIndex <= hardeningIndex ||
    exportIndex <= identityIndex ||
    handoffIndex <= exportIndex
  ) {
    errors.push(
      `${file}: container-smoke must harden, bind producer identity, export, and upload the tested images in that order`,
    );
  }
  // The gRPC phase rewrites SERVICE_PROXY_TYPE for every later step, so it has
  // to come after the drills that must run under the default HTTP proxies and
  // before the publication steps, which only inspect images.
  const defaultPushRoundTripIndex = containerSmokeBlock.indexOf(
    "Verify the cross-device realtime push round trip",
  );
  const grpcSwitchIndex = containerSmokeBlock.indexOf(
    "Switch the stack to gRPC service proxies",
  );
  const grpcRecreateIndex = containerSmokeBlock.indexOf(
    "Recreate the stack with gRPC service proxies",
  );
  const oversizedIndex = containerSmokeBlock.indexOf(
    "Verify the oversized SYNC_ITEMS result over the worker lane",
  );
  if (
    defaultPushRoundTripIndex < 0 ||
    grpcSwitchIndex <= defaultPushRoundTripIndex ||
    grpcRecreateIndex <= grpcSwitchIndex ||
    oversizedIndex <= grpcRecreateIndex ||
    identityIndex <= oversizedIndex
  ) {
    errors.push(
      `${file}: container-smoke must prove the push round trip under the default proxies, then switch to gRPC, recreate the stack, and prove the oversized SYNC_ITEMS result before publication`,
    );
  }
  if (grpcSwitchIndex >= 0 && grpcSwitchIndex <= hardeningIndex) {
    errors.push(
      `${file}: container-smoke must finish live-container hardening under the default service proxies before the gRPC phase`,
    );
  }
  // The browser sign-in is the only step that exercises `validateSession` over
  // gRPC, and it is worthless anywhere but inside the gRPC phase: run before the
  // recreate and it silently proves the HTTP proxies instead. The configuration
  // assertion has to precede it for the same reason, and the zero-skip verifier
  // has to follow it or a drill that ran nothing still reads green.
  const grpcProxyAssertionIndex = containerSmokeBlock.indexOf(
    "Confirm the api-gateway is really on gRPC service proxies",
  );
  const grpcSignInIndex = containerSmokeBlock.indexOf(
    "Verify a browser sign-in and note round trip over the socket sync lane",
  );
  const grpcSignInVerifyIndex = containerSmokeBlock.indexOf(
    "Reject a skipped or incomplete socket sync lane sign-in",
  );
  if (
    grpcProxyAssertionIndex <= grpcRecreateIndex ||
    grpcSignInIndex <= grpcProxyAssertionIndex ||
    grpcSignInVerifyIndex <= grpcSignInIndex ||
    identityIndex <= grpcSignInVerifyIndex
  ) {
    errors.push(
      `${file}: container-smoke must assert the live gRPC proxy configuration, then sign in through the browser, then reject a skipped sign-in, all inside the gRPC phase and before publication`,
    );
  }

  // The engine check needs the stack, its verifier has to follow it or a run
  // that executed nothing reads green, and the stock Firefox pair comes after
  // BOTH: Playwright's own Firefox is the gate, and a step that may fail on a
  // runner-supplied browser must not be able to stop the gate from reporting.
  const stackStartIndex = containerSmokeBlock.indexOf("Start disposable stack");
  const engineCheckIndex = containerSmokeBlock.indexOf(
    "Verify Mermaid layout and socket file downloads in Firefox and Chromium",
  );
  const engineVerifyIndex = containerSmokeBlock.indexOf(
    "Reject a skipped, incomplete or Firefox-less engine check",
  );
  const stockCheckIndex = containerSmokeBlock.indexOf(
    "Run the same engine check in the runner's stock Firefox when it can be driven",
  );
  const stockVerifyIndex = containerSmokeBlock.indexOf(
    "Reject a skipped or incomplete stock Firefox check",
  );
  if (
    stackStartIndex < 0 ||
    engineCheckIndex <= stackStartIndex ||
    engineVerifyIndex <= engineCheckIndex ||
    stockCheckIndex <= engineVerifyIndex ||
    stockVerifyIndex <= stockCheckIndex ||
    identityIndex <= stockVerifyIndex
  ) {
    errors.push(
      `${file}: container-smoke must start the stack, run the Firefox and Chromium engine check, reject an incomplete one, and only then run and verify the stock Firefox check, all before publication`,
    );
  }

  // A step that runs `yarn` with the server directory as its cwd resolves
  // through server's own PnP graph, and `server/.yarn/cache` is gitignored: a
  // fresh checkout carries .pnp.cjs, which is tracked, but none of the zips it
  // points at. container-smoke ran five such host-side drills while installing
  // only Corepack, the root workspace and the Playwright runner, so the first
  // of them -- the cross-device push round trip -- exited on "Required package
  // missing from disk ... ws@virtual:...#npm:8.22.0" before it reached the
  // stack, and every server-side step after it was skipped with it. Derived
  // from the drills instead of asserted job by job, so a new job that repeats
  // the omission cannot be green either.
  const jobsSection = workflow.slice(workflow.indexOf("\njobs:\n"));
  for (const jobMatch of jobsSection.matchAll(/\n  ([A-Za-z0-9_-]+):\r?\n/g)) {
    const jobName = jobMatch[1];
    const block = jobBlock(jobsSection, jobName);
    if (!block.includes("working-directory: server")) {
      continue;
    }

    const stepStarts = [
      ...block.matchAll(/\r?\n      - (?:name|uses|run):/g),
    ].map((step) => step.index);
    const steps = stepStarts.map((start, position) => ({
      start,
      text: block.slice(start, stepStarts[position + 1] ?? block.length),
    }));
    const drill = steps.find(
      (step) =>
        step.text.includes("working-directory: server") &&
        /\byarn\b/.test(step.text) &&
        !step.text.includes("yarn install --immutable"),
    );
    if (!drill) {
      continue;
    }

    const install = steps.find(
      (step) =>
        step.text.includes("working-directory: server") &&
        step.text.includes("run: yarn install --immutable"),
    );
    if (!install) {
      errors.push(
        `${file}: ${jobName} runs yarn inside server without installing server dependencies immutably`,
      );
    } else if (install.start > drill.start) {
      errors.push(
        `${file}: ${jobName} must install server dependencies immutably before its first server yarn step`,
      );
    }
  }

  // EVERY disposable stack has to mint the internal gRPC auth secret, and the
  // entrypoint has to hand it to the api-gateway. These are two halves of one
  // thing and neither is any use alone: the gateway SIGNS durable sync commands
  // with it and the syncing-server VERIFIES them, and before this the secret
  // reached only the verifier. `InternalGrpcServiceAuth.ready()` wants >= 32
  // bytes, so an absent or short value is indistinguishable from "no lane" —
  // SYNC_ITEMS is withheld from negotiation and clients sync over HTTP while
  // container-smoke's oversized-result step, which sets REQUIRE_SYNC_ITEMS=1,
  // exits 1. Count, not presence: three stack blocks mint secrets and a fourth
  // copied from any of them must not quietly omit this one.
  const stackSecretLoop =
    "ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET; do";
  const stackSecretLoops = workflow.split(stackSecretLoop).length - 1;
  const stackConfigurations =
    workflow.split("Configure isolated stack").length - 1;
  if (stackSecretLoops !== stackConfigurations) {
    errors.push(
      `${file}: every disposable stack must mint SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET; ${stackConfigurations} stack configurations but ${stackSecretLoops} mint it`,
    );
  }
  requireFragment(
    errors,
    "server/docker/docker-entrypoint.sh",
    files.get("server/docker/docker-entrypoint.sh") ?? "",
    'export API_GATEWAY_SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET="${SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET:-}"',
    "projection of the internal gRPC auth secret into the api-gateway env",
  );

  requireJob(errors, workflow, "load-drill", [
    ["github.event_name == 'schedule'", "scheduled condition"],
    ["inputs.profile == 'load'", "manual load condition"],
    [
      "SRN_DEPLOY_REVISION: ${{ github.sha }}",
      "exact runtime deployment revision",
    ],
    [
      "node scripts/resolve-deployment-identity.mjs",
      "clean checkout identity resolution",
    ],
    [
      "SRN_DEPLOY_REVISION=${{ github.sha }}",
      "exact image revision build argument",
    ],
    [
      "SRN_DEPLOY_VERSION=ci-${{ github.run_id }}.${{ github.run_attempt }}",
      "image version build argument",
    ],
    ['OPS_LOAD_NOTES: "250"', "heavy note count"],
    ['OPS_LOAD_CLIENTS: "4"', "parallel client count"],
    ['OPS_REDIS_OPS_PER_WORKER: "500"', "Redis operation count"],
    ["--min-expected 1 --max-skipped 0", "zero-skip load assertion"],
    ["if-no-files-found: error", "required load artifact"],
  ]);

  requireJob(errors, workflow, "exhaustive-e2e", [
    ["github.event_name == 'schedule'", "scheduled condition"],
    ["inputs.profile == 'exhaustive'", "manual exhaustive condition"],
    [
      "SRN_DEPLOY_REVISION: ${{ github.sha }}",
      "exact runtime deployment revision",
    ],
    [
      "node scripts/resolve-deployment-identity.mjs",
      "clean checkout identity resolution",
    ],
    [
      "SRN_DEPLOY_REVISION=${{ github.sha }}",
      "exact image revision build argument",
    ],
    [
      "SRN_DEPLOY_VERSION=ci-${{ github.run_id }}.${{ github.run_attempt }}",
      "image version build argument",
    ],
    [
      "playwright install --with-deps chromium firefox webkit",
      "three-browser install",
    ],
    [
      '--grep-invert "ops load and Redis throughput"',
      "non-duplicated full suite",
    ],
    ["--require-explicit-skips", "explicit skip audit"],
    ["if-no-files-found: error", "required exhaustive artifact"],
  ]);

  for (const jobName of ["container-smoke", "load-drill", "exhaustive-e2e"]) {
    const block = jobBlock(workflow, jobName);
    for (const [fragment, description] of [
      ["SRN_DEPLOY_REVISION=${{ github.sha }}", "revision build argument"],
      [
        "SRN_DEPLOY_VERSION=ci-${{ github.run_id }}.${{ github.run_attempt }}",
        "version build argument",
      ],
    ]) {
      const count = block.split(fragment).length - 1;
      if (count !== 2) {
        errors.push(
          `${file}: ${jobName} must pass the ${description} to both images, found ${count}`,
        );
      }
    }
  }

  requireJob(errors, workflow, "production-gate", [
    [
      "needs: [contracts, check, build, desktop-electron, container-smoke]",
      "required lane fan-in",
    ],
    ["if: always()", "fail-closed fan-in"],
    [
      "A required production lane finished with:",
      "failed dependency assertion",
    ],
  ]);

  requireJob(errors, workflow, "publish-containers", [
    [
      "needs: [container-smoke, production-gate]",
      "tested-image and production-gate fan-in",
    ],
    ["github.event_name == 'push'", "push-only publication guard"],
    ["github.ref == 'refs/heads/main'", "protected-main publication guard"],
    [
      "github.repository == 'supermarsx/standard-red-notes'",
      "first-party repository publication guard",
    ],
    [
      "needs.container-smoke.result == 'success'",
      "successful container acceptance guard",
    ],
    [
      "needs.production-gate.result == 'success'",
      "successful production gate guard",
    ],
    ["environment: release-production", "protected publication environment"],
    ["runs-on: ubuntu-latest", "GitHub-hosted publication runner"],
    ["actions: read", "artifact read permission"],
    ["artifact-metadata: write", "attestation metadata permission"],
    ["attestations: write", "attestation write permission"],
    ["contents: read", "read-only repository permission"],
    ["id-token: write", "keyless provenance permission"],
    ["packages: write", "GHCR publication permission"],
    [
      approvedWorkflowAction("downloadArtifact"),
      "pinned image handoff download",
    ],
    [approvedWorkflowAction("loginRegistry"), "pinned GHCR login"],
    [
      approvedWorkflowAction("attestBuildProvenance"),
      "pinned container provenance attestation",
    ],
    [
      "PUBLISH_ARTIFACT_ID: ${{ needs.container-smoke.outputs.publication_artifact_id }}",
      "producer artifact ID handoff",
    ],
    [
      "PUBLISH_ARTIFACT: ${{ needs.container-smoke.outputs.publication_artifact_name }}",
      "producer artifact name handoff",
    ],
    [
      "PUBLISH_ATTEMPT: ${{ needs.container-smoke.outputs.publication_attempt }}",
      "producer attempt handoff",
    ],
    [
      "PUBLISH_TAG: ${{ needs.container-smoke.outputs.publication_tag }}",
      "producer tag handoff",
    ],
    [
      "PUBLISH_VERSION: ${{ needs.container-smoke.outputs.publication_version }}",
      "producer version handoff",
    ],
    [
      "Validate retry-stable publication handoff identity",
      "pre-download retry identity validation",
    ],
    [
      "case \"$PUBLISH_ARTIFACT_ID\" in ''|*[!0-9]*) exit 1 ;; esac",
      "numeric nonempty artifact ID validation",
    ],
    [
      'test "$PUBLISH_ARTIFACT" = "container-publication-${GITHUB_RUN_ID}-${PUBLISH_ATTEMPT}"',
      "run-bound artifact name validation",
    ],
    [
      'test "$PUBLISH_TAG" = "sha-${GITHUB_SHA}-run-${GITHUB_RUN_ID}.${PUBLISH_ATTEMPT}"',
      "retry-stable tag validation",
    ],
    [
      'test "$PUBLISH_VERSION" = "ci-${GITHUB_RUN_ID}.${PUBLISH_ATTEMPT}"',
      "retry-stable version validation",
    ],
    [
      "artifact-ids: ${{ env.PUBLISH_ARTIFACT_ID }}",
      "immutable current-run artifact download",
    ],
    ["digest-mismatch: error", "fail-closed artifact transport digest"],
    ["sha256sum --check images.tar.sha256", "archive checksum verification"],
    ["docker load --input images.tar", "exact tested image load"],
    ["app-image-id.txt", "app image identity verification"],
    ["server-image-id.txt", "server image identity verification"],
    ["org.opencontainers.image.revision", "OCI revision verification"],
    ["org.opencontainers.image.version", "OCI version verification"],
    ["org.opencontainers.image.source", "OCI source verification"],
    [
      "GHCR_APP_IMAGE: ghcr.io/supermarsx/standard-red-notes-app",
      "fork-owned app image",
    ],
    [
      "GHCR_SERVER_IMAGE: ghcr.io/supermarsx/standard-red-notes-server",
      "fork-owned server image",
    ],
    ["{{.Os}}/{{.Architecture}}", "published image platform verification"],
    ["password: ${{ secrets.GITHUB_TOKEN }}", "built-in registry credential"],
    ['docker push "$GHCR_APP_IMAGE:$PUBLISH_TAG"', "app image push"],
    ['docker push "$GHCR_SERVER_IMAGE:$PUBLISH_TAG"', "server image push"],
    ["RepoDigests", "remote registry digest verification"],
    ["push-to-registry: true", "registry provenance publication"],
    ["gh attestation verify", "published provenance verification"],
    ["--bundle-from-oci", "OCI registry attestation retrieval"],
    ["--deny-self-hosted-runners", "GitHub-hosted attestation enforcement"],
    ['--repo "$GITHUB_REPOSITORY"', "attestation repository identity"],
    [
      '--source-digest "$PUBLISH_REVISION"',
      "attestation source digest identity",
    ],
    ["--source-ref refs/heads/main", "attestation source ref identity"],
    [
      '--signer-workflow "$GITHUB_REPOSITORY/.github/workflows/ci.yml"',
      "attestation signer workflow identity",
    ],
    ["docker logout ghcr.io", "registry logout"],
  ]);

  const publisherBlock = jobBlock(workflow, "publish-containers");
  const activePublisherBlock = publisherBlock.replace(/^\s*#.*$/gm, "");
  if (activePublisherBlock.includes("actions/checkout")) {
    errors.push(
      `${file}: publish-containers must not check out or execute repository code with registry permissions`,
    );
  }
  if (/^\s*runs-on:.*self-hosted.*$/m.test(activePublisherBlock)) {
    errors.push(
      `${file}: publish-containers must not use a self-hosted runner`,
    );
  }
  const githubHostedRunnerCount = [
    ...activePublisherBlock.matchAll(/^    runs-on:\s*ubuntu-latest\s*$/gm),
  ].length;
  if (githubHostedRunnerCount !== 1) {
    errors.push(
      `${file}: publish-containers must contain exactly 1 active GitHub-hosted runner declaration, found ${githubHostedRunnerCount}`,
    );
  }
  if (activePublisherBlock.includes("${{ github.run_attempt }}")) {
    errors.push(
      `${file}: publish-containers must reuse producer identity instead of the current retry attempt`,
    );
  }
  for (const forbiddenInput of [
    "name",
    "github-token",
    "repository",
    "run-id",
    "pattern",
  ]) {
    if (
      new RegExp(`^ {10}${forbiddenInput}:`, "m").test(activePublisherBlock)
    ) {
      errors.push(
        `${file}: publish-containers download must remain bound to the producer artifact ID in the current run; forbidden input ${forbiddenInput}`,
      );
    }
  }
  for (const [fragment, expectedCount, description] of [
    ["docker push ", 2, "coordinated image push"],
    [approvedWorkflowAction("attestBuildProvenance"), 2, "image attestation"],
    ["push-to-registry: true", 2, "registry attestation push"],
  ]) {
    const count = activePublisherBlock.split(fragment).length - 1;
    if (count !== expectedCount) {
      errors.push(
        `${file}: publish-containers must contain exactly ${expectedCount} ${description} occurrence(s), found ${count}`,
      );
    }
  }
  const packageWriteCount = [
    ...activePublisherBlock.matchAll(/^      packages:\s*write\s*$/gm),
  ].length;
  if (packageWriteCount !== 1) {
    errors.push(
      `${file}: publish-containers must contain exactly 1 active package write permission, found ${packageWriteCount}`,
    );
  }
  const publishedPlatformChecks =
    activePublisherBlock.split("{{.Os}}/{{.Architecture}}").length - 1;
  if (publishedPlatformChecks !== 2) {
    errors.push(
      `${file}: publish-containers must prove loaded and re-pulled image platforms, found ${publishedPlatformChecks} checks`,
    );
  }
  for (const label of [
    "org.opencontainers.image.revision",
    "org.opencontainers.image.version",
    "org.opencontainers.image.source",
  ]) {
    const template = `--format '{{ index .Config.Labels "${label}" }}'`;
    const count = activePublisherBlock.split(template).length - 1;
    if (count !== 2) {
      errors.push(
        `${file}: publish-containers must use a shell-safe Docker label template for ${label} before and after publication, found ${count}`,
      );
    }
  }
  for (const forbidden of [
    "pull_request_target",
    "secrets.PAT",
    "secrets.GHCR_TOKEN",
    ":latest",
    ":main",
    "push: true",
  ]) {
    if (activePublisherBlock.includes(forbidden)) {
      errors.push(
        `${file}: publish-containers contains forbidden mutable or privileged fragment ${forbidden}`,
      );
    }
  }
  const publisherOrder = [
    "Validate retry-stable publication handoff identity",
    "Download the exact tested container bundle",
    "Verify and load the exact tested images",
    "Log in to GitHub Container Registry",
    "Push the coordinated retry-stable image pair",
    "Verify registry digests and image identity",
    "Attest app image provenance",
    "Attest server image provenance",
    "Verify published image attestations",
    "Record digest-pinned deployment references",
  ].map((fragment) => publisherBlock.indexOf(fragment));
  if (
    publisherOrder.some((index) => index < 0) ||
    publisherOrder.some(
      (index, position) =>
        position > 0 && index <= publisherOrder[position - 1],
    )
  ) {
    errors.push(
      `${file}: publish-containers must validate producer identity before download, verify before login, then push, re-pull, attest, verify, and record digests in order`,
    );
  }

  for (const [stepName, expectedSubject, expectedDigest] of [
    [
      "Attest app image provenance",
      "${{ env.GHCR_APP_IMAGE }}",
      "${{ steps.verify_registry.outputs.app-digest }}",
    ],
    [
      "Attest server image provenance",
      "${{ env.GHCR_SERVER_IMAGE }}",
      "${{ steps.verify_registry.outputs.server-digest }}",
    ],
  ]) {
    const step = namedStepBlock(activePublisherBlock, stepName);
    for (const [fragment, description] of [
      [approvedWorkflowAction("attestBuildProvenance"), "pinned action"],
      [`subject-name: ${expectedSubject}`, "exact image subject"],
      [`subject-digest: ${expectedDigest}`, "exact registry digest"],
      ["push-to-registry: true", "OCI registry publication"],
    ]) {
      requireFragment(
        errors,
        file,
        step,
        fragment,
        `publish-containers ${stepName} ${description}`,
      );
    }
  }

  const downloadStep = namedStepBlock(
    activePublisherBlock,
    "Download the exact tested container bundle",
  );
  for (const [fragment, description] of [
    [approvedWorkflowAction("downloadArtifact"), "pinned download action"],
    [
      "artifact-ids: ${{ env.PUBLISH_ARTIFACT_ID }}",
      "producer artifact ID input",
    ],
    ["digest-mismatch: error", "fail-closed transport digest"],
    ["path: container-publication", "isolated extraction path"],
  ]) {
    requireFragment(
      errors,
      file,
      downloadStep,
      fragment,
      `publish-containers download ${description}`,
    );
  }

  const verificationStep = namedStepBlock(
    activePublisherBlock,
    "Verify published image attestations",
  );
  for (const [fragment, description] of [
    ["oci://${GHCR_APP_IMAGE}@${APP_DIGEST}", "app digest subject"],
    ["oci://${GHCR_SERVER_IMAGE}@${SERVER_DIGEST}", "server digest subject"],
    ["--bundle-from-oci", "OCI bundle source"],
    ["--deny-self-hosted-runners", "hosted-runner identity"],
    ['--repo "$GITHUB_REPOSITORY"', "repository identity"],
    ['--source-digest "$PUBLISH_REVISION"', "source digest identity"],
    ["--source-ref refs/heads/main", "protected source ref"],
    [
      '--signer-workflow "$GITHUB_REPOSITORY/.github/workflows/ci.yml"',
      "signer workflow identity",
    ],
  ]) {
    requireFragment(
      errors,
      file,
      verificationStep,
      fragment,
      `publish-containers attestation verification ${description}`,
    );
  }

  const registryVerification = namedStepBlock(
    activePublisherBlock,
    "Verify registry digests and image identity",
  );
  for (const [fragment, description] of [
    ["shopt -s inherit_errexit", "fail-closed image verification"],
    ["docker buildx imagetools inspect", "remote tag resolution"],
    ["{{.Manifest.Digest}}", "registry manifest digest"],
    ['image="${repository}@${digest}"', "immutable registry reference"],
    ['docker pull "$image"', "digest-pinned pull"],
    [
      "{{range .RepoDigests}}{{println .}}{{end}}",
      "all local repository aliases",
    ],
    [
      'grep -Fxq -- "$image" <<< "$repo_digests"',
      "exact registry reference membership",
    ],
    ['expected_id="$(cat "$id_file")"', "tested image identity"],
    ['"$actual_id" != "$expected_id"', "exact image identity comparison"],
    ['verify_image "$GHCR_APP_IMAGE" app-image-id.txt', "app verification"],
    [
      'verify_image "$GHCR_SERVER_IMAGE" server-image-id.txt',
      "server verification",
    ],
    ['echo "app-digest=$app_digest"', "verified app digest output"],
    ['echo "server-digest=$server_digest"', "verified server digest output"],
  ]) {
    requireFragment(
      errors,
      file,
      registryVerification,
      fragment,
      `publish-containers registry verification ${description}`,
    );
  }

  const rootPackage = JSON.parse(files.get("package.json") ?? "{}");
  const expectedScripts = {
    "ci:docker-hardening": "node scripts/validate-docker-hardening.mjs",
    "ci:safe-logging": "node scripts/validate-safe-logging.mjs",
    "ci:verify-playwright": "node scripts/verify-playwright-report.mjs",
    "deps:security:production":
      "node scripts/audit-production-dependencies.mjs",
    "release:contract:run": "node scripts/validate-release-contract.mjs",
    "release:policy:install":
      "npm ci --prefix scripts --ignore-scripts --no-audit --no-fund",
    // The safe-logging validator's own tests run with the other CI tools: a
    // rule that silently stopped matching would otherwise pass the gate above
    // by finding nothing.
    "test:ci-tools":
      "node --test scripts/audit-production-dependencies.test.mjs scripts/validate-ci-contract.test.mjs scripts/validate-docker-hardening.test.mjs scripts/docker-build-cache.test.mjs scripts/validate-safe-logging.test.mjs scripts/verify-playwright-report.test.mjs scripts/startup-log-context.test.mjs",
    "test:release-contract:run":
      "node --test scripts/validate-release-contract.test.mjs",
    "test:release-impact:run":
      "node --test scripts/analyze-release-impact.test.mjs scripts/fingerprint-release-tree.test.mjs scripts/release-packaging-contract.test.mjs scripts/compare-release-fingerprints.test.mjs",
  };
  for (const [name, command] of Object.entries(expectedScripts)) {
    if (rootPackage.scripts?.[name] !== command) {
      errors.push(
        `package.json: ${name} script is not wired to the CI contract`,
      );
    }
  }

  errors.push(...validateContractGateAggregate(rootPackage));

  const serverPackage = JSON.parse(files.get("server/package.json") ?? "{}");

  // `server`'s aggregate lint is `yarn workspaces foreach -ptA run lint`, which
  // SKIPS a workspace that does not define the script rather than failing. The
  // websocket-gateway package had no `lint` at all, so every realtime source
  // file in it was silently outside the eslint gate. Pin the script so the
  // package cannot fall back out of the aggregate unnoticed.
  const websocketGatewayPackage = JSON.parse(
    files.get("server/packages/websocket-gateway/package.json") ?? "{}",
  );
  const websocketGatewayScripts = websocketGatewayPackage.scripts ?? {};
  for (const [name, expected] of [
    ["lint", "eslint src test"],
    ["lint:fix", "eslint src test --fix"],
  ]) {
    if (websocketGatewayScripts[name] !== expected) {
      errors.push(
        `server/packages/websocket-gateway/package.json: ${name} script must be "${expected}" so the realtime sources stay inside the server lint gate`,
      );
    }
  }

  errors.push(...validateWorkspaceLintCoverage(files));

  const appNodeVersion = exactNodeVersion(files.get("app/.nvmrc"));
  const serverNodeVersion = exactNodeVersion(files.get("server/.nvmrc"));
  const serverNodeEngine = minimumNodeEngine(serverPackage.engines?.node);
  const ciNodeMajor = /^\s*NODE_VERSION:\s*["']?(\d+)["']?\s*$/m.exec(
    workflow,
  )?.[1];

  if (!appNodeVersion) {
    errors.push("app/.nvmrc: must contain an exact Node version");
  }
  if (!serverNodeVersion) {
    errors.push("server/.nvmrc: must contain an exact Node version");
  }
  if (
    appNodeVersion &&
    serverNodeVersion &&
    appNodeVersion.raw !== serverNodeVersion.raw
  ) {
    errors.push(
      `server/.nvmrc: Node ${serverNodeVersion.raw} must match app/.nvmrc Node ${appNodeVersion.raw}`,
    );
  }
  if (!ciNodeMajor) {
    errors.push(".github/workflows/ci.yml: missing active NODE_VERSION policy");
  } else if (
    serverNodeVersion &&
    Number(ciNodeMajor) !== serverNodeVersion.major
  ) {
    errors.push(
      `.github/workflows/ci.yml: NODE_VERSION ${ciNodeMajor} must match server/.nvmrc major ${serverNodeVersion.major}`,
    );
  }
  if (
    !serverNodeVersion ||
    !serverNodeEngine ||
    serverNodeEngine.major !== serverNodeVersion.major ||
    !versionAtLeast(serverNodeVersion, serverNodeEngine)
  ) {
    errors.push(
      "server/package.json: engines.node must accept and share the major of server/.nvmrc",
    );
  }

  if (serverNodeVersion) {
    const dockerfile = files.get("server/Dockerfile") ?? "";
    const expectedImage = `node:${serverNodeVersion.raw}-alpine`;
    for (const stage of ["build", "runtime"]) {
      if (!dockerfile.includes(`FROM ${expectedImage} AS ${stage}`)) {
        errors.push(
          `server/Dockerfile: ${stage} stage must use ${expectedImage}`,
        );
      }
    }
  }

  // Pinned byte-for-byte, so widening the formatted region is a deliberate act
  // that has to be made here as well. `packages/*/migrations/**/*.ts` and
  // `*.config.js` are part of the pin because neither was reachable from the
  // src/bin globs: 11 migrations under `packages/auth` and `jest.config.js`
  // were unformatted for as long as the narrower pin stood, and
  // `eslint.config.js` -- the file that decides what eslint does -- was gated
  // by nothing.
  const expectedServerFormatScripts = {
    format:
      'prettier --write "packages/*/src/**/*.{ts,tsx,js,json,md}" "packages/*/bin/**/*.{ts,tsx}" "packages/*/migrations/**/*.ts" "*.config.js"',
    "format:check":
      'prettier --check "packages/*/src/**/*.{ts,tsx,js,json,md}" "packages/*/bin/**/*.{ts,tsx}" "packages/*/migrations/**/*.ts" "*.config.js"',
  };
  for (const [name, command] of Object.entries(expectedServerFormatScripts)) {
    if (serverPackage.scripts?.[name] !== command) {
      errors.push(
        `server/package.json: ${name} script must format package src and executable bin TypeScript sources`,
      );
    }
  }

  const documentation = files.get("docs/ci-production-gates.md") ?? "";
  for (const [fragment, description] of [
    ["# CI Production Gates", "CI documentation title"],
    ["`production-gate`", "required status-check documentation"],
    ["`required`", "required profile documentation"],
    ["`load`", "load profile documentation"],
    ["`exhaustive`", "exhaustive profile documentation"],
    ["never publish containers", "non-main publication boundary"],
    ["`publish-containers`", "protected container publisher"],
    [
      "ghcr.io/supermarsx/standard-red-notes-app",
      "published app image coordinate",
    ],
    [
      "ghcr.io/supermarsx/standard-red-notes-server",
      "published server image coordinate",
    ],
    ["linux/amd64", "tested container architecture scope"],
    ["no `latest` or `main` tag", "immutable container tag policy"],
    ["yarn ci:contracts", "local contract command"],
    ["yarn deps:security:production", "dependency audit command"],
    [
      "production-audit-allowlist.json",
      "expiring dependency advisory exception policy",
    ],
  ]) {
    requireFragment(
      errors,
      "docs/ci-production-gates.md",
      documentation,
      fragment,
      description,
    );
  }

  const navigation = files.get("docs/_data/navigation.yml") ?? "";
  requireFragment(
    errors,
    "docs/_data/navigation.yml",
    navigation,
    "/ci-production-gates.html",
    "CI documentation link",
  );

  // THE SOCKET SYNC LANE SIGN-IN IS ONLY WORTH ITS RUNTIME IF IT RUNS ON A COOKIE
  // SESSION. `forceLegacySessions` is bound to `E2E_TESTING === 'true'`, and under
  // it auth issues legacy header-based sessions — the one configuration in which a
  // cookie-session defect cannot occur, and where the socket lanes' missing cookie
  // went unseen through an entire green suite. The CI step above cannot tell the
  // difference on its own; the spec's per-run confirmation is what can. So the
  // confirmation is pinned here, and by COUNT per leg rather than presence: one
  // shared anchor would let the sign-in leg be dropped while the register leg kept
  // the rule green, which is precisely how presence rules in this file have lost
  // their teeth before.
  const socketLaneSignIn =
    files.get("e2e/tests/grpc-auth-session.spec.ts") ?? "";
  for (const [fragment, expectedCount, description] of [
    [
      "expectCookieBasedSession(",
      2,
      "session-type confirmation on both the register and the sign-in leg",
    ],
    [
      "SESSION_ROUTES.register",
      1,
      "session-type confirmation of the registering context",
    ],
    [
      "SESSION_ROUTES.signIn",
      1,
      "session-type confirmation of the second, signing-in context",
    ],
  ]) {
    const count = socketLaneSignIn.split(fragment).length - 1;
    if (count !== expectedCount) {
      errors.push(
        `e2e/tests/grpc-auth-session.spec.ts: must carry the ${description} exactly ${expectedCount} time(s), found ${count}`,
      );
    }
  }

  // And the confirmation has to keep asserting what makes a session cookie-based.
  // These are the four wire facts, all fixed in auth source: the `2:` access-token
  // version prefix and its exactly-two-part shape (a three-part token is the legacy
  // `1:<uuid>:<token>`), the HttpOnly `access_token_*` cookie that is the only
  // credential auth's cookie branch accepts, and the refusal of the legacy bare
  // token body.
  const sessionHelper = files.get("e2e/helpers/session.ts") ?? "";
  for (const [fragment, description] of [
    [
      "const COOKIE_SESSION_TOKEN_VERSION = '2'",
      "cookie-session access-token version prefix",
    ],
    [
      "const ACCESS_TOKEN_COOKIE_PREFIX = 'access_token_'",
      "cookie name auth's cookie branch reads",
    ],
    ["httpOnlyAccessTokenCookie", "HttpOnly access-token cookie assertion"],
    ["legacyTokenBody", "refusal of the legacy header-session body shape"],
  ]) {
    requireFragment(
      errors,
      "e2e/helpers/session.ts",
      sessionHelper,
      fragment,
      description,
    );
  }

  // THE FIREFOX CHECKS ARE ONLY WORTH THEIR RUNTIME WHILE THEY ASK THE QUESTIONS
  // THAT WERE MISSED. Each fragment below is one of those questions, and each
  // was shown to matter on a real build before it was pinned here.
  //
  // The Mermaid defect needed reduced motion to be ON, and every measurement
  // that declared it fixed was taken in a browser that was not in that mode. So
  // the spec has to turn the mode on AND ask the page whether it took: over
  // WebDriver BiDi the runner's option is silently ignored, and the page-side
  // question is the only thing that noticed.
  const mermaidLayoutSpecPath =
    "e2e/tests/reduced-motion-mermaid-layout.spec.ts";
  const mermaidLayoutSpec = files.get(mermaidLayoutSpecPath) ?? "";
  for (const [fragment, description] of [
    ["reducedMotion: 'reduce'", "reduced motion turned on for the page"],
    [
      "matchMedia('(prefers-reduced-motion: reduce)').matches",
      "question to the page whether reduced motion is really on",
    ],
    [
      "expect(motion.reduce,",
      "assertion that the page is in reduced-motion mode",
    ],
    [
      "expect.soft(layout.viewBox.w,",
      "assertion on the diagram's natural width",
    ],
    [
      "expect.soft(layout.viewBox.h,",
      "assertion on the diagram's natural height",
    ],
    ["expect.soft(layout.scale,", "assertion on the painted scale"],
    ["expect.soft(arrow.endGap,", "assertion that each arrow ends on a box"],
    [
      "expect.soft(label.spill,",
      "assertion that each label fits the slot sized for it",
    ],
  ]) {
    requireFragment(
      errors,
      mermaidLayoutSpecPath,
      mermaidLayoutSpec,
      fragment,
      description,
    );
  }

  // The download defect was invisible to "the right bytes arrived": the client
  // falls back to HTTP when the lane delivers nothing, so on the broken build a
  // 16 KiB file came back with the right SHA-256 while the lane had carried
  // none of it. The lane's OWN outcome and byte count are the predicate; the
  // bytes are only the last line of it.
  const fileLaneSpecPath = "e2e/tests/socket-lane-file-download.spec.ts";
  const fileLaneSpec = files.get(fileLaneSpecPath) ?? "";
  for (const [fragment, description] of [
    [
      "expect.soft(lane.outcome,",
      "assertion on the lane's own outcome for each download",
    ],
    ["toBe('completed')", "requirement that the lane answered completed"],
    [
      ".soft(lane.deliveredBytes,",
      "assertion that the lane delivered every encrypted byte",
    ],
    [
      ".toBe(lane.declaredSize)",
      "comparison of the delivered bytes with the size that was asked for",
    ],
    [
      "expect.soft(httpDownloads.slice(before),",
      "assertion that no HTTP download stood in for the lane",
    ],
    [
      "expect.soft(download.sha256,",
      "comparison of the downloaded bytes with the uploaded ones",
    ],
    [
      ".poll(() => fileLaneNegotiated(reader.page),",
      "requirement that the lane was negotiated, as a failure and not a skip",
    ],
  ]) {
    requireFragment(
      errors,
      fileLaneSpecPath,
      fileLaneSpec,
      fragment,
      description,
    );
  }

  // Neither spec may be skipped for an engine or marked as expected to fail: a
  // skip here is how "Firefox is covered" becomes false with every step green.
  // (The verifier's --max-skipped 0 catches a skip at run time; this catches it
  // in review.)
  for (const [specPath, spec] of [
    [mermaidLayoutSpecPath, mermaidLayoutSpec],
    [fileLaneSpecPath, fileLaneSpec],
  ]) {
    for (const marker of [
      "test.skip(",
      "test.fixme(",
      "test.fail(",
      ".only(",
    ]) {
      if (spec.includes(marker)) {
        errors.push(
          `${specPath}: must not use ${marker.slice(0, -1)}, which would take the check out of an engine while its CI step stays green`,
        );
      }
    }
  }

  // No retries, anywhere these run. The download defect was a race, and a retry
  // is how a race is reported as flakiness and then as green. The verifier
  // refuses a `flaky` outcome; this refuses the setting that produces one.
  const playwrightConfig = files.get("e2e/playwright.config.ts") ?? "";
  requireFragment(
    errors,
    "e2e/playwright.config.ts",
    playwrightConfig,
    "retries: 0,",
    "zero-retry Playwright configuration",
  );
  // And the stock Firefox project has to keep setting the mode by preference:
  // without it that project runs with reduced motion off on a runner, and only
  // the spec's first test would say so.
  requireFragment(
    errors,
    "e2e/playwright.config.ts",
    playwrightConfig,
    "firefoxUserPrefs: { 'ui.prefersReducedMotion': STOCK_FIREFOX_REDUCED_MOTION }",
    "reduced motion set by preference in the stock Firefox project",
  );

  return errors;
}

export function runCiContractValidation(
  repositoryRoot = defaultRepositoryRoot,
) {
  const errors = validateCiContract(loadCiContractFiles(repositoryRoot));
  if (errors.length > 0) {
    throw new Error(`CI contract validation failed:\n- ${errors.join("\n- ")}`);
  }

  return { requiredJobs: 6, extendedJobs: 2, protectedPublishers: 1 };
}

if (process.argv[1] && path.resolve(process.argv[1]) === scriptPath) {
  try {
    const result = runCiContractValidation();
    console.log(
      `CI contract valid: ${result.requiredJobs} required jobs, ${result.extendedJobs} scheduled/manual jobs, and ${result.protectedPublishers} protected main-only publisher.`,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
