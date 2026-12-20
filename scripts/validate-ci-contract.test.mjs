import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  approvedWorkflowAction,
  CONTRACT_GATE_LEGS,
  loadCiContractFiles,
  validateCiContract,
  validateSetupOverwriteContract,
} from "./validate-ci-contract.mjs";
import {
  ContractGateArgumentError,
  NOT_RUN,
  parseLegs,
  runContractGates,
  summarize,
} from "./run-contract-gates.mjs";

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const baseline = loadCiContractFiles(repositoryRoot);
const defaultSetupShell = process.platform === "win32" ? "powershell" : "bash";
const powershellCommand =
  process.platform === "win32" ? "powershell.exe" : "pwsh";
const validGrpcAuthSecret = "d".repeat(64);

function setupShellAvailable(shellKind) {
  const result = spawnSync(
    shellKind === "powershell" ? powershellCommand : "bash",
    shellKind === "powershell"
      ? ["-NoProfile", "-Command", "exit 0"]
      : ["--version"],
    { encoding: "utf8" },
  );
  return !result.error && result.status === 0;
}

function yesArguments(shellKind, additional = []) {
  if (process.platform === "win32" && shellKind === "bash") {
    return additional;
  }
  return [shellKind === "powershell" ? "-Yes" : "--yes", ...additional];
}

function withFileChanged(file, update) {
  const files = new Map(baseline);
  files.set(file, update(files.get(file)));
  return files;
}

function withCiJobChanged(jobName, update) {
  return withFileChanged(".github/workflows/ci.yml", (content) => {
    const marker = `\n  ${jobName}:`;
    const start = content.indexOf(marker);
    assert.notEqual(start, -1, `ci.yml must contain ${jobName}`);
    const remainder = content.slice(start + marker.length);
    const nextJob = remainder.search(/\r?\n  [A-Za-z0-9_-]+:\r?\n/);
    const end = nextJob < 0 ? content.length : start + marker.length + nextJob;
    return `${content.slice(0, start)}${update(content.slice(start, end))}${content.slice(end)}`;
  });
}

/**
 * Replace the FIRST occurrence of `current`, declaring how many there are.
 *
 * Mutating one of several occurrences is deliberate here -- blanking one of
 * three deployment-identity paths is a sharper test than blanking all three --
 * but it is only safe while the count is known. `validateCiContract` compares
 * exact counts (`resolves.length !== 3`), so a fixture that grows one extra
 * occurrence makes a single-occurrence replace land on the compliant number:
 * the rule stops firing and the case that asserts an error observes none. That
 * is not hypothetical, it is 4a8c2a8f in scripts/validate-lxc-deploy.test.mjs.
 * `occurrences` pins the shape the call site is relying on, so the fixture
 * changing under it is a loud failure rather than a silent pass.
 *
 * Use `replaceAllRequired` when every occurrence should go.
 */
function replaceRequired(source, current, replacement = "", occurrences = 1) {
  const found = source.split(current).length - 1;
  assert.equal(
    found,
    occurrences,
    `test mutation expected ${occurrences} occurrence(s) of ${JSON.stringify(current)} but found ${found}; replacing the first of a different number can leave a count-based rule satisfied, and the assertion it feeds would then prove nothing`,
  );
  const changed = source.replace(current, replacement);
  assert.notEqual(changed, source, `test mutation must replace: ${current}`);
  return changed;
}

function replaceAllRequired(source, current, replacement = "") {
  const changed = source.replaceAll(current, replacement);
  assert.notEqual(changed, source, `test mutation must replace: ${current}`);
  return changed;
}

function createSetupFixture({
  environment,
  probeExit = 0,
  initializeGit = true,
  shellKind = defaultSetupShell,
} = {}) {
  const temporary = mkdtempSync(path.join(tmpdir(), "srn-setup-safety-"));
  const fixtureRoot = path.join(temporary, "repo");
  const fixtureScripts = path.join(fixtureRoot, "scripts");
  const fixtureBin = path.join(temporary, "bin");
  const environmentFile = path.join(fixtureRoot, ".env");
  const deploymentCapture = path.join(temporary, "deployment-capture.txt");
  mkdirSync(fixtureScripts, { recursive: true });
  mkdirSync(fixtureBin, { recursive: true });
  if (environment !== undefined) {
    writeFileSync(environmentFile, environment);
  }

  let command;
  let setup;
  let commandPrefix;
  if (shellKind === "powershell") {
    setup = path.join(fixtureScripts, "setup.ps1");
    copyFileSync(path.join(repositoryRoot, "scripts", "setup.ps1"), setup);
    command = powershellCommand;
    commandPrefix = ["-NoProfile", "-File", setup];
  } else {
    setup = path.join(fixtureScripts, "setup.sh");
    copyFileSync(path.join(repositoryRoot, "scripts", "setup.sh"), setup);
    command = "bash";
    commandPrefix =
      process.platform === "win32"
        ? [
            "-c",
            'PATH="$PWD/../bin:$PATH"; export PATH; exec bash scripts/setup.sh --yes',
            "setup-fixture",
          ]
        : [setup];
  }

  const docker = path.join(fixtureBin, "docker");
  writeFileSync(
    docker,
    '#!/bin/sh\nif [ "$1" = "compose" ] && [ "$2" = "run" ]; then exit "${FAKE_ASSISTANT_PROBE_EXIT}"; fi\nif [ "$1" = "compose" ] && [ "$2" = "up" ]; then printf "%s|%s\\n" "$SRN_DEPLOY_REVISION" "$SRN_DEPLOY_VERSION" > "$FAKE_DEPLOY_CAPTURE"; fi\nexit 0\n',
  );
  chmodSync(docker, 0o755);
  writeFileSync(
    path.join(fixtureBin, "docker.cmd"),
    [
      "@echo off",
      'if "%1"=="compose" if "%2"=="run" exit /b %FAKE_ASSISTANT_PROBE_EXIT%',
      'if "%1"=="compose" if "%2"=="up" echo %SRN_DEPLOY_REVISION%^|%SRN_DEPLOY_VERSION%>"%FAKE_DEPLOY_CAPTURE%"',
      "exit /b 0",
      "",
    ].join("\r\n"),
  );

  if (initializeGit) {
    writeFileSync(path.join(fixtureRoot, ".gitignore"), ".env*\n");
    execFileSync("git", ["init", "--quiet"], { cwd: fixtureRoot });
    execFileSync("git", ["config", "user.name", "CI Test"], {
      cwd: fixtureRoot,
    });
    execFileSync("git", ["config", "user.email", "ci@example.invalid"], {
      cwd: fixtureRoot,
    });
    execFileSync("git", ["add", "."], { cwd: fixtureRoot });
    execFileSync("git", ["commit", "--quiet", "-m", "fixture"], {
      cwd: fixtureRoot,
    });
  }

  const run = (scriptArguments) =>
    spawnSync(command, [...commandPrefix, ...scriptArguments], {
      cwd: fixtureRoot,
      encoding: "utf8",
      env: {
        ...process.env,
        FAKE_ASSISTANT_PROBE_EXIT: String(probeExit),
        FAKE_DEPLOY_CAPTURE: deploymentCapture,
        PATH: `${fixtureBin}${path.delimiter}${process.env.PATH ?? ""}`,
      },
    });

  return { deploymentCapture, environmentFile, fixtureRoot, run, temporary };
}

test("the repository satisfies the CI production-gate contract", () => {
  assert.deepEqual(validateCiContract(baseline), []);
});

test("normal setup reruns reuse rather than replace production credentials", () => {
  const shell = baseline.get("scripts/setup.sh");
  const powershell = baseline.get("scripts/setup.ps1");
  assert.deepEqual(validateSetupOverwriteContract(shell, powershell), []);

  assert.match(
    validateSetupOverwriteContract(
      shell.replace(
        'if [ "$FORCE_OVERWRITE" -ne 1 ]; then',
        'if [ "$FORCE_OVERWRITE" -eq 1 ]; then',
      ),
      powershell,
    ).join("\n"),
    /scripts\/setup\.sh: missing normal-rerun existing-config guard/,
  );

  assert.match(
    validateSetupOverwriteContract(
      shell,
      powershell.replace("if (-not $ForceOverwrite)", "if ($ForceOverwrite)"),
    ).join("\n"),
    /scripts\/setup\.ps1: missing normal-rerun existing-config guard/,
  );
});

test("normal setup rerun validates and leaves an existing environment byte-for-byte intact", () => {
  const sentinel = `EXISTING_PRODUCTION_CONFIGURATION=true\nASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY=${"a".repeat(64)}\nSYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET=${validGrpcAuthSecret}\n`;
  const fixture = createSetupFixture({ environment: sentinel });

  try {
    const result = fixture.run(
      process.platform === "win32" ? ["-Yes"] : ["--yes"],
    );

    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.match(
      `${result.stdout}\n${result.stderr}`,
      /normal setup reruns never rotate existing secrets/i,
    );
    assert.equal(readFileSync(fixture.environmentFile, "utf8"), sentinel);
    assert.deepEqual(
      readdirSync(fixture.fixtureRoot).filter((entry) =>
        entry.startsWith(".env.bak."),
      ),
      [],
    );
  } finally {
    rmSync(fixture.temporary, { recursive: true, force: true });
  }
});

test("setup stamps a clean checkout with its exact commit before Compose build", () => {
  const sentinel = `EXISTING_PRODUCTION_CONFIGURATION=true\nASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY=${"a".repeat(64)}\nSYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET=${validGrpcAuthSecret}\n`;
  const fixture = createSetupFixture({
    environment: sentinel,
    initializeGit: true,
  });
  try {
    const revision = execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: fixture.fixtureRoot,
      encoding: "utf8",
    }).trim();
    const result = fixture.run(
      process.platform === "win32" ? ["-Yes", "-Up"] : ["--yes", "--up"],
    );
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.equal(
      readFileSync(fixture.deploymentCapture, "utf8").trim(),
      `${revision}|setup-${revision.slice(0, 12)}`,
    );
    assert.equal(readFileSync(fixture.environmentFile, "utf8"), sentinel);
  } finally {
    rmSync(fixture.temporary, { recursive: true, force: true });
  }
});

