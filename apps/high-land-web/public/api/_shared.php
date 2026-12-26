<?php
/**
 * Shared file-backed room API helpers for DTF/THC browser games.
 *
 * This is intentionally dependency-free for shared hosting such as Hostinger.
 * It stores room JSON files beside the deployed game under api/_rooms/.
 */

declare(strict_types=1);

const THC_GAME_API_VERSION = '1.1.0';
const THC_GAME_ROOM_CODE_LENGTH = 6;
const THC_GAME_MAX_PLAYERS_DEFAULT = 10;
const THC_GAME_ROOM_TTL_SECONDS = 86400;
const THC_GAME_CREDENTIAL_MIN_LENGTH = 32;

function api_liveops_state(): array
{
    $enabledRaw = getenv('HIGH_LAND_ENABLED');
    $enabled = $enabledRaw === false || $enabledRaw === '' || $enabledRaw !== 'false';
    $maintenance = getenv('HIGH_LAND_MAINTENANCE_MODE') === 'true';
    $mpEnabledRaw = getenv('HIGH_LAND_MULTIPLAYER_ENABLED');
    $multiplayerEnabled = $mpEnabledRaw === false || $mpEnabledRaw === '' || $mpEnabledRaw !== 'false';
    $messageRaw = getenv('HIGH_LAND_LIVEOPS_MESSAGE');
    $message = is_string($messageRaw) ? api_clean_string($messageRaw, 240) : '';
    $retryRaw = getenv('HIGH_LAND_RETRY_AFTER_SECONDS');
    $retryAfterSeconds = ($retryRaw !== false && $retryRaw !== '' && is_numeric($retryRaw) && (int)$retryRaw >= 0) ? (int)$retryRaw : null;
    $mode = !$enabled ? 'disabled' : ($maintenance ? 'maintenance' : (!$multiplayerEnabled ? 'multiplayer-disabled' : 'normal'));
    return [
        'enabled' => $enabled,
        'maintenance' => $maintenance,
        'multiplayerEnabled' => $multiplayerEnabled,
        'mode' => $mode,
        'available' => $mode === 'normal',
        'message' => $message,
        'retryAfterSeconds' => $retryAfterSeconds
    ];
}

function api_require_multiplayer_available(): void
{
    $state = api_liveops_state();
    if (!$state['enabled']) {
        if ($state['retryAfterSeconds'] !== null) {
            header('Retry-After: ' . (string)$state['retryAfterSeconds']);
        }
        api_send_json([
            'ok' => false,
            'error' => $state['message'] !== '' ? $state['message'] : 'High Land multiplayer is temporarily disabled.',
            'mode' => $state['mode'],
            'retryAfterSeconds' => $state['retryAfterSeconds']
        ], 503);
    }
    if ($state['maintenance']) {
        if ($state['retryAfterSeconds'] !== null) {
            header('Retry-After: ' . (string)$state['retryAfterSeconds']);
        }
        api_send_json([
            'ok' => false,
            'error' => $state['message'] !== '' ? $state['message'] : 'High Land multiplayer is temporarily under maintenance.',
            'mode' => $state['mode'],
            'retryAfterSeconds' => $state['retryAfterSeconds']
        ], 503);
    }
    if (!$state['multiplayerEnabled']) {
        if ($state['retryAfterSeconds'] !== null) {
            header('Retry-After: ' . (string)$state['retryAfterSeconds']);
        }
        api_send_json([
            'ok' => false,
            'error' => $state['message'] !== '' ? $state['message'] : 'High Land multiplayer is temporarily disabled.',
            'mode' => $state['mode'],
            'retryAfterSeconds' => $state['retryAfterSeconds']
        ], 503);
    }
}

function api_metrics_path(): string
{
    return api_rooms_dir() . '/.metrics.json';
}

