import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import {
  auditDomains,
  enforceableAdvisories,
  parseNpmAudit,
  parseYarnAudit,
  runProductionAudit,
  trackedLockfilesFromGitOutput,
  validateAllowlist,
  validateAppSecurityGraph,
  validateLockfileInventory,
  validateMobileRubySecurityGraph,
  validateSecurityManifestDeclarations,
  validateSheetJsDistribution,
  validateYarnSecurityGraph,
} from "./audit-production-dependencies.mjs";

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);
const appPackage = fs.readFileSync(
  path.join(repositoryRoot, "app", "package.json"),
  "utf8",
);
const appLock = fs.readFileSync(
  path.join(repositoryRoot, "app", "yarn.lock"),
  "utf8",
);
const appYarnConfig = fs.readFileSync(
  path.join(repositoryRoot, "app", ".yarnrc.yml"),
  "utf8",
);
const mobileGemfile = fs.readFileSync(
  path.join(repositoryRoot, "app", "packages", "mobile", "Gemfile"),
  "utf8",
);
const mobileGemLock = fs.readFileSync(
  path.join(repositoryRoot, "app", "packages", "mobile", "Gemfile.lock"),
  "utf8",
);
const webPackage = fs.readFileSync(
  path.join(repositoryRoot, "app", "packages", "web", "package.json"),
  "utf8",
);
const securityManifests = Object.fromEntries(
  [
    "mcp/package.json",
    "openclaw/package.json",
    "app/packages/utils/package.json",
    "app/packages/web/package.json",
    "app/packages/filepicker/example/package.json",
    "server/package.json",
  ].map((file) => [
    file,
    fs.readFileSync(path.join(repositoryRoot, file), "utf8"),
  ]),
);
const yarnLockfiles = Object.fromEntries(
  auditDomains
    .filter((domain) => domain.manager === "yarn")
    .map((domain) => [
      domain.lockfile,
      fs.readFileSync(path.join(repositoryRoot, domain.lockfile), "utf8"),
    ]),
);

const tarAdvisory = {
  domain: "app",
  advisoryId: "1123940",
  package: "tar",
  severity: "critical",
  vulnerableVersions: "<=7.5.18",
  versions: ["6.2.1"],
  dependents: ["node-gyp@npm:9.4.0"],
};
const tarException = {
  advisoryId: "1123940",
  package: "tar",
  domain: "app",
  vulnerableVersions: "<=7.5.18",
  versions: ["6.2.1"],
  dependents: ["node-gyp@npm:9.4.0"],
  rationale:
    "The affected tar line is build-only and has no compatible patched major.",
  expiry: "2026-11-01",
};

test("every committed JavaScript lock domain is explicitly covered", () => {
  const tracked =
    auditDomains.map((domain) => domain.lockfile).join("\0") + "\0";
  assert.deepEqual(
    validateLockfileInventory(trackedLockfilesFromGitOutput(tracked)),
    [],
  );

  assert.match(
    validateLockfileInventory([
      ...auditDomains.map((domain) => domain.lockfile),
      "new-service/package-lock.json",
    ]).join("\n"),
    /uncovered committed lockfiles: new-service\/package-lock\.json/,
  );
});