test("setup refuses a dirty checkout before Compose build without changing the environment", () => {
  const sentinel = `EXISTING_PRODUCTION_CONFIGURATION=true\nASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY=${"b".repeat(64)}\nSYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET=${validGrpcAuthSecret}\n`;
  const fixture = createSetupFixture({
    environment: sentinel,
    initializeGit: true,
  });
  try {
    writeFileSync(
      path.join(fixture.fixtureRoot, "dirty-source.txt"),
      "uncommitted\n",
    );
    const result = fixture.run(
      process.platform === "win32" ? ["-Yes", "-Up"] : ["--yes", "--up"],
    );
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}\n${result.stderr}`, /dirty checkout/i);
    assert.equal(existsSync(fixture.deploymentCapture), false);
    assert.equal(readFileSync(fixture.environmentFile, "utf8"), sentinel);
  } finally {
    rmSync(fixture.temporary, { recursive: true, force: true });
  }
});

test("fresh setup generates exactly one persistent 32-byte assistant pairing key", () => {
  const fixture = createSetupFixture();
  try {
    const result = fixture.run(
      process.platform === "win32" ? ["-Yes"] : ["--yes"],
    );
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const environment = readFileSync(fixture.environmentFile, "utf8");
    const assignments =
      environment.match(
        /^ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY=([0-9a-f]{64})$/gm,
      ) ?? [];
    assert.equal(assignments.length, 1);
    const durableGrpcSecret = environment.match(
      /^SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET=([0-9a-f]{64})$/m,
    );
    const authJwtSecret = environment.match(
      /^AUTH_JWT_SECRET=([0-9a-f]{64})$/m,
    );
    assert.ok(durableGrpcSecret);
    assert.ok(authJwtSecret);
    assert.notEqual(durableGrpcSecret[1], authJwtSecret[1]);
    assert.match(environment, /^ENFORCE_HTTPS_FROM_PROXY=false$/m);
    assert.match(environment, /^APP_BIND_ADDRESS=0\.0\.0\.0$/m);
  } finally {
    rmSync(fixture.temporary, { recursive: true, force: true });
  }
});

test("setup rejects a malformed configured assistant pairing key without changing the environment", () => {
  const sentinel = "ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY=too-short\n";
  const fixture = createSetupFixture({ environment: sentinel });
  try {
    const result = fixture.run(
      process.platform === "win32" ? ["-Yes"] : ["--yes"],
    );
    assert.notEqual(result.status, 0);
    assert.match(
      `${result.stdout}\n${result.stderr}`,
      /exactly 64 hexadecimal characters/i,
    );
    assert.equal(readFileSync(fixture.environmentFile, "utf8"), sentinel);
  } finally {
    rmSync(fixture.temporary, { recursive: true, force: true });
  }
});

test("setup rejects duplicate assistant pairing key assignments as ambiguous", () => {
  const sentinel = `ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY=${"a".repeat(64)}\nASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY=${"b".repeat(64)}\n`;
  const fixture = createSetupFixture({ environment: sentinel });
  try {
    const result = fixture.run(
      process.platform === "win32" ? ["-Yes"] : ["--yes"],
    );
    assert.notEqual(result.status, 0);
    assert.match(
      `${result.stdout}\n${result.stderr}`,
      /assigned more than once/i,
    );
    assert.equal(readFileSync(fixture.environmentFile, "utf8"), sentinel);
  } finally {
    rmSync(fixture.temporary, { recursive: true, force: true });
  }
});

test("intentional full overwrite preserves the existing assistant pairing key", () => {
  const key = "c".repeat(64);
  const fixture = createSetupFixture({
    environment: `EXISTING_PRODUCTION_CONFIGURATION=true\nASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY=${key}\nSYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET=${validGrpcAuthSecret}\n`,
  });
  try {
    const result = fixture.run(
      process.platform === "win32"
        ? ["-Yes", "-ForceOverwrite"]
        : ["--yes", "--force-overwrite"],
    );
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.match(
      readFileSync(fixture.environmentFile, "utf8"),
      new RegExp(`^ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY=${key}$`, "m"),
    );
    assert.match(
      readFileSync(fixture.environmentFile, "utf8"),
      new RegExp(
        `^SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET=${validGrpcAuthSecret}$`,
        "m",
      ),
    );
  } finally {
    rmSync(fixture.temporary, { recursive: true, force: true });
  }
});

test("ordinary setup rerun safely adds one missing key, backs up the keyless environment, and then preserves it", () => {
  const sentinel = "EXISTING_PRODUCTION_CONFIGURATION=true\n";
  const fixture = createSetupFixture({ environment: sentinel });
  try {
    const migration = fixture.run(
      process.platform === "win32" ? ["-Yes"] : ["--yes"],
    );
    assert.equal(migration.status, 0, migration.stderr || migration.stdout);
    const migrated = readFileSync(fixture.environmentFile, "utf8");
    assert.match(
      migrated,
      /^ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY=[0-9a-f]{64}$/m,
    );
    assert.match(
      migrated,
      /^SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET=[0-9a-f]{64}$/m,
    );
    const backups = readdirSync(fixture.fixtureRoot).filter((entry) =>
      entry.startsWith(".env.bak."),
    );
    assert.equal(backups.length, 1);
    assert.equal(
      readFileSync(path.join(fixture.fixtureRoot, backups[0]), "utf8"),
      sentinel,
    );

    const rerun = fixture.run(
      process.platform === "win32" ? ["-Yes"] : ["--yes"],
    );
    assert.equal(rerun.status, 0, rerun.stderr || rerun.stdout);
    assert.equal(readFileSync(fixture.environmentFile, "utf8"), migrated);
  } finally {
    rmSync(fixture.temporary, { recursive: true, force: true });
  }
});

for (const shellKind of ["bash", "powershell"]) {
  test(
    `${shellKind} setup atomically adds one missing durable gRPC key and preserves it on rerun`,
    { skip: !setupShellAvailable(shellKind) },
    () => {
      const sentinel = [
        "# preserve this operator comment exactly",
        "EXISTING_PRODUCTION_CONFIGURATION=true",
        `ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY=${"a".repeat(64)}`,
        "",
      ].join("\n");
      const fixture = createSetupFixture({ environment: sentinel, shellKind });
      const originalMode = statSync(fixture.environmentFile).mode & 0o777;

      try {
        const migration = fixture.run(yesArguments(shellKind));
        assert.equal(migration.status, 0, migration.stderr || migration.stdout);
        const migrated = readFileSync(fixture.environmentFile, "utf8");
        const assignments =
          migrated.match(
            /^SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET=([0-9a-f]{64})$/gm,
          ) ?? [];
        assert.equal(assignments.length, 1);
        assert.match(migrated, /^# preserve this operator comment exactly$/m);
        assert.match(
          migrated,
          new RegExp(
            `^ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY=${"a".repeat(64)}$`,
            "m",
          ),
        );
        assert.equal(
          statSync(fixture.environmentFile).mode & 0o777,
          originalMode,
        );

        const backups = readdirSync(fixture.fixtureRoot).filter((entry) =>
          entry.startsWith(".env.bak."),
        );
        assert.equal(backups.length, 1);
        assert.equal(
          readFileSync(path.join(fixture.fixtureRoot, backups[0]), "utf8"),
          sentinel,
        );

        const rerun = fixture.run(yesArguments(shellKind));
        assert.equal(rerun.status, 0, rerun.stderr || rerun.stdout);
        assert.equal(readFileSync(fixture.environmentFile, "utf8"), migrated);
        assert.equal(
          readdirSync(fixture.fixtureRoot).filter((entry) =>
            entry.startsWith(".env.bak."),
          ).length,
          1,
        );
      } finally {
        rmSync(fixture.temporary, { recursive: true, force: true });
      }
    },
  );

  test(
    `${shellKind} setup rejects an invalid existing durable gRPC key without a partial write`,
    { skip: !setupShellAvailable(shellKind) },
    () => {
      const sentinel = `ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY=${"a".repeat(64)}\nSYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET=too-short\n`;
      const fixture = createSetupFixture({ environment: sentinel, shellKind });
      try {
        const result = fixture.run(yesArguments(shellKind));
        assert.notEqual(result.status, 0);
        assert.match(
          `${result.stdout}\n${result.stderr}`,
          /SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET must be exactly 64 hexadecimal characters/i,
        );
        assert.equal(readFileSync(fixture.environmentFile, "utf8"), sentinel);
        assert.deepEqual(
          readdirSync(fixture.fixtureRoot).filter((entry) =>
            entry.startsWith(".env.bak."),
          ),
          [],
        );
      } finally {
        rmSync(fixture.temporary, { recursive: true, force: true });
      }
    },
  );
}

test("ordinary setup rerun refuses to generate over possible encrypted pairing data", () => {
  const sentinel = "EXISTING_PRODUCTION_CONFIGURATION=true\n";
  const fixture = createSetupFixture({ environment: sentinel, probeExit: 43 });
  try {
    const result = fixture.run(
      process.platform === "win32" ? ["-Yes"] : ["--yes"],
    );
    assert.notEqual(result.status, 0);
    assert.match(
      `${result.stdout}\n${result.stderr}`,
      /pairing file already exists/i,
    );
    assert.equal(readFileSync(fixture.environmentFile, "utf8"), sentinel);
    assert.deepEqual(
      readdirSync(fixture.fixtureRoot).filter((entry) =>
        entry.startsWith(".env.bak."),
      ),
      [],
    );
  } finally {
    rmSync(fixture.temporary, { recursive: true, force: true });
  }
});

test("CI and Pages actions require approved full SHAs and exact version labels", () => {
  for (const [file, actionName] of [
    [".github/workflows/ci.yml", "checkout"],
    [".github/workflows/docs-pages.yml", "checkout"],
  ]) {
    const approved = approvedWorkflowAction(actionName);
    const [immutableUse, version] = approved.split(" # ");
    const action = immutableUse.slice(0, immutableUse.lastIndexOf("@"));

    const mutable = withFileChanged(file, (content) =>
      content.replace(approved, `${action}@${version} # ${version}`),
    );
    assert.match(
      validateCiContract(mutable).join("\n"),
      new RegExp(
        `mutable external action reference ${action.replace("/", "\\/")}@`,
      ),
    );

    const unapproved = withFileChanged(file, (content) =>
      content.replace(approved, `${action}@${"1".repeat(40)} # ${version}`),
    );
    assert.match(
      validateCiContract(unapproved).join("\n"),
      new RegExp(
        `unapproved external action reference ${action.replace("/", "\\/")}@`,
      ),
    );

    const mislabeled = withFileChanged(file, (content) =>
      content.replace(approved, `${immutableUse} # v0.0.0`),
    );
    assert.match(
      validateCiContract(mislabeled).join("\n"),
      /incorrect human version label/,
    );

    const rogue = withFileChanged(file, (content) =>
      content.replace(
        "jobs:\n",
        `jobs:\n  rogue-action:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: evil/example@${"2".repeat(40)} # v1.0.0\n`,
      ),
    );
    assert.match(
      validateCiContract(rogue).join("\n"),
      /unapproved external action reference evil\/example@/,
    );
  }
});

test("continue-on-error is rejected", () => {
  const files = withFileChanged(".github/workflows/ci.yml", (content) =>
    content.replace(
      "timeout-minutes: 12",
      "timeout-minutes: 12\n    continue-on-error: true",
    ),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /forbidden continue-on-error/,
  );
});

test("a missing immutable app install is rejected", () => {
  const files = withFileChanged(".github/workflows/ci.yml", (content) =>
    content.replace(
      "working-directory: app\n        run: yarn install --immutable",
      "working-directory: app\n        run: yarn install",
    ),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /check must perform exactly three immutable workspace installs/,
  );
});

test("the contracts lane cannot drop the production dependency audit", () => {
  const files = withFileChanged(".github/workflows/ci.yml", (content) =>
    content.replace(
      "run: yarn deps:security:production",
      "run: echo dependency-audit-disabled",
    ),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /contracts production dependency audit/,
  );
});

test("the MCP publisher rejects unlocked dependency resolution", () => {
  const files = withFileChanged(".github/workflows/srn-mcp.yml", (content) =>
    content.replace(
      "run: yarn install --immutable",
      "run: npm install --no-package-lock --no-audit --no-fund",
    ),
  );
  const errors = validateCiContract(files).join("\n");
  assert.match(errors, /srn-mcp\.yml: forbidden unlocked npm install/);
  assert.match(errors, /srn-mcp\.yml: forbidden non-Corepack npm install/);
  assert.match(errors, /missing audit immutable root install/);
});

