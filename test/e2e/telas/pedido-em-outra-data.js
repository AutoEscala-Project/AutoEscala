// O pedido registrado onde ele está (a correção linha-fix-pedido-sem-aprovar, sem a aprovação: Pedro, 30/11, "there should
// only be pedidos from now on"), o mesmo roteiro nos dois modos (o local, test/e2e/agenda.spec.js; o compartilhado, com o
// servidor falso, test/e2e/agenda-compartilhado.spec.js). O Pedro, na prévia: "I am making pedidos sem aprovar and they are
// not shown as requiring approval": depois do prazo da data aberta (o sábado depois das 10:00 fecha a segunda; o dia de
// semana depois das 13:00, o dia seguinte), a "Data do pedido" é a próxima que aceita pedidos, e o pedido ia para uma data
// que nem a lista nem o trilho mostravam. Sem a aprovação, nada aguarda: o pedido é listado em "Pedidos" na data dele, o
// aviso do registro diz a data, e o calendário a conta
import { expect } from '@playwright/test';
import { irPara, avisosDaData, diaDoCalendario, contagemDoDia, dataAberta, mudarData, abrirOTrilho } from './casca.js';
import { registrarPedido, campoDaAgenda, linhaDaLista, grupoDosPedidos, estadoDoFormulario, tarefaDaLinha } from './pedidos.js';

// O sábado, 28/11/2026, ao meio-dia: a data aberta é a segunda, 30/11 (o prazo dela foi até as 10:00), e a "Data do pedido",
// a terça, 01/12
export const SABADO_AO_MEIO_DIA = new Date('2026-11-28T12:00:00-03:00');

// A data aberta: o pedido é listado em "Pedidos" (sem "Aprovar"), o cartão o conta, e nada aguarda aprovação (nem o
// trilho, nem o calendário)
export async function naDataAberta(page, { dia }) {
  await irPara(page, 'age');
  await abrirOTrilho(page);
  await expect(campoDaAgenda(page, 'data')).toHaveValue(dia);
  await registrarPedido(page, { horario: '08:20' });
  await expect(page.locator('#toast-box')).toContainText('Pedido registrado');
  await expect(page.locator('#toast-box')).not.toContainText('aprova');
  await conferirListado(page, { dia });
}

// Outra data: o aviso do registro e a linha de estado dizem a data; a aberta continua a dela, sem o pedido, e o calendário
// conta o pedido no dia dele; aberta a data do pedido, ele está lá, listado como na aberta
export async function emOutraData(page, { aberta, dia, rotulo }) {
  await irPara(page, 'age');
  await abrirOTrilho(page);
  await expect(dataAberta(page)).toHaveAttribute('data-data', aberta);
  await expect(campoDaAgenda(page, 'data')).toHaveValue(dia);
  await registrarPedido(page, { horario: '08:20' });
  await expect(page.locator('#toast-box')).toContainText(`Pedido registrado para ${rotulo}.`);
  await expect(page.locator('#toast-box')).not.toContainText('aprova');
  await expect(estadoDoFormulario(page)).toHaveText(`Último pedido: Aluno 1000 · Voo Local · C152 às 08:20 para ${rotulo}.`);
  // A data aberta continua a dela, sem o pedido; o calendário diz onde ele está (sem a marca dos que aguardavam aprovação)
  await expect(linhaDaLista(page, 'Aluno 1000')).toHaveCount(0);
  await expect(page.locator('#agenda-aguardando-outras')).toHaveCount(0);
  await expect(contagemDoDia(page, dia)).toHaveText('1');
  await expect(diaDoCalendario(page, dia)).toHaveAccessibleName(/: 1 pedido$/);
  await expect(diaDoCalendario(page, dia)).not.toHaveClass(/\baguarda\b/);
  await mudarData(page, dia);
  await expect(dataAberta(page)).toHaveAttribute('data-data', dia);
  await conferirListado(page, { dia });
}

async function conferirListado(page, { dia }) {
  const linha = linhaDaLista(page, 'Aluno 1000');
  await expect(grupoDosPedidos(page, 'pedidos')).toContainText('Pedidos');
  await expect(grupoDosPedidos(page, 'aguardando')).toHaveCount(0);
  await expect(linha).toContainText('Registrado por Maria');
  await expect(linha).not.toContainText('aguardando aprovação');
  await expect(linha.locator('[data-act="aprovar-pedido"]')).toHaveCount(0);
  // O cartão Pedidos: 1 pedido da data, sem as tarefas da aprovação
  await expect(tarefaDaLinha(page, 'registrados').locator('.tarefa-valor')).toHaveText('1');
  await expect(tarefaDaLinha(page, 'aguardando')).toHaveCount(0);
  await expect(tarefaDaLinha(page, 'aprovados')).toHaveCount(0);
  // O trilho: nada aguarda aprovação, nem o dia marcado
  await expect(avisosDaData(page, 'aguardando aprovação')).toHaveCount(0);
  await expect(diaDoCalendario(page, dia)).not.toHaveClass(/\baguarda\b/);
  await expect(page.locator('#agenda-aguardando-outras')).toHaveCount(0);
}
