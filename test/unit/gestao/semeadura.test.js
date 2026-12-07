// A semeadura da demonstração na prévia (scripts/semear-gestao-previa.mjs): só a prévia, só a organização da
// demonstração, numa transação; a produção é recusada (código 2) antes de qualquer chamada
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { CONTA_DA_DEMONSTRACAO, lerArgumentos, sqlDaContagem, sqlDaSemeadura } from '../../../scripts/semear-gestao-previa.mjs';
import { gerarDemonstracao } from '../../../js/gestao/gerador/gerar.js';
import { ORGANIZACAO_DA_DEMONSTRACAO } from '../../../js/gestao/gerador/parametros.js';

const SCRIPT = fileURLToPath(new URL('../../../scripts/semear-gestao-previa.mjs', import.meta.url));
const ORG = ORGANIZACAO_DA_DEMONSTRACAO.id;

test('os argumentos: a data, os e-mails de cada papel, e a conta da demonstração sempre como gestor', () => {
  const pedido = lerArgumentos(['--hoje', '2026-12-16', '--administrador', 'Alguem@Exemplo.invalid', '--operador', 'b@exemplo.invalid'], '2026-12-03');
  assert.equal(pedido.hoje, '2026-12-16');
  assert.deepEqual(pedido.membros, [
    { email: 'alguem@exemplo.invalid', papel: 'administrador' },
    { email: 'b@exemplo.invalid', papel: 'operador' },
    { email: CONTA_DA_DEMONSTRACAO, papel: 'gestor' }
  ]);
  assert.equal(lerArgumentos([], '2026-12-03').hoje, '2026-12-03');
  assert.throws(() => lerArgumentos(['--hoje', '16/12/2026']), /AAAA-MM-DD/);
  assert.throws(() => lerArgumentos(['--proprietario', 'a@b.invalid']), /desconhecido/);
  assert.throws(() => lerArgumentos(['--gestor', 'sem-arroba']), /e-mail/);
  assert.throws(() => lerArgumentos(['--gestor', CONTA_DA_DEMONSTRACAO]), /dois papéis/);
  assert.throws(() => lerArgumentos(['--ref', 'iszaomkinojwxymyglmh']), /produção/);
  assert.throws(() => lerArgumentos(['--ref', 'abcdefghijabcdefghij']), /só para a prévia/);
});

test('o SQL: apaga só a organização da demonstração, grava cada tabela numa transação e confere as regras antes do fim', () => {
  const tabelas = gerarDemonstracao('2026-12-16');
  const sql = sqlDaSemeadura(tabelas, [{ usuario: '11111111-2222-4333-8444-555555555555', papel: 'gestor' }]);
  const linhas = sql.trim().split('\n');
  assert.equal(linhas[0], 'begin;');
  assert.equal(linhas[1], `delete from gestao.organizacoes where id = '${ORG}' and demonstracao;`);
  assert.deepEqual(linhas.slice(-2), ['set constraints all immediate;', 'commit;']);
  assert.equal(sql.match(/delete from/g).length, 1);
  assert.doesNotMatch(sql, /\b(public|auth)\.\w+/);
  assert.doesNotMatch(sql, /\b(drop|truncate|alter|grant)\b/i);
  assert.match(sql, /insert into gestao\.membros \(organizacao_id, usuario, papel\) values \('[^']+', '11111111-2222-4333-8444-555555555555', 'gestor'\);/);
  const inserts = linhas.filter(l => l.startsWith('insert into gestao.'));
  assert.equal(inserts.length, Object.values(tabelas).filter(t => t.length).length + 1);
  assert.match(sqlDaSemeadura(tabelas, [], { ensaio: true }), /rollback;\n$/);
  assert.match(sqlDaContagem(), /^select .*gestao\.viagens/);
});

test('o SQL recusa linhas de outra organização', () => {
  const tabelas = gerarDemonstracao('2026-12-16');
  tabelas.pilotos[0] = { ...tabelas.pilotos[0], organizacao_id: '00000000-0000-4000-8000-000000000001' };
  assert.throws(() => sqlDaSemeadura(tabelas, []), /outra organização/);
  const outra = gerarDemonstracao('2026-12-16');
  outra.organizacoes[0] = { ...outra.organizacoes[0], demonstracao: false };
  assert.throws(() => sqlDaSemeadura(outra, []), /só a organização da demonstração/);
});

test('o projeto da produção sai com o código 2, sem chamar nada (nem o token)', () => {
  const r = spawnSync(process.execPath, [SCRIPT, '--ref', 'iszaomkinojwxymyglmh'], { encoding: 'utf8', env: { PATH: '', HOME: '/nao-existe' } });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /produção/);
});