test("the MCP publisher cannot omit immutable installation or production audit", () => {
  let files = withFileChanged(".github/workflows/srn-mcp.yml", (content) =>
    content.replace("run: yarn install --immutable", "run: yarn install"),
  );
  let errors = validateCiContract(files).join("\n");
  assert.match(errors, /srn-mcp\.yml: forbidden non-immutable Yarn install/);
  assert.match(errors, /missing audit immutable root install/);

  files = withFileChanged(".github/workflows/srn-mcp.yml", (content) =>
    content.replace(
      "run: yarn deps:security:production",
      "run: echo production-audit-disabled",
    ),
  );
  errors = validateCiContract(files).join("\n");
  assert.match(errors, /missing audit production dependency audit/);
  assert.match(errors, /production dependency audit must run exactly once/);
});

test("the MCP release fingerprint cannot omit the root lock graph", () => {
  const files = withFileChanged(".github/workflows/srn-mcp.yml", (content) =>
    content.replace("            --path yarn.lock \\\n", ""),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /missing build root lock fingerprint input/,
  );
});

test("MCP packaging and publication depend directly on the exact-SHA audit", () => {
  let files = withFileChanged(".github/workflows/srn-mcp.yml", (content) =>
    content.replace(
      "needs: [audit, build, decide, identity]",
      "needs: [build, decide, identity]",
    ),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /missing package direct audited package fan-in/,
  );

  files = withFileChanged(".github/workflows/srn-mcp.yml", (content) =>
    content
      .replace(
        "needs: [impact, audit, build, decide, identity, package, smoke]",
        "needs: [impact, build, decide, identity, package, smoke]",
      )
      .replace(" && needs.audit.result == 'success'", ""),
  );
  const errors = validateCiContract(files).join("\n");
  assert.match(errors, /missing release direct audited publication fan-in/);
  assert.match(errors, /missing release successful audit publication gate/);
});

test("a missing backup and restore drill is rejected", () => {
  const files = withFileChanged(".github/workflows/ci.yml", (content) =>
    content.replace(
      "run: yarn ops:backup-restore",
      "run: echo restore-disabled",
    ),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /container-smoke backup and restore drill/,
  );
});

test("container CI cannot drop exact immutable deployment acceptance", () => {
  for (const [current, replacement, expected] of [
    [
      "node scripts/resolve-deployment-identity.mjs",
      "node scripts/identity-disabled.mjs",
      /container-smoke clean checkout identity resolution/,
    ],
    [
      "SRN_DEPLOY_REVISION=${{ github.sha }}",
      "SRN_DEPLOY_REVISION=unknown",
      /container-smoke must pass the revision build argument to both images, found 1/,
    ],
    [
      "org.opencontainers.image.revision",
      "org.opencontainers.image.disabled",
      /container-smoke live OCI revision assertion/,
    ],
    [
      "cmp artifacts-app-deployment.json artifacts-server-deployment.json",
      "echo marker-compare-disabled",
      /container-smoke byte-equal app\/server marker assertion/,
    ],
    [
      "node scripts/verify-deployment-identity.mjs",
      "node scripts/identity-disabled.mjs",
      /container-smoke same-origin app\/server deployment acceptance/,
    ],
  ]) {
    const files = withFileChanged(".github/workflows/ci.yml", (content) =>
      content.replace(current, replacement),
    );
    assert.match(validateCiContract(files).join("\n"), expected);
  }
});

test("all setup start paths must resolve and verify immutable deployment identity", () => {
  const shell = baseline.get("scripts/setup.sh");
  const powershell = baseline
    .get("scripts/setup.ps1")
    .replace(/\r?\n/g, "\r\n");
  assert.match(
    validateSetupOverwriteContract(
      // One of the three paths, not all three: setup.sh spells two of them at
      // this indentation and the third elsewhere.
      replaceRequired(shell, "      resolve_clean_deployment_revision", "", 2),
      powershell,
    ).join("\n"),
    /every one of the three build\/start paths must resolve and verify deployment identity/,
  );
  assert.match(
    validateSetupOverwriteContract(
      shell,
      replaceRequired(
        powershell,
        "      try { Assert-StartedDeploymentIdentity -Revision $deploymentRevision } catch { Write-Err $_.Exception.Message; exit 1 }",
        "",
        2,
      ),
    ).join("\n"),
    /every one of the three build\/start paths must resolve and verify deployment identity/,
  );
});

test("the required stack cannot skip encrypted two-editor convergence", () => {
  // replaceAll, not replace: more than one container step now passes
  // `-e REQUIRE_GATEWAY=1`, so flipping only the first would leave the fragment
  // present elsewhere and this assertion would pass against a disabled drill.
  const files = withFileChanged(".github/workflows/ci.yml", (content) =>
    content.replaceAll("-e REQUIRE_GATEWAY=1", "-e REQUIRE_GATEWAY=0"),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /container-smoke required realtime gateway mode/,
  );
});

test("disabling EITHER realtime drill alone is caught, not just both", () => {
  // The hole the count rule closes. `-e REQUIRE_GATEWAY=1` gained a second
  // occurrence during t92, and a presence rule cannot tell two copies from
  // one: turning the flag off on a single step left the other copy satisfying
  // the rule, so the validator passed while that drill downgraded itself to a
  // skip and exited 0 against an unreachable stack.
  const workflow = readFileSync(
    path.join(repositoryRoot, ".github/workflows/ci.yml"),
    "utf8",
  );
  assert.equal(workflow.split("-e REQUIRE_GATEWAY=1").length - 1, 2);

  for (const occurrence of [0, 1]) {
    const files = withFileChanged(".github/workflows/ci.yml", (content) => {
      let seen = -1;
      return content.replaceAll("-e REQUIRE_GATEWAY=1", (match) => {
        seen += 1;
        return seen === occurrence ? "-e REQUIRE_GATEWAY=0" : match;
      });
    });
    assert.match(
      validateCiContract(files).join("\n"),
      /container-smoke must apply the required realtime gateway mode on both the convergence and the mint-boundary drills exactly 2 times, found 1/,
    );
  }
});

test("the required stack cannot skip the realtime mint boundary drill", () => {
  // The script existed and worked for a whole wave while no workflow ran it,
  // which is the same shape as a contract pointing at the wrong file: present,
  // green, protecting nothing.
  for (const [current, replacement, expected] of [
    [
      "packages/websocket-gateway/e2e/realtime.e2e.mjs",
      "packages/websocket-gateway/e2e/disabled.e2e.mjs",
      /container-smoke realtime mint boundary and Redis push drill/,
    ],
    // Both origins are load-bearing: drop the loopback one and the internal
    // mint legs silently downgrade to `skip` while the script still exits 0.
    [
      "-e GATEWAY_INTERNAL_HTTP=http://127.0.0.1:3000",
      "-e GATEWAY_INTERNAL_HTTP=",
      /container-smoke loopback origin for the internal mint legs/,
    ],
    [
      "-e GATEWAY_HTTP=http://app:8080",
      "-e GATEWAY_HTTP=http://127.0.0.1:3000",
      /container-smoke public front door origin for the refused-mint leg/,
    ],
  ]) {
    const files = withFileChanged(".github/workflows/ci.yml", (content) => {
      assert.ok(content.includes(current));
      return content.replace(current, replacement);
    });
    assert.match(validateCiContract(files).join("\n"), expected);
  }
});

test("the required stack cannot skip the cross-device realtime push round trip", () => {
  const files = withFileChanged(".github/workflows/ci.yml", (content) =>
    content.replaceAll("e2e/push-roundtrip.e2e.mjs", "e2e/disabled.e2e.mjs"),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /container-smoke cross-device realtime push round trip/,
  );
});

test("a job that runs yarn inside server must install server dependencies first", () => {
  // The defect this catches: container-smoke ran five host-side server drills
  // having installed only the root workspace, so its first one died on
  // "Required package missing from disk ... ws@virtual:...#npm:8.22.0" and
  // every server-side step after it was skipped. Both halves are mutated: a
  // missing install, and an install that runs after the drills it exists for.
  const installStep = [
    "      - name: Install server dependencies immutably",
    "        working-directory: server",
    "        run: yarn install --immutable",
    "",
  ].join("\n");

  const missing = withCiJobChanged("container-smoke", (job) =>
    replaceRequired(job, installStep),
  );
  assert.match(
    validateCiContract(missing).join("\n"),
    /container-smoke runs yarn inside server without installing server dependencies immutably/,
  );

  const late = withCiJobChanged(
    "container-smoke",
    (job) => `${replaceRequired(job, installStep)}${installStep}`,
  );
  assert.match(
    validateCiContract(late).join("\n"),
    /container-smoke must install server dependencies immutably before its first server yarn step/,
  );
});

test("the realtime push round trip must run under both the default and the gRPC service proxies", () => {
  // Dropping only the second run leaves the fragment present, so a
  // presence-only rule would pass. The count rule is what catches it.
  const files = withFileChanged(".github/workflows/ci.yml", (content) =>
    content.replace(
      `      - name: Verify the realtime push round trip under gRPC proxies
        working-directory: server
        env:
          REQUIRE_GATEWAY: "1"
          BASE: http://127.0.0.1:3001
          WS_BASE: ws://127.0.0.1:3001
        run: >-
          yarn workspace @standard-red-notes/websocket-gateway node
          e2e/push-roundtrip.e2e.mjs
`,
      "",
    ),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /realtime push round trip under both the default and the gRPC service proxies exactly 2 times, found 1/,
  );
});

test("the required stack cannot skip the oversized SYNC_ITEMS result drill", () => {
  for (const [current, replacement, expected] of [
    [
      "e2e/sync-items-oversized.e2e.mjs",
      "e2e/disabled.e2e.mjs",
      /container-smoke oversized committed SYNC_ITEMS result drill/,
    ],
    [
      'REQUIRE_SYNC_ITEMS: "1"',
      'REQUIRE_SYNC_ITEMS: "0"',
      /container-smoke required worker-lane SYNC_ITEMS negotiation/,
    ],
  ]) {
    const files = withFileChanged(".github/workflows/ci.yml", (content) =>
      content.replace(current, replacement),
    );
    assert.match(validateCiContract(files).join("\n"), expected);
  }
});

test("the required stack cannot skip two members saving one shared note over the socket sync lane", () => {
  // The same drill also runs earlier in the job without the flag, where an
  // un-negotiated lane is a skip. Dropping the flag, or the run that carries
  // it, leaves that earlier run in place and every save in it on HTTP.
  for (const [current, replacement] of [
    [
      "e2e/collab-end-to-end.e2e.mjs --require-sync-items",
      "e2e/collab-end-to-end.e2e.mjs",
    ],
    [
      "e2e/collab-end-to-end.e2e.mjs --require-sync-items",
      "e2e/disabled.e2e.mjs --require-sync-items",
    ],
  ]) {
    const files = withFileChanged(".github/workflows/ci.yml", (content) => {
      assert.equal(content.split(current).length - 1, 1);
      return content.replace(current, replacement);
    });
    assert.match(
      validateCiContract(files).join("\n"),
      /container-smoke two members saving one shared-vault note over the socket sync lane/,
    );
  }
});

test("the oversized SYNC_ITEMS drill cannot run without the gRPC service proxy phase", () => {
  const files = withFileChanged(".github/workflows/ci.yml", (content) =>
    content.replace(
      "echo 'SERVICE_PROXY_TYPE=grpc' >> \"$GITHUB_ENV\"",
      "echo 'SERVICE_PROXY_TYPE=' >> \"$GITHUB_ENV\"",
    ),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /container-smoke gRPC service proxy phase switch/,
  );
});

