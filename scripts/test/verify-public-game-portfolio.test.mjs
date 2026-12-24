import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { promisify } from "node:util";

const run = promisify(execFile);
const gameRoute = "/games/terpocalypse/";
const hub = "<!doctype html><html><title>DTF Game Hub | Original Cannabis Browser Games</title></html>";
const game = '<!doctype html><html><title>Terpocalypse: Grow Room From Hell | DTF Game Hub</title><button>Enter The Veg Lab</button></html>';

test("public game verification rejects a 200 Game Hub fallback but accepts the actual game", async (t) => {
  const temp = await mkdtemp(path.join(os.tmpdir(), "game-portfolio-verify-"));
  t.after(() => rm(temp, { recursive: true, force: true }));
  await mkdir(path.join(temp, "scripts"));
  await mkdir(path.join(temp, "data"));
  const script = path.join(temp, "scripts", "verify-public-game-portfolio.mjs");
  await cp(new URL("../verify-public-game-portfolio.mjs", import.meta.url), script);
  await writeFile(path.join(temp, "data", "game-registry-v2.json"), JSON.stringify({
    games: [{ id: "terpocalypse", publicRoute: gameRoute }, { id: "game-hub", publicRoute: "/games/" }]
  }));
  let response = hub;
  const server = createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html" });
    res.end(new URL(req.url, "http://localhost").pathname === gameRoute ? response : hub);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const output = path.join(temp, "evidence.json");
  const env = {
    ...process.env, DTF_SITE_URL: `http://127.0.0.1:${server.address().port}`,
    GAME_LIVE_STRICT: "1", GAME_LIVE_FETCH_ATTEMPTS: "1", GAME_LIVE_EVIDENCE: output
  };
  await assert.rejects(run(process.execPath, [script], { env }), (error) => error.code === 1);
  let { evidence } = JSON.parse(await readFile(output, "utf8"));
  assert.equal(evidence[0].fallback, true);
  assert.equal(evidence[0].fallbackReason, "game-hub");
  assert.equal(evidence[0].ok, false);
  assert.equal(evidence[1].ok, true, "the actual Game Hub route is not a fallback");
  response = game;
  await run(process.execPath, [script], { env });
  ({ evidence } = JSON.parse(await readFile(output, "utf8")));
  assert.equal(evidence[0].fallback, false);
  assert.equal(evidence[0].ok, true);
});
