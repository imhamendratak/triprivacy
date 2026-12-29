<?php
/**
 * Plugin Name: TriPrivacy Consent
 * Description: Adds the TriPrivacy DPDP consent notice as the first script on every page, for WordPress and WooCommerce.
 * Version: 0.1.0
 * Requires PHP: 7.4
 * License: GPL-2.0-or-later
 */
if (!defined('ABSPATH')) { exit; }

add_action('admin_menu', function () {
    add_options_page('TriPrivacy Consent', 'TriPrivacy Consent', 'manage_options', 'triprivacy-consent', function () { ?>
        <div class="wrap"><h1>TriPrivacy Consent</h1><form method="post" action="options.php">
        <?php settings_fields('triprivacy'); ?>
        <table class="form-table">
        <tr><th><label for="triprivacy_host">TriPrivacy address</label></th><td><input class="regular-text" id="triprivacy_host" name="triprivacy_host" type="url" placeholder="https://" value="<?php echo esc_attr(get_option('triprivacy_host', '')); ?>"></td></tr>
        <tr><th><label for="triprivacy_key">Site key</label></th><td><input class="regular-text" id="triprivacy_key" name="triprivacy_key" value="<?php echo esc_attr(get_option('triprivacy_key', '')); ?>"></td></tr>
        </table><?php submit_button(); ?></form></div>
    <?php });
});
add_action('admin_init', function () {
    register_setting('triprivacy', 'triprivacy_host', ['sanitize_callback' => fn($v) => untrailingslashit(esc_url_raw((string) $v, ['https']))]);
    register_setting('triprivacy', 'triprivacy_key', ['sanitize_callback' => fn($v) => preg_replace('/[^A-Za-z0-9_]/', '', (string) $v)]);
});

// Priority -9999: both lines must come before every other script, or trackers load first.
add_action('wp_head', function () {
    $host = get_option('triprivacy_host'); $key = get_option('triprivacy_key');
    if (!$host || !$key || is_customize_preview()) { return; }
    echo '<meta http-equiv="Content-Security-Policy" content="object-src * data: blob:">' . "\n";
    echo '<script src="' . esc_url("$host/w/$key.js") . '" data-no-optimize="1" data-no-defer="1" data-cfasync="false"></script>' . "\n";
}, -9999);

// Embedded videos and maps start loading before any script can stop them, so hold them in the HTML itself.
function triprivacy_hold_iframes($html) {
    if (is_admin() || !get_option('triprivacy_key') || stripos((string) $html, '<iframe') === false) { return $html; }
    return preg_replace_callback('/<iframe\b[^>]*>/i', function ($m) {
        if (stripos($m[0], 'data-triprivacy') !== false || !preg_match('~\ssrc=["\'](?:https?:)?//(?:www\.)?(?:youtube(?:-nocookie)?\.com|player\.vimeo\.com|google\.com/maps|maps\.google\.com)~i', $m[0])) { return $m[0]; }
        return preg_replace('/\ssrc=/i', ' data-triprivacy="functional" data-src=', $m[0], 1);
    }, $html);
}
add_filter('the_content', 'triprivacy_hold_iframes', 999);
add_filter('embed_oembed_html', 'triprivacy_hold_iframes', 999);
add_filter('widget_text_content', 'triprivacy_hold_iframes', 999);