test("owned security manifests preserve supported direct dependency floors", () => {
  assert.deepEqual(validateSecurityManifestDeclarations(securityManifests), []);

  for (const [file, current, vulnerable, expectedError] of [
    [
      "mcp/package.json",
      '"@modelcontextprotocol/sdk": "^1.32.2"',
      '"@modelcontextprotocol/sdk": "^1.29.0"',
      /dependencies\.@modelcontextprotocol\/sdk must remain \^1\.32\.2/,
    ],
    [
      "openclaw/package.json",
      '"@modelcontextprotocol/sdk": "^1.32.2"',
      '"@modelcontextprotocol/sdk": "^1.29.0"',
      /dependencies\.@modelcontextprotocol\/sdk must remain \^1\.32\.2/,
    ],
    [
      "app/packages/utils/package.json",
      '"dompurify": "^3.5.0"',
      '"dompurify": "^3.4.12"',
      /dependencies\.dompurify must remain \^3\.5\.0/,
    ],
    [
      "app/packages/web/package.json",
      '"mermaid": "^12.4.0"',
      '"mermaid": "^11.16.0"',
      /dependencies\.mermaid must remain \^12\.4\.0/,
    ],
    [
      "app/packages/filepicker/example/package.json",
      '"uuid@npm:^8.3.2": "11.1.1"',
      '"uuid@npm:^8.3.2": "8.3.2"',
      /resolutions\.uuid@npm:\^8\.3\.2 must remain 11\.1\.1/,
    ],
    [
      "server/package.json",
      '"dompurify": "npm:3.5.0"',
      '"dompurify": "npm:3.4.12"',
      /resolutions\.dompurify must remain npm:3\.5\.0/,
    ],
  ]) {
    const mutatedText = securityManifests[file].replace(current, vulnerable);
    assert.notEqual(
      mutatedText,
      securityManifests[file],
      `${file}: fixture no longer contains ${current}, so this mutation is a silent no-op and the assertion below would prove nothing`,
    );
    const mutated = { ...securityManifests, [file]: mutatedText };
    assert.match(
      validateSecurityManifestDeclarations(mutated).join("\n"),
      expectedError,
    );
  }

  assert.match(
    validateSecurityManifestDeclarations({
      ...securityManifests,
      "mcp/package.json": undefined,
    }).join("\n"),
    /mcp\/package\.json: security manifest is missing/,
  );
  assert.match(
    validateSecurityManifestDeclarations({
      ...securityManifests,
      "mcp/package.json": "{",
    }).join("\n"),
    /mcp\/package\.json: security manifest is invalid JSON/,
  );
});

test("the mobile Ruby build graph preserves the patched concurrency floor", () => {
  assert.deepEqual(
    validateMobileRubySecurityGraph(mobileGemfile, mobileGemLock),
    [],
  );

  assert.match(
    validateMobileRubySecurityGraph(
      mobileGemfile.replace(
        "gem 'concurrent-ruby', '>= 1.3.7', '< 2'",
        "gem 'concurrent-ruby', '< 1.3.4'",
      ),
      mobileGemLock,
    ).join("\n"),
    /Gemfile: concurrent-ruby must remain constrained to >= 1\.3\.7, < 2/,
  );

  assert.match(
    validateMobileRubySecurityGraph(
      mobileGemfile,
      mobileGemLock
        .replace(
          /^    concurrent-ruby \(\d+\.\d+\.\d+\)$/mu,
          "    concurrent-ruby (1.3.3)",
        )
        .replace(
          "  concurrent-ruby (>= 1.3.7, < 2)",
          "  concurrent-ruby (< 1.3.4)",
        ),
    ).join("\n"),
    /concurrent-ruby 1\.3\.3 is outside the supported patched range/,
  );
});

test("Yarn NDJSON and npm JSON advisories are parsed into one contract", () => {
  const yarn = parseYarnAudit(
    JSON.stringify({
      value: "tar",
      children: {
        ID: 1123940,
        Issue: "unsafe extraction",
        URL: "https://example.invalid/advisory",
        Severity: "critical",
        "Vulnerable Versions": "<=7.5.18",
        "Tree Versions": ["6.2.1"],
        Dependents: ["node-gyp@npm:9.4.0"],
      },
    }),
    "app",
  );
  assert.deepEqual(yarn[0], {
    ...tarAdvisory,
    title: "unsafe extraction",
    url: "https://example.invalid/advisory",
  });

  const npm = parseNpmAudit(
    JSON.stringify({
      vulnerabilities: {
        tar: {
          via: [
            {
              source: 1123940,
              name: "tar",
              severity: "critical",
              title: "unsafe extraction",
              url: "https://example.invalid/advisory",
            },
          ],
        },
      },
    }),
    "cli-client",
  );
  assert.equal(npm[0].domain, "cli-client");
  assert.equal(npm[0].advisoryId, "1123940");
});

test("the gate fails closed on new high advisories", () => {
  const errors = validateAllowlist(
    [
      tarAdvisory,
      {
        domain: "server",
        advisoryId: "9999999",
        package: "new-risk",
        severity: "high",
      },
    ],
    [tarException],
    "2026-08-10",
  );
  assert.match(errors.join("\n"), /unallowlisted high advisory 9999999/);
});

test("expired, duplicate, and unused exceptions fail closed", () => {
  const expired = { ...tarException, expiry: "2026-08-09" };
  assert.match(
    validateAllowlist([tarAdvisory], [expired], "2026-08-10").join("\n"),
    /expired on 2026-08-09/,
  );
  assert.match(
    validateAllowlist(
      [tarAdvisory],
      [tarException, tarException],
      "2026-08-10",
    ).join("\n"),
    /duplicate advisory exception/,
  );
  assert.match(
    validateAllowlist([], [tarException], "2026-08-10").join("\n"),
    /stale or unused exception 1123940/,
  );
  assert.match(
    validateAllowlist(
      [tarAdvisory],
      [{ ...tarException, expiry: "2026-02-30" }],
      "2026-08-10",
    ).join("\n"),
    /expiry must be a real UTC date using YYYY-MM-DD/,
  );
});

