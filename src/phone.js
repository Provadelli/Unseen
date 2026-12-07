/**
 * Gera um link do WhatsApp quando o telefone internacional é um celular brasileiro
 * (+55, DDD de 2 dígitos e número de 9 dígitos começando com 9).
 * Fixos e números de outros países retornam null.
 */
export function whatsappLink(internationalPhone) {
  if (typeof internationalPhone !== 'string') return null;
  const digits = internationalPhone.replace(/\D/g, '');
  if (digits.length === 13 && digits.startsWith('55') && digits[4] === '9') {
    return `https://wa.me/${digits}`;
  }
  return null;
}