test("the gRPC phase must follow hardening and precede publication", () => {
  // Hoisting the switch above the hardening step would harden a stack that is
  // no longer the one the default drills ran against.
  const grpcPhase = `      - name: Switch the stack to gRPC service proxies
        run: echo 'SERVICE_PROXY_TYPE=grpc' >> "$GITHUB_ENV"
`;
  const files = withFileChanged(".github/workflows/ci.yml", (content) => {
    assert.ok(content.includes(grpcPhase));
    return content
      .replace(grpcPhase, "")
      .replace(
        "      - name: Verify image and live-container hardening\n",
        `${grpcPhase}      - name: Verify image and live-container hardening\n`,
      );
  });
  const errors = validateCiContract(files).join("\n");
  assert.match(
    errors,
    /must finish live-container hardening under the default service proxies before the gRPC phase/,
  );
});

test("the gRPC browser sign-in cannot be silently disarmed", () => {
  // `validateSession` runs on EVERY authenticated request and, over gRPC, has no
  // HTTP fallback — yet every other browser step in the job runs under the
  // default HTTP proxies. This drill is the only one that signs in through the
  // real client while the switch is on, so each way of neutering it has to fail.
  for (const [current, replacement, expected] of [
    [
      "tests/grpc-auth-session.spec.ts",
      "tests/app-opens.spec.ts",
      /gRPC-phase browser sign-in drill exactly 1 times, found 0/,
    ],
    [
      "--report e2e/artifacts/playwright-grpc-auth.json --min-expected 1 --max-skipped 0",
      "--report e2e/artifacts/playwright-grpc-auth.json --min-expected 0 --max-skipped 9",
      /container-smoke zero-skip gRPC sign-in report assertion/,
    ],
    [
      "grep -cx 'SERVICE_PROXY_TYPE=grpc'",
      "grep -c 'SERVICE_PROXY_TYPE'",
      /live assertion that the gateway really took the gRPC branch/,
    ],
  ]) {
    const files = withFileChanged(".github/workflows/ci.yml", (content) => {
      assert.ok(content.includes(current));
      return content.replace(current, replacement);
    });
    assert.match(validateCiContract(files).join("\n"), expected);
  }
});

test("the gRPC browser sign-in cannot run outside the gRPC phase", () => {
  // Hoisted above the recreate it would sign in against the default HTTP
  // proxies and prove nothing, while every presence rule stayed green.
  const signIn = `      - name: Verify a browser sign-in and note round trip over the socket sync lane
        working-directory: e2e
        env:
          PLAYWRIGHT_JSON_OUTPUT_FILE: artifacts/playwright-grpc-auth.json
        run: npx playwright test tests/grpc-auth-session.spec.ts --project=chromium --reporter=list,json
`;
  const files = withFileChanged(".github/workflows/ci.yml", (content) => {
    assert.ok(content.includes(signIn));
    return content
      .replace(signIn, "")
      .replace(
        "      - name: Switch the stack to gRPC service proxies\n",
        `${signIn}      - name: Switch the stack to gRPC service proxies\n`,
      );
  });
  assert.match(
    validateCiContract(files).join("\n"),
    /must assert the live gRPC proxy configuration, then sign in through the browser, then reject a skipped sign-in/,
  );
});

function withOccurrenceChanged(file, fragment, occurrence, replacement) {
  return withFileChanged(file, (content) => {
    let seen = -1;
    return content.replaceAll(fragment, (match) => {
      seen += 1;
      return seen === occurrence ? replacement : match;
    });
  });
}

test("the Firefox and Chromium engine check cannot be silently disarmed", () => {
  // `firefox` sat in playwright.config.ts for months while every per-push
  // browser step said `--project=chromium`, and two Firefox-only defects reached
  // the owner's browser under an all-green pipeline. Each way of taking Firefox
  // back out of either the engine or concurrent-sync step has to be refused.
  for (const [current, replacement, expected, occurrences = 1] of [
    [
      "--project=firefox --project=chromium --reporter=list,json",
      "--project=chromium --reporter=list,json",
      /container-smoke must apply the engine and concurrent sync checks in both Firefox and Chromium exactly 3 times, found 2/,
      3,
    ],
    [
      "playwright install --with-deps chromium firefox\n",
      "playwright install --with-deps chromium\n",
      /container-smoke must apply the installation of Playwright's Firefox beside Chromium exactly 1 times, found 0/,
    ],
    [
      "--min-expected-in firefox=6",
      "--min-expected-in firefox=0",
      /container-smoke must apply the floor on the engine tests that passed in Firefox exactly 2 times, found 1/,
      2,
    ],
    [
      "--min-expected-in chromium=6",
      "--min-expected-in chromium=0",
      /container-smoke must apply the floor on the engine tests that passed in Chromium exactly 2 times, found 1/,
      2,
    ],
    [
      "--report e2e/artifacts/playwright-engines.json",
      "--report e2e/artifacts/playwright-smoke.json",
      /container-smoke must apply the Firefox and Chromium engine report written and then verified exactly 2 times, found 1/,
    ],
    [
      "PLAYWRIGHT_JSON_OUTPUT_FILE: artifacts/playwright-engines.json",
      "PLAYWRIGHT_JSON_OUTPUT_FILE: artifacts/playwright-smoke.json",
      /container-smoke must apply the Firefox and Chromium engine report written and then verified exactly 2 times, found 1/,
    ],
  ]) {
    assert.equal(
      baseline.get(".github/workflows/ci.yml").split(current).length - 1,
      occurrences,
      current,
    );
    for (let occurrence = 0; occurrence < occurrences; occurrence++) {
      const files = withOccurrenceChanged(
        ".github/workflows/ci.yml",
        current,
        occurrence,
        replacement,
      );
      assert.match(validateCiContract(files).join("\n"), expected);
    }
  }
});

test("neither engine step can lose one of its two specs", () => {
  // The pair occurs twice: Playwright's Firefox and Chromium, then stock
  // Firefox. Dropping a spec from EITHER step alone has to be caught, which a
  // presence rule over the job could not do.
  const pair =
    "tests/reduced-motion-mermaid-layout.spec.ts tests/socket-lane-file-download.spec.ts";
  assert.equal(
    baseline.get(".github/workflows/ci.yml").split(pair).length - 1,
    2,
  );
  for (const occurrence of [0, 1]) {
    for (const survivor of [
      "tests/reduced-motion-mermaid-layout.spec.ts",
      "tests/socket-lane-file-download.spec.ts",
    ]) {
      const files = withOccurrenceChanged(
        ".github/workflows/ci.yml",
        pair,
        occurrence,
        survivor,
      );
      assert.match(
        validateCiContract(files).join("\n"),
        /container-smoke must apply the Mermaid layout and socket file lane specs, together, in the engine check and in the stock Firefox check exactly 2 times, found 1/,
      );
    }
  }
});

test("a commented-out engine check does not count as one", () => {
  // The presence rules in this file read comments too, so a step that has been
  // commented out still "contains" every fragment of itself. These rules count
  // on the block with its comments removed.
  const active =
    "          --project=firefox --project=chromium --reporter=list,json\n";
  const files = withFileChanged(".github/workflows/ci.yml", (content) => {
    assert.equal(content.split(active).length - 1, 2);
    return content.replace(active, `          # ${active.trimStart()}`);
  });
  assert.match(
    validateCiContract(files).join("\n"),
    /container-smoke must apply the engine and concurrent sync checks in both Firefox and Chromium exactly 3 times, found 2/,
  );
});

test("the stock Firefox check can neither be made unable to fail nor able to block on a missing browser", () => {
  // Its three outcomes are the design: no browser and an undrivable browser
  // are warnings, a browser that was driven and showed the app wrong fails the
  // job. Remove the preflight and the only safe choices left are to ignore its
  // failures or to let a runner image update block publication.
  for (const [current, replacement, expected] of [
    [
      "node helpers/stock-firefox-preflight.mjs",
      "true",
      /container-smoke must apply the preflight that tells a stock Firefox that cannot be driven from one that shows the app wrong exactly 1 times, found 0/,
    ],
    [
      "--project=stock-firefox --reporter=list,json",
      "--project=firefox --reporter=list,json",
      /container-smoke must apply the engine check in the runner's stock Firefox exactly 1 times, found 0/,
    ],
    [
      "if: steps.stock_firefox.outputs.ran == 'true'",
      "if: always()",
      /container-smoke must apply the stock Firefox report assertion bound to the check having run exactly 1 times, found 0/,
    ],
    [
      "--min-expected-in stock-firefox=6",
      "--min-expected-in stock-firefox=0",
      /container-smoke must apply the floor on the engine tests that passed in stock Firefox exactly 1 times, found 0/,
    ],
    [
      "--report e2e/artifacts/playwright-stock-firefox.json",
      "--report e2e/artifacts/playwright-engines.json",
      /container-smoke must apply the stock Firefox engine report written and then verified exactly 2 times, found 1/,
    ],
  ]) {
    const files = withFileChanged(".github/workflows/ci.yml", (content) => {
      assert.equal(content.split(current).length - 1, 1, current);
      return content.replace(current, replacement);
    });
    assert.match(validateCiContract(files).join("\n"), expected);
  }
});

test("the engine checks cannot run before the stack, out of order, or after publication", () => {
  const ordering =
    /must start the stack, run the Firefox and Chromium engine check, reject an incomplete one, and only then run and verify the stock Firefox check, all before publication/;
  const stepStart = (content, name) => {
    const marker = `      - name: ${name}\n`;
    assert.equal(content.split(marker).length - 1, 1, name);
    return content.indexOf(marker);
  };
  const engineCheck =
    "Verify Mermaid layout and socket file downloads in Firefox and Chromium";
  const engineVerify =
    "Reject a skipped, incomplete or Firefox-less engine check";
  const stockCheck =
    "Run the same engine check in the runner's stock Firefox when it can be driven";
  const stockVerify = "Reject a skipped or incomplete stock Firefox check";

  // Moves the four steps, as one block, to just before `beforeStep`.
  const withEngineBlockBefore = (beforeStep) =>
    withFileChanged(".github/workflows/ci.yml", (content) => {
      const start = content.lastIndexOf(
        "      # FIREFOX, AND REDUCED MOTION.",
        stepStart(content, engineCheck),
      );
      const end = stepStart(content, "Verify MariaDB backup and restore");
      assert.ok(start > 0 && end > start);
      const block = content.slice(start, end);
      const without = content.slice(0, start) + content.slice(end);
      const target = stepStart(without, beforeStep);
      return without.slice(0, target) + block + without.slice(target);
    });

  // Before the stack exists there is nothing to open. (The image build is the
  // nearest step ahead of the stack whose name only this job has.)
  assert.match(
    validateCiContract(withEngineBlockBefore("Build hardened app image")).join(
      "\n",
    ),
    ordering,
  );
  // After the images have been exported, a red check can no longer stop them.
  assert.match(
    validateCiContract(withEngineBlockBefore("Collect stack diagnostics")).join(
      "\n",
    ),
    ordering,
  );

  // The verifier ahead of the run it verifies reads the previous run's absence.
  const swapped = (first, second) =>
    withFileChanged(".github/workflows/ci.yml", (content) =>
      content
        .replace(`- name: ${first}\n`, "- name: <held>\n")
        .replace(`- name: ${second}\n`, `- name: ${first}\n`)
        .replace("- name: <held>\n", `- name: ${second}\n`),
    );
  assert.match(
    validateCiContract(swapped(engineCheck, engineVerify)).join("\n"),
    ordering,
  );
  // Playwright's own Firefox is the gate: the stock check may not run ahead of
  // it, where its failure would stop the gate from reporting.
  assert.match(
    validateCiContract(swapped(engineVerify, stockCheck)).join("\n"),
    ordering,
  );
  assert.match(
    validateCiContract(swapped(stockCheck, stockVerify)).join("\n"),
    ordering,
  );
});

