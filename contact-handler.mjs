const contactEmail = 'contacto@nexo-impulso.com';
const maxBodyBytes = 40000;

function reject(res, status, message) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><html lang="es"><meta charset="utf-8"><title>Contacto | Nexo Impulso</title><main><h1>${message}</h1><p><a href="/contacto/">Volver a contacto</a> · <a href="mailto:${contactEmail}">Escribir por correo</a></p></main></html>`);
}

export async function handleContact(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return reject(res, 405, 'Abre el formulario de contacto para enviar tu mensaje.');
  }
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/x-www-form-urlencoded') {
    return reject(res, 415, 'Abre el formulario de contacto para enviar tu mensaje.');
  }

  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of req.iterator({ destroyOnReturn: false })) {
      size += chunk.length;
      if (size > maxBodyBytes) {
        res.setHeader('Connection', 'close');
        return reject(res, 413, 'El mensaje excede el tamaño permitido.');
      }
      chunks.push(chunk);
    }
  } catch {
    return reject(res, 400, 'No pudimos leer el mensaje.');
  }

  const fields = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  const field = name => fields.get(name)?.trim() ?? '';
  const name = field('nombre');
  const email = field('email');
  const company = field('empresa');
  const message = field('mensaje');
  if (field('bot-field') || !name || name.length > 120 || !company || company.length > 160
      || !message || message.length > 2500 || email.length > 254
      || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)
      || field('privacidad') !== 'confirmada') {
    return reject(res, 400, 'Revisa los campos y confirma que leíste la política de privacidad.');
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    console.error('Formulario de contacto: RESEND_API_KEY no está configurada.');
    return reject(res, 503, 'El formulario no está disponible en este momento.');
  }

  const topic = new Map([
    ['documentos', 'Documentos y facturas'],
    ['whatsapp', 'Atención por WhatsApp'],
    ['consultas', 'Consultas internas'],
    ['informes', 'Informes y previsiones'],
    ['otro', 'Otro'],
  ]).get(field('automatizacion'));
  const details = [`Nombre: ${name}`, `Correo: ${email}`, `Empresa: ${company}`];
  if (field('motivo') === 'IA aplicada a operaciones') {
    details.push('Motivo: IA aplicada a operaciones');
    if (topic) details.push(`Proceso: ${topic}`);
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: 'Nexo Impulso <formularios@avisos.nexo-impulso.com>',
        to: [contactEmail],
        reply_to: email,
        subject: 'Nuevo mensaje desde Nexo Impulso',
        text: [...details, '', 'Mensaje:', message].join('\n'),
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (response.ok && (await response.json()).id) {
      res.writeHead(303, { Location: '/gracias/' }).end();
      return;
    }
    console.error(`Formulario de contacto: Resend devolvió HTTP ${response.status}.`);
  } catch {
    console.error('Formulario de contacto: no se pudo completar la solicitud a Resend.');
  }

  return reject(res, 502, 'No pudimos enviar tu mensaje. Inténtalo más tarde.');
}
