import { fileURLToPath, pathToFileURL } from "url";
import path from "path";
import fs from "fs";
import os from "os";
import { createHash } from "crypto";
import { execSync, execFileSync } from "child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// build.mjs lives inside NBOSP itself, so __dirname *is* the source folder.
const nbospDir = __dirname;
// Stage and output go one level up so we never copy the staging/output dirs
// into themselves while walking nbospDir.
const projectRoot = path.dirname(__dirname);
const stageDir = path.join(projectRoot, ".build-stage");
const outDir = path.join(projectRoot, "build");

// Folders/files that must never end up in the packaged output.
// (dev tooling, secrets, caches, logs — this is about what actually ships
// to the end user, not a .gitignore concern)
const EXCLUDE_NAMES = new Set([
  "node_modules",
  ".env",
  "keys",
  ".update-backups",
  ".update-keys",
  "server.log",
  "cache",
  "dist",
  ".zcode",
  ".kilo",
  ".vs",
  "graphify-out",
  ".graphifyignore",
  "data",
  ".git",
  ".github",
  ".cache",
  ".nwjs-cache",
  ".build-stage",
  "build",
  "build.mjs",
  "test",
  // SECURITY (2026-11-15 audit, finding M14): root/ is the RUNTIME
  // secrets store (app-secrets.js resolves process.cwd()/root — the live
  // ciphertext lives there, and only the *.key extension filter stopped the
  // master key file). It was never excluded, so every desktop bundle — and
  // via build/linux-x64 the kiosk ISO — shipped the dev machine's store.
  // gitignore gets the same entry so a real store never lands in a commit
  // (AUDIT.md SEC-29's recommendation, never applied).
  "root"
]);
// Exact relative paths (from NBOSP root) to exclude — for files that share a
// common name and shouldn't be blanket-excluded everywhere, only at this spot.
const EXCLUDE_RELATIVE_PATHS = new Set([
  path.join("js", "purify.min.js"),
  "vitest.config.js"
]);
const EXCLUDE_EXTENSIONS = new Set([".key", ".pem"]);
const EXCLUDE_EXACT_FILES = new Set(["cert.crt", "cert.key", "ca.crt", "ca.trusted"]);

function shouldSkip(name, relativePath) {
  if (EXCLUDE_NAMES.has(name)) return true;
  if (EXCLUDE_EXACT_FILES.has(name)) return true;
  if (EXCLUDE_RELATIVE_PATHS.has(relativePath)) return true;
  const ext = path.extname(name);
  if (EXCLUDE_EXTENSIONS.has(ext)) return true;
  return false;
}

