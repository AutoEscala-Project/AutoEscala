// O pedido registrado com "Registrar sem aprovar" (a correção linha-fix-pedido-sem-aprovar), o mesmo roteiro nos dois modos
// (o local, test/e2e/agenda.spec.js; o compartilhado, com o servidor falso, test/e2e/agenda-compartilhado.spec.js): o Pedro,
// na prévia, "I am making pedidos sem aprovar and they are not shown as requiring approval". Depois do prazo da data aberta
// (o sábado depois das 10:00 fecha a segunda; o dia de semana depois das 13:00, o dia seguinte), a "Data do pedido" é a
// próxima que aceita pedidos, e o pedido ia para uma data que nem a lista, nem o cartão, nem o trilho mostravam
import { expect } from '@playwright/test';
import { irPara, avisosDaData, diaDoCalendario, dataAberta, mudarData, abrirOTrilho } from './casca.js';
import {
  registrarPedido, campoDaAgenda, linhaDaLista, grupoDosPedidos, aprovarNaLinha, estadoDoFormulario, aguardandoEmOutrasDatas, abrirDataQueAguarda, tarefaDaLinha
} from './pedidos.js';

// O sábado, 28/11/2026, ao meio-dia: a data aberta é a segunda, 30/11 (o prazo dela foi até as 10:00), e a "Data do pedido",
// a terça, 01/12
export const SABADO_AO_MEIO_DIA = new Date('2026-11-28T12:00:00-03:00');

// A data aberta: o pedido sem aprovar é listado em "Aguardando aprovação", com "Aprovar"; o cartão e o trilho o contam; e
// "Aprovar" o aprova (cada um volta a zero)
export async function semAprovarNaDataAberta(page, { dia }) {
  await irPara(page, 'age');
  await abrirOTrilho(page);
  await expect(campoDaAgenda(page, 'data')).toHaveValue(dia);
  await registrarPedido(page, { botao: 'sem-aprovar', horario: '08:20' });
  await expect(page.locator('#toast-box')).toContainText('Pedido registrado: aguardando aprovação.');
  await conferirAguardando(page, { dia });
  await expect(aguardandoEmOutrasDatas(page)).toHaveCount(0);
  await aprovarEConferir(page, { dia });
}

// Outra data: o aviso de Pedidos diz a data em que o pedido aguarda, e o dia do calendário também; o botão do aviso abre a
// data, onde ele é listado como na aberta, e "Aprovar" o aprova
export async function semAprovarEmOutraData(page, { aberta, dia, rotulo }) {
  await irPara(page, 'age');
  await abrirOTrilho(page);
  await expect(dataAberta(page)).toHaveAttribute('data-data', aberta);
  await expect(campoDaAgenda(page, 'data')).toHaveValue(dia);
  await expect(aguardandoEmOutrasDatas(page)).toHaveCount(0);
  await registrarPedido(page, { botao: 'sem-aprovar', horario: '08:20' });
  await expect(page.locator('#toast-box')).toContainText(`Pedido registrado para ${rotulo}: aguardando aprovação.`);
  await expect(estadoDoFormulario(page)).toContainText(`para ${rotulo} · aguardando aprovação.`);
  // A data aberta continua a dela, sem o pedido; o aviso de Pedidos e o calendário dizem onde ele aguarda
  await expect(linhaDaLista(page, 'Aluno 1000')).toHaveCount(0);
  await expect(aguardandoEmOutrasDatas(page)).toHaveText(`Pedidos aguardando aprovação em outras datas: ${rotulo} (1). Abra a data para aprovar.`);
  await expect(diaDoCalendario(page, dia)).toHaveClass(/\baguarda\b/);
  await expect(diaDoCalendario(page, dia)).toHaveAccessibleName(/: 1 pedido, 1 aguardando aprovação$/);
  await abrirDataQueAguarda(page, dia).click();
  await expect(dataAberta(page)).toHaveAttribute('data-data', dia);
  await conferirAguardando(page, { dia });
  await expect(aguardandoEmOutrasDatas(page)).toHaveCount(0);
  await aprovarEConferir(page, { dia });
  await expect(diaDoCalendario(page, dia)).not.toHaveClass(/\baguarda\b/);
  // De volta à data de antes, nada aguarda em outra data
  await mudarData(page, aberta);
  await expect(aguardandoEmOutrasDatas(page)).toHaveCount(0);
}

async function conferirAguardando(page, { dia }) {
  const linha = linhaDaLista(page, 'Aluno 1000');
  await expect(grupoDosPedidos(page, 'aguardando')).toContainText('Aguardando aprovação');
  await expect(linha).toContainText('aguardando aprovação');
  await expect(aprovarNaLinha(page, 'Aluno 1000')).toBeVisible();
  // O cartão Pedidos: 1 aguardando, pedindo atenção; 0 de 1 aprovados
  await expect(tarefaDaLinha(page, 'aguardando')).toHaveAttribute('data-estado', 'atencao');
  await expect(tarefaDaLinha(page, 'aguardando').locator('.tarefa-valor')).toHaveText('1');
  await expect(tarefaDaLinha(page, 'aprovados').locator('.tarefa-valor')).toHaveText('0 de 1');
  // O trilho: o aviso dos que aguardam e o dia marcado
  await expect(avisosDaData(page, '1 pedido aguardando aprovação')).toHaveCount(1);
  await expect(diaDoCalendario(page, dia)).toHaveClass(/\baguarda\b/);
}

async function aprovarEConferir(page, { dia }) {
  await aprovarNaLinha(page, 'Aluno 1000').click();
  await expect(page.locator('#toast-box')).toContainText('Pedido aprovado');
  await expect(grupoDosPedidos(page, 'aguardando')).toHaveCount(0);
  await expect(linhaDaLista(page, 'Aluno 1000')).toContainText('Aprovado por');
  await expect(tarefaDaLinha(page, 'aguardando').locator('.tarefa-valor')).toHaveText('0');
  await expect(tarefaDaLinha(page, 'aprovados').locator('.tarefa-valor')).toHaveText('1 de 1');
  await expect(avisosDaData(page, 'aguardando aprovação')).toHaveCount(0);
  await expect(diaDoCalendario(page, dia)).not.toHaveClass(/\baguarda\b/);
}
