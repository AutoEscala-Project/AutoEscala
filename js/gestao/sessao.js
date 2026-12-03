// A entrada no banco da prévia (o modo supabase da gestão): a sessão guardada ou o login, e a organização. Uma conta em
// uma organização entra direto nela; em mais de uma, escolhe (e a escolha fica nesta aba); em nenhuma, a tela diz.
import { $ } from '../dom.js';
import { esc } from '../format.js';
import { mostrarSecao } from './casca.js';
import { ROTULOS } from './perfis.js';

const ESCOLHIDA = 'autoescala-gestao-organizacao';

function pedirLogin(cliente) {
  document.body.dataset.login = '';
  mostrarSecao('s-login');
  $('#login-email').focus();
  return new Promise(resolver => {
    $('#form-login').addEventListener('submit', async evento => {
      evento.preventDefault();
      $('#login-erro').textContent = '';
      $('#btn-entrar').disabled = true;
      const { error } = await cliente.auth.signInWithPassword({ email: $('#login-email').value.trim(), password: $('#login-senha').value });
      $('#btn-entrar').disabled = false;
      if (error) {
        $('#login-erro').textContent = error.status === 400 ? 'E-mail ou senha incorretos.' : 'Não foi possível entrar. Tente de novo.';
        return;
      }
      delete document.body.dataset.login;
      resolver();
    });
  });
}

function escolherOrganizacao(organizacoes) {
  mostrarSecao('s-organizacoes');
  const lista = $('#lista-organizacoes');
  lista.innerHTML = organizacoes.map(o => `<li><button class="btn sec" type="button" data-organizacao="${esc(o.id)}">${esc(o.nome)} · ${esc(ROTULOS[o.papel])}</button></li>`).join('');
  return new Promise(resolver => {
    lista.addEventListener('click', evento => {
      const botao = evento.target.closest('[data-organizacao]');
      if (!botao) return;
      sessionStorage.setItem(ESCOLHIDA, botao.dataset.organizacao);
      resolver(organizacoes.find(o => o.id === botao.dataset.organizacao));
    });
  });
}

/** A organização em que a conta entra (com o papel), ou null quando ela não está em nenhuma. */
export async function entrarNoBanco(cliente, backend) {
  const { data: { session } } = await cliente.auth.getSession();
  if (!session) await pedirLogin(cliente);
  const organizacoes = await backend.organizacoes();
  if (organizacoes.length === 0) {
    mostrarSecao('s-organizacoes');
    $('#sem-organizacao').hidden = false;
    return null;
  }
  if (organizacoes.length === 1) return organizacoes[0];
  return organizacoes.find(o => o.id === sessionStorage.getItem(ESCOLHIDA)) || escolherOrganizacao(organizacoes);
}

export async function sair(cliente) {
  sessionStorage.removeItem(ESCOLHIDA);
  await cliente.auth.signOut();
  location.reload();
}