test("the Mermaid layout spec cannot stop asking what was missed", () => {
  // Every measurement that declared the defect fixed was taken in a browser
  // that was not in reduced-motion mode. Turning the mode on is half of it; the
  // other half is asking the page, which is the only thing that noticed when
  // the runner's option was silently ignored over WebDriver BiDi.
  for (const [current, replacement, expected] of [
    [
      "reducedMotion: 'reduce'",
      "reducedMotion: 'no-preference'",
      /missing reduced motion turned on for the page/,
    ],
    [
      "matchMedia('(prefers-reduced-motion: reduce)').matches",
      "true",
      /missing question to the page whether reduced motion is really on/,
    ],
    [
      "expect(motion.reduce,",
      "void (motion.reduce,",
      /missing assertion that the page is in reduced-motion mode/,
    ],
    [
      "expect.soft(layout.viewBox.w,",
      "void (layout.viewBox.w,",
      /missing assertion on the diagram's natural width/,
    ],
    [
      "expect.soft(layout.viewBox.h,",
      "void (layout.viewBox.h,",
      /missing assertion on the diagram's natural height/,
    ],
    [
      "expect.soft(layout.scale,",
      "void (layout.scale,",
      /missing assertion on the painted scale/,
    ],
    [
      "expect.soft(arrow.endGap,",
      "void (arrow.endGap,",
      /missing assertion that each arrow ends on a box/,
    ],
    [
      "expect.soft(label.spill,",
      "void (label.spill,",
      /missing assertion that each label fits the slot sized for it/,
    ],
  ]) {
    const files = withFileChanged(
      "e2e/tests/reduced-motion-mermaid-layout.spec.ts",
      (content) => {
        assert.ok(content.includes(current), current);
        return content.split(current).join(replacement);
      },
    );
    assert.match(validateCiContract(files).join("\n"), expected);
  }
});

test("the socket file lane spec cannot fall back to checking only the bytes", () => {
  // On the build before the fix, Firefox reported a 16 KiB file downloaded with
  // the right SHA-256 while the lane had delivered none of it: the client fell
  // back to HTTP. A spec that kept only the byte comparison would be green
  // there, so the lane's own account of the download is pinned, line by line.
  for (const [current, replacement, expected] of [
    [
      "expect.soft(lane.outcome,",
      "void (lane.outcome,",
      /missing assertion on the lane's own outcome for each download/,
    ],
    [
      "toBe('completed')",
      "toBeDefined()",
      /missing requirement that the lane answered completed/,
    ],
    [
      ".soft(lane.deliveredBytes,",
      ".soft(lane.declaredSize,",
      /missing assertion that the lane delivered every encrypted byte/,
    ],
    [
      ".toBe(lane.declaredSize)",
      ".toBeGreaterThanOrEqual(0)",
      /missing comparison of the delivered bytes with the size that was asked for/,
    ],
    [
      "expect.soft(httpDownloads.slice(before),",
      "void (httpDownloads.slice(before),",
      /missing assertion that no HTTP download stood in for the lane/,
    ],
    [
      "expect.soft(download.sha256,",
      "void (download.sha256,",
      /missing comparison of the downloaded bytes with the uploaded ones/,
    ],
    [
      ".poll(() => fileLaneNegotiated(reader.page),",
      ".poll(() => true,",
      /missing requirement that the lane was negotiated, as a failure and not a skip/,
    ],
  ]) {
    const files = withFileChanged(
      "e2e/tests/socket-lane-file-download.spec.ts",
      (content) => {
        assert.ok(content.includes(current), current);
        return content.split(current).join(replacement);
      },
    );
    assert.match(validateCiContract(files).join("\n"), expected);
  }
});

test("neither Firefox spec can be skipped for an engine, and neither may be retried", () => {
  for (const specPath of [
    "e2e/tests/reduced-motion-mermaid-layout.spec.ts",
    "e2e/tests/socket-lane-file-download.spec.ts",
  ]) {
    for (const marker of [
      "test.skip(",
      "test.fixme(",
      "test.fail(",
      "test.describe.only(",
    ]) {
      const files = withFileChanged(
        specPath,
        (content) =>
          `${content}\n${marker}({ browserName }) => browserName === 'firefox', 'later')\n`,
      );
      assert.match(
        validateCiContract(files).join("\n"),
        new RegExp(
          `${specPath.replaceAll(".", "\\.")}: must not use ${marker
            .replace("test.describe", "")
            .slice(0, -1)
            .replaceAll(".", "\\.")}`,
        ),
      );
    }
  }

  // The download defect was a race. A retry turns a race into `flaky`, and
  // `flaky` into something people stop reading.
  for (const [current, replacement, expected] of [
    [
      "retries: 0,",
      "retries: 2,",
      /missing zero-retry Playwright configuration/,
    ],
    [
      "firefoxUserPrefs: { 'ui.prefersReducedMotion': STOCK_FIREFOX_REDUCED_MOTION }",
      "firefoxUserPrefs: {}",
      /missing reduced motion set by preference in the stock Firefox project/,
    ],
  ]) {
    const files = withFileChanged("e2e/playwright.config.ts", (content) => {
      assert.equal(content.split(current).length - 1, 1, current);
      return content.replace(current, replacement);
    });
    assert.match(validateCiContract(files).join("\n"), expected);
  }
});

test("the socket lane sign-in cannot stop confirming it got a cookie session", () => {
  // THE WHOLE POINT OF THE STEP. Under `E2E_TESTING=true` auth forces legacy
  // header-based sessions, and the entire e2e suite historically ran that way —
  // the one configuration in which a cookie-session defect cannot occur. The
  // socket lanes shipped unable to authenticate a cookie session at all, and the
  // suite stayed green throughout. The step alone cannot tell the two apart; the
  // spec's per-run confirmation is what can, so dropping EITHER leg has to fail,
  // not just dropping both.
  for (const [current, replacement, expected] of [
    [
      "SESSION_ROUTES.register",
      "SESSION_ROUTES.signIn",
      /session-type confirmation of the registering context exactly 1 time\(s\), found 0/,
    ],
    [
      "SESSION_ROUTES.signIn",
      "SESSION_ROUTES.register",
      /session-type confirmation of the second, signing-in context exactly 1 time\(s\), found 0/,
    ],
    [
      "await expectCookieBasedSession(",
      "await Promise.resolve(",
      /session-type confirmation on both the register and the sign-in leg exactly 2 time\(s\), found 1/,
    ],
  ]) {
    const files = withFileChanged(
      "e2e/tests/grpc-auth-session.spec.ts",
      (content) => {
        assert.ok(content.includes(current));
        return content.replace(current, replacement);
      },
    );
    assert.match(validateCiContract(files).join("\n"), expected);
  }
});

test("the cookie-session confirmation cannot lose the facts that define one", () => {
  // Each fragment is a wire fact fixed in auth source. Weakening any one of them
  // leaves a confirmation that would also pass against a legacy header session,
  // which is the same as having none.
  for (const [current, replacement, expected] of [
    [
      "const COOKIE_SESSION_TOKEN_VERSION = '2'",
      "const COOKIE_SESSION_TOKEN_VERSION = '1'",
      /missing cookie-session access-token version prefix/,
    ],
    [
      "const ACCESS_TOKEN_COOKIE_PREFIX = 'access_token_'",
      "const ACCESS_TOKEN_COOKIE_PREFIX = 'token_'",
      /missing cookie name auth's cookie branch reads/,
    ],
    [
      "httpOnlyAccessTokenCookie",
      "anyAccessTokenCookie",
      /missing HttpOnly access-token cookie assertion/,
    ],
    [
      "legacyTokenBody",
      "unusedBodyShape",
      /missing refusal of the legacy header-session body shape/,
    ],
  ]) {
    const files = withFileChanged("e2e/helpers/session.ts", (content) => {
      assert.ok(content.includes(current));
      return content.split(current).join(replacement);
    });
    assert.match(validateCiContract(files).join("\n"), expected);
  }
});

test("the socket SYNC_ITEMS lane cannot lose either half of its secret", () => {
  // The gateway signs durable sync commands, the syncing-server verifies them,
  // and before the entrypoint projection the secret reached only the verifier.
  // The symptom is not an error: SYNC_ITEMS is silently withheld from the
  // negotiated operations and clients sync over HTTP, so a step that claims to
  // exercise the lane tests something else. Both halves have to be pinned,
  // because either one alone leaves the lane shut.
  const stackless = withFileChanged(".github/workflows/ci.yml", (content) => {
    const loop =
      "ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET; do";
    assert.equal(content.split(loop).length - 1, 3);
    return content.replace(loop, "ASSISTANT_SUBSCRIPTION_ENCRYPTION_KEY; do");
  });
  assert.match(
    validateCiContract(stackless).join("\n"),
    /every disposable stack must mint SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET; 3 stack configurations but 2 mint it/,
  );

  const unprojected = withFileChanged(
    "server/docker/docker-entrypoint.sh",
    (content) => {
      const projection =
        'export API_GATEWAY_SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET="${SYNCING_SERVER_INTERNAL_GRPC_AUTH_SECRET:-}"';
      assert.ok(content.includes(projection));
      return content.replace(projection, "");
    },
  );
  assert.match(
    validateCiContract(unprojected).join("\n"),
    /missing projection of the internal gRPC auth secret into the api-gateway env/,
  );
});

test("the real-Redis collaboration tombstone suite cannot stop running", () => {
  // The suite is `describe.skipIf` behind SRN_COLLAB_REDIS_HOST, so removing
  // the env var does not fail anything: vitest reports a skip and the job stays
  // green. That is the exact failure mode the rule exists for.
  for (const [current, replacement, expected] of [
    [
      "test/collaborationTombstone.redis.test.ts",
      "test/disabled.test.ts",
      /check must contain exactly 1 active real-Redis collaboration tombstone suite, found 0/,
    ],
    [
      "SRN_COLLAB_REDIS_HOST: 127.0.0.1",
      "SRN_COLLAB_REDIS_HOST_DISABLED: 127.0.0.1",
      /check must contain exactly 1 active opt-in host that un-skips the tombstone suite, found 0/,
    ],
    [
      'SRN_COLLAB_REDIS_PORT: "6396"',
      'SRN_COLLAB_REDIS_PORT: ""',
      /check must contain exactly 1 active throwaway Redis port for that suite, found 0/,
    ],
  ]) {
    const files = withFileChanged(".github/workflows/ci.yml", (content) => {
      assert.ok(content.includes(current));
      return content.replace(current, replacement);
    });
    assert.match(validateCiContract(files).join("\n"), expected);
  }
});

