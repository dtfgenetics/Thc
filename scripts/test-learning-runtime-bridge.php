<?php
// Exercise the generated deployment bridge in an isolated filesystem, not WordPress.
$bridge = stream_get_contents(STDIN);
$root = sys_get_temp_dir() . '/dtf-learning-test-' . bin2hex(random_bytes(8));
mkdir($root, 0700);
define('WPMU_PLUGIN_DIR', $root);
$options = []; $routes = []; $fail_state_write = false;
function add_action($name, $callback) { if ($name === 'rest_api_init') $callback(); }
function register_rest_route($namespace, $path, $route) { $GLOBALS['routes'][$path] = $route; }
function trailingslashit($value) { return rtrim($value, '/') . '/'; }
function wp_normalize_path($value) { return str_replace(chr(92), '/', $value); }
function wp_mkdir_p($dir) { return is_dir($dir) || mkdir($dir, 0700, true); }
function add_option($key, $value, ...$unused) { if (isset($GLOBALS['options'][$key])) return false; $GLOBALS['options'][$key] = $value; return true; }
function get_option($key, $default = false) { return $GLOBALS['options'][$key] ?? $default; }
function update_option($key, $value, ...$unused) { if ($GLOBALS['fail_state_write']) return false; $GLOBALS['options'][$key] = $value; return true; }
function delete_option($key) { unset($GLOBALS['options'][$key]); return true; }
function do_action(...$args) {}
function rest_ensure_response($value) { return $value; }
function current_user_can($cap) { return $cap === 'manage_options' && $GLOBALS['admin']; }
class WP_Error { public function __construct(public $code, public $message, public $data) {} }
class WP_REST_Request {
    public function __construct(private $token) {}
    public function get_header($name) { return $this->token; }
}
function check($condition, $message) { if (!$condition) throw new RuntimeException($message); }
function invoke_route($path) { return ($GLOBALS['routes'][$path]['callback'])(new WP_REST_Request('fixture-token')); }
function remove_tree($dir) {
    if (!is_dir($dir)) return;
    foreach (scandir($dir) as $name) {
        if ($name === '.' || $name === '..') continue;
        $target = $dir . '/' . $name;
        if (is_dir($target)) remove_tree($target); else unlink($target);
    }
    rmdir($dir);
}
try {
    eval($bridge);
    $file = $root . '/dtf-learning-search.php';
    $backup = $file . '.dtf-learning-search-backup';
    $old = 'original runtime';
    $desired = "<?php /* DTF Learning Search Runtime */ const DTF_LEARNING_SEARCH_VERSION = '1.0.2';";
    $admin = false;
    check(!($routes['/apply']['permission_callback'])(new WP_REST_Request('fixture-token')), 'Token alone must not authorize');
    $admin = true;
    check(!($routes['/apply']['permission_callback'])(new WP_REST_Request('wrong')), 'Administrator alone must not authorize');
    check(($routes['/apply']['permission_callback'])(new WP_REST_Request('fixture-token')), 'Administrator plus token authorized');
    $lock = fopen($root . '/.dtf-learning-search.lock', 'c');
    flock($lock, LOCK_EX);
    check(invoke_route('/apply')->code === 'dtf_learning_search_busy', 'Concurrent apply blocked');
    flock($lock, LOCK_UN); fclose($lock);
    file_put_contents($file, $old);
    $result = invoke_route('/apply');
    check(is_array($result) && $result['ok'] && file_get_contents($file) === $desired, 'Apply must write verified runtime');
    check(file_get_contents($backup) === $old, 'Original preserved');
    // Corrupted backup must not overwrite the serving runtime.
    file_put_contents($backup, 'corrupted');
    check(invoke_route('/rollback') instanceof WP_Error, 'Corrupt backup rejected');
    check(file_get_contents($file) === $desired, 'Corrupt backup leaves serving runtime intact');
    file_put_contents($backup, $old);
    // Simulate failure recording restoration after the serving file is restored.
    $fail_state_write = true;
    check(invoke_route('/rollback') instanceof WP_Error, 'Rollback state failure reported');
    check(file_get_contents($file) === $old && file_get_contents($backup) === $old, 'Recovery remains retryable after failed state write');
    $fail_state_write = false;
    check(invoke_route('/rollback')['rolledBack'] === true, 'Recovery can complete on retry');
    check(!file_exists($backup) && file_get_contents($file) === $old, 'Confirmed recovery removes backup only after restoration');
    check(invoke_route('/apply')['ok'] === true, 'Second apply');
    $state = $options['fixture-state'];
    $options['fixture-state']['records'] = [];
    check(invoke_route('/finalize')->code === 'dtf_learning_search_incomplete', 'Partial state cannot finalize');
    check(file_exists($backup), 'Partial state preserves backup');
    $options['fixture-state'] = $state;
    check(invoke_route('/finalize')['finalized'] === true, 'Complete verified state finalizes');
    check(!file_exists($backup) && file_get_contents($file) === $desired, 'Finalize retains serving runtime');
    check(invoke_route('/rollback')['rolledBack'] === false, 'Finalized runtime cannot be rolled back by stale request');
    echo "Runtime bridge filesystem recovery, lock, authorization and finalization tests passed.\n";
} finally {
    remove_tree($root);
}
