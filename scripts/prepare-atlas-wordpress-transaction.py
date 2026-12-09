#!/usr/bin/env python3
"""Prepare an exact eight-file Atlas publish candidate. Never contact WordPress.

The generated launcher is for the protected release workflow, not this
qualification job. It refuses to use credentials until its exact source and archive
checks pass. The review ZIP stays separate from the WordPress transaction ZIP.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
from runpy import run_path
import re
import subprocess
import sys
import tempfile
from io import BytesIO
import zipfile

SCRIPTS = Path(__file__).resolve().parent
rehearsal = run_path(str(SCRIPTS / "rehearse-atlas-runtime-transaction.py"))
readback = run_path(str(SCRIPTS / "verify-atlas-runtime-readback.py"))
PATHS = rehearsal["PATHS"]
PURPOSE = "dtfseeds-atlas-runtime-patch-transaction"
MANIFEST = rehearsal["MANIFEST"]
replace_once = rehearsal["replace_once"]


def prepare_archive(review: Path, review_sha: str, source_sha: str) -> bytes:
    # Read the checked bytes once into a private temporary file. The bytes
    # validated here must be the bytes repackaged, not a later path lookup.
    with review.open("rb") as stream:
        contents = stream.read(readback["MAX_ZIP"] + 1)
    with tempfile.TemporaryDirectory(prefix="atlas-qualified-") as root:
        copy = Path(root) / "review.zip"
        copy.write_bytes(contents)
        manifest = readback["qualified_manifest"](copy, review_sha)
    if manifest["sourceRevision"] != source_sha:
        raise ValueError("review archive is not bound to the requested release SHA")
    tx_manifest = {
        **manifest,
        "purpose": PURPOSE,
        "fileCount": len(PATHS),
        "wordPressOwnedRoutesExcluded": ["/", "/learn/", "/blog/"],
    }
    packed = BytesIO()
    with zipfile.ZipFile(BytesIO(contents)) as src, zipfile.ZipFile(packed, "w") as dst:
        for path in sorted(PATHS):
            dst.writestr(zipfile.ZipInfo(path), src.read(path))
        dst.writestr(zipfile.ZipInfo(MANIFEST), json.dumps(tx_manifest, sort_keys=True) + "\n")
    return packed.getvalue()


def assemble(source: str, review_sha: str, source_sha: str, upload_sha: str) -> str:
    source = replace_once(
        source, r"^const packagedHubVerifier = .*?^const packagedHubSources = .*?;$", "",
    )
    source = replace_once(
        source, r"^import \{ execFileSync as hubExecFileSync \} from 'node:child_process';$",
        "import { execFileSync } from 'node:child_process';",
    )
    source = replace_once(
        source, r"^const siteUrl = .*?;$", "const siteUrl = 'https://dtfseeds.com';",
    )
    startup = """
