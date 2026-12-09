<?php
// Isolated WordPress contract fixture: no network or live WordPress access.
define('ABSPATH', __DIR__);
$options = [];
$writes = [];
$fail_write = false;
$administrator = false;
function add_action(...$args) {}
function wp_json_encode($value, $flags = 0) { return json_encode($value, $flags); }
function get_option($key, $default = false) { return $GLOBALS['options'][$key] ?? $default; }
function update_option($key, $value, $autoload = null) {
    $GLOBALS['writes'][] = $key;
    if ($GLOBALS['fail_write']) return false;
    $GLOBALS['options'][$key] = $value;
    return true;
}
function current_user_can($capability) { return $capability === 'manage_options' && $GLOBALS['administrator']; }
class WP_Error {
    public function __construct(public $code, public $message, public $data) {}
}
class WP_REST_Request extends ArrayObject {
    public function __construct($kind, private $payload = null) { parent::__construct(['kind' => $kind]); }
    public function get_json_params() { return $this->payload; }
}
class WP_REST_Response {
    public $headers = [];
    public function __construct(public $data, public $status) {}
    public function header($key, $value) { $this->headers[$key] = $value; }
}
require __DIR__ . '/../site/wordpress/mu-plugins/dtf-learning-search.php';
function check($condition, $message) {
    if (!$condition) throw new RuntimeException($message);
}
$payload = ['schemaVersion' => 3, 'documents' => array_fill(0, 20, ['title' => 'Example'])];
$req = new WP_REST_Request('search', $payload);
check(dtf_learning_search_get_index($req)->code === 'dtf_learning_search_missing_index', 'Missing index must not appear ready');
check(dtf_learning_search_write_index(new WP_REST_Request('search', []))->code === 'dtf_learning_search_invalid_payload', 'Invalid payload rejected');
check(count($writes) === 0, 'Invalid payload must not mutate storage');
$fail_write = true;
$failed = dtf_learning_search_write_index($req);
check($failed instanceof WP_Error && $failed->data['status'] === 503, 'Failed option write must not acknowledge success');
check(count($writes) === 1 && count($options) === 0, 'Failed payload write must not write metadata');
$fail_write = false;
$writes = [];
$result = dtf_learning_search_write_index($req);
check($result['ok'] && $result['changed'], 'Changed index must be saved');
check(count($writes) === 2, 'Changed payload and metadata saved exactly once');
check(dtf_learning_search_read_index('search') === $payload, 'Saved payload matches');
$writes = [];
$result = dtf_learning_search_write_index($req);
check($result['ok'] && !$result['changed'] && count($writes) === 0, 'Identical payload must skip both writes');
$changed = $payload; $changed['documents'][0]['title'] = 'New';
$fail_write = true;
$result = dtf_learning_search_write_index(new WP_REST_Request('search', $changed));
check($result instanceof WP_Error && dtf_learning_search_read_index('search') === $payload, 'Failed replacement preserves prior index');
check(str_starts_with(dtf_learning_search_get_index($req)->headers['Cache-Control'], 'public'), 'Visitor index remains cacheable');
$administrator = true;
check(str_contains(dtf_learning_search_get_index($req)->headers['Cache-Control'], 'no-store'), 'Administrator verification must not cache');
echo "Learning search option storage regression tests passed.\n";
