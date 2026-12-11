/* =====================================================================
   NA BRASA — ESTÚDIO DE ARTES
   Etapa 1: Biblioteca de produtos (cadastro, envio em massa, galeria).
   Usa sb, app, $, esc, toast, busy, modal, confirmar, errMsg, fBRL e BACK do index.html.
   ===================================================================== */
const CATS = ['Hambúrgueres', 'Combos', 'Batatas e acompanhamentos', 'Bebidas', 'Sobremesas', 'Adicionais', 'Outros produtos'];
const BUCKET = 'midia', TIPOS = ['image/jpeg', 'image/png', 'image/webp'];
let PRODS = [];

document.head.insertAdjacentHTML('beforeend', `<style>
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;margin-top:8px}
.pcard{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--bg)}
.pcard img,.thumb{width:100%;aspect-ratio:1;object-fit:contain;background:#fff;display:block}
.pcard .pb{padding:8px;font-size:14px}.pcard .acts{display:flex;gap:4px;padding:0 8px 8px}
.pcard .acts button{flex:1;padding:8px 2px;font-size:12px}.pcard.ind{opacity:.5}
.drop{border:2.5px dashed var(--line);border-radius:14px;padding:18px;text-align:center;margin-bottom:10px}
.drop.on{border-color:var(--red);background:rgba(200,22,29,.06)}
.mrow{display:grid;grid-template-columns:64px 1fr;gap:10px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)}
.mrow img{width:64px;height:64px;object-fit:cover;border-radius:8px}.mrow input,.mrow select{margin:2px 0}
</style>`);

const SEM_FOTO = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#f3e7d6"/><text x="50" y="48" font-size="26" text-anchor="middle">📷</text><text x="50" y="70" font-size="9" text-anchor="middle" fill="#6e5f55" font-family="sans-serif">sem foto</text></svg>');
const externa = p => /^https?:\/\//.test(p || '');
const urlMidia = p => !p ? SEM_FOTO : externa(p) ? p : sb.storage.from(BUCKET).getPublicUrl(p).data.publicUrl;
const doStorage = l => l.filter(x => x && !externa(x));
const precoNum = s => { s = String(s ?? '').replace(/R\$|\s/g, ''); if (!s) return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); const v = Number(s);
  if (!isFinite(v) || v < 0) throw new Error('Preço inválido. Use o formato 29,90.'); return Math.round(v * 100) / 100; };
const precoTxt = v => v == null ? '' : Number(v).toFixed(2).replace('.', ',');
const nomeDoArquivo = f => f.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
  .replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
const PISTAS = [[/combo/i, 1], [/batata|frita|onion|nugget|mandioca|polenta|acompanh/i, 2],
  [/coca|refri|suco|guaran|[aá]gua|cerveja|lata|fanta|sprite|bebida|\d+ ?ml/i, 3],
  [/sorvete|milk|brownie|a[cç]a[ií]|pudim|doce|sobremesa/i, 4], [/adicional|extra|molho/i, 5],
  [/burg|x-|smash|hamb|lanche/i, 0]];
const sugerirCat = (txt, padrao) => { for (const [re, i] of PISTAS) if (re.test(txt)) return CATS[i]; return padrao; };
async function hashArquivo(f) { const b = await crypto.subtle.digest('SHA-256', await f.arrayBuffer());
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }
async function enviarFoto(f) {
  const ext = ({ 'image/png': 'png', 'image/webp': 'webp' })[f.type] || 'jpg';
  const path = `produtos/originais/${crypto.randomUUID()}.${ext}`;
  const { error } = await sb.storage.from(BUCKET).upload(path, f, { contentType: f.type, cacheControl: '31536000' });
  if (error) throw error; return path;
}
const validarFoto = f => { if (!TIPOS.includes(f.type)) throw new Error('Use foto JPG, PNG ou WEBP.'); if (f.size > 10e6) throw new Error('Foto maior que 10 MB.'); };

