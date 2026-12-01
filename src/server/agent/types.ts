export type AgentMode = 'vendedor' | 'simulacao';

export type Intent =
  | 'busca_imovel'
  | 'agendamento'
  | 'falar_com_humano'
  | 'pedido_demo'
  | 'lgpd'
  | 'fora_de_escopo'
  | 'outro';

export const INTENTS: Intent[] = [
  'busca_imovel', 'agendamento', 'falar_com_humano', 'pedido_demo', 'lgpd', 'fora_de_escopo', 'outro',
];

export function isAgentMode(v: unknown): v is AgentMode {
  return v === 'vendedor' || v === 'simulacao';
}
