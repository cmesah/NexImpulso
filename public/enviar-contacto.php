<?php
declare(strict_types=1);

header('Cache-Control: no-store');
header('Content-Type: text/html; charset=UTF-8');

function stop(int $status, string $message): void
{
    http_response_code($status);
    echo '<!doctype html><html lang="es"><meta charset="utf-8"><title>Contacto | Nexo Impulso</title>';
    echo '<main><h1>' . htmlspecialchars($message, ENT_QUOTES, 'UTF-8') . '</h1>';
    echo '<p><a href="/contacto/">Volver a contacto</a> · ';
    echo '<a href="mailto:contacto@nexo-impulso.com">Escribir por correo</a></p></main></html>';
    exit;
}

function field(string $name): string
{
    $value = $_POST[$name] ?? '';
    return is_string($value) ? trim($value) : '';
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    stop(405, 'Abre el formulario de contacto para enviar tu mensaje.');
}

if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 40000) {
    stop(413, 'El mensaje excede el tamaño permitido.');
}

if (field('bot-field') !== '') {
    stop(400, 'No pudimos procesar el formulario.');
}

$name = field('nombre');
$email = field('email');
$company = field('empresa');
$message = field('mensaje');
if ($name === '' || strlen($name) > 480 || $company === '' || strlen($company) > 640
    || $message === '' || strlen($message) > 10000 || strlen($email) > 254
    || !filter_var($email, FILTER_VALIDATE_EMAIL) || field('privacidad') !== 'confirmada') {
    stop(400, 'Revisa los campos y confirma que leíste la política de privacidad.');
}

$keyPath = dirname(__DIR__) . '/nexo-resend.key';
$key = is_readable($keyPath) ? trim((string) @file_get_contents($keyPath)) : '';
if ($key === '' || !function_exists('curl_init')) {
    error_log('Formulario Nexo Impulso: clave de envío o extensión cURL no disponible.');
    stop(503, 'El formulario no está disponible en este momento.');
}

$topics = [
    'documentos' => 'Documentos y facturas',
    'whatsapp' => 'Atención por WhatsApp',
    'consultas' => 'Consultas internas',
    'informes' => 'Informes y previsiones',
    'otro' => 'Otro',
];
$details = "Nombre: $name\nCorreo: $email\nEmpresa: $company";
if (field('motivo') === 'IA aplicada a operaciones') {
    $details .= "\nMotivo: IA aplicada a operaciones";
    $topic = $topics[field('automatizacion')] ?? '';
    if ($topic !== '') {
        $details .= "\nProceso: $topic";
    }
}

$payload = json_encode([
    'from' => 'Nexo Impulso <formularios@avisos.nexo-impulso.com>',
    'to' => ['contacto@nexo-impulso.com'],
    'reply_to' => $email,
    'subject' => 'Nuevo mensaje desde Nexo Impulso',
    'text' => "$details\n\nMensaje:\n$message",
], JSON_INVALID_UTF8_SUBSTITUTE);

$request = curl_init('https://api.resend.com/emails');
curl_setopt_array($request, [
    CURLOPT_POST => true,
    CURLOPT_POSTFIELDS => $payload,
    CURLOPT_HTTPHEADER => ['Authorization: Bearer ' . $key, 'Content-Type: application/json'],
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_CONNECTTIMEOUT => 5,
    CURLOPT_TIMEOUT => 15,
]);
$response = curl_exec($request);
$status = (int) curl_getinfo($request, CURLINFO_HTTP_CODE);
if ($response === false || $status < 200 || $status >= 300) {
    error_log('Formulario Nexo Impulso: fallo de envío (HTTP ' . $status . ').');
    stop(502, 'No pudimos enviar tu mensaje. Inténtalo más tarde.');
}

header('Location: /gracias/', true, 303);
