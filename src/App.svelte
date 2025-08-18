<script>
  let input = '';
  let sidebarOpen = false;

  // Conversations avec historique propre
  let conversations = [
    {
      id: 1,
      title: "Conversation 1",
      messages: [{ role: 'assistant', content: "Comment puis-je t'aider ?" }]
    },
    {
      id: 2,
      title: "Conversation 2",
      messages: [{ role: 'assistant', content: "Comment puis-je t'aider ?" }]
    }
  ];

  let activeId = conversations[0] ? conversations[0].id : null;

  // Renvoie la conversation active
  function activeConversation() {
    for (let i = 0; i < conversations.length; i++) {
      if (conversations[i].id === activeId) {
        return conversations[i];
      }
    }
    return null;
  }

  function sendMessage() {
    if (!input.trim() || !activeConversation()) return;

    // Ajout du message utilisateur
    conversations = conversations.map(function (c) {
      if (c.id !== activeId) return c;
      return {
        ...c,
        messages: [...c.messages, { role: 'user', content: input }]
      };
    });
    input = '';

    // Simulation réponse O’Chat
    setTimeout(function() {
      conversations = conversations.map(function (c) {
        if (c.id !== activeId) return c;
        return {
          ...c,
          messages: [...c.messages, { role: 'assistant', content: "Réponse O'Chat..." }]
        };
      });
    }, 500);
  }

  function toggleSidebar() {
    sidebarOpen = !sidebarOpen;
  }

  function newConv() {
    let maxId = 0;
    for (let i = 0; i < conversations.length; i++) {
      if (conversations[i].id > maxId) {
        maxId = conversations[i].id;
      }
    }
    const id = maxId + 1;
    const newC = {
      id: id,
      title: "Conversation " + id,
      messages: [{ role: 'assistant', content: "Comment puis-je t'aider ?" }]
    };
    conversations = [...conversations, newC];
    activeId = id;
  }

  function selectConversation(id) {
    activeId = id;
  }
</script>

<div class="app">
  <!-- Bouton burger -->
  <button class="burger {sidebarOpen ? 'open' : ''}" on:click={toggleSidebar}>☰</button>

  <!-- Sidebar -->
  {#if sidebarOpen}
    <aside class="sidebar">
      <button class="new-convo" on:click={newConv}>+ Nouvelle</button>
      <ul>
        {#each conversations as convo (convo.id)}
          <li
            class:active={convo.id === activeId}
            on:click={() => selectConversation(convo.id)}
          >
            {convo.title}
          </li>
        {/each}
      </ul>
    </aside>
  {/if}

  <!-- Zone de chat -->
  <main class="chat">
    <header class="chat-header">
      <h1>O'Chat</h1>
    </header>

    <div class="messages">
      {#if activeConversation()}
        {#each activeConversation().messages as m}
          <div class="bubble {m.role}">
            {m.content}
          </div>
        {/each}
      {/if}
    </div>

    <form class="input-bar" on:submit|preventDefault={sendMessage}>
      <input bind:value={input} placeholder="Écrire un message..." />
      <button type="submit">Envoyer</button>
    </form>
  </main>
</div>

<style>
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
  .sidebar li { padding: 0.6rem 0.8rem; border-radius: 12px; cursor: pointer; }
  .sidebar li.active { background: white; box-shadow: 0 2px 4px rgba(0,0,0,0.1); font-weight: bold; }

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
    padding: 0.6rem 1rem;
    border-radius: 18px;
    word-wrap: break-word;
    box-shadow: 0 6px 12px rgba(0, 0, 0, 0.15);
    margin: 0.2rem 8rem;
  }
  .bubble.user { align-self: flex-end; background: #bfdbfe; }
  .bubble.assistant { align-self: flex-start; background: #fdcfbd; }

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
</style>