test("an exception is bound to the audited range, versions, and dependents", () => {
  for (const advisory of [
    { ...tarAdvisory, vulnerableVersions: "<=7.5.19" },
    { ...tarAdvisory, versions: ["6.2.1", "7.5.18"] },
    { ...tarAdvisory, dependents: ["pacote@npm:21.5.1"] },
  ]) {
    assert.match(
      validateAllowlist([advisory], [tarException], "2026-08-10").join("\n"),
      /exception evidence changed/,
    );
  }

  const mergedPaths = enforceableAdvisories([
    tarAdvisory,
    {
      ...tarAdvisory,
      versions: ["7.5.18"],
      dependents: ["pacote@npm:21.5.1"],
    },
  ]);
  assert.deepEqual(mergedPaths[0].versions, ["6.2.1", "7.5.18"]);
  assert.deepEqual(mergedPaths[0].dependents, [
    "node-gyp@npm:9.4.0",
    "pacote@npm:21.5.1",
  ]);
  assert.match(
    validateAllowlist(mergedPaths, [tarException], "2026-08-10").join("\n"),
    /exception evidence changed/,
  );
});

test("high and critical production advisories reach the exception policy", () => {
  const highAdvisory = { ...tarAdvisory, severity: "high" };
  assert.deepEqual(
    enforceableAdvisories([
      { ...tarAdvisory, severity: "moderate" },
      highAdvisory,
      highAdvisory,
    ]),
    [highAdvisory],
  );
  assert.deepEqual(enforceableAdvisories([tarAdvisory]), [tarAdvisory]);
});

test("the app security graph preserves the patched dependency graph", () => {
  assert.deepEqual(validateAppSecurityGraph(appPackage, appLock), []);

  assert.match(
    validateAppSecurityGraph(
      appPackage,
      appLock.replace(/"fast-xml-parser@npm:\^5\.3\.6":[\s\S]*?\n\n/u, ""),
    ).join("\n"),
    /fast-xml-parser must resolve exactly to patched graph 5\.12\.1/,
  );
  assert.match(
    validateAppSecurityGraph(
      appPackage,
      appLock.replace(
        /^"axios@npm:[^\n]+\n  version: 1\.21\.1/m,
        '"axios@npm:1.21.1":\n  version: 1.19.0',
      ),
    ).join("\n"),
    /axios must resolve exactly to patched graph 1\.21\.1/,
  );
  for (const [descriptor, safeVersion, vulnerableVersion, packageName] of [
    ['"ajv@npm:^6.12.5, ajv@npm:^6.14.0":', "6.15.0", "6.13.0", "ajv"],
    ['"fast-xml-parser@npm:^5.3.6":', "5.12.1", "5.6.9", "fast-xml-parser"],
    ['"follow-redirects@npm:1.16.1":', "1.16.3", "1.16.0", "follow-redirects"],
    [
      '"micromatch@npm:^4.0.2, micromatch@npm:^4.0.4, micromatch@npm:^4.0.8":',
      "4.0.8",
      "4.0.7",
      "micromatch",
    ],
    ['"nanoid@npm:5.1.16":', "5.1.16", "5.1.15", "nanoid"],
    ['"uuid@npm:11.1.1, uuid@npm:^11.1.1":', "11.1.1", "11.1.0", "uuid"],
    ['"sqlite3@npm:6.0.1":', "6.0.1", "5.1.7", "sqlite3"],
  ]) {
    assert.match(
      validateAppSecurityGraph(
        appPackage,
        appLock.replace(
          new RegExp(
            `^"${packageName}@npm:[^\\n]+\\n  version: ${safeVersion.replaceAll(".", "\\.")}`,
            "m",
          ),
          `${descriptor}\n  version: ${vulnerableVersion}`,
        ),
      ).join("\n"),
      new RegExp(`${packageName} must resolve exactly to patched graph`),
    );
  }
  assert.match(
    validateAppSecurityGraph(
      appPackage.replace(
        '"nanoid@npm:3.3.3": "3.3.20"',
        '"nanoid@npm:3.3.3": "3.3.3"',
      ),
      appLock,
    ).join("\n"),
    /security resolution nanoid@npm:3\.3\.3 must remain 3\.3\.20/,
  );
  assert.match(
    validateAppSecurityGraph(
      appPackage.replace(
        '"nanoid@npm:4.0.2": "5.1.16"',
        '"nanoid@npm:4.0.2": "4.0.2"',
      ),
      appLock,
    ).join("\n"),
    /security resolution nanoid@npm:4\.0\.2 must remain 5\.1\.16/,
  );
  assert.match(
    validateAppSecurityGraph(
      appPackage.replace(
        '"uuid@npm:^9.0.0": "11.1.1"',
        '"uuid@npm:^9.0.0": "9.0.0"',
      ),
      appLock,
    ).join("\n"),
    /security resolution uuid@npm:\^9\.0\.0 must remain 11\.1\.1/,
  );
  assert.match(
    validateAppSecurityGraph(
      appPackage.replace(
        '"sqlite3@npm:^5.1.6": "6.0.1"',
        '"sqlite3@npm:^5.1.6": "5.1.7"',
      ),
      appLock,
    ).join("\n"),
    /security resolution sqlite3@npm:\^5\.1\.6 must remain 6\.0\.1/,
  );
  assert.match(
    validateAppSecurityGraph(
      appPackage.replace(
        '"node-gyp@npm:latest": "patch:node-gyp@npm%3A12.4.0#~/.yarn/patches/node-gyp-12.4.0-tar8.patch"',
        '"node-gyp@npm:latest": "9.4.0"',
      ),
      appLock,
    ).join("\n"),
    /security resolution node-gyp@npm:latest must remain patch:node-gyp@npm%3A12\.4\.0/,
  );
  assert.match(
    validateAppSecurityGraph(
      appPackage.replace(
        '"lodash-es@npm:4.17.21": "4.18.1"',
        '"lodash-es@npm:4.17.21": "4.17.21"',
      ),
      appLock,
    ).join("\n"),
    /security resolution lodash-es@npm:4\.17\.21 must remain 4\.18\.1/,
  );
  assert.match(
    validateAppSecurityGraph(
      appPackage,
      appLock.replace("hash=1d8f4e", "hash=000000"),
    ).join("\n"),
    /loopback patch hash changed/,
  );
});