/* ------------------------------ GALERIA ------------------------------ */
async function viewEstudio() {
  app.innerHTML = `${BACK}<a class="btn g back" href="#/loja">Clientes</a>
  <div class="box"><div class="row" style="align-items:center"><h2 style="flex:1 1 220px">Estúdio de Artes · Biblioteca</h2>
  <a class="btn g" href="#/loja/estudio/itens" style="flex:0 0 auto">📋 Itens por seção</a><button class="btn y" id="pmassa" style="flex:0 0 auto">Envio em massa</button><button class="btn" id="pnovo" style="flex:0 0 auto">+ Produto</button></div>
  <div class="row"><input id="pq" placeholder="Pesquisar produto" aria-label="Pesquisar">
  <select id="pc" aria-label="Categoria"><option value="">Todas as categorias</option>${CATS.map(c => `<option>${c}</option>`).join('')}</select>
  <select id="pd" aria-label="Disponibilidade"><option value="">Disponíveis e indisponíveis</option><option value="1">Só disponíveis</option><option value="0">Só indisponíveis</option></select>
  <select id="po" aria-label="Ordenar"><option value="nome">Ordenar por nome</option><option value="data">Mais recentes</option></select></div>
  <div id="pg" class="grid muted">Carregando…</div></div>`;
  $('#pnovo').onclick = () => formProduto(); $('#pmassa').onclick = envioMassa;
  const { data, error } = await sb.from('produtos').select('*'); if (error) throw error; PRODS = data;
  $('#pq').oninput = desenharGaleria; ['#pc', '#pd', '#po'].forEach(s => $(s).onchange = desenharGaleria); desenharGaleria();
}
function desenharGaleria() {
  const q = $('#pq').value.trim().toLowerCase(), c = $('#pc').value, d = $('#pd').value, o = $('#po').value;
  const l = PRODS.filter(p => p.nome.toLowerCase().includes(q) && (!c || p.categoria === c) && (d === '' || String(+p.disponivel) === d))
    .sort((a, b) => o === 'data' ? b.criado_em.localeCompare(a.criado_em) : a.nome.localeCompare(b.nome, 'pt-BR'));
  const preco = p => p.preco_promo != null ? `${p.preco != null ? `<s class="muted">${fBRL(p.preco)}</s> ` : ''}<b>${fBRL(p.preco_promo)}</b>`
    : p.preco != null ? fBRL(p.preco) : '<small class="muted">Sem preço</small>';
  $('#pg').className = 'grid';
  $('#pg').innerHTML = l.length ? l.map(p => `<div class="pcard${p.disponivel ? '' : ' ind'}"><img loading="lazy" src="${urlMidia(p.png_path || p.foto_path)}" alt="${esc(p.nome)}">
    <div class="pb"><b>${esc(p.nome)}</b><br><small class="muted">${esc(p.categoria)}${p.disponivel ? '' : ' · indisponível'}</small><br>${preco(p)}</div>
    <div class="acts"><button class="btn g" data-v="${p.id}">Ver</button><button class="btn g" data-e="${p.id}">Editar</button><button class="btn g" data-x="${p.id}">Excluir</button></div></div>`).join('')
    : `<p class="muted">${PRODS.length ? 'Nenhum produto com esses filtros.' : 'Biblioteca vazia. Use "Envio em massa" para cadastrar as fotos do cardápio.'}</p>`;
  const P = id => PRODS.find(p => p.id === id), g = $('#pg');
  g.querySelectorAll('[data-v]').forEach(b => b.onclick = () => verProduto(P(b.dataset.v)));
  g.querySelectorAll('[data-e]').forEach(b => b.onclick = () => formProduto(P(b.dataset.e)));
  g.querySelectorAll('[data-x]').forEach(b => b.onclick = () => excluirProduto(P(b.dataset.x)));
}
function verProduto(p) {
  const desc = p.preco && p.preco_promo != null ? Math.round((1 - p.preco_promo / p.preco) * 100) : null;
  const m = modal(`<img class="thumb" style="border-radius:12px" src="${urlMidia(p.png_path || p.foto_path)}" alt="${esc(p.nome)}">
  <h3>${esc(p.nome)}</h3><p class="muted">${esc(p.categoria)} · ${p.disponivel ? 'Disponível' : 'Indisponível'} · cadastrado em ${fData(p.criado_em)}</p>
  ${p.descricao ? `<p>${esc(p.descricao)}</p>` : ''}<p>Preço: <b>${fBRL(p.preco)}</b>${p.preco_promo != null ? ` · Promoção: <b>${fBRL(p.preco_promo)}</b>${desc > 0 ? ` (${desc}% off)` : ''}` : ''}</p>
  <p class="muted">Recorte PNG: ${p.png_path ? 'pronto' : 'ainda não feito'}</p><div class="row"><button class="btn g" id="vx">Fechar</button><button class="btn" id="ve">Editar</button></div>`);
  m.querySelector('#vx').onclick = () => m.remove(); m.querySelector('#ve').onclick = () => { m.remove(); formProduto(p); };
}

