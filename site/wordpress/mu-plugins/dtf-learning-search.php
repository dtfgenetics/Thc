<?php
/**
 * Plugin Name: DTF Learning Search Runtime
 * Description: Serves and boots the THC Learning Center search runtime outside post-content sanitization.
 * Version: 1.0.2
 */

if (!defined('ABSPATH')) {
    exit;
}

const DTF_LEARNING_SEARCH_VERSION = '1.0.2';
const DTF_LEARNING_SEARCH_NAMESPACE = 'dtf-learning/v1';

function dtf_learning_search_option_key(string $kind): string {
    return $kind === 'search'
        ? 'dtf_learning_search_index_v1'
        : 'dtf_learning_encyclopedia_index_v1';
}

function dtf_learning_search_validate_payload(string $kind, $payload): bool {
    if (!is_array($payload)) {
        return false;
    }
    if ($kind === 'search') {
        return isset($payload['documents']) && is_array($payload['documents']) && count($payload['documents']) >= 20;
    }
    return isset($payload['schemaVersion'], $payload['lessons'], $payload['topics'])
        && (int) $payload['schemaVersion'] >= 2
        && is_array($payload['lessons'])
        && count($payload['lessons']) >= 420
        && is_array($payload['topics'])
        && count($payload['topics']) >= 21;
}

function dtf_learning_search_read_index(string $kind) {
    $raw = get_option(dtf_learning_search_option_key($kind), '');
    if (!is_string($raw) || $raw === '') {
        return null;
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : null;
}

function dtf_learning_search_write_index(WP_REST_Request $request) {
    $kind = (string) $request['kind'];
    $payload = $request->get_json_params();
    if (!dtf_learning_search_validate_payload($kind, $payload)) {
        return new WP_Error(
            'dtf_learning_search_invalid_payload',
            'Search index payload failed validation.',
            ['status' => 400]
        );
    }

    $json = wp_json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    if (!is_string($json) || $json === '') {
        return new WP_Error('dtf_learning_search_encode_failed', 'Search index JSON encoding failed.', ['status' => 500]);
    }

    $key = dtf_learning_search_option_key($kind);
    $changed = get_option($key, '') !== $json;
    if ($changed) {
        update_option($key, $json, false);
    }
    // update_option can return false for both unchanged data and failure.
    // Read back the option before acknowledging a successful publication.
    if (get_option($key, '') !== $json) {
        return new WP_Error('dtf_learning_search_storage_failed', 'Saved search index does not match the requested payload.', ['status' => 503]);
    }
    if ($changed) {
    update_option(
        'dtf_learning_search_meta_v1',
        wp_json_encode([
            'updatedAt' => gmdate('c'),
            'kind' => $kind,
            'bytes' => strlen($json),
            'sha256' => hash('sha256', $json),
        ]),
        false
        );
    }

    return [
        'ok' => true,
        'kind' => $kind,
        'changed' => $changed,
        'bytes' => strlen($json),
        'sha256' => hash('sha256', $json),
    ];
}

function dtf_learning_search_get_index(WP_REST_Request $request) {
    $kind = (string) $request['kind'];
    $payload = dtf_learning_search_read_index($kind);
    if (!$payload) {
        return new WP_Error('dtf_learning_search_missing_index', 'Search index is not published yet.', ['status' => 404]);
    }

    $response = new WP_REST_Response($payload, 200);
    $response->header('Cache-Control', current_user_can('manage_options') ? 'private, no-store, max-age=0' : 'public, max-age=300, stale-while-revalidate=600');
    return $response;
}

add_action('rest_api_init', static function (): void {
    register_rest_route(DTF_LEARNING_SEARCH_NAMESPACE, '/health', [
        'methods' => WP_REST_Server::READABLE,
        'permission_callback' => '__return_true',
        'callback' => static function () {
            $search = dtf_learning_search_read_index('search');
            $encyclopedia = dtf_learning_search_read_index('encyclopedia');
            return [
                'ok' => true,
                'version' => DTF_LEARNING_SEARCH_VERSION,
                'searchReady' => is_array($search),
                'encyclopediaReady' => is_array($encyclopedia),
                'searchDocuments' => is_array($search['documents'] ?? null) ? count($search['documents']) : 0,
                'encyclopediaLessons' => is_array($encyclopedia['lessons'] ?? null) ? count($encyclopedia['lessons']) : 0,
            ];
        },
    ]);

    register_rest_route(DTF_LEARNING_SEARCH_NAMESPACE, '/index/(?P<kind>search|encyclopedia)', [
        [
            'methods' => WP_REST_Server::READABLE,
            'permission_callback' => '__return_true',
            'callback' => 'dtf_learning_search_get_index',
        ],
        [
            'methods' => WP_REST_Server::CREATABLE,
            'permission_callback' => static function (): bool {
                return current_user_can('manage_options');
            },
            'callback' => 'dtf_learning_search_write_index',
        ],
    ]);
});

/**
 * Safeguard the third-party age gate's unexpected outbound "No" link.
 *
 * This is a client-side defense, not a substitute for correcting the age-gate
 * plugin setting/template. Scope strictly to its agl_no_button control.
 */
add_action('wp_footer', static function (): void {
    ?>
    <script data-dtf-age-gate-safeguard="mu-v2">
    (() => {
      const deniedMessage = 'You must be at least 18 to enter this site.';
      const selector = 'a.agl_no_button[href]';
      const isUnsafeNoLink = link => {
        if (!link.matches(selector)) return false;
        if ((link.textContent || '').trim().toLowerCase() !== 'no') return false;
        try {
          const url = new URL(link.getAttribute('href'), document.baseURI);
          return url.hostname === 'google.com' || url.hostname.endsWith('.google.com');
        } catch { return false; }
      };
      const safeguard = link => {
        if (!isUnsafeNoLink(link)) return;
        link.setAttribute('href', '#');
        link.setAttribute('role', 'button');
        link.setAttribute('aria-label', 'I am not old enough to enter');
        link.dataset.dtfAgeGateNo = 'safe-v2';
      };
      const scan = root => {
        if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;
        if (root.nodeType === Node.ELEMENT_NODE && root.matches(selector)) safeguard(root);
        root.querySelectorAll(selector).forEach(safeguard);
      };
      // Capture events before the age-gate plugin can navigate externally.
      document.addEventListener('click', event => {
        const link = event.target instanceof Element ? event.target.closest('a.agl_no_button') : null;
        if (!link || (link.dataset.dtfAgeGateNo !== 'safe-v2' && !isUnsafeNoLink(link))) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        safeguard(link);
        const gate = link.closest('[role="dialog"],dialog,section,.age-gate,.age_gate') || link.parentElement;
        if (!gate) return;
        let status = gate.querySelector('[data-dtf-age-gate-denied]');
        if (!status) {
          status = document.createElement('p');
          status.dataset.dtfAgeGateDenied = 'true';
          status.setAttribute('role', 'status');
          status.setAttribute('aria-live', 'polite');
          status.style.margin = '12px 0 0';
          status.style.fontWeight = '700';
          gate.appendChild(status);
        }
        status.textContent = deniedMessage;
      }, true);
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => scan(document), {once:true});
      } else {
        scan(document);
      }
      const observer = new MutationObserver(records => {
        for (const record of records) {
          for (const node of record.addedNodes) scan(node);
          if (record.type === 'attributes') safeguard(record.target);
        }
      });
      observer.observe(document.documentElement, {
        childList: true, subtree: true, attributes: true, attributeFilter: ['href']
      });
    })();
    </script>
    <?php
}, 5);