test("a commented-out tombstone step cannot satisfy the contract", () => {
  // Comments are stripped before counting, so commenting the step out reads as
  // absent rather than as an active step.
  const files = withFileChanged(".github/workflows/ci.yml", (content) =>
    content.replace(
      "            test/collaborationTombstone.redis.test.ts",
      "            # test/collaborationTombstone.redis.test.ts",
    ),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /check must contain exactly 1 active real-Redis collaboration tombstone suite, found 0/,
  );
});

test("coordinated checks cannot run before the workspaces are built", () => {
  // api-gateway and home-server typecheck against the websocket-gateway's
  // EMITTED `dist/gateway.d.ts`, which is gitignored. Drop or reorder the build
  // and `tsc` still exits 0 against stale or absent declarations, so the order
  // is the only thing making a green check mean anything.
  const serverBuild = `      - name: Build server workspaces
        working-directory: server
        run: yarn build
`;
  const expected =
    /check must build the app and server workspaces before running coordinated checks/;

  const dropped = withFileChanged(".github/workflows/ci.yml", (content) => {
    assert.ok(content.includes(serverBuild));
    return content.replace(serverBuild, "");
  });
  assert.match(validateCiContract(dropped).join("\n"), expected);

  const reordered = withFileChanged(".github/workflows/ci.yml", (content) =>
    content.replace(serverBuild, "").replace(
      `      - name: Run coordinated checks
        run: yarn check
`,
      `      - name: Run coordinated checks
        run: yarn check
${serverBuild}`,
    ),
  );
  assert.match(validateCiContract(reordered).join("\n"), expected);

  const appDropped = withFileChanged(".github/workflows/ci.yml", (content) =>
    content.replace("run: yarn build:all", "run: echo app-build-disabled"),
  );
  assert.match(validateCiContract(appDropped).join("\n"), expected);
});

test("the websocket gateway cannot fall back out of the server lint gate", () => {
  // `yarn workspaces foreach -ptA run lint` SKIPS a workspace with no `lint`
  // script instead of failing, which is how this package's realtime sources sat
  // outside eslint entirely. Removing the script must be caught, not skipped.
  for (const [mutate, expected] of [
    [
      (pkg) => {
        delete pkg.scripts.lint;
        return pkg;
      },
      /websocket-gateway\/package\.json: lint script must be "eslint src test"/,
    ],
    [
      (pkg) => {
        pkg.scripts.lint = "eslint src";
        return pkg;
      },
      /websocket-gateway\/package\.json: lint script must be "eslint src test"/,
    ],
    [
      (pkg) => {
        delete pkg.scripts["lint:fix"];
        return pkg;
      },
      /websocket-gateway\/package\.json: lint:fix script must be "eslint src test --fix"/,
    ],
  ]) {
    const files = withFileChanged(
      "server/packages/websocket-gateway/package.json",
      (content) => JSON.stringify(mutate(JSON.parse(content)), null, 2),
    );
    assert.match(validateCiContract(files).join("\n"), expected);
  }
});

test("the required stack cannot skip durable email queue and delivery integration", () => {
  for (const [command, replacement, expected] of [
    [
      "yarn test:email-redis:compose",
      "echo disabled-email-redis-integration",
      /container-smoke required durable email queue integration/,
    ],
    [
      "yarn test:email-delivery:compose",
      "echo disabled-email-delivery-integration",
      /container-smoke required queued SMTP delivery integration/,
    ],
  ]) {
    const files = withFileChanged(".github/workflows/ci.yml", (content) =>
      content.replace(command, replacement),
    );
    assert.match(validateCiContract(files).join("\n"), expected);
  }
});

test("the disposable stack preserves server runtime logs on failure", () => {
  const files = withFileChanged(".github/workflows/ci.yml", (content) =>
    content.replace(
      "docker compose cp server:/var/lib/server/logs/. artifacts/server-logs",
      "echo server-runtime-logs-disabled",
    ),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /container-smoke server runtime log diagnostics/,
  );
});

test("the desktop lane cannot silently drop its virtual display", () => {
  const files = withFileChanged(".github/workflows/ci.yml", (content) =>
    content.replace(
      "xvfb-run --auto-servernum",
      "echo desktop-display-disabled",
    ),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /desktop-electron virtual display/,
  );
});

test("the desktop lane provisions the native keychain runtime", () => {
  const files = withFileChanged(".github/workflows/ci.yml", (content) =>
    content.replace("xvfb libsecret-1-0", "xvfb"),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /desktop-electron native keychain runtime/,
  );
});

test("the check lane retains full history for provenance validation", () => {
  const files = withFileChanged(".github/workflows/ci.yml", (content) =>
    content.replace(/(  check:[\s\S]*?)(          fetch-depth: 0\n)/, "$1"),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /check full history checkout/,
  );
});

test("the desktop lane configures the Electron sandbox safely", () => {
  for (const [current, replacement, expected] of [
    [
      "require.resolve('electron/package.json')",
      "require.resolve('electron')",
      /desktop-electron Electron package resolution/,
    ],
    [
      'electron_dir="$(dirname "$electron_package")"',
      'electron_dir="."',
      /desktop-electron Electron package directory/,
    ],
    [
      'node "$electron_dir/install.js"',
      "echo electron-install-disabled",
      /desktop-electron explicit Electron installation/,
    ],
    [
      'sandbox="$electron_dir/dist/chrome-sandbox"',
      'sandbox="$electron_dir/chrome-sandbox"',
      /desktop-electron Electron sandbox resolution/,
    ],
    [
      'sudo chown root:root "$sandbox"',
      "echo sandbox-owner-disabled",
      /desktop-electron Electron sandbox ownership/,
    ],
    [
      'sudo chmod 4755 "$sandbox"',
      "echo sandbox-mode-disabled",
      /desktop-electron Electron sandbox mode/,
    ],
  ]) {
    const files = withFileChanged(".github/workflows/ci.yml", (content) =>
      content.replace(current, replacement),
    );
    assert.match(validateCiContract(files).join("\n"), expected);
  }

  const files = withFileChanged(".github/workflows/ci.yml", (content) =>
    content.replace(
      '          sudo chown root:root "$sandbox"\n          sudo chmod 4755 "$sandbox"',
      '          sudo chmod 4755 "$sandbox"\n          sudo chown root:root "$sandbox"',
    ),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /must set Electron sandbox ownership before mode/,
  );

  const installAfterValidation = withFileChanged(
    ".github/workflows/ci.yml",
    (content) =>
      content.replace(
        '          yarn workspace @standardrednotes/desktop node "$electron_dir/install.js"\n          sandbox="$electron_dir/dist/chrome-sandbox"\n          test -f "$sandbox"',
        '          sandbox="$electron_dir/dist/chrome-sandbox"\n          test -f "$sandbox"\n          yarn workspace @standardrednotes/desktop node "$electron_dir/install.js"',
      ),
  );
  assert.match(
    validateCiContract(installAfterValidation).join("\n"),
    /must install Electron before validating its sandbox/,
  );

  const buildStep = `      - name: Build the desktop test artifact
        working-directory: app
        run: yarn build:desktop
`;
  const sandboxStep = `      - name: Configure Electron sandbox
        working-directory: app
        run: |
          electron_package="$(yarn workspace @standardrednotes/desktop node -p "require.resolve('electron/package.json')")"
          electron_dir="$(dirname "$electron_package")"
          yarn workspace @standardrednotes/desktop node "$electron_dir/install.js"
          sandbox="$electron_dir/dist/chrome-sandbox"
          test -f "$sandbox"
          sudo chown root:root "$sandbox"
          sudo chmod 4755 "$sandbox"
          test "$(stat -c '%U:%G %a' "$sandbox")" = "root:root 4755"
`;
  const reorderedFiles = withFileChanged(
    ".github/workflows/ci.yml",
    (content) =>
      content
        .replace(buildStep, "__DESKTOP_BUILD_STEP__\n")
        .replace(sandboxStep, buildStep)
        .replace("__DESKTOP_BUILD_STEP__\n", sandboxStep),
  );
  assert.match(
    validateCiContract(reorderedFiles).join("\n"),
    /must build before configuring the Electron sandbox/,
  );
});

test("publishing permissions are rejected", () => {
  const files = withFileChanged(".github/workflows/ci.yml", (content) =>
    content.replace("contents: read", "contents: write"),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /forbidden contents write permission/,
  );
});

test("container publication is bounded to the tested protected-main run", () => {
  for (const [fragment, expected] of [
    ["github.event_name == 'push'", /push-only publication guard/],
    ["github.ref == 'refs/heads/main'", /protected-main publication guard/],
    [
      "github.repository == 'supermarsx/standard-red-notes'",
      /first-party repository publication guard/,
    ],
    [
      "needs.container-smoke.result == 'success'",
      /successful container acceptance guard/,
    ],
    [
      "needs.production-gate.result == 'success'",
      /successful production gate guard/,
    ],
    ["environment: release-production", /protected publication environment/],
  ]) {
    const files = withCiJobChanged("publish-containers", (block) =>
      replaceAllRequired(block, fragment),
    );
    assert.match(validateCiContract(files).join("\n"), expected);
  }
});

test("registry authority cannot escape the isolated publisher", () => {
  const elevatedWorkflow = withFileChanged(
    ".github/workflows/ci.yml",
    (content) =>
      content.replace(
        "permissions:\n  contents: read",
        "permissions:\n  contents: read\n  packages: write",
      ),
  );
  assert.match(
    validateCiContract(elevatedWorkflow).join("\n"),
    /forbidden packages write permission outside publish-containers/,
  );

  const checkoutPublisher = withCiJobChanged("publish-containers", (block) =>
    block.replace(
      "    steps:\n",
      "    steps:\n      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1\n",
    ),
  );
  assert.match(
    validateCiContract(checkoutPublisher).join("\n"),
    /must not check out or execute repository code/,
  );
});

test("container publication cannot use mutable tags or skip paired verification", () => {
  const mutableTag = withCiJobChanged("publish-containers", (block) =>
    block.replace(
      "PUBLISH_TAG: ${{ needs.container-smoke.outputs.publication_tag }}",
      "PUBLISH_TAG: main",
    ),
  );
  assert.match(
    validateCiContract(mutableTag).join("\n"),
    /producer tag handoff/,
  );

  for (const [fragment, expected] of [
    [
      'docker push "$GHCR_SERVER_IMAGE:$PUBLISH_TAG"',
      /exactly 2 coordinated image push occurrence/,
    ],
    [
      approvedWorkflowAction("attestBuildProvenance"),
      /exactly 2 image attestation occurrence/,
    ],
    ["gh attestation verify", /published provenance verification/],
    ["RepoDigests", /remote registry digest verification/],
  ]) {
    const files = withCiJobChanged("publish-containers", (block) =>
      replaceAllRequired(block, fragment),
    );
    assert.match(validateCiContract(files).join("\n"), expected);
  }
});

test("container publication verifies the handoff before registry login", () => {
  const files = withCiJobChanged("publish-containers", (block) =>
    block
      .replace(
        "Verify and load the exact tested images",
        "__VERIFY_EXACT_IMAGES__",
      )
      .replace(
        "Log in to GitHub Container Registry",
        "Verify and load the exact tested images",
      )
      .replace(
        "__VERIFY_EXACT_IMAGES__",
        "Log in to GitHub Container Registry",
      ),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /must validate producer identity before download, verify before login, then push, re-pull, attest, verify, and record digests in order/,
  );
});