/* --------------------------- CADASTRO ÚNICO --------------------------- */
const lerOpcoes = t => t.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 40).map(l => { const [nome, pr] = l.split('|').map(x => x.trim());
  if (!nome) throw new Error('Há uma opção sem nome.'); return { nome: nome.slice(0, 60), preco: pr ? precoNum(pr) : null }; });
const SELOS = ['Premium', '🔥 NOVIDADE', '🏷️ MAIS POPULAR', '🧌 MOOOONSTRO', 'Super Especial', 'Muuuito Recheio'];
function formProduto(p, depois = viewEstudio, catPadrao) {
  const m = modal(`<h3>${p ? 'Editar produto' : 'Novo produto'}</h3>
  ${p ? `<img class="thumb" style="border-radius:12px;margin-bottom:8px" src="${urlMidia(p.foto_path)}" alt="">` : ''}
  <label for="ff">Foto ${p ? (p.foto_path ? '(só se quiser substituir)' : '(este produto ainda está sem foto)') : '*'}</label><input type="file" id="ff" accept="image/jpeg,image/png,image/webp">
  <label for="fnm">Nome *</label><input id="fnm" value="${esc(p?.nome)}">
  <label for="fct">Categoria *</label><select id="fct">${CATS.map(c => `<option${(p?.categoria || catPadrao) === c ? ' selected' : ''}>${c}</option>`).join('')}</select>
  <label for="fds">Descrição</label><textarea id="fds" rows="2">${esc(p?.descricao)}</textarea>
  <div class="row"><div><label for="fpr">Preço normal</label><input id="fpr" inputmode="decimal" placeholder="29,90" value="${precoTxt(p?.preco)}"></div>
  <div><label for="fpp">Preço promocional</label><input id="fpp" inputmode="decimal" placeholder="19,90" value="${precoTxt(p?.preco_promo)}"></div></div>
  <label style="display:flex;gap:8px;align-items:center;margin-bottom:8px"><input type="checkbox" id="fap" style="width:auto;margin:0" ${p?.a_partir ? 'checked' : ''}>Mostrar “a partir de” antes do preço</label>
  <label style="display:flex;gap:8px;align-items:center;margin-bottom:12px"><input type="checkbox" id="fdp" style="width:auto;margin:0" ${p && !p.disponivel ? '' : 'checked'}>Disponível no cardápio</label>
  <label for="fsl">Selos (separados por vírgula, até 5)</label><input id="fsl" value="${esc((p?.selos || []).join(', '))}" placeholder="Premium, 🔥 NOVIDADE">
  <label for="fop">Sabores / opções (um por linha, opcional)</label>
  <textarea id="fop" rows="4" placeholder="Coca-Cola&#10;Guaraná&#10;Duplo | 29,99   ← use | para um preço diferente">${esc((p?.opcoes || []).map(o => o.preco != null ? `${o.nome} | ${precoTxt(o.preco)}` : o.nome).join('\n'))}</textarea>
  <div style="display:flex;flex-wrap:wrap;gap:6px;margin:-4px 0 12px">${SELOS.map(x => `<button type="button" class="btn g" data-selo="${esc(x)}" style="padding:6px 10px;font-size:12px">+ ${esc(x)}</button>`).join('')}</div>
  <div class="row"><button class="btn g" id="fcx">Cancelar</button><button class="btn" id="fsv">Salvar</button></div>`);
  const q = s => m.querySelector(s);
  q('#ff').onchange = () => { const f = q('#ff').files[0]; if (f && !q('#fnm').value) { q('#fnm').value = nomeDoArquivo(f.name); q('#fct').value = sugerirCat(f.name, q('#fct').value); } };
  m.querySelectorAll('[data-selo]').forEach(b => b.onclick = () => { const l = q('#fsl').value.split(',').map(x => x.trim()).filter(Boolean); if (!l.includes(b.dataset.selo)) l.push(b.dataset.selo); q('#fsl').value = l.join(', '); });
  q('#fcx').onclick = () => m.remove();
  q('#fsv').onclick = e => busy(e.target, async () => {
    const f = q('#ff').files[0];
    const v = { nome: q('#fnm').value.trim().replace(/\s+/g, ' '), categoria: q('#fct').value, descricao: q('#fds').value.trim() || null,
      preco: precoNum(q('#fpr').value), preco_promo: precoNum(q('#fpp').value), disponivel: q('#fdp').checked,
      a_partir: q('#fap').checked, opcoes: lerOpcoes(q('#fop').value), selos: q('#fsl').value.split(',').map(x => x.trim()).filter(Boolean).slice(0, 5) };
    if (v.nome.length < 2) throw new Error('Informe o nome do produto.');
    if (!p && !f) throw new Error('Escolha a foto do produto.');
    if (v.preco != null && v.preco_promo != null && v.preco_promo >= v.preco) throw new Error('O preço promocional precisa ser menor que o normal.');
    let antigos = [];
    if (f) {
      validarFoto(f); v.hash = await hashArquivo(f);
      const { data: dup } = await sb.from('produtos').select('id,nome').eq('hash', v.hash).maybeSingle();
      if (dup && dup.id !== p?.id) throw new Error(`Essa foto já está cadastrada em "${dup.nome}".`);
      v.foto_path = await enviarFoto(f);
      if (p) { antigos = doStorage([p.foto_path, p.png_path]); v.png_path = null; }
    }
    const r = p ? await sb.from('produtos').update(v).eq('id', p.id) : await sb.from('produtos').insert(v);
    if (r.error) { if (v.foto_path) await sb.storage.from(BUCKET).remove([v.foto_path]); throw r.error; }
    if (antigos.length) await sb.storage.from(BUCKET).remove(antigos);
    m.remove(); toast(p ? 'Produto atualizado!' : 'Produto cadastrado!'); depois();
  });
}
async function excluirProduto(p, depois = viewEstudio) {
  if (!await confirmar('Excluir produto?', `"${esc(p.nome)}" e suas fotos serão apagados da biblioteca.`, 'Excluir')) return;
  const { error } = await sb.from('produtos').delete().eq('id', p.id); if (error) return toast(errMsg(error), 1);
  const rm = doStorage([p.foto_path, p.png_path]); if (rm.length) await sb.storage.from(BUCKET).remove(rm);
  toast('Produto excluído.'); depois();
}