function api_record_operation(string $name): void
{
    static $shutdownRegistered = false;
    $startedAtMs = (int)round(microtime(true) * 1000);
    if (!$shutdownRegistered) {
        $shutdownRegistered = true;
        register_shutdown_function(static function () use ($name, $startedAtMs): void {
            $status = http_response_code();
            if (is_int($status) && $status >= 400) {
                api_record_error($name);
            }
            $elapsed = (int)round(microtime(true) * 1000) - $startedAtMs;
            api_record_timing(max(0, $elapsed));
        });
    }
    $path = api_metrics_path();
    $lock = fopen($path . '.lock', 'c');
    if ($lock === false) {
        return;
    }
    flock($lock, LOCK_EX);
    $current = is_file($path) ? json_decode(file_get_contents($path) ?: '{}', true) : [];
    if (!is_array($current)) {
        $current = [];
    }
    $current['requests'] = ((int)($current['requests'] ?? 0)) + 1;
    $current[$name] = ((int)($current[$name] ?? 0)) + 1;
    $current['updatedAt'] = api_now();
    @file_put_contents($path, json_encode($current, JSON_UNESCAPED_SLASHES), LOCK_EX);
    flock($lock, LOCK_UN);
    fclose($lock);
}

function api_record_error(string $operation): void
{
    $path = api_metrics_path();
    $lock = fopen($path . '.lock', 'c');
    if ($lock === false) {
        return;
    }
    flock($lock, LOCK_EX);
    $current = is_file($path) ? json_decode(file_get_contents($path) ?: '{}', true) : [];
    if (!is_array($current)) {
        $current = [];
    }
    $current['errors'] = ((int)($current['errors'] ?? 0)) + 1;
    $current['runtime_error'] = ((int)($current['runtime_error'] ?? 0)) + 1;
    if ($operation === 'create') {
        $current['room_create_failed'] = ((int)($current['room_create_failed'] ?? 0)) + 1;
    }
    if ($operation === 'join') {
        $current['room_join_failed'] = ((int)($current['room_join_failed'] ?? 0)) + 1;
    }
    $current['updatedAt'] = api_now();
    @file_put_contents($path, json_encode($current, JSON_UNESCAPED_SLASHES), LOCK_EX);
    flock($lock, LOCK_UN);
    fclose($lock);
}

function api_record_timing(int $durationMs): void
{
    if ($durationMs < 0) {
        return;
    }
    $path = api_metrics_path();
    $lock = fopen($path . '.lock', 'c');
    if ($lock === false) {
        return;
    }
    flock($lock, LOCK_EX);
    $current = is_file($path) ? json_decode(file_get_contents($path) ?: '{}', true) : [];
    if (!is_array($current)) {
        $current = [];
    }
    $current['lastRequestDurationMs'] = $durationMs;
    $current['requestDurationTotalMs'] = ((int)($current['requestDurationTotalMs'] ?? 0)) + $durationMs;
    $current['requestDurationCount'] = ((int)($current['requestDurationCount'] ?? 0)) + 1;
    $current['updatedAt'] = api_now();
    @file_put_contents($path, json_encode($current, JSON_UNESCAPED_SLASHES), LOCK_EX);
    flock($lock, LOCK_UN);
    fclose($lock);
}

function api_operation_metrics(): array
{
    $path = api_metrics_path();
    $current = is_file($path) ? json_decode(file_get_contents($path) ?: '{}', true) : [];
    $defaults = [
        'requests' => 0,
        'errors' => 0,
        'room_create_failed' => 0,
        'room_join_failed' => 0,
        'runtime_error' => 0,
        'lastRequestDurationMs' => null,
        'requestDurationTotalMs' => 0,
        'requestDurationCount' => 0
    ];
    return is_array($current) ? array_merge($defaults, $current) : $defaults;
}

function api_send_json(array $payload, int $statusCode = 200): void
{
    http_response_code($statusCode);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    echo json_encode($payload, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    exit;
}

function api_read_json_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }

    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) {
        api_send_json([
            'ok' => false,
            'error' => 'Invalid JSON body.'
        ], 400);
    }

    return $decoded;
}

/**
 * @param mixed $value
 */
function api_clean_string($value, int $maxLength = 80): string
{
    $text = is_string($value) ? $value : '';
    $text = trim(preg_replace('/\s+/', ' ', $text) ?? '');
    $text = strip_tags($text);
    if (function_exists('mb_substr')) {
        return mb_substr($text, 0, $maxLength);
    }
    return substr($text, 0, $maxLength);
}

/**
 * @param mixed $value
 */
