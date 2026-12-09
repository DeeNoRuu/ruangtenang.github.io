<?php
require_once __DIR__ . '/_bootstrap.php';
if ($_SERVER['REQUEST_METHOD'] !== 'POST') rt_send(405, array('data' => null, 'error' => array('code' => 'METHOD_NOT_ALLOWED', 'message' => 'Metode tidak diizinkan.')));
$body = rt_body();
$name = isset($body['name']) ? (string)$body['name'] : '';
if ($name !== 'rt_daftar_profil_publik_v1') rt_send(403, array('data' => null, 'error' => array('code' => 'FUNCTION_NOT_ALLOWED', 'message' => 'Permintaan tidak diizinkan.')));
$response = rt_request('POST', 'rest/v1/rpc/' . rawurlencode($name), (object)array());
rt_proxy_result($response);
