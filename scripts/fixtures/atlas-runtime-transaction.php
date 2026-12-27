<?php
declare(strict_types=1);
namespace DtfAtlasRehearsal;

// Minimal WordPress API double; the bridge still uses PHP ZipArchive,
// filesystem I/O, its real REST callbacks, lock handling and rollback.
final class WP_Error {
    public function __construct(public string $code, public string $message, public array $data) {}
}

final class WP_REST_Request {
    public function __construct(private array $params, private string $token) {}
    public function get_param(string $key): mixed { return $this->params[$key] ?? null; }
    public function get_header(string $name): string { return $name === 'x-dtf-suite-token' ? $this->token : ''; }
}

final class SimulatedInterruption extends \RuntimeException {}
function add_action(string $event, callable $handler): void { $handler(); }
function register_rest_route(string $namespace, string $route, array $handler): void {
    $GLOBALS['callbacks'][$namespace . $route] = $handler;
}
function wp_normalize_path(string $path): string { return $path; }
function wp_mkdir_p(string $path): bool { return is_dir($path) || mkdir($path, 0700, true); }
function trailingslashit(string $path): string { return rtrim($path, '/') . '/'; }
function get_option(string $key, mixed $default): mixed { return $GLOBALS['options'][$key] ?? $default; }
function add_option(string $key, mixed $value, string $deprecated, bool $autoload): bool {
    if (array_key_exists($key, $GLOBALS['options'])) return false;
    return update_option($key, $value, $autoload);
}
function update_option(string $key, mixed $value, bool $autoload): bool {
    $GLOBALS['options'][$key] = $value;
    return true;
}
function delete_option(string $key): void { unset($GLOBALS['options'][$key]); }
function is_wp_error(mixed $result): bool { return $result instanceof WP_Error; }
function rest_ensure_response(array $result): array { return $result; }
function flush_rewrite_rules(bool $hard): void {}
function rename(string $src, string $dst): bool {
    if (
        $GLOBALS['scenario'] === 'interrupted' &&
        str_contains($src, '/stage/') &&
        $dst === ABSPATH . $GLOBALS['interrupted_target']
    ) {
        throw new SimulatedInterruption('Simulated process exit before placing the V4 renderer');
    }
    return \rename($src, $dst);
}

function require_true(bool $ok, string $message): void {
    if (!$ok) throw new \RuntimeException($message);
}
function call_route(string $route, array $params = [], string $token = 'fixture-token'): array|WP_Error {
    $id = str_repeat('a', 24);
    $handler = $GLOBALS['callbacks']['dtf-suite/v2-' . $id . $route];
    $request = new WP_REST_Request(['deployment_id' => $id, ...$params], $token);
    if (!$handler['permission_callback']($request)) return new WP_Error('denied', 'Invalid fixture token', []);
    return $handler['callback']($request);
}
function check_status(array|WP_Error $response, string $status): void {
    require_true(
        is_array($response) && ($response['status'] ?? '') === $status,
        'Expected ' . $status . ', got ' . json_encode($response),
    );
}
function read_file(string $path): string|false { return is_file($path) ? file_get_contents($path) : false; }
function seed_file(string $path, string $contents): void {
    require_true(wp_mkdir_p(dirname($path)), 'Could not create fixture parent');
    require_true(file_put_contents($path, $contents) === strlen($contents), 'Could not create fixture file');
}

[, $bridge, $fixture, $scenario, $paths_json] = $argv;
require_true(PHP_SAPI === 'cli' && class_exists(\ZipArchive::class), 'PHP CLI with ZipArchive is required');
define(__NAMESPACE__ . '\\ABSPATH', $fixture . '/site/');
$GLOBALS['options'] = [];
$GLOBALS['callbacks'] = [];
$GLOBALS['scenario'] = $scenario;
$paths = json_decode($paths_json, true, flags: JSON_THROW_ON_ERROR);
$GLOBALS['interrupted_target'] = 'atlas/atlas-3d-v4.js';
$svg = 'assets/education/infographics/chlorosis-pattern-check.svg';
$old = [];
$only_changed = match($scenario) {
    'only-landing' => ['atlas/index.html'],
    'landing-and-v3' => ['atlas/atlas-v3.js', 'atlas/index.html'],
    default => [],
};
foreach (($only_changed ? $paths : array_filter($paths, fn($p) => $p !== $svg)) as $rel) {
    $old[$rel] = $only_changed && !in_array($rel, $only_changed, true) ? "candidate: $rel\n" : "original: $rel\n";
    if ($scenario === 'landing-drift' && $rel === 'atlas/index.html') $old[$rel] = "unreviewed newer landing";
    if ($scenario === 'v3-drift' && $rel === 'atlas/atlas-v3.js') $old[$rel] = "unreviewed newer script";
    seed_file(ABSPATH . $rel, $old[$rel]);
}
$unrelated = [
    'games/index.html' => 'games unchanged',
    'learn/index.html' => 'lessons unchanged',
    'atlas/data/atlas-not-in-payload.json' => 'atlas data unchanged',
    'seeds/index.html' => 'purchasing disabled',
];
foreach ($unrelated as $rel => $contents) seed_file(ABSPATH . $rel, $contents);
if ($scenario === 'linked-parent') {
    seed_file($fixture . '/outside/keep.svg', 'outside site');
    wp_mkdir_p(dirname(dirname(ABSPATH . $svg)));
    symlink($fixture . '/outside', dirname(ABSPATH . $svg));
}
if ($scenario === 'directory-target') {
    seed_file(ABSPATH . $svg . '/keep', 'not an Atlas asset');
}

