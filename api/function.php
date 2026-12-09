<?php
require_once __DIR__ . '/_bootstrap.php';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') rt_send(405, array('data' => null, 'error' => array('code' => 'METHOD_NOT_ALLOWED', 'message' => 'Metode tidak diizinkan.')));
$body = rt_body();
$name = isset($body['name']) ? (string)$body['name'] : '';
if ($name !== 'admin-invite-doctor') rt_send(403, array('data' => null, 'error' => array('code' => 'FUNCTION_NOT_ALLOWED', 'message' => 'Permintaan tidak diizinkan.')));
$token = rt_bearer(isset($body['_access_token']) ? $body['_access_token'] : '');
if ($token === '') rt_send(401, array('data' => null, 'error' => array('code' => 'SESSION_MISSING', 'message' => 'Silakan masuk kembali.')));
$payload = isset($body['body']) && is_array($body['body']) ? $body['body'] : array();
$response = rt_request('POST', 'functions/v1/admin-invite-doctor', $payload, $token);
rt_proxy_result($response);
