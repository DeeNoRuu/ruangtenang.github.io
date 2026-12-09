<?php
require_once __DIR__ . '/_bootstrap.php';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') rt_send(405, array('data' => null, 'error' => array('code' => 'METHOD_NOT_ALLOWED', 'message' => 'Metode tidak diizinkan.')));
$body = rt_body();
$name = isset($body['name']) ? (string)$body['name'] : '';
$allowed = array(
    'rt_web_customer_dashboard_v1', 'rt_customer_consultants_v2', 'rt_customer_consultants_v1',
    'rt_web_customer_schedule_package_session_v1', 'rt_web_customer_calendar_v1', 'rt_web_customer_slots_v1',
    'rt_web_customer_simulate_payment_v1', 'rt_web_customer_create_booking_v1', 'rt_web_customer_cancel_booking_v1',
    'rt_profil_saya_v1', 'rt_simpan_profil_saya_v1', 'rt_portal_jadwal_web_v1',
    'rt_web_admin_dashboard_v1', 'rt_web_admin_check_booking_v1', 'rt_web_admin_confirm_booking_v1',
    'rt_web_admin_update_zoom_link_v1'
);
if (!in_array($name, $allowed, true)) rt_send(403, array('data' => null, 'error' => array('code' => 'FUNCTION_NOT_ALLOWED', 'message' => 'Permintaan tidak diizinkan.')));
$token = rt_bearer(isset($body['_access_token']) ? $body['_access_token'] : '');
if ($token === '') rt_send(401, array('data' => null, 'error' => array('code' => 'SESSION_MISSING', 'message' => 'Silakan masuk kembali.')));
$args = isset($body['args']) && is_array($body['args']) ? $body['args'] : array();
$response = rt_request('POST', 'rest/v1/rpc/' . rawurlencode($name), count($args) ? $args : (object)array(), $token);
rt_proxy_result($response);