require $bridge;
$zip = file_get_contents($fixture . '/fixture.zip');
$sha = hash('sha256', $zip);
$init = ['archive_bytes' => strlen($zip), 'archive_sha256' => $sha];
require_true(call_route('/init', $init, 'bad-token')->code === 'denied', 'Invalid token must not initialize');
$lock = 'dtf_suite_deploy_lock';
$GLOBALS['options'][$lock] = ['id' => str_repeat('b', 24), 'ts' => time()];
require_true(call_route('/init', $init)->code === 'dtf_locked', 'Shared publisher lock did not block Atlas');
unset($GLOBALS['options'][$lock]);
check_status(call_route('/init', $init), 'uploading');
$chunk = call_route('/chunk', ['offset' => 0, 'chunk_sha256' => $sha, 'data_b64' => base64_encode($zip)]);
require_true(is_array($chunk) && ($chunk['uploaded_bytes'] ?? 0) === strlen($zip), 'Chunk upload failed');

$rejections = [
    'unrelated' => 'dtf_not_allowed',
    'missing' => 'dtf_required_declared',
    'corrupt' => 'dtf_stage_hash',
    'review' => 'dtf_manifest',
    'linked-parent' => 'dtf_atlas_target_parent',
    'directory-target' => 'dtf_atlas_target_type',
    'landing-drift' => 'dtf_atlas_landing_changed',
    'v3-drift' => 'dtf_atlas_v3_changed',
];
try {
    $result = call_route('/commit');
    require_true($scenario !== 'interrupted', 'Interruption was not exercised');
    if (isset($rejections[$scenario])) {
        require_true(is_wp_error($result) && $result->code === $rejections[$scenario], json_encode($result));
        check_status(call_route('/abort'), 'aborted');
    } else {
        check_status($result, 'deployed');
        require_true($result['targets'] === $paths, 'Commit touched unexpected paths');
        foreach ($paths as $rel) require_true(read_file(ABSPATH . $rel) === "candidate: $rel\n", "Candidate bytes not placed: $rel");
        if ($only_changed) {
            $applied = get_option('dtf_suite_state_' . str_repeat('a', 24), []);
            require_true(array_column($applied['applied'], 'rel') === $only_changed, 'Unchanged files were swapped or the landing was exposed before v3');
        }
        if ($scenario === 'rollback' || $only_changed) {
            check_status(call_route('/rollback'), 'rolled_back');
            check_status(call_route('/rollback'), 'rolled_back');
        }
        check_status(call_route('/finalize'), 'finalized');
    }
} catch (SimulatedInterruption $error) {
    require_true($scenario === 'interrupted', 'Unexpected interruption');
    require_true(read_file(ABSPATH . $paths[0]) === "candidate: $paths[0]\n", 'Earlier swap did not occur');
    require_true(!file_exists(ABSPATH . $GLOBALS['interrupted_target']), 'V4 renderer should be in backup');
    require_true(call_route('/finalize')->code === 'dtf_finalize_state', 'Interrupted transaction was finalized');
    check_status(call_route('/rollback'), 'rolled_back');
    check_status(call_route('/finalize'), 'finalized');
}

if ($scenario !== 'finalize') {
    foreach ($old as $rel => $contents) require_true(read_file(ABSPATH . $rel) === $contents, "Original not preserved: $rel");
    if (!$only_changed) require_true(!is_file(ABSPATH . $svg), 'Fresh SVG was not removed');
}
if ($scenario === 'linked-parent') {
    require_true(read_file($fixture . '/outside/keep.svg') === 'outside site', 'Outside path was touched');
    require_true(!file_exists($fixture . '/outside/' . basename($svg)), 'SVG escaped the fixture site root');
}
if ($scenario === 'directory-target') require_true(read_file(ABSPATH . $svg . '/keep') === 'not an Atlas asset', 'Existing directory was replaced');
foreach ($unrelated as $rel => $contents) require_true(read_file(ABSPATH . $rel) === $contents, "Unrelated file changed: $rel");
require_true($GLOBALS['options'] === [], 'Transaction left state or lock');
require_true(!file_exists(ABSPATH . '.dtf-suite-work/' . str_repeat('a', 24)), 'Transaction left its work directory');
echo "PASS $scenario\n";
