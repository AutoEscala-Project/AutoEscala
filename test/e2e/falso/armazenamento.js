// O Storage do Supabase falso, só o bucket exportacoes (o Excel aberto numa aba nova: supabase/migrations/
// 20261129200000_planilhas_temporarias.sql). Segue o contrato da migração e da API do Storage: os perfis da escala enviam
// (com o nome do app; sem trocar um arquivo que já existe); cada conta lista, assina e apaga só as planilhas que ela enviou
// (o owner_id do Storage), e apaga só o que passou de 2 h; o link assinado vale o tempo pedido no relógio do servidor, sem
// login. Usado por test/e2e/supabase-falso.js
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { BUCKET, LIMITE_BYTES, LIMPEZA_DEPOIS_DE_H, MIME } from '../../../js/planilha-temporaria.js';

// O nome que a política de envio aceita, tirado da própria migração
const MIGRACAO = readFileSync(new URL('../../../supabase/migrations/20261129200000_planilhas_temporarias.sql', import.meta.url), 'utf8');
const NOME_ACEITO = new RegExp(/and name ~ '([^']+)'\);/.exec(MIGRACAO)[1]);
const LE_A_ESCALA = ['operador', 'administrador', 'gestor', 'secretaria'];

// agora: o relógio do servidor (um Date, o mesmo do resto do servidor falso)
export function criarArmazenamento({ agora }) {
  // nome → { bytes, criadaEm (ms), dono (o id da conta que enviou: o owner_id), perfil (o perfil dela) }
  const planilhas = new Map();
  // token → { nome, expira (ms) }
  const links = new Map();
  // O que chegou ao Storage: { metodo, rota ('envio', 'assinatura', 'leitura', 'lista', 'remocao'), perfil, nome?, status }
  const chamadas = [];
  const erro = (status, codigo, mensagem) => [status, { statusCode: String(codigo), error: mensagem, message: mensagem }];
  const lista = (dono = null) => [...planilhas].filter(([, p]) => dono === null || p.dono === dono).sort((x, y) => x[1].criadaEm - y[1].criadaEm).map(([name, p]) => ({
    name, id: name, created_at: new Date(p.criadaEm).toISOString(), updated_at: new Date(p.criadaEm).toISOString(),
    metadata: { size: p.bytes.length, mimetype: MIME }
  }));

  // A rota do Storage (url: a URL do pedido; conta: a da sessão, ou null): [status, corpo JSON] ou { bytes, cabecalhos }
  function atender(req, url, conta) {
    const perfil = conta ? conta.perfil : null;
    // O que a conta vê (a política de leitura): só as planilhas dela, e só quem lê a escala
    const daConta = nome => LE_A_ESCALA.includes(perfil) && planilhas.has(nome) && planilhas.get(nome).dono === conta.id;
    const registrar = (rota, resposta, nome) => {
      chamadas.push({ metodo: req.method(), rota, perfil, ...(nome ? { nome } : {}), status: Array.isArray(resposta) ? resposta[0] : 200 });
      return resposta;
    };
    const caminho = decodeURIComponent(url.pathname.replace(/^\/storage\/v1\/object\//, ''));
    // O link assinado (GET, sem login): os bytes, enquanto o token valer
    if (req.method() === 'GET' && caminho.startsWith(`sign/${BUCKET}/`)) {
      const nome = caminho.slice(`sign/${BUCKET}/`.length);
      const link = links.get(url.searchParams.get('token') || '');
      if (!link || link.nome !== nome) return registrar('leitura', erro(400, 400, 'InvalidJWT'), nome);
      if (agora.getTime() >= link.expira) return registrar('leitura', [400, { statusCode: '400', error: 'InvalidJWT', message: 'jwt expired' }], nome);
      const planilha = planilhas.get(nome);
      if (!planilha) return registrar('leitura', erro(400, 404, 'Object not found'), nome);
      const download = url.searchParams.get('download');
      registrar('leitura', null, nome);
      return { bytes: planilha.bytes, cabecalhos: { 'Content-Type': MIME, ...(download ? { 'Content-Disposition': `attachment; filename="${download}"` } : {}) } };
    }
    // Assinar: só uma planilha que a conta vê (a de outra conta é, para ela, uma que não existe)
    if (req.method() === 'POST' && caminho.startsWith(`sign/${BUCKET}/`)) {
      const nome = caminho.slice(`sign/${BUCKET}/`.length);
      if (!daConta(nome)) return registrar('assinatura', erro(400, 404, 'Object not found'), nome);
      const { expiresIn } = req.postDataJSON();
      const token = randomUUID();
      links.set(token, { nome, expira: agora.getTime() + expiresIn * 1000 });
      return registrar('assinatura', [200, { signedURL: `/object/sign/${BUCKET}/${encodeURIComponent(nome)}?token=${token}` }], nome);
    }
    // Listar: as planilhas da conta, da mais antiga para a mais nova
    if (req.method() === 'POST' && caminho === `list/${BUCKET}`) {
      const { limit = 100 } = req.postDataJSON() || {};
      return registrar('lista', [200, LE_A_ESCALA.includes(perfil) ? lista(conta.id).slice(0, limit) : []]);
    }
    // Apagar: só as da conta que passaram de 2 h; o resto fica (sem erro, como o RLS)
    if (req.method() === 'DELETE' && caminho === BUCKET) {
      const { prefixes = [] } = req.postDataJSON() || {};
      const limite = agora.getTime() - LIMPEZA_DEPOIS_DE_H * 3600e3;
      const apagadas = prefixes.filter(nome => daConta(nome) && planilhas.get(nome).criadaEm < limite);
      const resposta = lista().filter(o => apagadas.includes(o.name));
      apagadas.forEach(nome => planilhas.delete(nome));
      return registrar('remocao', [200, resposta]);
    }
    // Enviar: quem lê a escala, com o nome do app, o tipo do Excel, até 1 MiB, sem trocar o que já existe
    if (req.method() === 'POST' && caminho.startsWith(`${BUCKET}/`)) {
      const nome = caminho.slice(`${BUCKET}/`.length);
      const bytes = req.postDataBuffer() || Buffer.alloc(0);
      const tipo = (req.headers()['content-type'] || '').split(';')[0].trim();
      if (!LE_A_ESCALA.includes(perfil) || !NOME_ACEITO.test(nome)) return registrar('envio', erro(403, 403, 'new row violates row-level security policy'), nome);
      if (bytes.length > LIMITE_BYTES) return registrar('envio', erro(413, 413, 'The object exceeded the maximum allowed size'), nome);
      if (tipo !== MIME) return registrar('envio', erro(415, 415, `mime type ${tipo} is not supported`), nome);
      if (planilhas.has(nome)) return registrar('envio', erro(409, 409, 'Duplicate'), nome);
      planilhas.set(nome, { bytes: Buffer.from(bytes), criadaEm: agora.getTime(), dono: conta.id, perfil });
      return registrar('envio', [200, { Key: `${BUCKET}/${nome}`, Id: randomUUID() }], nome);
    }
    return null;
  }

  return {
    planilhas,
    chamadas,
    atender,
    // Uma planilha enviada há horasAtras horas pela conta { id, perfil } (para a limpeza)
    semearPlanilha(nome, { horasAtras = 0, conta }) {
      planilhas.set(nome, { bytes: Buffer.from('PK'), criadaEm: agora.getTime() - horasAtras * 3600e3, dono: conta.id, perfil: conta.perfil });
    },
    // O relógio do servidor anda (o link assinado vence)
    avancarRelogio(minutos) { agora.setTime(agora.getTime() + minutos * 60e3); }
  };
}
