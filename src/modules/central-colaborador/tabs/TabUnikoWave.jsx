import React, { useEffect, useRef, useState } from 'react';
import { T } from '../../../contexts/theme';
import { supabase, getAuthUser, USER } from '../../../contexts/user';
import { addGamePlaytime } from '../../../shared/gamePlaytime';

// Chaves do save do jogo que ficam atreladas à CONTA do usuário (não ao
// navegador). Personagens/mascotes, carteira (GW/GC), personagem escolhido,
// perfil, pity do gacha e skins (possuídas + qual está equipada em cada
// personagem). Ver supabase_uniko_wave_saves.sql. Precisa bater exatamente
// com CLOUD_SAVE_KEYS em public/unikowave/index.html.
const SAVE_KEYS = ['dw_wallet', 'dw_unlocked', 'dw_char', 'dw_profile', 'dw_wish_pity', 'dw_constellations', 'dw_skins_owned', 'dw_skin_selected'];
// Marca de quem é o save atualmente no localStorage (isola contas no mesmo PC).
const OWNER_KEY = 'dw_cloud_owner';

const playerName = () => {
  try { const a = getAuthUser(); return String(a?.name || USER?.name || 'Colaborador').trim(); }
  catch { return 'Colaborador'; }
};

const collectLocal = () => {
  const save = {};
  SAVE_KEYS.forEach(k => { const v = localStorage.getItem(k); if (v != null) save[k] = v; });
  return save;
};

const pushSave = async (player, data) => {
  try {
    await supabase.from('uniko_wave_saves').upsert(
      { player, data, updated_at: new Date().toISOString() },
      { onConflict: 'player' });
  } catch {}
};

