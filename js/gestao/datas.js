// As datas e os instantes da gestão de aeronaves, no horário de São Paulo (a base é SBVT, no mesmo fuso; o Brasil não tem
// horário de verão desde 2019: o deslocamento é sempre -03:00). Uma data é 'AAAA-MM-DD'; um instante, o texto ISO com o
// deslocamento ('2026-12-16T07:30:00-03:00'), como o banco devolve um timestamptz, ou um Date.
const FUSO = 'America/Sao_Paulo';
const DESLOCAMENTO = '-03:00';

// A data e a hora (HH:MM) de um instante em São Paulo
function emSaoPaulo(instante) {
  const partes = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date(instante)).map(p => [p.type, p.value]));
  return { data: `${partes.year}-${partes.month}-${partes.day}`, hora: `${partes.hour}:${partes.minute}` };
}

/** O dia de hoje em São Paulo (o current_date do servidor é o de UTC: à noite, já seria amanhã). */
export const hojeEmSaoPaulo = (agora = new Date()) => emSaoPaulo(agora).data;

export const dataValida = texto => typeof texto === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(texto)
  && !Number.isNaN(Date.parse(`${texto}T12:00:00Z`)) && new Date(`${texto}T12:00:00Z`).toISOString().slice(0, 10) === texto;

export const somarDias = (data, dias) => new Date(Date.parse(`${data}T12:00:00Z`) + dias * 864e5).toISOString().slice(0, 10);

/** O dia da semana (0 domingo … 6 sábado). */
export const diaDaSemana = data => new Date(`${data}T12:00:00Z`).getUTCDay();

export const primeiroDoMes = data => `${data.slice(0, 7)}-01`;
export const somarMeses = (data, meses) => {
  const [ano, mes] = data.split('-').map(Number);
  const total = ano * 12 + (mes - 1) + meses;
  return `${Math.floor(total / 12)}-${String(total % 12 + 1).padStart(2, '0')}-01`;
};

/** O instante de uma data e de um minuto do dia em São Paulo (o minuto pode passar de 1440: o dia seguinte). */
export function instante(data, minuto) {
  const dia = somarDias(data, Math.floor(minuto / 1440));
  const m = ((minuto % 1440) + 1440) % 1440;
  return `${dia}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00${DESLOCAMENTO}`;
}

/** Os minutos entre dois instantes. */
export const minutosEntre = (de, ate) => Math.round((new Date(ate) - new Date(de)) / 6e4);

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/** O mês por extenso: "novembro de 2026". */
export const nomeDoMes = data => `${MESES[Number(data.slice(5, 7)) - 1]} de ${data.slice(0, 4)}`;