function dtf_learning_search_surface(): string {
    $path = wp_parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH);
    $path = '/' . ltrim((string) $path, '/');
    $path = untrailingslashit($path);

    if ($path === '/learn/search') {
        return 'search';
    }
    if ($path === '/learn/encyclopedia') {
        return 'encyclopedia';
    }
    return '';
}

add_action('wp_footer', static function (): void {
    $surface = dtf_learning_search_surface();
    if ($surface === '') {
        return;
    }

    $asset_base = content_url('/mu-plugins/dtf-learning-search/');
    $runtime = $surface === 'search' ? 'search-v1.js' : 'encyclopedia-v1.js';
    $runtime_path = __DIR__ . '/dtf-learning-search/' . $runtime;
    $runtime_revision = is_file($runtime_path) ? hash_file('sha256', $runtime_path) : false;
    $config = [
        'surface' => $surface,
        'version' => DTF_LEARNING_SEARCH_VERSION,
        'searchIndexUrl' => rest_url(DTF_LEARNING_SEARCH_NAMESPACE . '/index/search'),
        'encyclopediaIndexUrl' => rest_url(DTF_LEARNING_SEARCH_NAMESPACE . '/index/encyclopedia'),
        'staticSearchIndexUrl' => home_url('/learn/search/search-index.json'),
        'staticEncyclopediaIndexUrl' => home_url('/learn/encyclopedia/encyclopedia-index.json'),
        'runtimeUrl' => $asset_base . $runtime . '?v=' . rawurlencode($runtime_revision ?: DTF_LEARNING_SEARCH_VERSION),
    ];
    ?>
    <div data-dtf-learning-search-runtime="mu-v1" data-dtf-learning-search-surface="<?php echo esc_attr($surface); ?>" hidden></div>
    <script type="module" data-dtf-learning-search-bootstrap="mu-v1">
    const config=<?php echo wp_json_encode($config, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE); ?>;
    async function loadIndex(primary, fallback, key) {
      for (const url of [primary, fallback]) {
        try {
          const response = await fetch(url, {credentials:'same-origin', cache:'no-store'});
          if (!response.ok) throw new Error('HTTP '+response.status);
          const payload = await response.json();
          if (!Array.isArray(payload?.[key]) || !payload[key].length) throw new Error('Invalid index');
          return payload;
        } catch (error) { console.warn('[DTF Learning Search] index unavailable', url, error); }
      }
      throw new Error('Both index sources unavailable');
    }
    try {
      if (config.surface === 'search') {
        window.__THC_SEARCH_INDEX__ = await loadIndex(config.searchIndexUrl, config.staticSearchIndexUrl, 'documents');
        window.__THC_ENCYCLOPEDIA_INDEX__ = {lessons:[]};
      } else {
        window.__THC_ENCYCLOPEDIA_INDEX__ = await loadIndex(config.encyclopediaIndexUrl, config.staticEncyclopediaIndexUrl, 'lessons');
      }
      await import(config.runtimeUrl);
    } catch (error) {
      console.error('[DTF Learning Search]', error);
      document.documentElement.dataset.dtfLearningSearchError = 'true';
      if (config.surface === 'search') {
        const input = document.querySelector('[data-search-input]');
        const status = document.querySelector('[data-search-status]');
        if (input && status) {
          input.value = new URLSearchParams(location.search).get('q') || input.value;
          const link = document.createElement('a');
          const update = () => { const url = new URL('/', location.origin); url.searchParams.set('s', input.value.trim()); link.href = url.href; };
          link.textContent = 'Search published WordPress content instead';
          update();
          input.addEventListener('input', update);
          input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); location.assign(link.href); } });
          status.replaceChildren(document.createTextNode('Education index unavailable. '), link);
        }
      }
    }
    </script>
    <?php
}, 40);