// `active`: a aba fica MONTADA sempre (ver central-colaborador/index.jsx) pra trocar
// de aba e voltar não recarregar o iframe do zero (som/progresso/tela de carregamento
// do jogo persistem) — só escondida via display quando outra aba está em foco.
const TabUnikoWave = ({ active = true }) => {
  const iframeRef = useRef(null);
  const saveTimer = useRef(null);
  const songSuggestionPending = useRef(false);
  const [ready, setReady] = useState(false);

  // ── Hidratação: carrega o save da CONTA antes de montar o jogo ──────────
  // Como o iframe compartilha o localStorage (mesma origem), escrever aqui
  // garante que o jogo leia os valores corretos já no carregamento.
  useEffect(() => {
    let cancelled = false;
    const hydrate = async () => {
      const player = playerName();

      // Personagens da Oficina (Dashboard RH → Oficina Uniko Wave): busca a
      // tabela e escreve em localStorage ANTES de montar o iframe (mesma
      // origem), pra o jogo injetá-las no roster/gacha/Guerra Estelar no load.
      try {
        const { data: chars } = await supabase
          .from('uniko_wave_chars').select('*').order('created_at', { ascending: true });
        const mapped = (chars || []).map(c => ({
          id: c.id, name: c.name, desc: c.desc || '', color: c.color || '#ff00cc',
          splashUrl: c.splash_url || null,
          runUrls: Array.isArray(c.run_urls) ? c.run_urls.filter(Boolean) : [],
          atkUrl: c.atk_url || null, jumpUrl: c.jump_url || null, holdUrl: c.hold_url || null,
        })).filter(c => c.id && (c.splashUrl || c.runUrls.length));
        localStorage.setItem('dw_custom_chars', JSON.stringify(mapped));
      } catch { localStorage.setItem('dw_custom_chars', '[]'); }

      // Skins (Dashboard RH → Oficina Uniko Wave → Skins): visual alternativo
      // pra um personagem JÁ EXISTENTE (charId aponta pra uma chave de
      // CHARACTERS no jogo), com as MESMAS poses/frames de uma personagem da
      // Oficina (splash/passo1-5/atacar/pular/segurar) — pra funcionar tanto
      // no ritmo quanto na Guerra Estelar. Mesmo caminho das personagens
      // acima — grava antes do iframe subir. imagem_url é o campo legado (1ª
      // versão, só 1 imagem) — mantido como fallback de splash.
      // Ver supabase_uniko_wave_skins.sql.
      try {
        const { data: skins } = await supabase
          .from('uniko_wave_skins').select('*').order('created_at', { ascending: true });
        const mapped = (skins || []).map(s => ({
          id: s.id, charId: s.char_id, titulo: s.titulo || '', descricao: s.descricao || '',
          splashUrl: s.splash_url || s.imagem_url || null,
          runUrls: Array.isArray(s.run_urls) ? s.run_urls : [],
          atkUrl: s.atk_url || null, jumpUrl: s.jump_url || null, holdUrl: s.hold_url || null,
          gwPrice: Number(s.gw_price) || 0,
        })).filter(s => s.id && s.charId && s.splashUrl);
        localStorage.setItem('dw_custom_skins', JSON.stringify(mapped));
      } catch { localStorage.setItem('dw_custom_skins', '[]'); }

      // Músicas da Lira Estelar (Dashboard RH → Oficina Uniko Wave → Lira
      // Estelar): tablatura em texto; public/unikowave/lira.js soma ao que já
      // vem no código. Ver supabase_uniko_wave_lira.sql.
      try {
        const { data: liras } = await supabase
          .from('uniko_wave_lira_songs').select('*').order('created_at', { ascending: true });
        const mapped = (liras || []).map(l => ({
          id: l.id, nome: l.nome || '', nivel: l.nivel || 'Médio', unit: Number(l.unit) || 105, tab: l.tab || '',
        })).filter(l => l.id && l.nome && l.tab);
        localStorage.setItem('dw_lira_songs', JSON.stringify(mapped));
      } catch { localStorage.setItem('dw_lira_songs', '[]'); }

      // Biblioteca fixa do Teclado Estelar: MP3 é usado no áudio e na extração
      // do ritmo; o ID do YouTube serve apenas para exibir o clipe no fundo.
      try {
        const { data: songs, error } = await supabase
          .from('uniko_wave_fixed_songs').select('*').eq('active', true)
          .order('sort', { ascending: true }).order('created_at', { ascending: true });
        if (error) throw error;
        const mapped = (songs || []).map(s => ({
          id: s.id, name: s.nome || '', audioUrl: s.audio_url || '',
          clipVideoId: s.clip_video_id || null, duration: Number(s.duration) || 0,
        })).filter(s => s.id && s.name && s.audioUrl);
        localStorage.setItem('dw_wave_fixed_songs', JSON.stringify(mapped));
      } catch (error) {
        console.error('[uniko-wave] não consegui carregar as músicas fixas:', error);
        localStorage.setItem('dw_wave_fixed_songs', '[]');
      }

      // Interruptores da Lira Estelar (modos/dificuldades/músicas ligados ou
      // desligados pelo RH). Ver supabase_uniko_wave_lira.sql.
      try {
        const { data: cfg } = await supabase
          .from('uniko_wave_lira_config').select('config').eq('id', 'main').maybeSingle();
        localStorage.setItem('dw_lira_config', JSON.stringify((cfg && cfg.config) || {}));
      } catch { localStorage.setItem('dw_lira_config', '{}'); }

      // Cenários e texturas (Dashboard RH → Oficina Uniko Wave → Mapas &
      // Texturas): mesmo caminho das personagens — grava antes do iframe subir,
      // porque o jogo lê no load. Ver supabase_uniko_wave_cenarios.sql.
      try {
        const { data: scenes } = await supabase
          .from('uniko_wave_scenes').select('*').eq('active', true).order('sort', { ascending: true });
        const mapped = (scenes || []).map(s => ({
          id: s.id, name: s.name, mode: s.mode || 'both', active: true,
          bgKind: s.bg_kind || 'none', bgUrl: s.bg_url || null,
          bgDim: s.bg_dim == null ? 55 : s.bg_dim,
          beltUrl: s.belt_url || null,
          minionUrl: s.minion_url || null, minionSmileUrl: s.minion_smile_url || null,
          minionAirUrl: s.minion_air_url || null, minionAirDownUrl: s.minion_air_down_url || null,
          minionBigUrl: s.minion_big_url || null,
          bossUrl: s.boss_url || null, bossDefeatedUrl: s.boss_defeated_url || null,
        }));
        localStorage.setItem('dw_wave_scenes', JSON.stringify(mapped));
      } catch { localStorage.setItem('dw_wave_scenes', '[]'); }

      let row = null;
      try {
        const { data } = await supabase
          .from('uniko_wave_saves').select('data').eq('player', player).maybeSingle();
        row = data;
      } catch {}
      if (cancelled) return;

      if (row && row.data && typeof row.data === 'object') {
        // Nuvem é a fonte da verdade: limpa o local e aplica o save do usuário.
        SAVE_KEYS.forEach(k => localStorage.removeItem(k));
        Object.entries(row.data).forEach(([k, v]) => {
          if (SAVE_KEYS.includes(k) && v != null) localStorage.setItem(k, String(v));
        });
        localStorage.setItem(OWNER_KEY, player);
      } else {
        // Sem save na nuvem para este usuário ainda.
        const owner = localStorage.getItem(OWNER_KEY);
        if (owner === player) {
          // Progresso local pertence a este usuário (ainda não sincronizado) → migra.
          await pushSave(player, collectLocal());
        } else {
          // Local é de outra conta (ou vazio) → começa limpo para isolar contas.
          SAVE_KEYS.forEach(k => localStorage.removeItem(k));
          localStorage.setItem(OWNER_KEY, player);
          await pushSave(player, {});
        }
      }
      if (!cancelled) setReady(true);
    };
    hydrate();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    // Busca todas as pontuações e monta dois rankings: GLOBAL (soma por jogador,
    // somando o melhor de cada dificuldade) e POR DIFICULDADE (top de cada nível).
    const sendRank = async () => {
      let rows = [];
      try {
        const { data } = await supabase
          .from('uniko_scores')
          .select('player,score,song,difficulty,nick,avatar,border')
          .order('score', { ascending: false });
        rows = data || [];
      } catch {}

      // Por dificuldade (rows já vêm ordenadas por score desc)
      const byDiff = {};
      for (const r of rows) {
        const d = r.difficulty || 'normal';
        (byDiff[d] = byDiff[d] || []).push({
          player: r.player, score: r.score, song: r.song,
          nick: r.nick, avatar: r.avatar, border: r.border,
        });
      }
      Object.keys(byDiff).forEach(k => { byDiff[k] = byDiff[k].slice(0, 20); });

      // Global: soma dos melhores de cada dificuldade por jogador; nick/avatar/borda
      // e música vêm do MELHOR registro (maior pontuação única) do jogador.
      const tot = {};
      for (const r of rows) {
        const sc = Number(r.score) || 0;
        const p = (tot[r.player] = tot[r.player] || { player: r.player, score: 0, song: '', nick: '', avatar: '', border: '', best: -1 });
        p.score += sc;
        if (sc > p.best) { p.best = sc; p.song = r.song || ''; p.nick = r.nick || ''; p.avatar = r.avatar || ''; p.border = r.border || ''; }
      }
      const global = Object.values(tot)
        .map(({ player, score, song, nick, avatar, border }) => ({ player, score, song, nick, avatar, border }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 20);

      iframeRef.current?.contentWindow?.postMessage(
        { type: 'UNIKO_RANK_DATA', global, byDiff, me: playerName() }, '*');
    };

    // Grava a pontuação do jogador na dificuldade jogada (mantém só a MAIOR de cada).
    const submitScore = async (d) => {
      const player = playerName();
      const score = Math.round(Number(d.score) || 0);
      const difficulty = d.diff || 'normal';
      if (player && score > 0) {
        try {
          const { data: ex } = await supabase
            .from('uniko_scores').select('score')
            .eq('player', player).eq('difficulty', difficulty).maybeSingle();
          if (!ex || score > ex.score) {
            await supabase.from('uniko_scores').upsert({
              player, difficulty, score,
              song: d.song || '', grade: d.grade || '', video_id: d.vid || '',
              nick: d.nick || '', avatar: d.avatar || '', border: d.border || '',
              updated_at: new Date().toISOString(),
            }, { onConflict: 'player,difficulty' });
          }
        } catch {}

        // Mantém nick/avatar/borda atualizados em TODAS as entradas do jogador
        // (mesmo sem bater recorde) → quem já tinha pontuação aparece com o nick.
        const patch = {};
        if (d.nick) patch.nick = d.nick;
        if (d.avatar) patch.avatar = d.avatar;
        if (d.border) patch.border = d.border;
        if (Object.keys(patch).length) {
          try { await supabase.from('uniko_scores').update(patch).eq('player', player); } catch {}
        }
      }
      sendRank();
    };

    // Acumula o tempo jogado do dia (segundos) por jogador na tabela uniko_playtime.
    // A gravação agora é a compartilhada (shared/gamePlaytime), que carimba o JOGO —
    // Speed/Stop/Paint gravam na mesma tabela, cada um no seu balde.
    const addPlaytime = (sec) => addGamePlaytime('wave', sec, playerName());

    const replyToGame = (ok, message) => {
      iframeRef.current?.contentWindow?.postMessage({
        type: 'UNIKO_WAVE_SONG_SUGGESTION_RESULT',
        ok,
        message,
      }, window.location.origin);
    };

    const submitSongSuggestion = async (value) => {
      const videoId = String(value || '').trim();
      if (!/^[\w-]{11}$/.test(videoId)) {
        replyToGame(false, 'O link enviado não parece ser um vídeo válido do YouTube.');
        return;
      }
      if (songSuggestionPending.current) return;
      songSuggestionPending.current = true;
      try {
        const { error } = await supabase.from('feedbacks').insert({
          employee_name: playerName(),
          category: 'Sugestão',
          message: `Sugestão de música para o Uniko Wave:\nhttps://www.youtube.com/watch?v=${videoId}`,
          anonymous: false,
          read: false,
          created_at: new Date().toISOString(),
        });
        if (error) throw error;
        replyToGame(true, 'Sugestão recebida! Os DJs administradores vão analisá-la.');
      } catch (error) {
        console.error('[uniko-wave] não consegui registrar a sugestão de música:', error);
        replyToGame(false, 'Não foi possível enviar agora. Tente novamente.');
      } finally {
        songSuggestionPending.current = false;
      }
    };

    const handler = (e) => {
      const type = e.data?.type;
      if (!type) return;
      const fromGame = e.source === iframeRef.current?.contentWindow;

      if (fromGame && type === 'UNIKO_WAVE_SONG_SUGGESTION') {
        void submitSongSuggestion(e.data.videoId);
        return;
      }

      // Save por conta: o jogo avisa quando algo muda → persiste no Supabase (debounce).
      if (fromGame && type === 'UNIKO_SAVE_SET') {
        const data = e.data.save || {};
        localStorage.setItem(OWNER_KEY, playerName());
        if (saveTimer.current) clearTimeout(saveTimer.current);
        saveTimer.current = setTimeout(() => pushSave(playerName(), data), 500);
        return;
      }

      // Ranking global
      if (fromGame && type === 'UNIKO_SCORE_SUBMIT') { submitScore(e.data); return; }
      if (fromGame && type === 'UNIKO_RANK_REQUEST') { sendRank(); return; }

      // Tempo jogado (segundos da partida que acabou) → acumula no total do DIA (Supabase)
      if (fromGame && type === 'UNIKO_PLAYTIME') { addPlaytime(e.data.seconds); return; }

      // Ponte do YouTube/Catbot (existente)
      if (fromGame && type.startsWith('UNIKO_YT_')) { window.postMessage(e.data, '*'); return; }
      if (e.source === window && type.startsWith('YT_')) {
        iframeRef.current?.contentWindow?.postMessage(e.data, '*');
      }
    };
    window.addEventListener('message', handler);
    return () => {
      window.removeEventListener('message', handler);
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, []);

  return (
    <div style={{ display: active ? 'flex' : 'none', flexDirection: 'column', height: '100vh', background: T.page }}>
      {ready ? (
        <iframe
          ref={iframeRef}
          src="/unikowave/index.html"
          title="Uniko Wave"
          style={{
            flex: 1,
            border: 'none',
            width: '100%',
            height: '100%',
            display: 'block',
          }}
          allow="autoplay; fullscreen"
        />
      ) : (
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: T.textT, fontFamily: 'var(--font-body)', fontSize: 14 }}>
          Carregando seu progresso…
        </div>
      )}
    </div>
  );
};

export { TabUnikoWave };
