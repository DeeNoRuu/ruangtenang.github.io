<?php
require_once __DIR__ . '/_bootstrap.php';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') rt_send(405, array('data' => null, 'error' => array('code' => 'METHOD_NOT_ALLOWED', 'message' => 'Metode tidak diizinkan.')));
$body = rt_body();
$table = isset($body['table']) ? (string)$body['table'] : '';
$allowedTables = array('rt_customer_profiles', 'rt_customer_favorites', 'rt_customer_notifications');
if (!in_array($table, $allowedTables, true)) rt_send(403, array('data' => null, 'error' => array('code' => 'TABLE_NOT_ALLOWED', 'message' => 'Permintaan tidak diizinkan.')));
$token = rt_bearer(isset($body['_access_token']) ? $body['_access_token'] : '');
if ($token === '') rt_send(401, array('data' => null, 'error' => array('code' => 'SESSION_MISSING', 'message' => 'Silakan masuk kembali.')));
$method = isset($body['method']) ? strtoupper((string)$body['method']) : 'GET';
if (!in_array($method, array('GET', 'POST', 'PATCH', 'DELETE'), true)) rt_send(405, array('data' => null, 'error' => array('code' => 'METHOD_NOT_ALLOWED', 'message' => 'Metode tidak diizinkan.')));
$query = isset($body['query']) && is_array($body['query']) ? $body['query'] : array();
$cleanQuery = array();
foreach ($query as $key => $value) {
    if (!preg_match('/^[a-zA-Z0-9_]+$/', (string)$key) || (!is_scalar($value) && $value !== null)) continue;
    $cleanQuery[(string)$key] = (string)$value;
}
$path = 'rest/v1/' . rawurlencode($table);
if (count($cleanQuery)) $path .= '?' . http_build_query($cleanQuery, '', '&', PHP_QUERY_RFC3986);
$payload = isset($body['body']) ? $body['body'] : null;
$prefer = array();
if (!empty($body['returnRepresentation'])) $prefer[] = 'return=representation';
if (!empty($body['resolution'])) $prefer[] = 'resolution=' . preg_replace('/[^a-zA-Z0-9,=-]/', '', (string)$body['resolution']);
$headers = count($prefer) ? array('Prefer: ' . implode(',', $prefer)) : array();
$response = rt_request($method, $path, $payload, $token, $headers);
rt_proxy_result($response);