function api_clean_slug($value, string $fallback = 'high-land'): string
{
    $text = strtolower(api_clean_string($value, 60));
    $text = preg_replace('/[^a-z0-9-]/', '-', $text) ?? '';
    $text = trim(preg_replace('/-+/', '-', $text) ?? '', '-');
    return $text !== '' ? $text : $fallback;
}

/**
 * @param mixed $value
 */
function api_clean_room_code($value): string
{
    $text = strtoupper(api_clean_string($value, 16));
    return preg_replace('/[^A-Z0-9]/', '', $text) ?? '';
}

function api_now(): string
{
    return gmdate('c');
}

function api_rooms_dir(): string
{
    $dir = __DIR__ . '/_rooms';
    if (!is_dir($dir) && !mkdir($dir, 0755, true) && !is_dir($dir)) {
        api_send_json([
            'ok' => false,
            'error' => 'Could not create room storage directory.'
        ], 500);
    }
    return $dir;
}

function api_room_path(string $roomCode): string
{
    $code = api_clean_room_code($roomCode);
    if ($code === '') {
        api_send_json([
            'ok' => false,
            'error' => 'Room code is required.'
        ], 400);
    }
    return api_rooms_dir() . '/' . $code . '.json';
}

function api_generate_room_code(): string
{
    $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $max = strlen($alphabet) - 1;
    $code = '';
    for ($i = 0; $i < THC_GAME_ROOM_CODE_LENGTH; $i++) {
        $code .= $alphabet[random_int(0, $max)];
    }
    return $code;
}

function api_require_credential_value(array $data): string
{
    $credential = api_clean_string($data['credential'] ?? '', 256);
    if (strlen($credential) < THC_GAME_CREDENTIAL_MIN_LENGTH) {
        api_send_json([
            'ok' => false,
            'error' => 'A valid room credential is required.'
        ], 401);
    }
    return $credential;
}

function api_hash_credential(string $credential): string
{
    return hash('sha256', $credential);
}

function api_new_player(array $data, int $index): array
{
    $defaultName = 'Player ' . ($index + 1);
    $name = api_clean_string($data['playerName'] ?? $data['name'] ?? $defaultName, 40);
    if ($name === '') {
        $name = $defaultName;
    }

    $id = api_clean_string($data['playerId'] ?? '', 80);
    if ($id === '') {
        $id = 'player-' . bin2hex(random_bytes(6));
    }

    $credential = api_require_credential_value($data);

    return [
        'id' => $id,
        'name' => $name,
        'token' => api_clean_string($data['token'] ?? 'token' . strtoupper(chr(65 + min($index, 25))), 20),
        'color' => api_clean_string($data['color'] ?? api_default_player_color($index), 20),
        'host' => (bool)($data['host'] ?? false),
        'connected' => true,
        'joinedAt' => api_now(),
        'authHash' => api_hash_credential($credential)
    ];
}

function api_default_player_color(int $index): string
{
    $colors = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6', '#f43f5e', '#84cc16'];
    return $colors[$index % count($colors)];
}

function api_read_room(string $roomCode): ?array
{
    $path = api_room_path($roomCode);
    if (!is_file($path)) {
        return null;
    }

    $contents = file_get_contents($path);
    if ($contents === false) {
        return null;
    }

    $room = json_decode($contents, true);
    return is_array($room) ? $room : null;
}

function api_public_room(array $room): array
{
    $public = $room;
    $players = is_array($room['players'] ?? null) ? $room['players'] : [];
    $public['players'] = array_map(static function ($player): array {
        if (!is_array($player)) {
            return [];
        }
        unset($player['authHash'], $player['credential']);
        return $player;
    }, $players);
    return $public;
}

function api_require_player_credential(array $room, string $playerId, string $credential): array
{
    if ($playerId === '') {
        api_send_json(['ok' => false, 'error' => 'playerId is required.'], 400);
    }

    $credential = api_clean_string($credential, 256);
    if (strlen($credential) < THC_GAME_CREDENTIAL_MIN_LENGTH) {
        api_send_json(['ok' => false, 'error' => 'A valid room credential is required.'], 401);
    }

    $players = is_array($room['players'] ?? null) ? $room['players'] : [];
    foreach ($players as $player) {
        if (!is_array($player) || ($player['id'] ?? '') !== $playerId) {
            continue;
        }

        $storedHash = api_clean_string($player['authHash'] ?? '', 128);
        if ($storedHash === '' || !hash_equals($storedHash, api_hash_credential($credential))) {
            api_send_json(['ok' => false, 'error' => 'Room credential rejected.'], 403);
        }
        return $player;
    }

    api_send_json(['ok' => false, 'error' => 'Player is not in this room.'], 403);
}