test("every Yarn domain keeps security-sensitive packages on patched floors", () => {
  assert.deepEqual(validateYarnSecurityGraph(yarnLockfiles), []);

  for (const [
    lockfile,
    packageName,
    descriptor,
    safeVersion,
    vulnerableVersion,
  ] of [
    [
      "app/yarn.lock",
      "launch-editor",
      '"launch-editor@npm:2.14.2":',
      "2.14.2",
      "2.14.1",
    ],
    [
      "app/yarn.lock",
      "@babel/core",
      '"@babel/core@npm:^7.21.3, @babel/core@npm:^7.23.9, @babel/core@npm:^7.24.4, @babel/core@npm:^7.25.2, @babel/core@npm:^7.27.4, @babel/core@npm:^7.29.7":',
      "7.29.7",
      "7.29.0",
    ],
    [
      "app/yarn.lock",
      "@babel/runtime",
      '"@babel/runtime@npm:7.29.10, @babel/runtime@npm:^7.29.10":',
      "7.29.10",
      "7.26.9",
    ],
    [
      "app/yarn.lock",
      "@babel/runtime",
      '"@babel/runtime@npm:8.0.7":',
      "8.0.7",
      "8.0.0-rc.5",
    ],
    [
      "yarn.lock",
      "@modelcontextprotocol/sdk",
      '"@modelcontextprotocol/sdk@npm:^1.32.1":',
      "1.32.1",
      "1.29.0",
    ],
    [
      "yarn.lock",
      "@hono/node-server",
      '"@hono/node-server@npm:^1.19.9 || ^2.0.5":',
      "2.1.0",
      "1.19.17",
    ],
    ["app/yarn.lock", "adm-zip", '"adm-zip@npm:~0.6.x":', "0.6.0", "0.5.10"],
    [
      "app/yarn.lock",
      "body-parser",
      '"body-parser@npm:~1.20.5":',
      "1.20.9",
      "1.20.5",
    ],
    [
      "app/yarn.lock",
      "body-parser",
      '"body-parser@npm:^2.2.2":',
      "2.4.0",
      "2.2.2",
    ],
    [
      "app/yarn.lock",
      "dompurify",
      '"dompurify@npm:3.4.17, dompurify@npm:^3.4.17":',
      "3.4.16",
      "3.4.12",
    ],
    [
      "server/yarn.lock",
      "ip-address",
      '"ip-address@npm:^10.1.1":',
      "10.5.0",
      "10.3.0",
    ],
    [
      "app/yarn.lock",
      "express",
      '"express@npm:4.22.2, express@npm:^4.19.0, express@npm:^4.18.2":',
      "4.22.2",
      "4.19.2",
    ],
    [
      "app/yarn.lock",
      "http-proxy-middleware",
      '"http-proxy-middleware@npm:^2.0.9":',
      "2.0.10",
      "2.0.9",
    ],
    [
      "app/yarn.lock",
      "picomatch",
      '"picomatch@npm:^2.0.4, picomatch@npm:^2.2.1, picomatch@npm:^2.2.3, picomatch@npm:^2.3.1":',
      "2.3.2",
      "2.3.1",
    ],
    [
      "app/yarn.lock",
      "picomatch",
      '"picomatch@npm:^4.0.0, picomatch@npm:^4.0.2, picomatch@npm:^4.0.3, picomatch@npm:^4.0.4":',
      "4.0.5",
      "4.0.3",
    ],
    ["yarn.lock", "postcss", '"postcss@npm:^8.5.28":', "8.5.29", "8.5.17"],
    [
      "app/yarn.lock",
      "mermaid",
      '"mermaid@npm:^12.2.0":',
      "11.17.2",
      "11.16.0",
    ],
    ["app/yarn.lock", "qs", '"qs@npm:~6.15.1":', "6.15.2", "6.14.1"],
    ["app/yarn.lock", "socks", '"socks@npm:^2.8.3":', "2.8.9", "2.7.1"],
    [
      "app/packages/filepicker/example/yarn.lock",
      "terser",
      '"terser@npm:^5.10.0, terser@npm:^5.31.1":',
      "5.49.2",
      "5.14.1",
    ],
    ["app/yarn.lock", "undici", '"undici@npm:6.28.1":', "6.28.1", "6.26.0"],
    ["app/yarn.lock", "undici", '"undici@npm:7.29.1":', "7.29.1", "7.27.0"],
    [
      "yarn.lock",
      "undici",
      '"undici@npm:8.11.2, undici@npm:^8.11.2":',
      "8.11.2",
      "8.7.0",
    ],
    [
      "app/packages/filepicker/example/yarn.lock",
      "uuid",
      '"uuid@npm:11.1.1":',
      "11.1.1",
      "8.3.2",
    ],
    [
      "app/packages/filepicker/example/yarn.lock",
      "websocket-driver",
      '"websocket-driver@npm:>=0.5.1, websocket-driver@npm:^0.7.4":',
      "0.7.5",
      "0.7.4",
    ],
    [
      "app/yarn.lock",
      "tar",
      '"tar@npm:^7.4.0, tar@npm:^7.4.3, tar@npm:^7.5.10, tar@npm:^7.5.22, tar@npm:^7.5.4, tar@npm:^7.5.7":',
      "8.0.2",
      "7.5.24",
    ],
    [
      "server/yarn.lock",
      "tar",
      '"tar@npm:^8.0.0":',
      "8.0.2",
      "8.0.1",
    ],
  ]) {
    // Synthetic fixtures keep downgrade coverage for supported versions even when
    // an upgraded application no longer installs that dependency or descriptor.
    const safeLockfile = descriptor + "\n  version: " + safeVersion + "\n";
    assert.deepEqual(
      validateYarnSecurityGraph({ [lockfile]: safeLockfile }),
      [],
    );
    const vulnerable = {
      [lockfile]: descriptor + "\n  version: " + vulnerableVersion + "\n",
    };
    assert.match(
      validateYarnSecurityGraph(vulnerable).join("\n"),
      new RegExp(
        `${lockfile.replaceAll(".", "\\.")}: ${packageName} ${vulnerableVersion.replaceAll(".", "\\.")} is below its patched security floor`,
      ),
    );
  }

  const prerelease = {
    ...yarnLockfiles,
    "app/yarn.lock": yarnLockfiles["app/yarn.lock"].replace(
      '"undici@npm:6.29.1":\n  version: 6.29.1',
      '"undici@npm:6.28.1":\n  version: 6.28.0-rc.1',
    ),
  };
  assert.match(
    validateYarnSecurityGraph(prerelease).join("\n"),
    /undici 6\.28\.0-rc\.1 is below its patched security floor/,
  );

  const buildMetadata = {
    ...yarnLockfiles,
    "app/yarn.lock": yarnLockfiles["app/yarn.lock"].replace(
      '"undici@npm:6.29.1":\n  version: 6.29.1',
      '"undici@npm:6.28.1":\n  version: 6.28.0+build.1',
    ),
  };
  assert.deepEqual(validateYarnSecurityGraph(buildMetadata), []);
});

