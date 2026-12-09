<?php
require_once __DIR__ . '/config.php';

function rt_headers() {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: strict-origin-when-cross-origin');
    $origin = isset($_SERVER['HTTP_ORIGIN']) ? $_SERVER['HTTP_ORIGIN'] : '';
    $host = isset($_SERVER['HTTP_HOST']) ? strtolower($_SERVER['HTTP_HOST']) : '';
    if ($origin !== '') {
        $parts = parse_url($origin);
        $originHost = isset($parts['host']) ? strtolower($parts['host']) : '';
        if ($originHost !== '' && ($originHost === $host || $originHost === 'www.' . $host || 'www.' . $originHost === $host)) {
            header('Access-Control-Allow-Origin: ' . $origin);
            header('Vary: Origin');
        }
    }
    header('Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization, Accept');
    if (isset($_SERVER['REQUEST_METHOD']) && $_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
        http_response_code(204);
        exit;
    }
}

function rt_send($status, $payload) {
    http_response_code((int)$status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function rt_body() {
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') return array();
    $data = json_decode($raw, true);
    if (!is_array($data)) rt_send(400, array('data' => null, 'error' => array('code' => 'INVALID_JSON', 'message' => 'Permintaan tidak valid.')));
    return $data;
}

function rt_bearer($fallback = '') {
    $header = '';
    $serverKeys = array('HTTP_AUTHORIZATION', 'REDIRECT_HTTP_AUTHORIZATION', 'HTTP_X_AUTHORIZATION', 'Authorization');
    foreach ($serverKeys as $key) {
        if (isset($_SERVER[$key]) && trim((string)$_SERVER[$key]) !== '') {
            $header = (string)$_SERVER[$key];
            break;
        }
    }
    if ($header === '' && function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            foreach ($headers as $key => $value) {
                if (strtolower((string)$key) === 'authorization') { $header = (string)$value; break; }
            }
        }
    }
    if (preg_match('/^Bearer\s+(.+)$/i', trim($header), $m)) {
        $token = trim($m[1]);
        return (strlen($token) <= 8192 && strpos($token, "\r") === false && strpos($token, "\n") === false) ? $token : '';
    }
    // Fallback untuk hosting yang menghilangkan header Authorization. Token tetap
    // diverifikasi oleh layanan autentikasi sebelum digunakan untuk permintaan data.
    $fallback = trim((string)$fallback);
    if (preg_match('/^Bearer\s+(.+)$/i', $fallback, $m)) $fallback = trim($m[1]);
    if ($fallback !== '' && strlen($fallback) <= 8192 && strpos($fallback, "\r") === false && strpos($fallback, "\n") === false) return $fallback;
    return '';
}

function rt_request($method, $path, $payload = null, $token = '', $extraHeaders = array()) {
    $url = rtrim(RT_SUPABASE_URL, '/') . '/' . ltrim($path, '/');
    $headers = array(
        'apikey: ' . RT_SUPABASE_PUBLISHABLE_KEY,
        'Accept: application/json'
    );
    if ($token !== '') $headers[] = 'Authorization: Bearer ' . $token;
    if ($payload !== null) $headers[] = 'Content-Type: application/json';
    foreach ($extraHeaders as $header) $headers[] = $header;
    $body = $payload === null ? null : json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_CUSTOMREQUEST, strtoupper($method));
        curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
        curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 12);
        curl_setopt($ch, CURLOPT_TIMEOUT, 35);
        curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, true);
        curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, 2);
        if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
        $responseBody = curl_exec($ch);
        $curlError = curl_error($ch);
        $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($responseBody === false) {
            error_log('RuangTenang API transport error: ' . $curlError);
            return array('status' => 502, 'raw' => '', 'json' => null, 'transport_error' => true);
        }
    } else {
        $headerText = implode("\r\n", $headers);
        $context = stream_context_create(array('http' => array(
            'method' => strtoupper($method),
            'header' => $headerText,
            'content' => $body === null ? '' : $body,
            'ignore_errors' => true,
            'timeout' => 35
        ), 'ssl' => array('verify_peer' => true, 'verify_peer_name' => true)));
        $responseBody = @file_get_contents($url, false, $context);
        $status = 0;
        if (isset($http_response_header) && is_array($http_response_header)) {
            foreach ($http_response_header as $line) if (preg_match('/^HTTP\/\S+\s+(\d{3})/', $line, $m)) $status = (int)$m[1];
        }
        if ($responseBody === false) {
            error_log('RuangTenang API stream transport error.');
            return array('status' => 502, 'raw' => '', 'json' => null, 'transport_error' => true);
        }
    }
    $decoded = json_decode($responseBody, true);
    return array('status' => $status, 'raw' => $responseBody, 'json' => $decoded, 'transport_error' => false);
}

function rt_safe_error($response) {
    $json = isset($response['json']) && is_array($response['json']) ? $response['json'] : array();
    $code = isset($json['code']) ? (string)$json['code'] : (isset($json['error_code']) ? (string)$json['error_code'] : 'REQUEST_FAILED');
    if (isset($json['error']) && is_string($json['error']) && $code === 'REQUEST_FAILED') $code = $json['error'];
    $known = array('invalid_credentials', 'invalid_grant', 'email_not_confirmed', 'user_already_exists', 'bad_jwt', 'session_not_found', 'refresh_token_not_found', '42501', 'PGRST202', 'PGRST203', 'PGRST301', '42883', '23P01', '23505', '23503', '22023', '55000', 'P0002', '40001', '401', '403');
    if (!in_array($code, $known, true) && !preg_match('/^[A-Za-z0-9_]{2,40}$/', $code)) $code = 'REQUEST_FAILED';
    $message = 'Permintaan belum berhasil. Silakan coba kembali.';
    if ($code === 'invalid_credentials' || $code === 'invalid_grant') $message = 'Email atau kata sandi tidak sesuai.';
    elseif ($code === 'email_not_confirmed') $message = 'Email belum diverifikasi.';
    elseif ($code === '42501' || $code === '401' || $code === '403') $message = 'Sesi atau hak akses tidak valid. Silakan masuk kembali.';
    elseif ($code === 'PGRST202' || $code === 'PGRST203' || $code === '42883') $message = 'Layanan belum siap. Silakan hubungi pengelola.';
    elseif ($code === '23P01' || $code === '23505') $message = 'Jadwal tersebut baru saja dipesan. Silakan pilih waktu lain.';
    elseif ($code === '55000') $message = 'Pemesanan belum dapat diproses. Periksa status sesi dan jadwal.';
    elseif ($code === 'P0002') $message = 'Data yang diminta tidak ditemukan.';
    return array('code' => $code, 'message' => $message, 'status' => isset($response['status']) ? (int)$response['status'] : 500);
}

function rt_proxy_result($response) {
    $status = isset($response['status']) ? (int)$response['status'] : 502;
    if (!empty($response['transport_error'])) {
        rt_send(502, array('data' => null, 'error' => array('code' => 'API_UNAVAILABLE', 'message' => 'Layanan sedang tidak dapat dijangkau. Silakan coba kembali.')));
    }
    if ($status < 200 || $status >= 300) rt_send($status > 0 ? $status : 502, array('data' => null, 'error' => rt_safe_error($response)));
    $data = isset($response['json']) ? $response['json'] : null;
    rt_send(200, array('data' => $data, 'error' => null));
}

rt_headers();
