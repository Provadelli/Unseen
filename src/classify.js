// Endereços que aparecem no campo "site" da ficha mas não são um site institucional:
// redes sociais, agregadores de links, WhatsApp, apps de delivery e o antigo
// "business.site" do Google, desativado em 2024.
export const WEAK_HOSTS = [
  'instagram.com',
  'facebook.com',
  'fb.com',
  'fb.me',
  'tiktok.com',
  'linktr.ee',
  'linkin.bio',
  'beacons.ai',
  'bio.link',
  'wa.me',
  'whatsapp.com',
  'api.whatsapp.com',
  'ifood.com.br',
  'business.site',
];

/**
 * Classifica a presença na web de um comércio a partir do campo websiteUri.
 * @returns {{ status: 'sem_site' | 'presenca_fraca' | 'com_site', host: string | null }}
 */
export function classifyWebsite(uri) {
  if (typeof uri !== 'string' || uri.trim() === '') {
    return { status: 'sem_site', host: null };
  }
  let host;
  try {
    host = new URL(uri.trim()).hostname.toLowerCase();
  } catch {
    return { status: 'sem_site', host: null };
  }
  host = host.replace(/^(www|m)\./, '');
  const weak = WEAK_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  return { status: weak ? 'presenca_fraca' : 'com_site', host };
}