test("the official SheetJS distribution stays source- and checksum-pinned", () => {
  assert.deepEqual(
    validateSheetJsDistribution(webPackage, appLock, appYarnConfig),
    [],
  );

  assert.match(
    validateSheetJsDistribution(
      webPackage.replace("xlsx-0.20.3", "xlsx-0.20.2"),
      appLock,
      appYarnConfig,
    ).join("\n"),
    /xlsx must remain pinned to https:\/\/cdn\.sheetjs\.com\/xlsx-0\.20\.3/,
  );
  assert.match(
    validateSheetJsDistribution(
      webPackage,
      appLock.replace("  version: 0.20.3", "  version: 0.20.2"),
      appYarnConfig,
    ).join("\n"),
    /xlsx must remain version 0\.20\.3/,
  );
  assert.match(
    validateSheetJsDistribution(
      webPackage,
      appLock.replace(
        "10/895c589c5f6ffc665184165b5aa5d337de0e2ee24ccd53d517d2378f3a8a7df82405b023fdcfde9f49d7de3d4ef1622cf2ef145316c9732c634a86ee313bad4f",
        "10/00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000",
      ),
      appYarnConfig,
    ).join("\n"),
    /xlsx immutable checksum changed/,
  );
  assert.match(
    validateSheetJsDistribution(
      webPackage,
      appLock,
      appYarnConfig.replace(
        "checksumBehavior: throw",
        "checksumBehavior: reset",
      ),
    ).join("\n"),
    /checksum failures must remain fatal/,
  );
});