test("the tested image archive is exported only after hardening on first-party main", () => {
  const missingGuard = withCiJobChanged("container-smoke", (block) =>
    block.replace(
      "github.repository == 'supermarsx/standard-red-notes'",
      "github.repository != ''",
    ),
  );
  assert.match(
    validateCiContract(missingGuard).join("\n"),
    /first-party archive guard exactly 3 times, found 2/,
  );

  const reordered = withCiJobChanged("container-smoke", (block) =>
    block
      .replace("Verify image and live-container hardening", "__HARDEN_IMAGES__")
      .replace(
        "Export the exact tested app and server images",
        "Verify image and live-container hardening",
      )
      .replace(
        "__HARDEN_IMAGES__",
        "Export the exact tested app and server images",
      ),
  );
  assert.match(
    validateCiContract(reordered).join("\n"),
    /must harden, bind producer identity, export, and upload the tested images in that order/,
  );
});

test("protected-main container publication cannot be cancelled by another event class", () => {
  const sharedEventGroup = withFileChanged(
    ".github/workflows/ci.yml",
    (content) =>
      content.replace(
        "group: ci-${{ github.event_name }}-${{ (github.event_name == 'push' && github.ref == 'refs/heads/main' && github.repository == 'supermarsx/standard-red-notes') && github.run_id || github.event.pull_request.number || github.ref }}",
        "group: ci-${{ github.event.pull_request.number || github.ref }}",
      ),
  );
  assert.match(
    validateCiContract(sharedEventGroup).join("\n"),
    /run-isolated protected-main workflow concurrency/,
  );

  const cancellableMain = withFileChanged(
    ".github/workflows/ci.yml",
    (content) =>
      content.replace(
        "cancel-in-progress: ${{ github.event_name != 'push' || github.ref != 'refs/heads/main' || github.repository != 'supermarsx/standard-red-notes' }}",
        "cancel-in-progress: true",
      ),
  );
  assert.match(
    validateCiContract(cancellableMain).join("\n"),
    /non-cancelling protected-main publication/,
  );
});

test("failed publisher reruns reuse the successful producer identity", () => {
  const currentAttempt = withCiJobChanged("publish-containers", (block) =>
    block.replace(
      "PUBLISH_ATTEMPT: ${{ needs.container-smoke.outputs.publication_attempt }}",
      "PUBLISH_ATTEMPT: ${{ github.run_attempt }}",
    ),
  );
  assert.match(
    validateCiContract(currentAttempt).join("\n"),
    /must reuse producer identity instead of the current retry attempt/,
  );

  const emptyArtifactId = withCiJobChanged("publish-containers", (block) =>
    block.replace(
      "PUBLISH_ARTIFACT_ID: ${{ needs.container-smoke.outputs.publication_artifact_id }}",
      'PUBLISH_ARTIFACT_ID: ""',
    ),
  );
  assert.match(
    validateCiContract(emptyArtifactId).join("\n"),
    /producer artifact ID handoff/,
  );
});

test("container handoff download stays on the producer artifact ID in the current run", () => {
  const byName = withCiJobChanged("publish-containers", (block) =>
    block.replace(
      "          artifact-ids: ${{ env.PUBLISH_ARTIFACT_ID }}",
      "          name: ${{ env.PUBLISH_ARTIFACT }}",
    ),
  );
  const byNameErrors = validateCiContract(byName).join("\n");
  assert.match(byNameErrors, /immutable current-run artifact download/);
  assert.match(byNameErrors, /forbidden input name/);

  const crossRun = withCiJobChanged("publish-containers", (block) =>
    block.replace(
      "          artifact-ids: ${{ env.PUBLISH_ARTIFACT_ID }}",
      "          artifact-ids: ${{ env.PUBLISH_ARTIFACT_ID }}\n          github-token: ${{ github.token }}\n          repository: attacker/repository\n          run-id: 1",
    ),
  );
  const crossRunErrors = validateCiContract(crossRun).join("\n");
  assert.match(crossRunErrors, /forbidden input github-token/);
  assert.match(crossRunErrors, /forbidden input repository/);
  assert.match(crossRunErrors, /forbidden input run-id/);

  const ignoredDigest = withCiJobChanged("publish-containers", (block) =>
    block.replace(
      "          digest-mismatch: error",
      "          digest-mismatch: ignore",
    ),
  );
  assert.match(
    validateCiContract(ignoredDigest).join("\n"),
    /fail-closed artifact transport digest/,
  );
});

test("container publisher authority and attestation identity stay active and exact", () => {
  const commentedPermission = withCiJobChanged("publish-containers", (block) =>
    block.replace("      packages: write", "      # packages: write"),
  );
  assert.match(
    validateCiContract(commentedPermission).join("\n"),
    /exactly 1 active package write permission, found 0/,
  );

  const selfHosted = withCiJobChanged("publish-containers", (block) =>
    block.replace("    runs-on: ubuntu-latest", "    runs-on: self-hosted"),
  );
  assert.match(
    validateCiContract(selfHosted).join("\n"),
    /must not use a self-hosted runner/,
  );

  const wrongSubject = withCiJobChanged("publish-containers", (block) =>
    block.replace(
      "          subject-name: ${{ env.GHCR_APP_IMAGE }}",
      "          subject-name: ${{ env.GHCR_SERVER_IMAGE }}",
    ),
  );
  assert.match(
    validateCiContract(wrongSubject).join("\n"),
    /Attest app image provenance exact image subject/,
  );

  for (const [fragment, expected] of [
    ["              --bundle-from-oci \\", /OCI bundle source/],
    ["              --deny-self-hosted-runners \\", /hosted-runner identity/],
    [
      '              --source-digest "$PUBLISH_REVISION" \\',
      /source digest identity/,
    ],
    ["              --source-ref refs/heads/main \\", /protected source ref/],
  ]) {
    const files = withCiJobChanged("publish-containers", (block) =>
      replaceRequired(block, fragment),
    );
    assert.match(validateCiContract(files).join("\n"), expected);
  }
});

test("container publication proves the built and re-pulled linux architecture", () => {
  const missingBuildPlatforms = withCiJobChanged("container-smoke", (block) =>
    replaceAllRequired(block, "          platforms: linux/amd64\n"),
  );
  assert.match(
    validateCiContract(missingBuildPlatforms).join("\n"),
    /must build exactly two linux\/amd64 images/,
  );

  const missingRuntimePlatforms = withFileChanged(
    ".github/workflows/ci.yml",
    (content) =>
      replaceAllRequired(
        content,
        `            test "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$image")" = 'linux/amd64'\n`,
      ),
  );
  const platformErrors = validateCiContract(missingRuntimePlatforms).join("\n");
  assert.match(
    platformErrors,
    /must prove the platform of both exported images/,
  );
  assert.match(
    platformErrors,
    /must prove loaded and re-pulled image platforms/,
  );
});

test("container publisher verifies the named registry digest without trusting local alias order", () => {
  for (const [current, replacement, expectedError] of [
    [
      "{{range .RepoDigests}}{{println .}}{{end}}",
      "{{ index .RepoDigests 0 }}",
      /all local repository aliases/,
    ],
    [
      'grep -Fxq -- "$image" <<< "$repo_digests"',
      'grep -q -- "$repository" <<< "$repo_digests"',
      /exact registry reference membership/,
    ],
    [
      'docker pull "$image"',
      'docker pull "$repository:$PUBLISH_TAG"',
      /digest-pinned pull/,
    ],
    [
      '"$actual_id" != "$expected_id"',
      '"$actual_id" != "$digest"',
      /exact image identity comparison/,
    ],
    ["shopt -s inherit_errexit", "", /fail-closed image verification/],
  ]) {
    const files = withCiJobChanged("publish-containers", (block) =>
      replaceRequired(block, current, replacement),
    );
    assert.match(validateCiContract(files).join("\n"), expectedError);
  }
});

test("container publication keeps Docker label templates shell-safe", () => {
  for (const [label, mutation] of [
    [
      "org.opencontainers.image.revision",
      '{{ index .Config.Labels \\"org.opencontainers.image.revision\\" }}',
    ],
    [
      "org.opencontainers.image.version",
      '{{ index .Config.Labels \\"org.opencontainers.image.version\\" }}',
    ],
    [
      "org.opencontainers.image.source",
      '{{ index .Config.Labels \\"org.opencontainers.image.source\\" }}',
    ],
  ]) {
    const escapedQuotes = withCiJobChanged("publish-containers", (block) =>
      replaceAllRequired(
        block,
        `{{ index .Config.Labels "${label}" }}`,
        mutation,
      ),
    );
    assert.match(
      validateCiContract(escapedQuotes).join("\n"),
      new RegExp(
        `shell-safe Docker label template for ${label.replaceAll(".", "\\.")}`,
      ),
    );
  }
});

test("an unbounded exhaustive job is rejected", () => {
  const files = withFileChanged(".github/workflows/ci.yml", (content) => {
    const marker = "  exhaustive-e2e:";
    const start = content.indexOf(marker);
    const timeout = content.indexOf("    timeout-minutes: 120", start);
    return `${content.slice(0, timeout)}${content.slice(timeout + "    timeout-minutes: 120\n".length)}`;
  });
  assert.match(
    validateCiContract(files).join("\n"),
    /missing exhaustive-e2e timeout/,
  );
});

test("root CI script wiring is enforced", () => {
  const files = withFileChanged("package.json", (content) =>
    content.replace('"ci:contracts":', '"ci:contracts-disabled":'),
  );
  assert.match(
    validateCiContract(files).join("\n"),
    /ci:contracts script is missing/,
  );
});

test("CI contracts install release policy dependencies before direct checks", () => {
  for (const [current, replacement, expected] of [
    [
      "yarn release:policy:install && ",
      "",
      /ci:contracts must start with "yarn release:policy:install && node scripts\/run-contract-gates\.mjs"/,
    ],
    [
      "yarn test:release-impact:run",
      "yarn test:release-impact",
      /ci:contracts must run the yarn test:release-impact:run gate/,
    ],
    [
      "yarn test:release-contract:run",
      "yarn test:release-contract",
      /ci:contracts must run the yarn test:release-contract:run gate/,
    ],
    [
      "yarn release:contract:run",
      "yarn release:contract",
      /ci:contracts must run the yarn release:contract:run gate/,
    ],
  ]) {
    const files = withFileChanged("package.json", (content) => {
      const packageJson = JSON.parse(content);
      assert.ok(packageJson.scripts["ci:contracts"].includes(current));
      // replaceAll, not replace: these fragments are one edit away from
      // occurring twice, and a first-occurrence mutation would leave the
      // second copy satisfying the rule and the assertion passing against a
      // gate that is actually disabled.
      packageJson.scripts["ci:contracts"] = packageJson.scripts[
        "ci:contracts"
      ].replaceAll(current, replacement);
      return JSON.stringify(packageJson);
    });

    assert.match(validateCiContract(files).join("\n"), expected);
  }
});