/* ---------------------------- ENVIO EM MASSA ---------------------------- */
async function lerPasta(entradas) {
  const out = [];
  const walk = ent => new Promise(res => {
    if (ent.isFile) ent.file(f => { f._caminho = ent.fullPath; out.push(f); res(); }, res);
    else if (ent.isDirectory) { const r = ent.createReader(), todos = [];
      const ler = () => r.readEntries(async es => { if (es.length) { todos.push(...es); ler(); } else { for (const x of todos) await walk(x); res(); } }, res); ler(); }
    else res();
  });
  for (const e of entradas) await walk(e); return out;
}
function envioMassa() {
  const itens = []; let enviando = false;
  const m = modal(`<h3>Envio em massa</h3><div class="drop" id="dz"><p><b>Arraste fotos ou uma pasta aqui</b><br><small class="muted">JPG, PNG ou WEBP, até 10 MB cada. O nome do arquivo vira o nome do produto.</small></p>
  <div class="row" style="justify-content:center"><label class="btn g" style="flex:0 0 auto">Escolher fotos<input type="file" id="mf" multiple accept="image/jpeg,image/png,image/webp" hidden></label>
  <label class="btn g" style="flex:0 0 auto">Escolher pasta<input type="file" id="mp" webkitdirectory hidden></label></div></div>
  <label for="mc">Categoria padrão (quando o nome não indicar)</label><select id="mc">${CATS.map(c => `<option>${c}</option>`).join('')}</select>
  <div id="ml"></div><p id="mst" class="muted"></p><div class="row"><button class="btn g" id="mx">Fechar</button><button class="btn" id="me" disabled>Enviar</button></div>`);
  m.firstChild.style.maxWidth = '760px';
  const q = s => m.querySelector(s);
  const desenhar = () => {
    const pend = itens.filter(i => !i.ok && !i.dup), trava = i => i.ok || i.dup || enviando ? 'disabled' : '';
    q('#ml').innerHTML = itens.map((i, k) => `<div class="mrow"><img src="${i.url}" alt=""><div>
      ${i.dup ? `<small style="color:#B42318">Já cadastrada como "${esc(i.dup)}". Será ignorada.</small>` : ''}
      <input data-n="${k}" value="${esc(i.nome)}" aria-label="Nome" ${trava(i)}><div class="row"><select data-c="${k}" aria-label="Categoria" ${trava(i)}>${CATS.map(c => `<option${c === i.cat ? ' selected' : ''}>${c}</option>`).join('')}</select>
      <small style="flex:0 0 auto;align-self:center">${i.st || ''}</small></div></div></div>`).join('');
    q('#ml').querySelectorAll('[data-n]').forEach(el => el.oninput = () => itens[el.dataset.n].nome = el.value);
    q('#ml').querySelectorAll('[data-c]').forEach(el => el.onchange = () => itens[el.dataset.c].cat = el.value);
    q('#me').disabled = enviando || !pend.length; q('#me').textContent = `Enviar ${pend.length} foto(s)`;
  };
  const adicionar = async files => {
    try {
      q('#mst').textContent = 'Lendo fotos…';
      const vistos = new Set(itens.map(i => i.hash)); let ign = 0;
      for (const f of files) { if (!TIPOS.includes(f.type) || f.size > 10e6) { ign++; continue; }
        const h = await hashArquivo(f); if (vistos.has(h)) { ign++; continue; } vistos.add(h);
        itens.push({ f, hash: h, nome: nomeDoArquivo(f.name), cat: sugerirCat((f._caminho || f.webkitRelativePath || '') + ' ' + f.name, q('#mc').value), url: URL.createObjectURL(f) }); }
      const hs = itens.map(i => i.hash);
      for (let k = 0; k < hs.length; k += 80) {
        const { data, error } = await sb.from('produtos').select('hash,nome').in('hash', hs.slice(k, k + 80)); if (error) throw error;
        data.forEach(d => { const i = itens.find(x => x.hash === d.hash); if (i && !i.ok) i.dup = d.nome; });
      }
      q('#mst').textContent = ign ? `${ign} arquivo(s) ignorado(s): repetido, formato não aceito ou acima de 10 MB.` : '';
      desenhar();
    } catch (e) { toast(errMsg(e), 1); }
  };
  const dz = q('#dz');
  dz.ondragover = e => { e.preventDefault(); dz.classList.add('on'); };
  dz.ondragleave = () => dz.classList.remove('on');
  dz.ondrop = async e => { e.preventDefault(); dz.classList.remove('on');
    const ents = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
    adicionar(ents.length ? await lerPasta(ents) : [...e.dataTransfer.files]); };
  q('#mf').onchange = e => adicionar([...e.target.files]); q('#mp').onchange = e => adicionar([...e.target.files]);
  q('#mx').onclick = () => { if (enviando) return toast('Aguarde o envio terminar.', 1); m.remove(); viewEstudio(); };
  q('#me').onclick = async () => {
    const pend = itens.filter(i => !i.ok && !i.dup); let ok = 0, er = 0; enviando = true; desenhar();
    for (const [n, i] of pend.entries()) {
      q('#mst').textContent = `Enviando ${n + 1} de ${pend.length}…`;
      if (i.nome.trim().length < 2) { i.st = '⚠️ nome curto'; er++; continue; }
      let path = null;
      try { path = await enviarFoto(i.f);
        const { error } = await sb.from('produtos').insert({ nome: i.nome.trim(), categoria: i.cat, foto_path: path, hash: i.hash }); if (error) throw error;
        i.ok = true; i.st = '✅ enviada'; ok++;
      } catch (x) { if (path) sb.storage.from(BUCKET).remove([path]); i.st = x.code === '23505' ? '❌ duplicada' : '❌ erro'; er++; }
      desenhar();
    }
    enviando = false; desenhar();
    q('#mst').textContent = `Concluído: ${ok} enviada(s)${er ? `, ${er} com problema (veja ⚠️/❌ e tente de novo)` : ''}. Os preços podem ser preenchidos depois em Editar.`;
    if (ok) toast(`${ok} produto(s) cadastrado(s)!`);
  };
}
