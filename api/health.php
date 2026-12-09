<?php
require_once __DIR__ . '/_bootstrap.php';
if ($_SERVER['REQUEST_METHOD'] !== 'GET') rt_send(405, array('ok' => false));
rt_send(200, array('ok' => true, 'version' => RT_API_VERSION));