test("a failed structural contract never suppresses the per-domain vulnerability scan", () => {
  // Regression guard. The structural assertions used to `throw` before
  // `runAudit` was reached, so a single declared-version mismatch stopped
  // `npm audit`/`yarn npm audit` from running for EVERY domain -- a security
  // gate that could not even start. The scan must now run regardless, and a
  // domain reporting nothing is indistinguishable from a domain never scanned
  // unless we record the invocations, so record them.
  const scannedDirectories = [];
  const runner = (command, args, options) => {
    const argv = Array.isArray(args) ? args.join(" ") : String(args ?? "");
    if (argv.includes("ls-files")) {
      // A deliberately bogus inventory, so the FIRST structural stage fails
      // and we are genuinely testing suppression rather than a green run.
      return {
        status: 0,
        stdout: "yarn.lock\0not/a/real/package-lock.json\0",
        stderr: "",
      };
    }
    scannedDirectories.push(
      path.relative(repositoryRoot, options.cwd).replaceAll("\\", "/") || ".",
    );
    return {
      status: 0,
      stdout: argv.includes("yarn npm audit") ? "" : "{}",
      stderr: "",
    };
  };

  let thrown;
  assert.throws(
    () => runProductionAudit(repositoryRoot, runner),
    (error) => {
      thrown = error;
      return true;
    },
  );
  // Precondition: prove the structural failure we are testing against is
  // actually present. Without this the assertion below could pass on a run
  // where nothing failed and nothing was suppressed.
  assert.match(thrown.message, /production dependency audit inventory failed/);

  assert.deepEqual(
    [...scannedDirectories].sort(),
    auditDomains.map((domain) => domain.directory).sort(),
  );
  // The comparison above is self-referential: it would still pass if a domain
  // were dropped from `auditDomains` entirely. Pin the literal count and the
  // literal directories so adding a lock domain without scanning it -- or
  // silently losing one -- fails here instead of going unnoticed. `e2e` is
  // named explicitly because it was the domain this coverage gap hid: it had
  // no committed lockfile, so it was never a domain at all.
  assert.equal(auditDomains.length, 8);
  assert.equal(scannedDirectories.length, 8);
  assert.deepEqual([...scannedDirectories].sort(), [
    ".",
    "app",
    "app/packages/filepicker/example",
    "cli/srn-client",
    "cli/srn-server",
    "e2e",
    "scripts",
    "server",
  ]);
});
