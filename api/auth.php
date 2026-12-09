<?php
require_once __DIR__ . '/_bootstrap.php';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') rt_send(405, array('data' => null, 'error' => array('code' => 'METHOD_NOT_ALLOWED', 'message' => 'Metode tidak diizinkan.')));
$body = rt_body();
$action = isset($body['action']) ? (string)$body['action'] : '';
$token = rt_bearer(isset($body['_access_token']) ? $body['_access_token'] : '');
$payload = isset($body['payload']) && is_array($body['payload']) ? $body['payload'] : array();

switch ($action) {
    case 'login':
        if (empty($payload['email']) || empty($payload['password'])) rt_send(400, array('data' => null, 'error' => array('code' => 'INVALID_INPUT', 'message' => 'Email dan kata sandi wajib diisi.')));
        $response = rt_request('POST', 'auth/v1/token?grant_type=password', $payload);
        break;
    case 'signup':
        $redirect = isset($body['redirectTo']) ? rawurlencode((string)$body['redirectTo']) : '';
        $path = 'auth/v1/signup' . ($redirect !== '' ? '?redirect_to=' . $redirect : '');
        $response = rt_request('POST', $path, $payload);
        break;
    case 'refresh':
        if (empty($payload['refresh_token'])) rt_send(401, array('data' => null, 'error' => array('code' => 'SESSION_MISSING', 'message' => 'Sesi telah berakhir. Silakan masuk kembali.')));
        $response = rt_request('POST', 'auth/v1/token?grant_type=refresh_token', $payload);
        break;
    case 'get_user':
        if ($token === '') rt_send(401, array('data' => null, 'error' => array('code' => 'SESSION_MISSING', 'message' => 'Silakan masuk kembali.')));
        $response = rt_request('GET', 'auth/v1/user', null, $token);
        break;
    case 'update_user':
        if ($token === '') rt_send(401, array('data' => null, 'error' => array('code' => 'SESSION_MISSING', 'message' => 'Silakan masuk kembali.')));
        $response = rt_request('PUT', 'auth/v1/user', $payload, $token);
        break;
    case 'reset_password':
        $redirect = isset($body['redirectTo']) ? rawurlencode((string)$body['redirectTo']) : '';
        $path = 'auth/v1/recover' . ($redirect !== '' ? '?redirect_to=' . $redirect : '');
        $response = rt_request('POST', $path, $payload);
        break;
    case 'logout':
        if ($token !== '') $response = rt_request('POST', 'auth/v1/logout?scope=local', null, $token);
        else $response = array('status' => 204, 'json' => null, 'transport_error' => false);
        break;
    default:
        rt_send(400, array('data' => null, 'error' => array('code' => 'UNKNOWN_ACTION', 'message' => 'Permintaan tidak dikenali.')));
}
rt_proxy_result($response);