function copyClean(src, dest, relBase = "") {
  const entries = fs.readdirSync(src, { withFileTypes: true });
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of entries) {
    const relPath = path.join(relBase, entry.name);
    if (shouldSkip(entry.name, relPath)) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyClean(srcPath, destPath, relPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function rmrf(dir) {
  if (!fs.existsSync(dir)) return;
  // Windows can throw EPERM/EBUSY if a file handle (antivirus scan, search
  // indexer, lingering npm child process) is still open on something inside
  // dir — Unix doesn't have this problem, deleting while a handle is open
  // just works there. Node's fs.rmSync has built-in retry-with-backoff for
  // exactly this, activated only when recursive is true.
  fs.rmSync(dir, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 300
  });
}

// H.264/AAC-capable libffmpeg.so from our own builds, pinned by hash per NW.js version.
const FFMPEG_SHA256 = {
  "0.123.0": "e96e7060e7b18c59b1062ad09feeac68baf77d0b1a9eacd64d71425c7d6f6726",
};

async function installFfmpeg(version, destination) {
  const expected = FFMPEG_SHA256[version];
  if (!expected) {
    throw new Error(`No pinned libffmpeg.so hash for NW.js ${version}; build one and add it to FFMPEG_SHA256.`);
  }
  const url = `https://github.com/DirazCoder/nwjs-ffmpeg-prebuilt/releases/download/${version}/linux-x64.zip`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`ffmpeg download failed with status ${response.status}: ${url}`);

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "nbosp-ffmpeg-"));
  try {
    const unzip = (name) => execFileSync("unzip", ["-oq", name], { cwd: workDir });
    fs.writeFileSync(path.join(workDir, "linux-x64.zip"), Buffer.from(await response.arrayBuffer()));
    unzip("linux-x64.zip");
    // The 0.123.0 asset wraps the build's zip in a second one.
    const inner = `${version}-linux-x64.zip`;
    if (fs.existsSync(path.join(workDir, inner))) unzip(inner);

    const library = fs.readFileSync(path.join(workDir, "libffmpeg.so"));
    const actual = createHash("sha256").update(library).digest("hex");
    if (actual !== expected) throw new Error(`libffmpeg.so hash mismatch: got ${actual}`);
    fs.writeFileSync(destination, library);
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

async function main() {
  // Which platform to build — passed by CI matrix (one native OS per
  // platform, so native modules like better-sqlite3 compile correctly for
  // that OS) or defaults to the current host OS for local/manual runs.
  const requestedPlatform =
    process.env.NBOSP_BUILD_PLATFORM || process.argv[2] || null;

  const platformDefs = {
    win: {
      platform: "win",
      arch: "x64",
      folder: "win-x64",
      appExtra: (icon) => ({ name: "NovaByte", icon, version: "3.0.2" })
    },
    linux: {
      platform: "linux",
      arch: "x64",
      folder: "linux-x64",
      appExtra: (icon) => ({ name: "NovaByte", icon, version: "3.0.2" })
    },
    osx: {
      platform: "osx",
      arch: "arm64",
      folder: "osx-arm64",
      appExtra: (icon) => ({
        name: "NovaByte",
        icon,
        LSApplicationCategoryType: "public.app-category.developer-tools",
        CFBundleVersion: "3.0.2",
        CFBundleShortVersionString: "3.0.2",
        NSHumanReadableCopyright: "Copyright © 2026 DirazCoder"
      })
    }
  };

  // Map to native host platform automatically if not specified (local runs)
  const hostPlatform =
    process.platform === "win32" ? "win" : process.platform === "darwin" ? "osx" : "linux";
  const targetKey = requestedPlatform || hostPlatform;

  if (!platformDefs[targetKey]) {
    console.error(
      `Unknown platform "${targetKey}". Expected one of: ${Object.keys(platformDefs).join(", ")}`
    );
    process.exit(1);
  }

  const iconExt = targetKey === "win" ? "ico" : targetKey === "osx" ? "icns" : "png";

  // Build type — ONE switch that coherently controls every dev/release knob in
  // this script (the NW.js flavor AND the dev chromium-args/dev_tools
  // stripping below), so you can never end up with a half-dev bundle:
  //   release (default)     -> "normal" NW.js flavor, dev flags stripped
  //   development           -> "sdk" flavor, dev flags KEPT (never ship these)
  // CI selects this from the workflow_dispatch dropdown in
  // .github/workflows/nbosp-os-iso.yml ("release" / "development"); locally
  // run NBOSP_BUILD_TYPE=development node build.mjs. The older per-knob env
  // overrides (NBOSP_NW_FLAVOR, NBOSP_KEEP_DEV_FLAGS) still work on top for
  // mixed local debugging.
  const buildType = String(process.env.NBOSP_BUILD_TYPE || "release")
    .trim()
    .toLowerCase();
  if (buildType !== "release" && buildType !== "development") {
    console.error(
      `Unknown NBOSP_BUILD_TYPE "${process.env.NBOSP_BUILD_TYPE}". Expected "release" or "development".`
    );
    process.exit(1);
  }
  const isDevelopmentBuild = buildType === "development";
  console.log(
    `Build type: ${buildType === "development" ? "development — dev flags KEPT + NW.js SDK flavor (not for shipping)" : "release — dev flags stripped + production NW.js flavor (normal)"}`
  );

  // 1. Clean previous build output and any leftover staging dir
  console.log("Cleaning previous build output...");
  rmrf(outDir);
  rmrf(stageDir);

  // 1a. Build all app packages from source before staging. Generated .novaapp
  // files are intentionally gitignored, so relying on local artifacts here
  // would omit first-party packages from clean release builds.
  console.log("Building NovaApp packages from source...");
  // SECURITY (2026-12-21 audit, finding L4): the interpolated shell string
  // broke out of its quoting when the checkout path contained double
  // quotes — the argv-array form has no shell to escape.
  execFileSync(process.execPath, [path.join(nbospDir, "build-apps.mjs")], {
    cwd: nbospDir,
    stdio: "inherit"
  });

  // 2. Stage a clean copy of NBOSP (node_modules excluded — installed fresh
  // below, natively on this host, so any native modules like better-sqlite3
  // compile for THIS platform, not whatever OS the script last ran on)
  console.log("Staging clean copy of NBOSP...");
  copyClean(nbospDir, stageDir);

  // 2a. Generate the runtime manifest of bundled system .novaapp packages
  // from the actual staged files. The runtime uses this manifest as the
  // source-of-truth list when reconciling persisted packages on boot.
  const bundleAppsStageDir = path.join(stageDir, 'js', 'apps');
  const bundleManifest = [];
  if (fs.existsSync(bundleAppsStageDir)) {
    for (const name of fs.readdirSync(bundleAppsStageDir)) {
      if (!name.endsWith('.novaapp')) continue;
      const fullPath = path.join(bundleAppsStageDir, name);
      try {
        const pkg = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
        if (pkg?.manifest?.id && pkg?.manifest?.system === true) {
          bundleManifest.push({
            id: pkg.manifest.id,
            file: `js/apps/${name}`,
            ...(pkg.manifest.systemService === true ? { systemService: true } : {}),
          });
        }
      } catch (e) {
        console.warn(`Skipping invalid bundled .novaapp ${name}:`, e.message);
      }
    }
  }
  bundleManifest.sort((a, b) => a.id.localeCompare(b.id));
  fs.writeFileSync(path.join(bundleAppsStageDir, 'novaapp-manifest.json'), JSON.stringify(bundleManifest, null, 2) + '\n');

  // 2b. package.json's window.icon/window.icons is the RUNTIME window icon
  // NW.js loads when the packaged app actually launches — separate from the
  // packaging-time icon passed to appExtra() below (which sets the .exe file
  // icon / macOS bundle icon and was already correctly resolved per-platform
  // via iconExt). The source package.json hardcodes this to
  // "assets/icon.png" regardless of platform. On Windows this produced
  // repeated "Unable to decode PNG" errors from Chromium's ui/gfx/image
  // decoder during window creation. The PNG itself is not corrupt (verified:
  // standard 8-bit RGBA, decodes fine with Pillow, and Linux's build loads
  // the identical file without error) — this looks like a Windows/NW.js
  // icon-loading quirk with that specific codepath rather than a bad file,
  // though the exact Chromium internals aren't confirmed firsthand. Since a
  // per-platform .ico/.icns already exists for packaging, pointing the
  // runtime window icon at the same native format sidesteps the issue.
  if (targetKey === "win") {
    const stagedPkgPath = path.join(stageDir, "package.json");
    const stagedPkg = JSON.parse(fs.readFileSync(stagedPkgPath, "utf8"));
    const winIconRel = `assets/icon.${iconExt}`; // "ico" on win
    if (stagedPkg.window) {
      stagedPkg.window.icon = winIconRel;
      if (stagedPkg.window.icons) {
        for (const key of Object.keys(stagedPkg.window.icons)) {
          stagedPkg.window.icons[key] = winIconRel;
        }
      }
    }
    fs.writeFileSync(stagedPkgPath, JSON.stringify(stagedPkg, null, 2));
    console.log(`Patched staged package.json window icon -> ${winIconRel} (Windows only)`);
  }

  // SECURITY (2026-11-15 audit, findings MED-3/SEC-02 escalation): the staged
  // package.json shipped the DEV manifest verbatim — "dev_tools": true plus
  // chromium-args containing --remote-debugging-port=9222 (an unauthenticated
  // CDP port on every end-user machine), --auto-open-devtools-for-tabs,
  // --disable-web-security and --allow-file-access-from-files. Only
  // window.icon was ever patched. Strip the dangerous flags for Release
  // builds (the default); Development builds — NBOSP_BUILD_TYPE=development,
  // or the CI workflow dropdown — keep them, as does the legacy
  // NBOSP_KEEP_DEV_FLAGS=1 for local debugging.
  if (!isDevelopmentBuild && process.env.NBOSP_KEEP_DEV_FLAGS !== "1") {
    const stagedPkgPath = path.join(stageDir, "package.json");
    const stagedPkg = JSON.parse(fs.readFileSync(stagedPkgPath, "utf8"));
    const DEV_ONLY_FLAGS = [
      "--remote-debugging-port=9222",
      "--auto-open-devtools-for-tabs",
      "--disable-web-security",
      "--allow-file-access-from-files"
    ];
    let stripped = false;
    if (stagedPkg["chromium-args"]) {
      const kept = String(stagedPkg["chromium-args"])
        .split(" ")
        .filter((arg) => {
          const drop = DEV_ONLY_FLAGS.some((flag) => arg.startsWith(flag));
          if (drop) stripped = true;
          return !drop && arg !== "";
        });
      // Rejoin plain args; preserve the quoted --js-flags form untouched (it
      // was split on spaces, so rebuild by re-quoting any arg starting with
      // --js-flags=" and missing its closing quote).
      const rebuilt = kept
        .map((arg) => (arg.startsWith('--js-flags="') && !arg.endsWith('"') ? `${arg}"` : arg))
        .join(" ");
      stagedPkg["chromium-args"] = rebuilt;
    }
    if (stagedPkg.window && stagedPkg.window.dev_tools === true) {
      stagedPkg.window.dev_tools = false;
      stripped = true;
    }
    if (stripped) {
      fs.writeFileSync(stagedPkgPath, JSON.stringify(stagedPkg, null, 2));
      console.log("Stripped dev-only chromium-args + dev_tools from staged package.json (release hardening)");
    }
  }
  // macOS/Linux keep the original PNG-based window.icon unpatched: Linux
  // already expects PNG (iconExt resolves to "png" there, so there'd be
  // nothing to change anyway), and whether NW.js's macOS runtime path even
  // reads window.icon at all — let alone whether it'd accept .icns there —
  // hasn't been verified. Only touching the platform with actual evidence
  // of a problem (Windows) avoids introducing an unverified change on a
  // platform that isn't currently broken.

  // 3. Install PRODUCTION dependencies only. --omit=dev skips devDependencies
  // like `nw` (the full NW.js SDK download — hundreds of MB of Chromium
  // runtime + nwjc + debug symbols) and `nw-builder` itself, neither of
  // which the shipped app ever needs at runtime — they're build-time-only
  // tools for producing the package, not something end users' copies should
  // carry. Without this flag, both were being installed into stageDir and
  // then packaged wholesale into package.nw, meaningfully inflating every
  // download for no runtime benefit. This is the one thing NovaByte Studio's
  // build.mjs already did correctly that NBOSP's was missing.
  //
  // nw-builder itself is imported from a SEPARATE, non-omitted install
  // below (step 4) rather than from stageDir, since build.mjs needs
  // nw-builder to run the build, but the *packaged app* must not ship it.
  console.log(`Running npm ci --omit=dev in staged copy (native to ${process.platform})...`);
  execSync("npm ci --omit=dev", { cwd: stageDir, stdio: "inherit" });

  // The clean staging copy excludes the generated vendor file. Recreate it
  // from the staged production dependency so the served script is shipped.
  const purifySource = path.join(stageDir, "node_modules", "dompurify", "dist", "purify.min.js");
  const purifyTarget = path.join(stageDir, "js", "purify.min.js");
  if (!fs.existsSync(purifySource)) {
    throw new Error(`DOMPurify vendor script is missing after npm install: ${purifySource}`);
  }
  fs.copyFileSync(purifySource, purifyTarget);

  // 4. nw-builder is a devDependency, so it's deliberately NOT in stageDir's
  // node_modules after the --omit=dev install above. Resolve it instead from
  // build.mjs's OWN location (NBOSP root, i.e. __dirname / nbospDir) — this
  // requires `npm install` (not `npm ci --omit=dev`) to have been run once
  // in NBOSP itself, separately from the staged copy, so nw-builder is
  // available here to actually perform the build. CI must install NBOSP's
  // own devDependencies before invoking this script for that reason.
  const nwBuilderPkgPath = path.join(nbospDir, "node_modules", "nw-builder", "package.json");
  const nwBuilderPkg = JSON.parse(fs.readFileSync(nwBuilderPkgPath, "utf8"));
  const nwBuilderEntry = pathToFileURL(
    path.join(nbospDir, "node_modules", "nw-builder", nwBuilderPkg.main)
  ).href;
  const { default: nwbuild } = await import(nwBuilderEntry);
  const nwRuntimePkg = JSON.parse(
    fs.readFileSync(path.join(nbospDir, "node_modules", "nw", "package.json"), "utf8")
  );
  const nwVersion = nwRuntimePkg.version.replace(/-sdk$/, "");

  // 5. Build only the requested platform
  const def = platformDefs[targetKey];
  const icon = path.join(stageDir, "assets", `icon.${iconExt}`);

  console.log(`Building ${def.platform}-${def.arch}...`);
  // SECURITY (2026-11-15 audit, finding MED-3): release bundles used to ship
  // the NW.js SDK flavor — the devtools-enabled runtime — which compounds
  // the dev chromium-args above (only the kiosk compensated, with
  // --disable-devtools). The NW.js download server publishes exactly two
  // flavors — "normal" (production) and "sdk" (devtools) — and nw-builder
  // validates the flavor against that list, so "regular" (an earlier typo
  // here) made every CI build die in options validation
  // ("regular flavor is not supported by this download server").
  // Development builds select "sdk" automatically; NBOSP_NW_FLAVOR=normal|sdk
  // remains as a manual override for mixed local debugging builds.
  const nwFlavorOverride = process.env.NBOSP_NW_FLAVOR;
  if (
    nwFlavorOverride !== undefined &&
    nwFlavorOverride !== "sdk" &&
    nwFlavorOverride !== "normal"
  ) {
    console.warn(
      `[build] NBOSP_NW_FLAVOR="${nwFlavorOverride}" ignored — expected "normal" or "sdk".`
    );
  }
  const nwFlavor =
    nwFlavorOverride === "sdk" || nwFlavorOverride === "normal"
      ? nwFlavorOverride
      : isDevelopmentBuild
        ? "sdk"
        : "normal";
  if (nwFlavor === "sdk") {
    console.warn("[build] SDK flavor — building the DEV runtime; do not ship this bundle.");
  }
  await nwbuild({
    mode: "build",
    version: nwVersion,
    flavor: nwFlavor,
    srcDir: stageDir,
    glob: false,
    platform: def.platform,
    arch: def.arch,
    outDir: path.join(outDir, def.folder),
    // Explicit cacheDir rather than relying on nw-builder's own default —
    // CI (build-release.yml) caches this exact path keyed on the nw/
    // nw-builder versions in package.json, so the ~150MB NW.js SDK
    // download only happens once per version bump instead of on every
    // run. Lives under nbospDir (not stageDir/outDir) so it survives
    // the "clean previous build output" step at the top of this script,
    // which deletes stageDir and outDir but not nbospDir itself.
    cacheDir: path.join(nbospDir, ".nwjs-cache"),
    // nw-builder only knows the upstream ffmpeg releases; ours is installed below.
    ffmpeg: false,
    app: def.appExtra(icon)
  });
  if (targetKey === "linux") {
    await installFfmpeg(nwVersion, path.join(outDir, def.folder, "lib", "libffmpeg.so"));
  }
  console.log(`Built for ${def.platform}-${def.arch} -> build/${def.folder}`);
  console.log(
    "Done. (.build-stage left in place — cleaned up automatically at the start of the next run)"
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});