const archivePath = process.argv[2];
const reviewPath = process.argv[3];
const workspace = process.env.GITHUB_WORKSPACE;
const verifier = workspace && workspace + '/scripts/verify-atlas-runtime-readback.py';
const releaseSha = __SOURCE_SHA__;
const reviewSha = __REVIEW_SHA__;
const uploadSha = __UPLOAD_SHA__;
if (process.env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
    process.env.GITHUB_REF !== 'refs/heads/main' ||
    process.env.GITHUB_SHA !== releaseSha) {
  throw new Error('Atlas transaction requires a manual dispatch from its exact main revision.');
}
if (!archivePath || !reviewPath || !verifier) {
  throw new Error('Expected transaction ZIP, verified review ZIP and GitHub workspace.');
}
if (execFileSync('git', ['-C', workspace, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() !== releaseSha) {
  throw new Error('Atlas release checkout does not match the admitted revision.');
}
function boundedArchive(path) {
  const size = fs.statSync(path).size;
  if (size < 1 || size > 3 * 1024 * 1024) throw new Error('Atlas archive is outside limits.');
  const bytes = fs.readFileSync(path);
  if (bytes.length !== size) throw new Error('Atlas archive changed while reading.');
  return bytes;
}
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const archive = boundedArchive(archivePath);
const archiveBytes = archive.length;
const archiveSha256 = digest(archive);
if (archiveSha256 !== uploadSha || digest(boundedArchive(reviewPath)) !== reviewSha) {
  throw new Error('Atlas archive does not match the qualified transaction.');
}
if (!username || !password) throw new Error('WordPress credentials are required.');
let commitAttempted = false;
""".strip()
    for k, v in (("__SOURCE_SHA__", source_sha), ("__REVIEW_SHA__", review_sha), ("__UPLOAD_SHA__", upload_sha)):
        startup = startup.replace(k, json.dumps(v))
    source = replace_once(
        source, r"^const archivePath = .*?^if \(archiveBytes < 1 .*?;$", startup,
    )
    snippets = re.findall(r"^const snippetCode = String.raw`\n(.*?)^\x60\.trim\(\);$", source, re.M | re.S)
    if len(snippets) != 1:
        raise ValueError("expected one WordPress bridge")
    scoped = rehearsal["scope_bridge"](snippets[0], PURPOSE)
    # The shared WordPress option lock remains authoritative; Atlas may not
    # reclaim another resource's state/workspace, even when it looks stale.
    scoped = replace_once(
        scoped, r"            if \(is_array\(\$existing\).*?^            }",
        """            if (is_array($existing) && !empty($existing['id'])) {
                return new WP_Error('dtf_locked', 'Another deployment holds the server lock.', ['status' => 409]);
            }""",
    )
    scoped = replace_once(
        scoped,
        r"^            if \(!\$safe_id\(\$id\) \|\| !\$safe_sha\(\$sha\).*?;$",
        """            if ($id !== '${deploymentId}' || $sha !== '${uploadSha}' || $bytes !== ${archiveBytes}) {
                return new WP_Error('dtf_bad_init', 'Atlas transaction does not match its exact archive.', ['status'=>400]);
            }""",
    )
    source = source.replace(snippets[0], scoped, 1)
    source = replace_once(
        source, r"^async function flushHostingerCacheBestEffort\(\).*?(?=^async function wpRequest)",
        "async function flushHostingerCacheBestEffort() { return false; }\n\n",
    )
    source = replace_once(
        source, r"^  const response = await fetch\(\`\$\{siteUrl\}\$\{path\}\`, \{",
        """  const response = await fetch(`${siteUrl}${path}`, {
    redirect: 'error', signal: AbortSignal.timeout(30_000),""",
    )
    source = replace_once(
        source, r"^    throw new Error\(\`WordPress \$\{method\} \$\{path\} failed.*?;$",
        """    const code = typeof body?.code === 'string' && /^dtf_[a-z0-9_]+$/.test(body.code) ? body.code : 'request_failed';
    throw new Error(`WordPress ${method} ${path.split('?')[0]} failed (${response.status}): ${code}`);""",
    )
    source = replace_once(
        source, r"^      console.warn\(`WordPress GET retry.*?;$",
        "      console.warn(`WordPress GET retry ${attempt}/12 for ${path.split('?')[0]}: ${error?.message || error}`);",
    )
    source = replace_once(source, r"^  if \(!state \|\| !state.status\) return;$", """  if (!state || !state.status) {
    if (commitAttempted) {
      rollbackFailed = true;
      throw new Error('Atlas transaction state is unavailable after commit; retaining the recovery bridge.');
    }
    return;
  }""")
    source = replace_once(source, r"^  await commitWithRecovery\(\);$", "  commitAttempted = true;\n  await commitWithRecovery();")
    # Require the existing bridge plugin. No install, plugin toggling or broad
    # stale-snippet deletion is allowed as part of a eight-file Atlas update.
    source = replace_once(
        source, r"^  const pre = await queryCodeSnippetsPlugin\(\);.*?(?=^  const created)",
        """  const api = await wpGetRetry('/wp-json/code-snippets/v1/snippets/schema', { allow: [404] });
  if (!api.ok) throw new Error('Existing Code Snippets REST API is required.');
\n""",
    )
    # Broad-suite stale-snippet cleanup must not remove a retained Atlas
    # recovery endpoint. Use a distinct name tied to its transaction ID.
    source = replace_once(
        source, r"^    name: \`DTF Public Suite Deploy V2 .*?,$",
        "    name: `DTF Atlas Runtime V2 ${deploymentId}`,",
    )
    source = replace_once(
        source, r"^    desc: 'Temporary authenticated transactional bridge.*?,$",
        "    desc: 'Temporary authenticated bridge for an exact Atlas runtime update.',",
    )
    source = replace_once(
        source, r"^    console.error\('Rollback failed; temporary recovery snippet is intentionally left active\.'\);$",
        "    console.error(`Atlas transaction ${deploymentId} has uncertain recovery or cleanup; its bridge remains active.`);",
    )
    source = replace_once(
        source, r"^  async function restoreFinalizeBridge\(\).*?(?=^  await uploadArchive\(\);)",
        """  async function finalizeWithBridgeRecovery() {
    return postSuite('finalize');
  }
\n""",
    )
    source = replace_once(
        source, r"^const liveChecks = .*?(?=^async function recoverFailure)",
        """async function verifyLive() {
  // The verifier independently checks policy, archive identity and all public
  // bytes. A nonzero exit propagates to the existing rollback handler.
  execFileSync('python3', [verifier, reviewPath, '--archive-sha256', reviewSha], {
    stdio: 'inherit', timeout: 60_000,
  });
}
\n""",
    )
    source = replace_once(
        source, r"^  console.log\(JSON.stringify\(\{ ok: true, deploymentId, archiveBytes, archiveSha256, verifiedRoutes:.*?;$",
        f"  console.log(JSON.stringify({{ ok: finalization === 'finalized', deploymentId, archiveBytes, archiveSha256, reviewSha, verifiedRoutes: {len(PATHS)}, finalization }}));\n"
        "  if (finalization !== 'finalized') { rollbackFailed = true; process.exitCode = 1; }",
    )
    return source


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source_sha")
    parser.add_argument("review", type=Path)
    parser.add_argument("review_sha")
    parser.add_argument("output", type=Path, help="A new directory for the candidate")
    args = parser.parse_args()
    try:
        # No network calls; build from the repository's own hash-checked base.
        if args.source_sha != subprocess.check_output(
            ["git", "rev-parse", "HEAD"], cwd=SCRIPTS, text=True,
        ).strip():
            raise ValueError("candidate source must be the exact checked-out release commit")
        package = prepare_archive(args.review, args.review_sha, args.source_sha)
        package_sha = hashlib.sha256(package).hexdigest()
        with tempfile.TemporaryDirectory(prefix="atlas-transaction-base-") as root:
            base = Path(root) / "base.mjs"
            subprocess.run(["python3", str(SCRIPTS / "assemble-wordpress-suite-v2.py"), str(base)], check=True)
            launcher = assemble(base.read_text(), args.review_sha, args.source_sha, package_sha)
        args.output.mkdir()
        (args.output / "atlas-transaction.zip").write_bytes(package)
        (args.output / "atlas-transaction.mjs").write_text(launcher)
        print(json.dumps({"sourceRevision": args.source_sha, "reviewSha256": args.review_sha, "transactionSha256": package_sha}))
    except (OSError, ValueError, zipfile.BadZipFile, subprocess.CalledProcessError) as error:
        print(f"Atlas transaction refused: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
