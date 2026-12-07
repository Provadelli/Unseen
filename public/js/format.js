const nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('pt-BR');

export const fmtDistance = (m) => (m < 1000 ? `${nf0.format(Math.round(m / 10) * 10)} m` : `${nf1.format(m / 1000)} km`);
export const fmtRating = (r) => nf1.format(r);
export const fmtInt = (n) => nf0.format(n);
export const plural = (n, one, many) => `${fmtInt(n)} ${n === 1 ? one : many}`;

export const STATUS = {
  sem_site: { label: 'Sem site', order: 0 },
  presenca_fraca: { label: 'Só rede social', order: 1 },
  com_site: { label: 'Com site', order: 2 },
};
