import data from './data/catalog.json' with { type: 'json' };

export interface Listing {
  id: number;
  titulo: string;
  bairro: string;
  endereco: string;
  quartos: number;
  metragem: number;
  preco: number;
  condominio: number;
  link: string;
}

export interface Catalog {
  imobiliaria: { nome: string; corretorHumano: { nome: string; whatsapp: string } };
  nyoka: { contatoComercial: string };
  imoveis: Listing[];
}

export interface AgendaDay {
  data: string;
  diaSemana: string;
  horarios: string[];
}

export function loadCatalog(): Catalog {
  return structuredClone(data) as Catalog;
}

const BASE_SLOTS = ['10:00', '14:00', '16:30'];
const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

/** Data de hoje no fuso de São Paulo, como meia-noite UTC desse dia (para aritmética de dias). */
function todayInSaoPaulo(now: Date): Date {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
  return new Date(`${parts}T00:00:00Z`);
}

/** Próximos dias úteis (a partir de amanhã) com horários livres fictícios e determinísticos. */
export function generateAgenda(now: Date, days = 5): AgendaDay[] {
  const result: AgendaDay[] = [];
  const cursor = todayInSaoPaulo(now);
  while (result.length < days) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const weekday = cursor.getUTCDay();
    if (weekday === 0 || weekday === 6) continue;
    const dayOfMonth = cursor.getUTCDate();
    // Em dias ímpares, um horário fica "ocupado", para a agenda ter recusas reais.
    const horarios = dayOfMonth % 2 === 1 ? BASE_SLOTS.filter((_, i) => i !== dayOfMonth % 3) : [...BASE_SLOTS];
    result.push({ data: cursor.toISOString().slice(0, 10), diaSemana: WEEKDAYS[weekday], horarios });
  }
  return result;
}
