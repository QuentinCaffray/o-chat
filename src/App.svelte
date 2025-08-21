<script>
  // --- Imports ---
  import { onMount } from 'svelte';
  import { sendToMistral } from './mistral.js';
  import { getToken, clearToken, setToken, isLikelyToken } from './token.js';
  import PocketBase from 'pocketbase';

  const pb = new PocketBase('http://127.0.0.1:8090');

  // --- État UI global ---
  let input = '';
  let sidebarOpen = true;
  let loading = false;
  let hasToken = !!getToken();

  // --- Données de base : conversations (liste) ---
  // On garde ta structure locale (id numérique + messages en mémoire)
  let conversations = [
    { id: 1, title: "Conversation 1", messages: [{ role: 'assistant', content: "Comment puis-je t'aider ?" }] },
    { id: 2, title: "Conversation 2", messages: [{ role: 'assistant', content: "Comment puis-je t'aider ?" }] }
  ];

  // id de la conversation active
  let activeId = null;

  // (restent inutilisés côté UI, on les garde pour compat)
  let messages = [];
  let currentFilter = null;

  // --- Helper : renvoie l'objet conversation actif ---
  function activeConversation() {
    for (let i = 0; i < conversations.length; i++) if (conversations[i].id === activeId) return conversations[i];
    return null;
  }

  // --- PB helpers : résoudre/assurer la conversation côté PB et charger ses messages ---
  async function resolvePbConvByActive() {
    const convo = activeConversation(); if (!convo) return null;

    // Déjà résolue ?
    if (convo.pbId) return convo.pbId;

    // On tente de retrouver par title (pour éviter les doublons à chaque refresh)
    try {
      const found = await pb.collection('conversations').getFirstListItem(`title = "${convo.title}"`);
      conversations = conversations.map(c => c.id === activeId ? { ...c, pbId: found.id } : c);
      return found.id;
    } catch (_) {
      // Sinon on crée
      const rec = await pb.collection('conversations').create({ title: convo.title });
      conversations = conversations.map(c => c.id === activeId ? { ...c, pbId: rec.id } : c);
      return rec.id;
    }
  }

  async function loadActiveFromPB() {
    const convo = activeConversation(); if (!convo) return;
    const pbId = await resolvePbConvByActive(); if (!pbId) return;

    const res = await pb.collection('messages').getList(1, 200, {
      filter: `conversation = "${pbId}"`,
      sort: 'created'
    });

    // On remplace les messages locaux par ceux de PB (même structure {role, content})
    const synced = res.items.map(m => ({ role: m.role, content: m.content }));
    conversations = conversations.map(c =>
      c.id !== activeId ? c : { ...c, messages: synced.length ? synced : c.messages }
    );
  }

  // --- Helper : pousser un message "assistant" local (sans BDD) ---
  function pushAssistant(text) {
    const convo = activeConversation(); if (!convo) return;
    conversations = conversations.map(c =>
      c.id !== activeId
        ? c
        : { ...c, messages: [...c.messages, { role:'assistant', content:text }] }
    );
  }

  // --- Prompt Token ---
  function openTokenPrompt() {
    const entered = window.prompt('Entre ton token Mistral :', '');
    if (entered === null) return;
    if (isLikelyToken(entered)) {
      setToken(entered);
      hasToken = true;
      pushAssistant('✅ Token enregistré. Tu peux utiliser le service.');
    } else {
      clearToken();
      hasToken = false;
      pushAssistant('🔐 Token manquant ou invalide. Clique sur le cadenas pour le renseigner.');
    }
  }

  // --- Envoi d'un message utilisateur + appel à Mistral (avec persistance PB) ---
  async function sendMessage() {
    const convo = activeConversation();
    if (!input.trim() || !convo) return;

    if (!getToken()) {
      pushAssistant('🔐 Tu dois renseigner ton token pour accéder au service (clique sur le cadenas 🔒).');
      return;
    }

    // Assure la conversation côté PB et récupère son id
    const pbConvId = await resolvePbConvByActive();

    // 1) Ajoute le message user en local
    conversations = conversations.map(c =>
      c.id !== activeId
        ? c
        : { ...c, messages: [...c.messages, { role:'user', content: input }] }
    );

    // 2) Reset input + loading
    const userText = input;
    input = '';
    loading = true;

    try {
      // 3) Sauvegarde le message user dans PocketBase
      await pb.collection('messages').create({
        conversation: pbConvId,
        role: 'user',
        content: userText
      });

      // 4) Appel IA avec l'historique *à jour*
      const reply = await sendToMistral(userText, activeConversation().messages);

      // 5) Ajoute la réponse IA en local
      conversations = conversations.map(c =>
        c.id !== activeId
          ? c
          : { ...c, messages: [...c.messages, { role:'assistant', content: reply || "..." }] }
      );

      // 6) Sauvegarde la réponse IA dans PocketBase
      await pb.collection('messages').create({
        conversation: pbConvId,
        role: 'assistant',
        content: reply || '...'
      });

    } catch (e) {
      const msg = e?.message || String(e);
      if (msg === 'INVALID_TOKEN' || msg === 'NO_TOKEN') {
        clearToken(); hasToken = false;
        pushAssistant('🔐 Token invalide. Clique sur le cadenas pour le renseigner.');
        alert('Token manquant ou invalide. Merci de le renseigner.');
      } else if (msg.includes('RATE_LIMIT')) {
        alert('Trop de requêtes. Réessaie plus tard.');
      } else {
        console.error(e);
        alert(`Erreur API: ${msg}`);
      }
      // Feedback UI
      conversations = conversations.map(c =>
        c.id !== activeId
          ? c
          : { ...c, messages: [...c.messages, { role:'assistant', content:"⚠️ Erreur lors de l'appel à l'IA." }] }
      );
    } finally {
      loading = false;
    }
  }

  // --- Autres handlers UI ---
  function toggleSidebar() { sidebarOpen = !sidebarOpen; }

  // Nouvelle conversation (on garde ta logique) + création côté PB
  async function newConv() {
    let maxId = 0;
    for (let i = 0; i < conversations.length; i++) if (conversations[i].id > maxId) maxId = conversations[i].id;
    const id = maxId + 1;
    const title = "Conversation " + id;

    conversations = [
      ...conversations,
      { id, title, messages: [{ role: 'assistant', content: "Comment puis-je t'aider ?" }] }
    ];
    activeId = id;

    // crée aussi la conv côté PB et stocke pbId dans l'objet local
    try {
      const rec = await pb.collection('conversations').create({ title });
      conversations = conversations.map(c => c.id === id ? { ...c, pbId: rec.id } : c);
    } catch (e) {
      // pas bloquant pour l'UI
      console.warn('PB create conversation failed (continuation en local):', e);
    }
  }

  // Sélection conv existante + chargement messages PB
  async function selectConversation(id) {
    activeId = id;
    await loadActiveFromPB();
  }

  // --- Au montage : set activeId + sync messages PB ---
  onMount(async () => {
    try { await pb.health.check(); } catch (e) { console.warn('PocketBase indisponible ?', e); }
    if (!activeId && conversations.length) activeId = conversations[0].id;
    await loadActiveFromPB();
  });

  // ---------------- Markdown rendu sécurisé (simple) ----------------
  function escapeHtml(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function mdToHtml(md) {
    if (!md) return '';
    // 1) extraire les blocs de code ``` ```
    const codeBlocks = [];
    let s = md.replace(/```([\s\S]*?)```/g, (_, code) => {
      const html = `<pre><code>${escapeHtml(code)}</code></pre>`;
      codeBlocks.push(html);
      return `@@CODEBLOCK${codeBlocks.length - 1}@@`;
    });

    // 2) échapper le HTML
    s = escapeHtml(s);

    // 3) titres
    s = s.replace(/^###### (.*)$/gm, '<h6>$1</h6>')
         .replace(/^##### (.*)$/gm, '<h5>$1</h5>')
         .replace(/^#### (.*)$/gm, '<h4>$1</h4>')
         .replace(/^### (.*)$/gm, '<h3>$1</h3>')
         .replace(/^## (.*)$/gm, '<h2>$1</h2>')
         .replace(/^# (.*)$/gm, '<h1>$1</h1>');

    // 4) listes à puces
    s = s.replace(/(^|\n)(- .*(?:\n- .*)*)/g, (m) => {
      const items = m.trim().split('\n').filter(l => l.startsWith('- ')).map(l => `<li>${l.slice(2)}</li>`).join('');
      return `\n<ul>${items}</ul>`;
    });

    // 5) listes numérotées
    s = s.replace(/(^|\n)((?:\d+\. .*(?:\n)?)+)/g, (m, _p, block) => {
      const items = block.trim().split('\n').map(line => line.replace(/^\d+\.\s+/, '')).map(t => `<li>${t}</li>`).join('');
      return `\n<ol>${items}</ol>`;
    });

    // 6) gras / italique (ordre important)
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(?<!\*)\*(.+?)\*(?!\*)/g, '<em>$1</em>');

    // 7) code inline
    s = s.replace(/`([^`]+?)`/g, '<code>$1</code>');

    // 8) liens
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');

    // 9) sauts de ligne simples
    s = s.replace(/\n/g, '<br>');

    // 10) réinjecter les blocs de code
    s = s.replace(/@@CODEBLOCK(\d+)@@/g, (_, i) => codeBlocks[Number(i)]);

    return s;
  }
</script>

<div class="app">
  <!-- Bouton burger : toggle la sidebar -->
  <button class="burger {sidebarOpen ? 'open' : ''}" on:click={toggleSidebar}>☰</button>

  <!-- Sidebar (liste de conversations + bouton cadenas) -->
  {#if sidebarOpen}
    <aside class="sidebar">
      <!-- Créer une nouvelle conversation -->
      <button class="new-convo" on:click={newConv}>+ Nouvelle</button>

      <!-- Liste des conversations ; bouton par conv -->
      <ul>
        {#each conversations as convo (convo.id)}
          <li>
            <button
              class:active={convo.id === activeId}
              on:click={() => selectConversation(convo.id)}
              type="button"
              aria-current={convo.id === activeId ? "true" : undefined}
              style="width:100%;text-align:left;background:none;border:none;padding:0.6rem 0.8rem;border-radius:12px;cursor:pointer;"
            >
              {convo.title}
            </button>
          </li>
        {/each}
      </ul>

      <!-- Bouton cadenas : ouvre le prompt token -->
      <button
        class="apiAdd"
        on:click={openTokenPrompt}
        aria-label={hasToken ? 'Token OK' : 'Token requis'}
        title={hasToken ? 'Token enregistré' : 'Cliquer pour renseigner le token'}
      >
        {hasToken ? '✅' : '🔒 Token'}
      </button>
    </aside>
  {/if}

  <!-- Zone de chat (messages + input) -->
  <main class="chat">
    <header class="chat-header"><h1>O'Chat</h1></header>

    <div class="messages">
      {#if activeConversation()}
        {#each activeConversation().messages as m}
          <div class="bubble {m.role}">
            {#if m.role === 'assistant'}
              {@html mdToHtml(m.content)}
            {:else}
              {m.content}
            {/if}
          </div>
        {/each}

        {#if loading}
          <div class="bubble assistant">…</div>
        {/if}
      {/if}
    </div>

    <!-- Barre d'envoi : input + bouton -->
    <form class="input-bar" on:submit|preventDefault={sendMessage}>
      <input bind:value={input} placeholder="Écrire un message..." />
      <button type="submit">Envoyer</button>
    </form>
  </main>
</div>

<style>
  /* --- Layout global --- */
  .app {
    position: relative;
    display: flex;
    height: 100vh;
    font-family: Arial, sans-serif;
    background: linear-gradient(to bottom, #fff, #f0f8ff);
  }

  /* --- Bouton burger --- */
  .burger {
    position: absolute;
    left: 1rem;
    top: 1rem;
    background: #60a5fa;
    color: white;
    border: none;
    font-size: 1.5rem;
    padding: 0.4rem 0.8rem;
    border-radius: 8px;
    cursor: pointer;
    z-index: 20;
    box-shadow: 2px 0 6px rgba(0,0,0,0.2);
    transition: transform 0.3s, left 0.3s;
  }
  .burger.open { transform: rotate(90deg); left: 260px; }
  @media (max-width: 870px) {
    .burger.open { left: 170px; }
  }

  /* --- Sidebar --- */
  .sidebar {
    width: 240px;
    height: 100%;
    background: #dbeafe;
    padding: 1rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
    border-right: 1px solid #cbd5e1;
    z-index: 10;
    box-shadow: 2px 0 6px rgba(0,0,0,0.2);
  }

  .new-convo {
    background: #60a5fa;
    color: white;
    border: none;
    padding: 0.5rem;
    border-radius: 12px;
    cursor: pointer;
  }

  .sidebar ul { list-style: none; padding: 0; margin: 0; }
  .sidebar li { padding: 0.6rem 0.8rem; border-radius: 12px; }

  .sidebar button.active {
    background: white;
    box-shadow: 0 2px 4px rgba(0,0,0,0.555);
    font-weight: bold;
  }

  /* --- Chat --- */
  .chat {
    flex: 1;
    display: flex;
    flex-direction: column;
    background-color: #f6f8fa;
  }

  .chat-header {
    background: #60a5fa;
    color: white;
    text-align: center;
    font-size: 1rem;
    font-weight: bold;
    letter-spacing: 1px;
    box-shadow: 0 2px 6px rgba(0,0,0,0.2);
  }

  .messages {
    flex: 1;
    padding: 1rem;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .bubble {
    max-width: 70%;
    padding: 0.6rem 2rem;
    border-radius: 18px;
    word-wrap: break-word;
    box-shadow: 0 6px 12px rgba(0, 0, 0, 0.363);
    margin: 0.2rem 8rem;
  }
  .bubble.user { align-self: flex-end; background: #84b6f3; }
  .bubble.assistant { align-self: flex-start; background: #f0a132ce; }

  .bubble h1, .bubble h2, .bubble h3 { margin: .2rem 0; }
  .bubble ul, .bubble ol { margin: .2rem 0 .2rem 1rem; }
  .bubble pre { padding: .6rem; border-radius: 10px; overflow:auto; background: rgba(0,0,0,.08); }
  .bubble code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace; }

  .input-bar {
    display: flex;
    padding: 0.5rem;
    border-top: 1px solid #e2e8f0;
    background: white;
  }
  .input-bar input {
    flex: 1;
    padding: 0.5rem;
    border: 1px solid #cbd5e1;
    border-radius: 12px;
    outline: none;
  }
  .input-bar button {
    margin-left: 0.5rem;
    padding: 0.5rem 1rem;
    border: none;
    border-radius: 12px;
    background: #60a5fa;
    color: white;
    cursor: pointer;
  }

  .apiAdd {
    border: none;
    cursor: pointer;
    border-radius: 12px;
    background-color: #60a5fa;
    font-size: 20px;
    font-weight: bold;
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.377);
  }
</style>