test("ci:contracts cannot go back to an && chain that hides later gates", () => {
  // The exact shape that cost a verifier a manual run of all six legs: an
  // environmental failure in the first gate stopped the chain, and the five
  // release and docs gates were never executed at all.
  const chained = withFileChanged("package.json", (content) => {
    const packageJson = JSON.parse(content);
    packageJson.scripts["ci:contracts"] = [
      "yarn release:policy:install",
      ...CONTRACT_GATE_LEGS,
    ].join(" && ");
    return JSON.stringify(packageJson);
  });
  const chainedErrors = validateCiContract(chained).join("\n");
  assert.match(chainedErrors, /ci:contracts chains gates with && again/);
  assert.match(chainedErrors, /ci:contracts must start with/);

  // And every single leg is individually required, so none can be quietly
  // dropped from the runner's argument list.
  for (const leg of CONTRACT_GATE_LEGS) {
    const dropped = withFileChanged("package.json", (content) => {
      const packageJson = JSON.parse(content);
      packageJson.scripts["ci:contracts"] = packageJson.scripts[
        "ci:contracts"
      ].replaceAll(` --leg '${leg}'`, "");
      return JSON.stringify(packageJson);
    });
    assert.match(
      validateCiContract(dropped).join("\n"),
      new RegExp(
        `ci:contracts must run the ${leg.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&")} gate`,
      ),
    );
  }
});

test("the safe-logging gate and its own tests cannot fall out of the contracts lane", () => {
  // Documented as the check to run before merging a logging change, and run by
  // no CI job: seventeen raw error logs were merged under green pipelines.
  assert.ok(CONTRACT_GATE_LEGS.includes("yarn ci:safe-logging"));

  for (const [script, current, replacement, expected] of [
    [
      "ci:safe-logging",
      "node scripts/validate-safe-logging.mjs",
      "node scripts/validate-safe-logging.mjs || true",
      /package\.json: ci:safe-logging script is not wired to the CI contract/,
    ],
    [
      "test:ci-tools",
      " scripts/validate-safe-logging.test.mjs",
      "",
      /package\.json: test:ci-tools script is not wired to the CI contract/,
    ],
    [
      "ci:contracts",
      " --leg 'yarn ci:safe-logging'",
      "",
      /ci:contracts must run the yarn ci:safe-logging gate/,
    ],
  ]) {
    const files = withFileChanged("package.json", (content) => {
      const packageJson = JSON.parse(content);
      assert.equal(
        packageJson.scripts[script].split(current).length - 1,
        1,
        `${script} contains ${current} once`,
      );
      packageJson.scripts[script] = packageJson.scripts[script].replace(
        current,
        replacement,
      );
      return JSON.stringify(packageJson);
    });
    assert.match(validateCiContract(files).join("\n"), expected);
  }
});

test("the contract gate runner runs every gate, even after one fails", () => {
  const legs = parseLegs([
    "--prerequisite",
    "install",
    "--leg",
    "first",
    "--leg",
    "second",
    "--leg",
    "third",
  ]);
  assert.deepEqual(
    legs.map(({ command, prerequisite }) => [command, prerequisite]),
    [
      ["install", true],
      ["first", false],
      ["second", false],
      ["third", false],
    ],
  );

  const attempted = [];
  const results = runContractGates(
    legs,
    (command) => {
      attempted.push(command);
      return command === "first" ? 3 : 0;
    },
    () => {},
  );
  // The point of the runner: "second" and "third" still ran.
  assert.deepEqual(attempted, ["install", "first", "second", "third"]);
  assert.deepEqual(
    results.map(({ status }) => status),
    [0, 3, 0, 0],
  );
  assert.match(summarize(results), /FAIL \(exit 3\)/);
  assert.match(summarize(results), /1 of 4 contract gates did not pass: first/);

  // A failed PREREQUISITE is different: the gates that depend on it are
  // reported as never run rather than as failures they did not cause.
  const skipped = [];
  const afterPrerequisite = runContractGates(
    legs,
    (command) => {
      skipped.push(command);
      return command === "install" ? 1 : 0;
    },
    () => {},
  );
  assert.deepEqual(skipped, ["install"]);
  assert.deepEqual(
    afterPrerequisite.map(({ status }) => status),
    [1, NOT_RUN, NOT_RUN, NOT_RUN],
  );
  assert.match(summarize(afterPrerequisite), /NOT RUN/);

  assert.throws(() => parseLegs([]), ContractGateArgumentError);
  assert.throws(() => parseLegs(["--leg"]), ContractGateArgumentError);
  assert.throws(() => parseLegs(["yarn lint"]), ContractGateArgumentError);
});

test("release policy dependency installation stays locked and non-executing", () => {
  const files = withFileChanged("package.json", (content) => {
    const packageJson = JSON.parse(content);
    packageJson.scripts["release:policy:install"] =
      "npm install --prefix scripts";
    return JSON.stringify(packageJson);
  });

  assert.match(
    validateCiContract(files).join("\n"),
    /release:policy:install script is not wired/,
  );
});

test("direct release checks cannot reinstall policy dependencies", () => {
  for (const scriptName of [
    "test:release-impact:run",
    "test:release-contract:run",
    "release:contract:run",
  ]) {
    const files = withFileChanged("package.json", (content) => {
      const packageJson = JSON.parse(content);
      packageJson.scripts[scriptName] =
        `yarn release:policy:install && ${packageJson.scripts[scriptName]}`;
      return JSON.stringify(packageJson);
    });

    assert.ok(
      validateCiContract(files).includes(
        `package.json: ${scriptName} script is not wired to the CI contract`,
      ),
    );
  }
});

test("server format commands cannot omit executable package sources", () => {
  for (const scriptName of ["format", "format:check"]) {
    const files = withFileChanged("server/package.json", (content) => {
      const packageJson = JSON.parse(content);
      packageJson.scripts[scriptName] = packageJson.scripts[scriptName].replace(
        ' "packages/*/bin/**/*.{ts,tsx}"',
        "",
      );
      return JSON.stringify(packageJson);
    });

    assert.ok(
      validateCiContract(files).includes(
        `server/package.json: ${scriptName} script must format package src and executable bin TypeScript sources`,
      ),
    );
  }
});

test("server developer runtime stays aligned with app, engine, Docker, and CI", () => {
  const staleNvmrc = withFileChanged("server/.nvmrc", () => "20.10.0\n");
  assert.match(
    validateCiContract(staleNvmrc).join("\n"),
    /server\/\.nvmrc: Node 20\.10\.0 must match app\/\.nvmrc Node 26\.13\.1/,
  );

  const staleEngine = withFileChanged("server/package.json", (content) => {
    const packageJson = JSON.parse(content);
    packageJson.engines.node = ">=20.0.0";
    return JSON.stringify(packageJson);
  });
  assert.match(
    validateCiContract(staleEngine).join("\n"),
    /server\/package\.json: engines\.node must accept and share the major/,
  );

  const staleDocker = withFileChanged("server/Dockerfile", (content) =>
    content.replace(
      "FROM node:26.13.1-alpine AS runtime",
      "FROM node:20.10.0-alpine AS runtime",
    ),
  );
  assert.match(
    validateCiContract(staleDocker).join("\n"),
    /server\/Dockerfile: runtime stage must use node:26\.13\.1-alpine/,
  );

  const staleCi = withFileChanged(".github/workflows/ci.yml", (content) =>
    content.replace('NODE_VERSION: "26"', 'NODE_VERSION: "20"'),
  );
  assert.match(
    validateCiContract(staleCi).join("\n"),
    /NODE_VERSION 20 must match server\/\.nvmrc major 26/,
  );
});

test("no workspace can sit outside the eslint aggregate unnoticed", () => {
  // `yarn workspaces foreach ... run lint` SKIPS a workspace that defines no
  // `lint` script rather than failing, which is how the whole realtime gateway
  // package sat outside eslint while the gate read green. A missing script now
  // has to be declared, with a reason, or it is an error.
  const dropped = withFileChanged(
    "server/packages/syncing-server/package.json",
    (content) => {
      const manifest = JSON.parse(content);
      assert.ok(manifest.scripts.lint);
      delete manifest.scripts.lint;
      return JSON.stringify(manifest);
    },
  );
  assert.match(
    validateCiContract(dropped).join("\n"),
    /server\/packages\/syncing-server\/package\.json: no lint script and no WORKSPACE_LINT_EXEMPTIONS entry/,
  );

  // A workspace added tomorrow is caught the same way: the rule reconciles
  // against the manifests on disk, not against a list someone has to update.
  const added = new Map(baseline);
  added.set(
    "app/packages/brand-new/package.json",
    JSON.stringify({
      name: "@standardnotes/brand-new",
      scripts: { build: "tsc" },
    }),
  );
  assert.match(
    validateCiContract(added).join("\n"),
    /app\/packages\/brand-new\/package\.json: no lint script and no WORKSPACE_LINT_EXEMPTIONS entry/,
  );

  // An exemption list nobody prunes is a second hiding place, so a workspace
  // that has since gained a lint script must lose its entry.
  const stale = withFileChanged(
    "app/packages/icons/package.json",
    (content) => {
      const manifest = JSON.parse(content);
      manifest.scripts.lint = "eslint src";
      return JSON.stringify(manifest);
    },
  );
  assert.match(
    validateCiContract(stale).join("\n"),
    /app\/packages\/icons\/package\.json: defines a lint script, so its WORKSPACE_LINT_EXEMPTIONS entry is stale/,
  );
});

test("the eslint aggregates themselves cannot be narrowed", () => {
  for (const [file, replacement, expected] of [
    [
      "package.json",
      "yarn lint:app && yarn lint:server",
      /^package\.json: lint script must be/m,
    ],
    [
      "app/package.json",
      "yarn workspace @standardrednotes/web lint",
      /^app\/package\.json: lint script must be/m,
    ],
    [
      "server/package.json",
      "yarn workspace @standardrednotes/api-gateway lint",
      /^server\/package\.json: lint script must be/m,
    ],
  ]) {
    const narrowed = withFileChanged(file, (content) => {
      const manifest = JSON.parse(content);
      manifest.scripts.lint = replacement;
      return JSON.stringify(manifest);
    });
    assert.match(validateCiContract(narrowed).join("\n"), expected);
  }
});

test("CI installs the e2e Playwright runner from the committed lockfile only", () => {
  const ciFile = ".github/workflows/ci.yml";
  const lockInstall =
    "npm --prefix e2e ci --no-audit --no-fund --ignore-scripts";

  // CI used to install `@playwright/test@1.61.1` inline with
  // --no-package-lock, so CI tested 1.61.1 while e2e/package.json said ^1.64.0
  // and the committed e2e lockfile resolved 1.64.0 -- three versions of the
  // truth that nothing compared. Installing from the lockfile leaves one
  // number; these guards keep it that way.
  assert.deepEqual(validateCiContract(baseline), []);
  assert.ok(
    baseline.get(ciFile).includes(lockInstall),
    "ci.yml must install e2e dependencies from the committed lockfile",
  );

  for (const [replacement, expectedError] of [
    [
      "npm --prefix e2e install --no-package-lock --no-audit --no-fund --ignore-scripts --save=false @playwright/test@1.61.1",
      /forbidden inline Playwright version pin/,
    ],
    [
      "npm --prefix e2e install --no-audit --no-fund --ignore-scripts",
      /forbidden mutating npm install for e2e/,
    ],
    ["npm --prefix e2e ci", /e2e dependencies must be installed with/],
  ]) {
    const regressed = withFileChanged(ciFile, (content) => {
      const mutated = content.replaceAll(lockInstall, replacement);
      // Precondition: without this, a drifted fixture would make the mutation a
      // silent no-op and the assertion below would pass over an unguarded CI.
      assert.notEqual(
        mutated,
        content,
        `ci.yml no longer contains ${lockInstall}, so this mutation proves nothing`,
      );
      return mutated;
    });
    assert.match(validateCiContract(regressed).join("\n"), expectedError);
  }
});
