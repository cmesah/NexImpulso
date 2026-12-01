import site from '../content/sitio.json';

export function whatsappUrl(message?: string) {
  const number = site.whatsapp.replace(/[^0-9]/g, '');
  if (!number) return undefined;
  const url = new URL('https://wa.me/' + number);
  if (message) url.searchParams.set('text', message);
  return url.href;
}