function api_write_room(array $room): array
{
    $room['updatedAt'] = api_now();
    $path = api_room_path((string)$room['code']);
    $encoded = json_encode($room, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    if ($encoded === false) {
        api_send_json([
            'ok' => false,
            'error' => 'Could not encode room state.'
        ], 500);
    }

    $lockPath = $path . '.lock';
    $lock = fopen($lockPath, 'c');
    if ($lock === false) {
        api_send_json([
            'ok' => false,
            'error' => 'Could not open room lock.'
        ], 500);
    }

    flock($lock, LOCK_EX);
    $result = file_put_contents($path, $encoded, LOCK_EX);
    flock($lock, LOCK_UN);
    fclose($lock);

    if ($result === false) {
        api_send_json([
            'ok' => false,
            'error' => 'Could not save room state.'
        ], 500);
    }

    return $room;
}

function api_mutate_room(string $roomCode, callable $mutator): array
{
    $path = api_room_path($roomCode);
    if (!is_file($path)) {
        api_send_json([
            'ok' => false,
            'error' => 'Room not found.'
        ], 404);
    }

    $lockPath = $path . '.lock';
    $lock = fopen($lockPath, 'c');
    if ($lock === false) {
        api_send_json([
            'ok' => false,
            'error' => 'Could not open room lock.'
        ], 500);
    }

    flock($lock, LOCK_EX);
    $contents = file_get_contents($path);
    $room = $contents === false ? null : json_decode($contents, true);
    if (!is_array($room)) {
        flock($lock, LOCK_UN);
        fclose($lock);
        api_send_json([
            'ok' => false,
            'error' => 'Room state is damaged.'
        ], 500);
    }

    $room = $mutator($room);
    if (!is_array($room)) {
        flock($lock, LOCK_UN);
        fclose($lock);
        api_send_json([
            'ok' => false,
            'error' => 'Room mutation failed.'
        ], 500);
    }

    $room['updatedAt'] = api_now();
    $encoded = json_encode($room, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
    if ($encoded === false || file_put_contents($path, $encoded) === false) {
        flock($lock, LOCK_UN);
        fclose($lock);
        api_send_json([
            'ok' => false,
            'error' => 'Could not save room state.'
        ], 500);
    }

    flock($lock, LOCK_UN);
    fclose($lock);
    return $room;
}

function api_create_room(array $data): array
{
    api_cleanup_old_rooms();

    $game = api_clean_slug($data['game'] ?? 'high-land');
    $maxPlayers = (int)($data['maxPlayers'] ?? THC_GAME_MAX_PLAYERS_DEFAULT);
    $maxPlayers = max(2, min(THC_GAME_MAX_PLAYERS_DEFAULT, $maxPlayers));

    do {
        $code = api_generate_room_code();
        $path = api_room_path($code);
    } while (is_file($path));

    $hostData = $data;
    $hostData['host'] = true;
    $host = api_new_player($hostData, 0);

    return api_write_room([
        'apiVersion' => THC_GAME_API_VERSION,
        'code' => $code,
        'game' => $game,
        'status' => 'waiting',
        'maxPlayers' => $maxPlayers,
        'players' => [$host],
        'state' => $data['state'] ?? null,
        'stateRevision' => 0,
        'events' => [],
        'createdAt' => api_now(),
        'updatedAt' => api_now()
    ]);
}

function api_require_room(string $roomCode): array
{
    $room = api_read_room($roomCode);
    if ($room === null) {
        api_send_json([
            'ok' => false,
            'error' => 'Room not found.'
        ], 404);
    }
    return $room;
}

function api_cleanup_old_rooms(): void
{
    $dir = api_rooms_dir();
    $cutoff = time() - THC_GAME_ROOM_TTL_SECONDS;
    foreach (glob($dir . '/*.json') ?: [] as $file) {
        if (is_file($file) && filemtime($file) !== false && filemtime($file) < $cutoff) {
            @unlink($file);
            @unlink($file . '.lock');
        }
    }
}
