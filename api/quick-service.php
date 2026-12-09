<?php
require_once __DIR__ . '/_bootstrap.php';
if ($_SERVER['REQUEST_METHOD'] !== 'GET') rt_send(405, array('success' => false, 'message' => 'Metode tidak diizinkan.'));
$response = rt_request('GET', 'functions/v1/quick-service', null, '');
if (!empty($response['transport_error']) || (int)$response['status'] < 200 || (int)$response['status'] >= 300) {
    http_response_code((int)$response['status'] > 0 ? (int)$response['status'] : 502);
    echo json_encode(array('success' => false, 'message' => 'Daftar konsultan belum dapat dimuat.'), JSON_UNESCAPED_UNICODE);
    exit;
}
http_response_code(200);
echo $response['raw'] !== '' ? $response['raw'] : '{"success":true,"data":[]}';
