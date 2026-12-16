import { useState, useEffect, useRef } from 'react';
import { T, FONTS, onThemeChange } from './contexts/theme';
import { SERVER_URL, supabase as _supabase, loadUserPhoto, fetchPhotoByName, USER } from './contexts/user';
import { criarUsuarioVisitante, isVisitante } from './shared/visitante';
import { AMIGO_SECRETO_ATIVO, UNIKO_FIT_ATIVO } from './shared/featureFlags';
import { useVisitanteConfig, moduloLiberadoVisitante, abasVisitante } from './shared/visitanteConfig';
import { carregarNomesExibicao, nomeChamado } from './shared/nomeExibicao';
import { useCaixaEntrada } from './shared/menuWidgets';
import { setContadorTitulo } from './shared/tituloAba';
import { LavaLamp } from './shared/components';
import { LandingPage } from './shared/LandingPage';
import { LoginScreen } from './shared/LoginScreen';
import { ModuleSelector } from './shared/ModuleSelector';
import NotificationSettingsModal from './shared/NotificationSettingsModal';
import { Portal } from './modules/central-colaborador';
import PontoEletronico from './modules/ponto-eletronico';
import DashboardRH from './modules/dashboard-rh';
import CentralAlexa from './modules/central-alexa';
import FaturamentoPortal from './modules/faturamento';
import ConexaoSetorial from './modules/conexao-setorial';
import Desenvolvimento from './modules/desenvolvimento';
import { podeAcessarDesenvolvimento } from './modules/desenvolvimento/access';
import MercadoEstelar from './modules/mercado-estelar';
import UnikoFit from './modules/uniko-fit';
import InfoAdicional from './modules/info-adicional';
import UnikoSafer from './modules/uniko-safer';
import UnikoSecurity from './modules/uniko-security';
import UnikoCall from './modules/uniko-call';
import Beneficios7 from './modules/beneficios-7';
import PrestacaoContas from './modules/prestacao-contas';
import Apresentacao from './modules/apresentacao';
import Email from './modules/email';
import { getStatus as getEmailStatus, listMessages as listEmailMessages } from './modules/email/api';
import { faturamentoAposInicioDaSessao } from './modules/email/faturamentoEmailUtils';
import { notifyDesktop, ensureNotifyPermission } from './utils/desktopNotify';
import {
  getNotificationChannels,
  NOTIFICATION_PREFERENCE_CHANGED_EVENT,
  NOTIFICATION_SCREEN_EVENT,
  NOTIFICATION_SETTINGS_OPEN_EVENT,
} from './shared/notificationPreferences';
import {
  GLOBAL_NOTIFICATION_PREFERENCES_CHANGED_EVENT,
  startGlobalNotificationPreferencesSync,
} from './shared/globalNotificationPreferences';
import { loadSeenNotifications, rememberSeenNotification } from './shared/seenNotifications';
import { useIsMobile } from './hooks/useIsMobile';
import UnikoAssistant from './shared/UnikoAssistant';
import TarefasFixas from './shared/TarefasFixas';
import { usePaineisOcultos } from './shared/paineisConfig';

// Assistente UNIKO, a não ser que o admin tenha desligado (Dashboard RH → Painéis).
const AssistenteGlobal = (props) => (usePaineisOcultos().assistente ? null : <UnikoAssistant {...props} />);
import CaptureUnikoWidget from './shared/CaptureUnikoWidget';
import CaptureNumeroWidget from './shared/CaptureNumeroWidget';
import { AtualizacaoOverlay } from './shared/atualizacao';
import { subscribeGameInvites, setPendingJoin, GAME_JOIN_EVENT, GAME_LABEL } from './shared/gameInvites';
import { loadCaptureConfig, CONFIG_KEY, loadCustomUnikos, loadRewardOverrides, loadUnikoBgVideos, loadUnikoFalas, loadCategoriaTags, loadUnikoCategorias, syncServerClock, runCaptureScheduler } from './shared/captureUniko';
import { loadCaptureConfig as loadCaptureNumeroConfig, CONFIG_KEY as CAPTURE_NUMERO_CONFIG_KEY, runCaptureScheduler as runCaptureNumeroScheduler } from './shared/captureNumero';
import { initAssistantSkinSync } from './shared/assistantSkin';
import PerfHud from './shared/diagnosticoPerf';
import EfeitoSazonal from './shared/EfeitoSazonal';
import { loadCargoModulesForEmployeeId } from './shared/cargoPermissions';
import { abaDaUrl } from './modules/faturamento/rotaFerramenta';

// Mesmo ícone do card "Prestações de Contas" em ModuleSelector.jsx — usado
// na vitrine "em breve" desse módulo.
const IcoPrestacaoContas = (
  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 2h9l3 3v17a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/><path d="M9 12h6M9 16h6"/><circle cx="9.5" cy="8" r="1.2"/>
  </svg>
);


export default function CrescentHub() {
  const [screen, ss]       = useState('landing');
  const [assistantDragging, setAssistantDragging] = useState(false);
  const [authUser, setAuthUser] = useState(null);
  const [usageTheme, setUsageTheme] = useState(() => localStorage.getItem('ch_theme') || 'blue');
  const usageOwner = useRef('');
  const usageWarned = useRef(new Set());
  // Configuração do modo visitante (Dashboard RH → Configurar Visitante) —
  // módulos/abas liberados pra quem entra sem login. Carrega sozinho (hook
  // com cache próprio, ver shared/visitanteConfig.js), não precisa de efeito aqui.
  const visitanteCfg = useVisitanteConfig();
  // Bolinha no título da aba: "🔴 (4) Mensagens - UNIKO" enquanto a caixa de entrada
  // tiver não lidas (em qualquer tela); ao ler tudo, volta pra "UNIKO".
  const caixaTitulo = useCaixaEntrada(authUser);
  useEffect(() => { setContadorTitulo('caixa', authUser ? caixaTitulo.naoLidos : 0); }, [authUser, caixaTitulo.naoLidos]);
  const [captureCfg, setCaptureCfg] = useState(null); // "Capture o Uniko" — global
  const [captureNumeroCfg, setCaptureNumeroCfg] = useState(null); // "Capture o Número" — sistema paralelo, global
  const [notificationSettingsOpen, setNotificationSettingsOpen] = useState(false);
  const [screenToast, setScreenToast] = useState(null);
  const [emailNotificationStatus, setEmailNotificationStatus] = useState('');
  const [authChecked, setAuthChecked] = useState(false);
  const [userPhoto, setUserPhoto] = useState(null);
  // Cargos (Dashboard RH → Gerenciar Permissões): camada ADICIONAL de acesso
  // a módulo por cima do role admin/moderador, que continuam vendo tudo sem
  // nenhuma mudança. Recarrega sempre que o usuário logado muda.
  // cargoRestricted: true se algum cargo do usuário é "modo restrito" (ver
  // supabase_uniko_cargos_restrito.sql) — nesse caso, módulos abertos por
  // padrão (sem adminOnly) também passam a exigir estar em cargoModules.
  const [cargoModules, setCargoModules] = useState(() => new Set());
  const [cargoRestricted, setCargoRestricted] = useState(false);
  // cargoTabRestrictions: recorte de ABA dentro de um módulo (ver
  // supabase_uniko_cargos_tab_restrict.sql) — ex: cargo "Comercial" só vendo
  // certas abas do Portal do Colaborador/Oficina Estelar. Nunca afeta
  // admin/moderador. { moduleId: string[] }
  const [cargoTabRestrictions, setCargoTabRestrictions] = useState({});
  // Nomes dos cargos do usuário — a Oficina Estelar esconde certas abas pra Comercial/Pós Venda (ver TABS_BLOQUEADAS_POR_CARGO).
  const [cargoNames, setCargoNames] = useState([]);
  useEffect(() => {
    if (!authUser?.id) { setCargoModules(new Set()); setCargoRestricted(false); setCargoTabRestrictions({}); setCargoNames([]); return; }
    let ativo = true;
    loadCargoModulesForEmployeeId(authUser.id).then(({ moduleIds, restricted, tabRestrictions, cargoNames: nomes }) => {
      if (!ativo) return;
      setCargoNames(nomes || []);
      setCargoModules(moduleIds);
      setCargoRestricted(restricted);
      const plain = {};
      Object.entries(tabRestrictions || {}).forEach(([moduleId, set]) => { plain[moduleId] = Array.from(set); });
      setCargoTabRestrictions(plain);
    });
    return () => { ativo = false; };
  }, [authUser]);
  // Só se aplica pra quem NÃO é admin/moderador — cargo é aditivo, nunca tira
  // acesso de quem já vê tudo por padrão.
  const isPlainColaborador = authUser?.role !== 'admin' && authUser?.role !== 'moderador';
  const [portalInitialTab, setPortalInitialTab] = useState(null); // aba com que o Portal abre (ex: "dados" ao clicar em "Editar perfil")
  const isMobile = useIsMobile();
  // 7 Benefícios embute um site de terceiro num <iframe>: desmontar o
  // componente a cada troca de módulo destruía e recarregava esse iframe do
  // zero, derrubando a sessão de login dele. Uma vez visitado, fica montado
  // pra sempre (só escondido via `active`) — ver Beneficios7.
  const [visited7Beneficios, setVisited7Beneficios] = useState(false);
  useEffect(() => { if (screen === '7-beneficios') setVisited7Beneficios(true); }, [screen]);
  useEffect(() => onThemeChange((key) => setUsageTheme(key)), []);
  useEffect(() => {
    if (!authUser?.id || isVisitante(authUser)) return;
    if (!usageOwner.current) {
      usageOwner.current = globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2);
    }
    let encerrado = false;
    const lockKey = `uniko_usage_owner_${authUser.id}`;
    const podeRegistrar = (ativo) => {
      try {
        const lock = JSON.parse(localStorage.getItem(lockKey) || 'null');
        if (ativo) {
          if (lock && lock.expiresAt > Date.now() && lock.owner !== usageOwner.current) return false;
          localStorage.setItem(lockKey, JSON.stringify({ owner: usageOwner.current, expiresAt: Date.now() + 45000 }));
          return true;
        }
        if (lock?.owner !== usageOwner.current) return false;
        localStorage.removeItem(lockKey);
        return true;
      } catch {
        return true;
      }
    };
    const registrar = async () => {
      const ativo = document.visibilityState === 'visible' && document.hasFocus();
      if (!podeRegistrar(ativo)) return;
      const { error } = await _supabase.rpc('record_uniko_usage_heartbeat', {
        p_module: screen,
        p_theme: usageTheme,
        p_is_active: ativo,
      });
      if (encerrado) return;
      if (error && !usageWarned.current.has(error.message)) {
        usageWarned.current.add(error.message);
        console.warn('[monitoramento-uso] Não foi possível registrar a atividade:', error.message);
      }
      if (!error) usageWarned.current.clear();
    };
    const aoMudarAtividade = () => { void registrar(); };
    void registrar();
    const intervalo = setInterval(aoMudarAtividade, 20000);
    document.addEventListener('visibilitychange', aoMudarAtividade);
    window.addEventListener('focus', aoMudarAtividade);
    window.addEventListener('blur', aoMudarAtividade);
    return () => {
      encerrado = true;
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', aoMudarAtividade);
      window.removeEventListener('focus', aoMudarAtividade);
      window.removeEventListener('blur', aoMudarAtividade);
    };
  }, [authUser, screen, usageTheme]);

  /* Favoritar Editor/Organizar/Mesclar de PDF (Oficina Estelar) no navegador
     e abrir DIRETO neles — ver rotaFerramenta.js. Guarda o alvo (se o hash de
     boot apontar pra uma dessas abas) numa ref: se a pessoa AINDA PRECISA
     logar, o efeito de baixo cai na landing normalmente, e é o handleLogin
     que consulta esta ref depois pra abrir a aba certa em vez do seletor de
     módulos — sem isso, favoritar funcionaria só pra quem já estava logado. */
  const alvoBootRef = useRef(null);

  /* ── Nada de arrastar imagem, em TODO o Portal (ago/2026) ─────────────────
     Metade CSS do bloqueio está em index.css (`user-drag: none`, que resolve
     Chrome/Edge/Safari). O Firefox ignora essa propriedade, então aqui vai a
     outra metade: um único ouvinte de `dragstart` no documento, que cancela o
     arrasto quando ele nasce numa imagem. Um ouvinte só no topo cobre o site
     inteiro (o evento borbulha), em vez de espalhar `draggable={false}` por
     centenas de tags.
     A exceção importante: os arrastos DE VERDADE do site — cartão do Kanban
     da Conexão Setorial, reordenar página no editor de PDF, reordenar arquivo
     no PdfMerge — acontecem dentro de um elemento marcado `draggable="true"`.
     Esses passam direto, senão as miniaturas parariam de arrastar junto. */
  useEffect(() => {
    const bloqueiaArrastoDeImagem = (e) => {
      const alvo = e.target;
      if (!alvo || typeof alvo.closest !== 'function') return;
      if (alvo.closest('[draggable="true"]')) return;      // arrasto de verdade — deixa passar
      if (alvo.closest('img, svg, canvas, picture, video')) e.preventDefault();
    };
    document.addEventListener('dragstart', bloqueiaArrastoDeImagem);
    return () => document.removeEventListener('dragstart', bloqueiaArrastoDeImagem);
  }, []);

  // Config do "Capture o Uniko" — o aviso (som + assistente) é GLOBAL; o card só no Portal.
  // Atualiza em tempo real (realtime + poll) pra o spawn chegar a todos ~ao mesmo tempo.
  const rawCaptureCfgRef = useRef(null); // config CRU (mesmo desligado) — o agendador compara com ele
  useEffect(() => {
    // Visitante não participa do Capture o Uniko (pedido explícito) — nem carrega
    // a config, pra nunca sequer aparecer o widget nem disparar o agendador.
    if (!authUser || isVisitante(authUser)) return;
    let alive = true;
    const refresh = () => loadCaptureConfig().then(c => {
      if (!alive) return;
      rawCaptureCfgRef.current = c || null;
      const next = c?.enabled ? c : null;
      setCaptureCfg(prev => (JSON.stringify(prev || null) === JSON.stringify(next) ? prev : next));
    });
    refresh();
    const ch = _supabase.channel('capture-cfg')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settings', filter: `key=eq.${CONFIG_KEY}` }, refresh)
      .subscribe();
    const poll = setInterval(refresh, 5000); // fallback caso realtime não esteja habilitado
    return () => { alive = false; clearInterval(poll); try { _supabase.removeChannel(ch); } catch {} };
  }, [authUser]);

  // Config do "Capture o Número" — sistema PARALELO ao Capture o Uniko acima, mesmo
  // padrão (config load + realtime + poll fallback + fila de agendamento abaixo).
  const rawCaptureNumeroCfgRef = useRef(null); // config CRU (mesmo desligado) — o agendador compara com ele
  useEffect(() => {
    // Mesmo motivo do Capture o Uniko acima — visitante não participa.
    if (!authUser || isVisitante(authUser)) return;
    let alive = true;
    const refresh = () => loadCaptureNumeroConfig().then(c => {
      if (!alive) return;
      rawCaptureNumeroCfgRef.current = c || null;
      const next = c?.enabled ? c : null;
      setCaptureNumeroCfg(prev => (JSON.stringify(prev || null) === JSON.stringify(next) ? prev : next));
    });
    refresh();
    const ch = _supabase.channel('capture-numero-cfg')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settings', filter: `key=eq.${CAPTURE_NUMERO_CONFIG_KEY}` }, refresh)
      .subscribe();
    const poll = setInterval(refresh, 5000);
    return () => { alive = false; clearInterval(poll); try { _supabase.removeChannel(ch); } catch {} };
  }, [authUser]);
  // ── Fila de spawns agendados do "Capture o Número" — mesmo mecanismo do Uniko
  // (ver comentário detalhado abaixo, no efeito da fila do Uniko). ──
  useEffect(() => {
    if (!authUser || isVisitante(authUser)) return;
    let alive = true;
    const tick = async () => {
      const cfg = await runCaptureNumeroScheduler(rawCaptureNumeroCfgRef.current);
      if (!alive || !cfg) return;
      rawCaptureNumeroCfgRef.current = cfg;
      setCaptureNumeroCfg(prev => (JSON.stringify(prev || null) === JSON.stringify(cfg) ? prev : cfg));
    };
    tick();
    const id = setInterval(tick, 20000);
    return () => { alive = false; clearInterval(id); };
  }, [authUser]);
  // ── Fila de spawns agendados do "Capture o Uniko" ────────────────────────────
  // Não existe cron no cliente, então quem "acorda" a fila é o próprio navegador de
  // quem estiver logado: a cada 20s ele confere se alguma janela agendada começou e,
  // se sim, promove ela pro capture_uniko_config. Vários navegadores podem fazer isso
  // ao mesmo tempo sem problema — o config gerado é idêntico (spawnAt com RNG semeado)
  // e as ocorrências já disparadas ficam registradas no settings (ver captureUniko.js).
  useEffect(() => {
    if (!authUser || isVisitante(authUser)) return;
    let alive = true;
    const tick = async () => {
      const cfg = await runCaptureScheduler(rawCaptureCfgRef.current);
      if (!alive || !cfg) return;
      rawCaptureCfgRef.current = cfg;
      setCaptureCfg(prev => (JSON.stringify(prev || null) === JSON.stringify(cfg) ? prev : cfg));
    };
    tick();
    const id = setInterval(tick, 20000);
    return () => { alive = false; clearInterval(id); };
  }, [authUser]);
  // Unikos criados na Oficina (Dashboard RH) — carrega o roster + skins de assistente
  // uma vez no login, pra getUniko/getAssistantSkin já encontrarem os customizados.
  useEffect(() => { if (authUser && !isVisitante(authUser)) { loadCustomUnikos(); loadRewardOverrides(); loadUnikoBgVideos(); loadUnikoFalas(); loadCategoriaTags(); loadUnikoCategorias(); } }, [authUser]);

  // Uniko escolhido como assistente sincroniza em tempo real entre dispositivos (celular/
  // computador logados com a mesma conta) — puxa do banco e assina mudanças (ver assistantSkin.js).
  // Visitante não tem conta real pra sincronizar.
  useEffect(() => {
    if (!authUser || isVisitante(authUser)) return;
    const unsub = initAssistantSkinSync();
    return unsub;
  }, [authUser]);
  // Sincroniza o relógio com o servidor (offset salvo em memória) — sem isso, o spawn do
  // Capture o Uniko aparece em instantes ligeiramente diferentes em cada PC conforme o
  // quanto o relógio local está errado. Reforça de novo a cada 10min (deriva pouca coisa).
  useEffect(() => {
    if (!authUser || isVisitante(authUser)) return;
    syncServerClock();
    const id = setInterval(syncServerClock, 10 * 60 * 1000);
    return () => clearInterval(id);
  }, [authUser]);
  // Verifica token salvo ao carregar o app
  useEffect(() => {
    // Lido AGORA, antes de qualquer replaceState desta função mexer no hash —
    // é o endereço com que a aba/janela nasceu (F5, link colado, ou o clique
    // num favorito do navegador). null se não apontar pra nenhuma aba com
    // endereço próprio (ver rotaFerramenta.js): cai no boot normal de sempre.
    const alvo = abaDaUrl(window.location.hash);
    alvoBootRef.current = alvo; // guardado pro handleLogin, caso precise logar primeiro

    const token = localStorage.getItem('ch_token');
    if (!token) {
      // Semeia o estado inicial — garante que voltar ao início funcione
      window.history.replaceState({ screen: 'landing' }, '', '#landing');
      setAuthChecked(true);
      return;
    }
    // Só um 401/403 (token inválido/expirado) derruba o login. Servidor fora do ar, 5xx
    // ou rede caída NÃO apagam o token (senão cada soluço do servidor força login de novo):
    // tenta algumas vezes e, se não der, só mostra a tela inicial mantendo o token salvo.
    const verificarSessao = async () => {
      for (let i = 0; i < 4; i++) {
        try {
          const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 8000);
          const r = await fetch(`${SERVER_URL}/api/auth/me`, { headers:{ Authorization:`Bearer ${token}` }, signal: ctrl.signal });
          clearTimeout(to);
          if (r.ok) return await r.json();
          if (r.status === 401 || r.status === 403) return null; // sessão inválida de verdade
        } catch { /* rede/timeout: tenta de novo */ }
        await new Promise(res => setTimeout(res, 1500));
      }
      throw new Error('servidor indisponível');
    };
    verificarSessao()
      .then(d => {
        if (d?.user) {
          setAuthUser(d.user);
          carregarNomesExibicao();
          // Também normaliza a URL (3º argumento), não só o state — sem isso, um
          // hash de rota interna de um módulo (ex.: #faturamento/pdf-editor, ver
          // rotaFerramenta.js) sobrevivia a um F5/reabertura de aba "remendado"
          // numa entrada com state novo mas URL velha, o que já causou um bug
          // real de navegação aqui (ver histórico do commit). URL desta entrada
          // SEMPRE '#modules' (igual ao state) — mesmo quando há `alvo`, porque
          // ela é a entrada de BAIXO que o "Sair" (history.back()) restaura; usar
          // alvo.hash aqui (como era antes) deixava o endereço preso na aba do
          // módulo depois de sair, mesmo a TELA voltando certo pro seletor (bug
          // relatado). replaceState+pushState rodam no mesmo tick, sem repaint
          // entre os dois, então não há flash de '#modules' antes do pushState
          // de baixo levar pro destino final.
          window.history.replaceState({ screen: 'modules' }, '', '#modules');
          if (alvo) {
            // Empilha a Oficina Estelar JÁ na aba certa por cima do '#modules' que
            // acabou de virar a entrada de baixo — exatamente a mesma relação de
            // duas entradas que uma navegação normal (clicar no módulo) cria, então
            // o "Sair" (history.back()) volta pro seletor de módulos igualzinho.
            setPortalInitialTab(alvo.tab);
            window.history.pushState({ screen: 'faturamento' }, '', alvo.hash);
            ss('faturamento');
          } else {
            ss('modules');
          }
          loadUserPhoto().then(p => { if (p) setUserPhoto(p); });
        } else {
          localStorage.removeItem('ch_token');
          window.history.replaceState({ screen: 'landing' }, '', '#landing');
        }
      })
      .catch(() => { window.history.replaceState({ screen: 'landing' }, '', '#landing'); })
      .finally(() => setAuthChecked(true));
  }, []);

  // ── Navegação com histórico do navegador ─────────────────
  // push: nova entrada (permite voltar). replace: troca sem acumular.
  const navPush    = (s) => { window.history.pushState({ screen: s }, '', '#' + s); ss(s); };
  const navReplace = (s) => { window.history.replaceState({ screen: s }, '', '#' + s); ss(s); };
  const handleGoBack = () => { window.history.back(); };

  useEffect(() => {
    const onPop = (e) => {
      const s = e.state?.screen;
      if (s) {
        if (s === 'amigo-secreto' && !AMIGO_SECRETO_ATIVO) {
          const destination = authUser ? 'modules' : 'login';
          window.history.replaceState({ screen: destination }, '', `#${destination}`);
          ss(destination);
          return;
        }
        if (s === 'apresentacao' && authUser?.role !== 'admin') {
          const destination = authUser ? 'modules' : 'login';
          window.history.replaceState({ screen: destination }, '', `#${destination}`);
          ss(destination);
          return;
        }
        ss(s);
        return;
      }
      // state nulo = entrada sem `screen` no histórico (ex.: uma entrada de
      // antes do replaceState do login rodar, ou uma pulada de mais de um
      // `history.go()` de dentro de algum módulo — ver `sair()` da Oficina
      // Estelar). Quem já está LOGADO nunca deve cair na landing por causa
      // disso — parecia "sessão caiu, precisa logar de novo" mesmo com o
      // token continuando válido (bug real relatado: favoritar/abrir o Editor
      // de PDF). Só quem nunca autenticou cai na landing de verdade.
      ss(authUser ? 'modules' : 'landing');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [authUser]);

  /* Reage a troca de hash SEM navegação de página de verdade — acontece quando
     o Chrome reaproveita uma aba já aberta pra abrir um favorito (ex.: clicar
     no favorito do Editor de PDF com o Portal já aberto noutra aba/nesta mesma
     aba): só o hash muda, a página não recarrega, então o boot (que só roda
     1x no mount) nunca vê o novo endereço. Bug relatado: a URL virava
     #faturamento/pdf-editor mas a TELA continuava no seletor de módulos. */
  useEffect(() => {
    const onHashChange = () => {
      if (!authUser) return;
      const alvo = abaDaUrl(window.location.hash);
      if (!alvo) return;
      setPortalInitialTab(alvo.tab);
      window.history.replaceState({ screen: 'faturamento' }, '', alvo.hash);
      ss('faturamento');
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [authUser]);

  const handleLogin = (user) => {
    setAuthUser(user);
    carregarNomesExibicao();
    // Mesmo alvo lido no boot (ver useEffect acima) — se a pessoa precisou
    // logar antes de chegar na aba favoritada, é aqui que ele é consumido.
    // Zera a ref depois: um logout seguido de login manual (mesma aba do
    // navegador, sem F5) não deve reabrir o alvo de uma sessão anterior.
    const alvo = alvoBootRef.current;
    alvoBootRef.current = null;
    if (alvo) {
      window.history.replaceState({ screen: 'modules' }, '', '#modules');
      setPortalInitialTab(alvo.tab);
      window.history.pushState({ screen: 'faturamento' }, '', alvo.hash);
      ss('faturamento');
    } else {
      navReplace('modules');
    }
    loadUserPhoto().then(p => { if (p) setUserPhoto(p); });
  };

  // Visitante — sem cadastro/login, sem token, sem linha no Supabase (ver
  // shared/visitante.js). USER é o objeto global mutável que vários módulos
  // leem direto (ex: Sidebar do Portal) em vez do estado React — sem
  // atualizar `name`/`avatar` aqui, essas telas mostrariam "Colaborador".
  const handleGuestLogin = () => {
    const guest = criarUsuarioVisitante();
    USER.name = guest.name; USER.short = guest.name; USER.avatar = 'VI';
    setAuthUser(guest);
    navReplace('modules');
  };

  const handleLogout = () => {
    localStorage.removeItem('ch_token');
    setAuthUser(null);
    navReplace('login');
  };

  // Acesso desabilitado pelo RH (Gerenciar Usuários → Desligamento): o token dura
  // 7 dias, então quem já estava com o Portal aberto continuaria navegando até
  // fechar a aba. Confere a cada 5min e derruba a sessão na hora que o servidor
  // responder ACCESS_DISABLED — no login, a mensagem explica o motivo.
  useEffect(() => {
    if (!authUser) return;
    const check = async () => {
      const token = localStorage.getItem('ch_token');
      if (!token) return;
      try {
        const r = await fetch(`${SERVER_URL}/api/auth/me`, { headers:{ Authorization:`Bearer ${token}` } });
        if (r.status !== 403) return;
        const d = await r.json().catch(() => ({}));
        if (d?.code === 'ACCESS_DISABLED') handleLogout();
      } catch { /* servidor fora do ar não derruba ninguém */ }
    };
    const id = setInterval(check, 5 * 60 * 1000);
    return () => clearInterval(id);
  }, [authUser]); // eslint-disable-line

  const handleModuleSelect = (id, initialTab) => {
    if (id === 'desenvolvimento' && !podeAcessarDesenvolvimento(authUser)) return;
    if (id === 'uniko-fit' && !UNIKO_FIT_ATIVO) return;
    if (id === 'amigo-secreto' && !AMIGO_SECRETO_ATIVO) return;
    if (id === 'apresentacao' && authUser?.role !== 'admin') return;
    // Conexão Setorial é liberada pra todo mundo — não entra na lista abaixo.
    // Moderador tem o mesmo acesso de admin ao ponto e ao dashboard (esse último
    // com abas restritas — ver filtragem de TABS dentro do DashboardRH).
    // Cargo (Dashboard RH → Gerenciar Permissões) é uma camada ADICIONAL por
    // cima disso — libera módulo por módulo pra quem não é admin/moderador,
    // sem alterar em nada o que admin/moderador já enxergam.
    const adminOnly = ['dashboard','ponto','uniko-safer'];
    const podeAdminOnly = authUser?.role === 'admin' || authUser?.role === 'moderador';
    if (adminOnly.includes(id) && !podeAdminOnly && !cargoModules.has(id)) return;
    // Só admin de verdade, nem moderador (cargo ainda libera) — vitrines "em
    // breve" e Portal dos Credenciados (7 Benefícios, dado de terceiro).
    const strictAdminOnly = ['uniko-call','prestacao-contas','7-beneficios','uniko-security'];
    if (id === 'email' && isVisitante(authUser)) return;
    if (strictAdminOnly.includes(id) && authUser?.role !== 'admin' && !cargoModules.has(id)) return;
    // Visitante: módulos admin-only já ficaram de fora acima (role nunca bate,
    // cargoModules sempre vazio pra quem não tem id real). Os demais seguem a
    // config do Dashboard RH → Configurar Visitante.
    if (isVisitante(authUser) && !moduloLiberadoVisitante(visitanteCfg, id)) return;
    // Modo restrito (cargo com restrict_only): quem tem cargo assim só vê os
    // módulos marcados nele — exceto o Amigo Secreto, que é compartilhado.
    // Nunca vale pra admin/moderador, que continuam vendo tudo sempre.
    if (cargoRestricted && !podeAdminOnly && !cargoModules.has(id) && !['colaborador', 'email', 'amigo-secreto', 'desenvolvimento'].includes(id)) return;
    setPortalInitialTab(initialTab || null);
    navPush(id);
  };

  // ── Sistema de notificações em tempo real ────────────────
  const [notifQueue, setNotifQueue] = useState([]);
  const [okInput, setOkInput]       = useState('');
  const seenNotifIds  = useRef(new Set());
  const firedTodayRef = useRef(new Set());
  const [atualAtiva, setAtualAtiva] = useState(null);   // atualização em tela cheia
  const seenAtualIds  = useRef(new Set());
  const [gameInvite, setGameInvite] = useState(null);   // convite de jogo (popup)
  const [chatToast, setChatToast] = useState(null);     // mensagem nova do Bate-Papo do Uniko FIT (popup)
  const screenRef = useRef(screen);
  useEffect(() => { screenRef.current = screen; }, [screen]);
  useEffect(() => {
    const openSettings = () => setNotificationSettingsOpen(true);
    window.addEventListener(NOTIFICATION_SETTINGS_OPEN_EVENT, openSettings);
    return () => window.removeEventListener(NOTIFICATION_SETTINGS_OPEN_EVENT, openSettings);
  }, []);
  useEffect(() => {
    const showToast = (event) => setScreenToast(event.detail || null);
    window.addEventListener(NOTIFICATION_SCREEN_EVENT, showToast);
    return () => window.removeEventListener(NOTIFICATION_SCREEN_EVENT, showToast);
  }, []);
  useEffect(() => {
    if (!screenToast) return;
    const timer = setTimeout(() => setScreenToast(null), 7000);
    return () => clearTimeout(timer);
  }, [screenToast]);

  const withCtx = (fn) => {
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)();
      const run = () => { try { fn(ctx); } catch {} };
      ctx.state === 'suspended' ? ctx.resume().then(run).catch(() => {}) : run();
    } catch {}
  };

  const playBell = () => withCtx(ctx => {
    [0, 0.18, 0.36].forEach(d => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination);
      o.type = 'sine'; o.frequency.value = 880;
      g.gain.setValueAtTime(0.25, ctx.currentTime + d);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + d + 1.4);
      o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 1.4);
    });
  });

  /* Chime ascendente C5→E5→G5→C6, dura ~3 segundos */
  const playReminder = () => withCtx(ctx => {
    [
      { freq: 523.25, start: 0.0,  dur: 1.1 },
      { freq: 659.25, start: 0.5,  dur: 1.1 },
      { freq: 783.99, start: 1.0,  dur: 1.2 },
      { freq: 1046.5, start: 1.6,  dur: 1.4 },
    ].forEach(({ freq, start, dur }) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination);
      o.type = 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0, ctx.currentTime + start);
      g.gain.linearRampToValueAtTime(0.55, ctx.currentTime + start + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + start + dur);
      o.start(ctx.currentTime + start);
      o.stop(ctx.currentTime + start + dur);
    });
  });

  const playAlarm = () => withCtx(ctx => {
    [0, 0.35, 0.7, 1.05, 1.4].forEach((d, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.connect(g); g.connect(ctx.destination);
      o.type = 'square'; o.frequency.value = i % 2 === 0 ? 880 : 660;
      g.gain.setValueAtTime(0.15, ctx.currentTime + d);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + d + 0.3);
      o.start(ctx.currentTime + d); o.stop(ctx.currentTime + d + 0.3);
    });
  });

  // notifyDesktop/ensureNotifyPermission vêm de utils/desktopNotify (extensão + fallback web).

  // Pede a permissão de notificação no PRIMEIRO gesto do usuário (o Chrome exige um
  // clique/tecla para exibir o prompt). Garante que o fallback do navegador funcione.
  useEffect(() => {
    if (!authUser) return;
    if (!('Notification' in window) || Notification.permission !== 'default') return;
    const ask = () => { ensureNotifyPermission().finally(cleanup); };
    const cleanup = () => {
      window.removeEventListener('pointerdown', ask);
      window.removeEventListener('keydown', ask);
    };
    window.addEventListener('pointerdown', ask, { once: true });
    window.addEventListener('keydown', ask, { once: true });
    return cleanup;
  }, [authUser]);

  useEffect(() => {
    if (!authUser) return undefined;
    return startGlobalNotificationPreferencesSync();
  }, [authUser]);

  useEffect(() => {
    if (!authUser || isVisitante(authUser)) return undefined;
    let active = true;
    let interval = null;
    let inFlight = false;
    let conectado = false;
    let habilitado = false;
    let habilitadoAnterior = false;
    let primeiraConsulta = true;
    let inicializada = false;
    let habilitadaDesde = Date.now();
    let ultimaConsulta = 0;
    let proximaConsultaAte = 0;
    let ultimaFalhaLogada = 0;
    const vistos = new Set();
    const intervaloMs = 12 * 60_000;

    const registrarMensagens = mensagens => {
      let notificacoesDisparadas = 0;
      for (const mensagem of mensagens) {
        if (!mensagem.id || vistos.has(mensagem.id)) continue;
        vistos.add(mensagem.id);
        const canais = getNotificationChannels(authUser, 'email_recebidos');
        if (!canais.screen && !canais.sound && !canais.desktop) continue;
        const notificacao = {
          id: `email-${mensagem.id}`,
          type: 'lembrete',
          title: 'Novo e-mail recebido',
          message: [mensagem.subject, mensagem.from].filter(Boolean).join(' · ') || 'Há uma nova mensagem na Caixa de Entrada.',
          active: true,
        };
        if (canais.screen) {
          window.dispatchEvent(new CustomEvent(NOTIFICATION_SCREEN_EVENT, {
            detail: { category: 'email_recebidos', notification: notificacao },
          }));
        }
        if (canais.sound) playReminder();
        if (canais.desktop) notifyDesktop(notificacao);
        notificacoesDisparadas += 1;
      }
      if (mensagens.length || notificacoesDisparadas) {
        console.info('[notificações de e-mail] Processamento de mensagens novas concluído.', {
          encontradas: mensagens.length,
          notificacoesDisparadas,
          canais: getNotificationChannels(authUser, 'email_recebidos'),
        });
      }
      if (vistos.size > 200) {
        const recentes = [...vistos].slice(-100);
        vistos.clear();
        recentes.forEach(id => vistos.add(id));
      }
    };

    const consultar = async () => {
      if (!active || !habilitado || inFlight) return;
      const canais = getNotificationChannels(authUser, 'email_recebidos');
      if (!canais.screen && !canais.sound && !canais.desktop) return;
      if (Date.now() < proximaConsultaAte) return;
      inFlight = true;
      try {
        if (!conectado) {
          setEmailNotificationStatus('Verificando conexão com a Caixa de Entrada…');
          console.info('[notificações de e-mail] Consultando estado da conexão Gmail.');
          const status = await getEmailStatus();
          if (!active || !habilitado) return;
          conectado = Boolean(status.connected);
          console.info('[notificações de e-mail] Estado da conexão Gmail recebido.', {
            configured: Boolean(status.configured),
            connected: conectado,
            shared: Boolean(status.shared),
          });
          if (!conectado) {
            setEmailNotificationStatus('Preferência ativada, mas a conta Gmail não está conectada no servidor.');
            console.warn('[notificações de e-mail] Polling interrompido: não há conta Gmail conectada para este usuário.');
            return;
          }
        }

        const inicioConsulta = Date.now();
        const eraPrimeiraConsulta = primeiraConsulta;
        const referenciaConsulta = eraPrimeiraConsulta ? habilitadaDesde : ultimaConsulta;
        const consultaGmail = `in:inbox after:${Math.max(0, Math.floor((referenciaConsulta - 120_000) / 300_000) * 300)}`;
        console.debug('[notificações de e-mail] Consultando Gmail.', {
          query: consultaGmail,
          includeReplies: true,
          primeiraConsulta: eraPrimeiraConsulta,
        });
        const consulta = await listEmailMessages(consultaGmail, '', false, { includeReplies: true });

        const mensagens = [];
        let paginasConsultadas = 0;
        let paginaAtual = consulta;
        while (active) {
          paginasConsultadas += 1;
          mensagens.push(...(paginaAtual.messages || []).filter(mensagem =>
            mensagem.labelIds?.includes('INBOX') && !mensagem.labelIds?.includes('SENT')));
          if (!paginaAtual.nextPageToken) break;
          paginaAtual = await listEmailMessages(consultaGmail, paginaAtual.nextPageToken, false, { includeReplies: true });
        }
        if (!active || !habilitado) return;
        console.debug('[notificações de e-mail] Resultado da consulta Gmail.', {
          paginasConsultadas,
          mensagensRecebidasNaCaixa: mensagens.length,
          mensagensComDataDisponivel: mensagens.filter(mensagem => Number(mensagem.internalDate) > 0).length,
        });
        primeiraConsulta = false;
        if (!inicializada) {
          const recebidasAposAtivacao = [];
          mensagens.forEach(mensagem => {
            if (!mensagem.id) return;
            if (Number(mensagem.internalDate) >= habilitadaDesde) recebidasAposAtivacao.push(mensagem);
            else vistos.add(mensagem.id);
          });
          registrarMensagens(recebidasAposAtivacao);
        } else registrarMensagens(mensagens);
        inicializada = true;
        ultimaConsulta = inicioConsulta;
        proximaConsultaAte = 0;
        setEmailNotificationStatus('Ativada e conectada. Novos e-mails são verificados a cada 12 minutos.');
        console.info('[notificações de e-mail] Polling concluído com sucesso.');
      } catch (error) {
        if (error.status === 401) conectado = false;
        const espera = Number(error.retryAfter) || 0;
        if (espera > 0) proximaConsultaAte = Date.now() + espera * 1000;
        setEmailNotificationStatus(`Não foi possível consultar a Caixa de Entrada: ${error.message || 'erro desconhecido'}`);
        console.error('[notificações de e-mail] Falha durante o polling.', {
          name: error?.name,
          message: error?.message || String(error),
          status: error?.status,
          retryAfter: espera,
          stack: error?.stack,
        });
        if (Date.now() - ultimaFalhaLogada > 5 * 60_000) {
          ultimaFalhaLogada = Date.now();
          console.warn('[notificações de e-mail] Não foi possível consultar a Caixa de Entrada:', error.message);
        }
      } finally {
        inFlight = false;
      }
    };

    const atualizarPolling = () => {
      const canais = getNotificationChannels(authUser, 'email_recebidos');
      const deveHabilitar = canais.screen || canais.sound || canais.desktop;
      if (!deveHabilitar) {
        if (habilitado) console.info('[notificações de e-mail] Polling desativado.', { canais });
        habilitado = false;
        habilitadoAnterior = false;
        if (interval) window.clearInterval(interval);
        interval = null;
        primeiraConsulta = true;
        inicializada = false;
        habilitadaDesde = Date.now();
        ultimaConsulta = 0;
        proximaConsultaAte = 0;
        vistos.clear();
        setEmailNotificationStatus('Notificações de e-mail desativadas.');
        return;
      }
      habilitado = true;
      if (!habilitadoAnterior) {
        console.info('[notificações de e-mail] Polling ativado pela preferência.', { canais });
        habilitadaDesde = Date.now();
        primeiraConsulta = true;
        inicializada = false;
        ultimaConsulta = 0;
        proximaConsultaAte = 0;
        vistos.clear();
        setEmailNotificationStatus('Ativada. Verificando a conexão com a Caixa de Entrada…');
      }
      habilitadoAnterior = true;
      if (interval) return;
      consultar();
      interval = window.setInterval(consultar, intervaloMs);
    };
    const preferenciasPessoaisMudaram = event => {
      if (event.detail?.category && event.detail.category !== 'email_recebidos') return;
      console.info('[notificações de e-mail] Evento de preferência pessoal recebido.', {
        category: event.detail?.category,
        mode: event.detail?.mode,
      });
      atualizarPolling();
    };

    window.addEventListener(NOTIFICATION_PREFERENCE_CHANGED_EVENT, preferenciasPessoaisMudaram);
    const padraoGlobalMudou = () => {
      console.info('[notificações de e-mail] Evento de padrão global recebido.');
      atualizarPolling();
    };
    window.addEventListener(GLOBAL_NOTIFICATION_PREFERENCES_CHANGED_EVENT, padraoGlobalMudou);
    atualizarPolling();
    return () => {
      active = false;
      if (interval) window.clearInterval(interval);
      window.removeEventListener(NOTIFICATION_PREFERENCE_CHANGED_EVENT, preferenciasPessoaisMudaram);
      window.removeEventListener(GLOBAL_NOTIFICATION_PREFERENCES_CHANGED_EVENT, padraoGlobalMudou);
    };
  }, [authUser]);

  useEffect(() => {
    if (!authUser?.id) return;
    const notificationOwner = authUser.id || authUser.name;
    const notificacoesAtivasDesde = Date.now();
    for (const id of loadSeenNotifications(notificationOwner)) seenNotifIds.current.add(id);

    // Processa um aviso recebido (in-site + som + notificação no desktop).
    const handleNotif = (n) => {
      if (n?.type === 'faturamento_regional' && !n.recipient_id) return;
      if (n?.recipient_id && String(n.recipient_id) !== String(authUser.id)) return;
      if (!n?.active || seenNotifIds.current.has(n.id)) return;
      if (n.type === 'faturamento_regional' && !faturamentoAposInicioDaSessao(n.created_at, notificacoesAtivasDesde)) {
        seenNotifIds.current.add(n.id);
        rememberSeenNotification(notificationOwner, n.id);
        return;
      }
      const preferenciasNotificacao = n.type === 'faturamento_regional'
        ? getNotificationChannels(authUser, 'faturamento_regional')
        : getNotificationChannels(authUser, 'avisos_rh');
      seenNotifIds.current.add(n.id);
      rememberSeenNotification(notificationOwner, n.id);
      if (preferenciasNotificacao.screen) setNotifQueue(q => [...q, n]);
      if (preferenciasNotificacao.sound) {
        if (n.type === 'aviso_urgente') playAlarm(); else playReminder();
      }
      if (preferenciasNotificacao.desktop) notifyDesktop(n);
    };

    const channel = _supabase
      .channel('uniko-notifs')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, ({ new: n }) => handleNotif(n))
      .subscribe();

    // Fallback por polling: garante a entrega dos avisos do RH mesmo se o realtime
    // perder um evento (reconexão / aba suspensa em 2º plano). Dedup via seenNotifIds.
    let baseline = true;
    let ultimaConsulta = 0;
    const pollNotifs = async () => {
      const inicioConsulta = Date.now();
      const since = new Date(baseline ? inicioConsulta - 24 * 60 * 60 * 1000 : ultimaConsulta - 60 * 1000).toISOString();
      let consulta = _supabase
        .from('notifications')
        .select('*')
        .eq('active', true)
        .gte('created_at', since);
      if (baseline) consulta = consulta.eq('recipient_id', authUser.id);
      const { data, error } = await consulta.order('created_at', { ascending: true });
      if (error) {
        console.warn('[notificações] Não foi possível consultar os avisos pendentes:', error.message);
        return;
      }
      for (const n of (data || [])) {
        if (seenNotifIds.current.has(n.id)) continue;
        handleNotif(n);
      }
      baseline = false;
      ultimaConsulta = inicioConsulta;
    };
    pollNotifs();
    const pollId = setInterval(pollNotifs, 25000);

    return () => { _supabase.removeChannel(channel); clearInterval(pollId); };
  }, [authUser]);

  // ── Atualizações (mural do RH) — tela cheia + som + desktop pra TODOS ──
  useEffect(() => {
    if (!authUser) return;
    const mostrar = (a) => {
      if (!a?.id || a.active === false || seenAtualIds.current.has(a.id)) return;
      seenAtualIds.current.add(a.id);
      const channels = getNotificationChannels(authUser, 'atualizacoes');
      if (channels.screen) setAtualAtiva(a);
      if (channels.sound) playReminder();
      if (channels.desktop) {
        notifyDesktop({ id: 'atual-' + a.id, type: 'lembrete', title: '📢 ' + (a.titulo || 'Atualização'),
          message: a.descricao || 'Nova atualização disponível!', active: true });
      }
    };
    const channel = _supabase
      .channel('uniko-atualizacoes')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'atualizacoes' }, ({ new: a }) => mostrar(a))
      .subscribe();
    // Poll de fallback (mesma lógica das notificações): 1ª passada só marca as antigas.
    let baseline = true;
    const poll = async () => {
      const since = new Date(Date.now() - 6 * 60 * 1000).toISOString();
      const { data } = await _supabase.from('atualizacoes').select('*')
        .eq('active', true).gte('created_at', since).order('created_at', { ascending: true });
      for (const a of (data || [])) {
        if (seenAtualIds.current.has(a.id)) continue;
        if (baseline) { seenAtualIds.current.add(a.id); continue; }
        mostrar(a);
      }
      baseline = false;
    };
    poll();
    const pollId = setInterval(poll, 25000);
    return () => { _supabase.removeChannel(channel); clearInterval(pollId); };
  }, [authUser]);

  // ── Convites de jogo (Uniko Paint / Stop) — popup + som + desktop ──
  useEffect(() => {
    if (!UNIKO_FIT_ATIVO || !authUser?.name) return;
    const off = subscribeGameInvites(authUser.name, (inv) => {
      const channels = getNotificationChannels(authUser, 'convites_jogos');
      if (channels.screen) setGameInvite(inv);
      if (channels.sound) playReminder();
      if (channels.desktop) {
        notifyDesktop({ id: 'invite-' + inv.id, type: 'lembrete',
          title: `🎮 ${nomeChamado(inv.from_name)} te convidou!`,
          message: `Vem jogar ${GAME_LABEL[inv.game] || 'Uniko'}${inv.room_name ? ` — sala "${inv.room_name}"` : ''}!`, active: true });
      }
    });
    return off;
  }, [authUser]);

  // ── Mensagem nova no Bate-Papo do Uniko FIT — popup + som + desktop ──
  // Mesmo padrão do convite de jogo, mas pra mensagem de texto do chat.
  // Não avisa a própria mensagem, nem enquanto a pessoa já está DENTRO do
  // Uniko FIT (ela já vê ao vivo lá, o popup só atrapalharia).
  useEffect(() => {
    if (!authUser?.name) return;
    const ch = _supabase.channel('uniko-fit-chat-toast')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'uniko_fit_chat' }, async ({ new: row }) => {
        if (row.player === authUser.name || row.tipo !== 'texto' || !row.texto?.trim()) return;
        if (screenRef.current === 'uniko-fit') return;
        const channels = getNotificationChannels(authUser, 'chat_uniko_fit');
        let photo = null;
        if (channels.screen) {
          try { photo = await fetchPhotoByName(row.player); } catch {}
          setChatToast({ id: row.id, player: row.player, texto: row.texto, photo });
        }
        if (channels.sound) playReminder();
        if (channels.desktop) {
          notifyDesktop({ id: `uniko-fit-chat-${row.id}`, type: 'lembrete',
            title: `💬 ${row.player}`, message: 'Nova mensagem no Bate-Papo do Uniko FIT.', active: true });
        }
      })
      .subscribe();
    return () => _supabase.removeChannel(ch);
  }, [authUser]);

  // Some sozinho depois de um tempo — diferente do convite de jogo (raro,
  // fica esperando decisão), mensagem de chat pode ser frequente, não dá
  // pra exigir fechar cada uma manualmente.
  useEffect(() => {
    if (!chatToast) return;
    const t = setTimeout(() => setChatToast(null), 7000);
    return () => clearTimeout(t);
  }, [chatToast]);
  const abrirChatDoToast = () => { setChatToast(null); if (UNIKO_FIT_ATIVO) navPush('uniko-fit'); };

  // ── Verificador de horário: dispara lembretes agendados ──
  useEffect(() => {
    if (!authUser) return;

    const check = async () => {
      const now   = new Date();
      const hhmm  = now.toTimeString().slice(0, 5);   // "HH:MM"
      const today = now.toISOString().slice(0, 10);   // "YYYY-MM-DD"
      const dow   = now.getDay();                      // 0=dom … 6=sab
      const dom   = now.getDate();                     // dia do mês

      const { data: reminders } = await _supabase
        .from('reminders')
        .select('*')
        .eq('active', true)
        .eq('created_by', authUser.name);

      if (!reminders?.length) return;

      for (const r of reminders) {
        // Apenas lembretes pessoais são gerenciados pelo cliente.
        // alexa, lembrete e aviso_urgente são responsabilidade do cron do servidor.
        if (r.type !== 'personal') continue;
        if (!r.time || r.time.slice(0, 5) !== hhmm) continue;

        let due = false;
        switch (r.repeat) {
          case 'daily':   due = true; break;
          case 'weekly':  due = r.date ? new Date(r.date + 'T00:00:00').getDay() === dow : true; break;
          case 'monthly': due = r.date ? parseInt(r.date.split('-')[2]) === dom : true; break;
          default:        due = !r.date || r.date === today; break; // 'never'
        }
        if (!due) continue;

        const fireKey = `${r.id}_${today}_${hhmm}`;
        if (firedTodayRef.current.has(fireKey) || seenNotifIds.current.has(fireKey)) continue;
        firedTodayRef.current.add(fireKey);

        // __urgent__ prefix indica aviso_urgente salvo como 'lembrete' por limitação do check constraint
        const isUrgent  = r.message?.startsWith('__urgent__');
        const cleanMsg  = isUrgent ? r.message.slice('__urgent__'.length) : r.message;
        const notifType = isUrgent ? 'aviso_urgente' : 'lembrete';

        const payload = {
          type:       notifType,
          title:      r.title  || (isUrgent ? 'Aviso Urgente' : 'Lembrete'),
          message:    cleanMsg  || r.title || (isUrgent ? 'Você tem um aviso urgente!' : 'Você tem um lembrete!'),
          active:     true,
          created_at: new Date().toISOString(),
        };

        // Lembretes pessoais (type='personal') só disparam localmente — sem inserir
        // na tabela notifications, para não vazar o aviso para outros usuários via realtime.
        // Lembretes do DashboardRH (lembrete/alexa/urgente) inserem no banco → broadcast.
        let notifObj;
        if (r.type === 'personal') {
          notifObj = { ...payload, id: fireKey };
        } else {
          const { data: inserted } = await _supabase
            .from('notifications').insert(payload).select('id').single();
          notifObj = { ...payload, id: inserted?.id ?? fireKey };
        }

        // Marca como visto para o canal realtime não duplicar (broadcast)
        seenNotifIds.current.add(notifObj.id);
        rememberSeenNotification(authUser.id || authUser.name, notifObj.id);

        const channels = getNotificationChannels(authUser, 'avisos_rh');
        if (channels.screen) setNotifQueue(q => [...q, notifObj]);
        if (channels.sound) {
          if (isUrgent) playAlarm(); else playReminder();
        }
        if (channels.desktop) notifyDesktop(notifObj);
      }
    };

    check(); // verifica ao logar (caso tenha acabado de chegar no horário)
    const id = setInterval(check, 30000); // verifica a cada 30 segundos
    return () => clearInterval(id);
  }, [authUser]);

  const urgentNotif   = notifQueue.find(n => n.type === 'aviso_urgente');
  const lembreteNotif = !urgentNotif && notifQueue.find(n => n.type === 'lembrete' || n.type === 'alexa');
  const dismissNotif  = (id) => { setNotifQueue(q => q.filter(n => n.id !== id)); setOkInput(''); };
  // Aceitar convite de jogo: marca a sala pendente, vai pro Portal e avisa a aba do jogo.
  const aceitarConvite = (inv) => {
    if (!inv) return;
    setPendingJoin(inv.game, inv.room_id);
    setGameInvite(null);
    navPush('colaborador');
    // A aba do jogo pode montar depois; ela também lê o pendingJoin no mount.
    setTimeout(() => { try { window.dispatchEvent(new CustomEvent(GAME_JOIN_EVENT, { detail: { game: inv.game } })); } catch {} }, 60);
  };

  if (!authChecked) return (
    <div style={{minHeight:'100vh',display:'flex',alignItems:'center',justifyContent:'center',background:T.page||'#F0F6FC'}}>
      <div style={{width:32,height:32,borderRadius:'50%',border:`3px solid ${T.gold}`,borderTopColor:'transparent',animation:'spin .7s linear infinite'}}/>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  );

  return(
    <>
      <style>{FONTS}</style>
      <style>{`body.uw-active .floating-theme-btn{display:none!important}`}</style>
      <div style={{minHeight:'100vh',background:T.page,color:T.text,fontFamily:'var(--font-body)',position:'relative'}}>
        {screen !== 'email' && screen !== 'desenvolvimento' && <LavaLamp/>}
        <EfeitoSazonal screen={screen}/>
        <div style={{position:'relative',zIndex:1,minHeight:'100vh'}}>
          {screen==='landing'     && <LandingPage    onStart={()=>navPush('login')} onGuest={handleGuestLogin}/>}
          {screen==='login'       && <LoginScreen    onLogin={handleLogin} onGuest={handleGuestLogin}/>}
          {screen==='modules'     && <ModuleSelector onSelect={handleModuleSelect} authUser={authUser} onLogout={handleLogout} onOpenNotificationSettings={() => setNotificationSettingsOpen(true)} userPhoto={userPhoto} cargoModules={cargoModules} cargoRestricted={cargoRestricted} cargoTabRestrictions={cargoTabRestrictions}/>}
          {screen==='apresentacao' && authUser?.role==='admin' && <Apresentacao assistantDragging={assistantDragging}/>}
          {screen==='colaborador' && <Portal         onBack={handleGoBack} onGoAlexa={()=>navPush('alexa')} userPhoto={userPhoto} onPhotoChange={p=>setUserPhoto(p)} initialTab={portalInitialTab} visitante={isVisitante(authUser)} restrictedTabs={isVisitante(authUser) ? abasVisitante(visitanteCfg,'colaborador') : (isPlainColaborador ? cargoTabRestrictions['colaborador'] : undefined)} restrictedLembretesTabs={isVisitante(authUser) ? abasVisitante(visitanteCfg,'lembretes') : undefined}/>}
          {screen==='ponto'       && (authUser?.role==='admin'||authUser?.role==='moderador'||cargoModules.has('ponto')) && <PontoEletronico onBack={handleGoBack} isAdmin={true}/>}
          {screen==='dashboard'   && (authUser?.role==='admin'||authUser?.role==='moderador'||cargoModules.has('dashboard')) && <DashboardRH onBack={handleGoBack} adminName={authUser.name} role={authUser.role} initialTab={portalInitialTab}/>}
          {screen==='alexa'       && <CentralAlexa        onBack={handleGoBack} userPhoto={userPhoto} initialTab={portalInitialTab} onlyTabs={isVisitante(authUser) ? abasVisitante(visitanteCfg,'alexa') : undefined}/>}
          {screen==='faturamento' && <FaturamentoPortal onBack={handleGoBack} authUser={authUser} cargoNames={cargoNames} initialTab={portalInitialTab} restrictedTabs={isVisitante(authUser) ? abasVisitante(visitanteCfg,'faturamento') : (isPlainColaborador ? cargoTabRestrictions['faturamento'] : undefined)}/>}
          {screen==='conexao-setorial' && <ConexaoSetorial onBack={handleGoBack} authUser={authUser} initialTab={portalInitialTab}/>}
          {screen==='desenvolvimento' && podeAcessarDesenvolvimento(authUser) && <Desenvolvimento onBack={handleGoBack} authUser={authUser}/>}
          {screen==='info-adicional' && <InfoAdicional onBack={handleGoBack} onlyTabs={isVisitante(authUser) ? abasVisitante(visitanteCfg,'info-adicional') : undefined}/>}
          {screen==='uniko-safer' && (authUser?.role==='admin'||authUser?.role==='moderador'||cargoModules.has('uniko-safer')) && <UnikoSafer onBack={handleGoBack}/>}
          {screen==='uniko-security' && (authUser?.role==='admin'||cargoModules.has('uniko-security')) && <UnikoSecurity onBack={handleGoBack}/>}
          {visited7Beneficios && <Beneficios7 onBack={handleGoBack} active={screen==='7-beneficios'}/>}
          {screen==='mercado-estelar' && <MercadoEstelar onBack={handleGoBack} authUser={authUser} userPhoto={userPhoto} initialTab={portalInitialTab} onlyTabs={isVisitante(authUser) ? abasVisitante(visitanteCfg,'mercado-estelar') : undefined} acoesPermitidas={isVisitante(authUser) ? visitanteCfg.acoesMercado : undefined}/>}
          {screen==='uniko-fit' && UNIKO_FIT_ATIVO && <UnikoFit onBack={handleGoBack} authUser={authUser} userPhoto={userPhoto} onlyTabs={isVisitante(authUser) ? abasVisitante(visitanteCfg,'uniko-fit') : undefined}/>}
          {screen==='uniko-call' && (authUser?.role==='admin'||cargoModules.has('uniko-call')) && <UnikoCall onBack={handleGoBack}/>}
          {screen==='prestacao-contas' && (authUser?.role==='admin'||cargoModules.has('prestacao-contas')) && <PrestacaoContas onBack={handleGoBack} authUser={authUser}/>}
          {screen==='email' && authUser && !isVisitante(authUser) && <Email onBack={handleGoBack} authUser={authUser}/>}
        </div>

        {/* ── Aviso Urgente — tela cheia ── */}
        {authUser && urgentNotif && (
          <div style={{position:'fixed',inset:0,zIndex:9999,background:'rgba(0,0,0,0.88)',display:'flex',alignItems:'center',justifyContent:'center',backdropFilter:'blur(6px)'}}>
            <div style={{background:'white',borderRadius:20,padding:'48px 40px',maxWidth:500,width:'90%',textAlign:'center',boxShadow:'0 20px 80px rgba(192,64,80,0.5)',border:'2px solid rgba(192,64,80,0.25)'}}>
              <div style={{fontSize:48,marginBottom:16}}>🚨</div>
              <div style={{fontSize:22,fontWeight:700,color:'#C04050',marginBottom:12,fontFamily:'var(--font-brand)',letterSpacing:'.02em'}}>{urgentNotif.title||'Aviso Urgente'}</div>
              <div style={{fontSize:15,color:'#333',marginBottom:36,lineHeight:1.6}}>{urgentNotif.message}</div>
              <div style={{fontSize:12,color:'#999',marginBottom:10}}>Digite <strong style={{color:'#C04050'}}>Ok</strong> e pressione Enter para fechar</div>
              <input autoFocus value={okInput} onChange={e=>setOkInput(e.target.value)}
                onKeyDown={e=>{if(e.key==='Enter'&&okInput.trim().toLowerCase()==='ok') dismissNotif(urgentNotif.id);}}
                placeholder="Ok"
                style={{width:'100%',padding:'11px 14px',borderRadius:10,border:'2px solid rgba(192,64,80,0.35)',fontSize:15,outline:'none',textAlign:'center',boxSizing:'border-box',fontFamily:'var(--font-body)'}}/>
            </div>
          </div>
        )}

        {/* ── Atualizações — moldura em tela cheia mostrada a todos ── */}
        {authUser && <AtualizacaoOverlay atual={atualAtiva} onClose={() => setAtualAtiva(null)} />}

        {authUser && screenToast && (
          <div role="status" aria-live="polite"
            style={{position:'fixed',top:110,right:20,zIndex:9997,width:330,maxWidth:'calc(100vw - 32px)',padding:'14px 16px',
              borderRadius:15,background:T.surface,color:T.text,border:`1px solid ${T.border}`,boxShadow:'0 16px 50px rgba(0,0,0,.3)',
              fontFamily:'var(--font-body)'}}>
            <div style={{display:'flex',alignItems:'flex-start',gap:10}}>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:13,fontWeight:800,marginBottom:4}}>{screenToast.notification?.title}</div>
                <div style={{fontSize:12,lineHeight:1.45,color:T.textS}}>{screenToast.notification?.message}</div>
              </div>
              <button type="button" onClick={() => setScreenToast(null)} aria-label="Fechar notificação"
                style={{border:'none',background:'transparent',color:T.textS,cursor:'pointer',fontSize:17,lineHeight:1,padding:2}}>×</button>
            </div>
          </div>
        )}

        {/* ── Convite de jogo — card no canto inferior direito ── */}
        {authUser && gameInvite && (
          <div style={{position:'fixed',right:20,bottom:20,zIndex:9998,width:320,maxWidth:'92vw',background:'#fff',borderRadius:16,
            boxShadow:'0 16px 50px rgba(0,0,0,0.35)',border:'1px solid rgba(124,58,237,0.25)',overflow:'hidden',animation:'inviteIn .3s ease',fontFamily:'var(--font-body)'}}>
            <style>{`@keyframes inviteIn{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:translateY(0)}}`}</style>
            <div style={{height:5,background:'linear-gradient(90deg,#7C3AED,#C026D3)'}}/>
            <div style={{padding:'14px 16px'}}>
              <div style={{display:'flex',alignItems:'center',gap:11,marginBottom:10}}>
                <img src={gameInvite.from_photo||'/UNIKO_NEW.png'} alt="" style={{width:42,height:42,borderRadius:'50%',objectFit:'cover',background:'#eee',border:'2px solid #7C3AED'}}/>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{fontSize:14,fontWeight:800,color:'#1a1320'}}>{gameInvite.from_name.split(' ').slice(0,2).join(' ')} te convidou! 🎮</div>
                  <div style={{fontSize:12,color:'#555'}}>Vem jogar <b style={{color:'#7C3AED'}}>{GAME_LABEL[gameInvite.game]||'Uniko'}</b>{gameInvite.room_name?` · sala "${gameInvite.room_name}"`:''}</div>
                </div>
              </div>
              <div style={{display:'flex',gap:8}}>
                <button onClick={()=>setGameInvite(null)} style={{flex:1,padding:'9px',borderRadius:10,border:'1px solid #ddd',background:'transparent',color:'#666',fontSize:12.5,fontWeight:600,cursor:'pointer',fontFamily:'var(--font-body)'}}>Agora não</button>
                <button onClick={()=>aceitarConvite(gameInvite)} style={{flex:2,padding:'9px',borderRadius:10,border:'none',background:'linear-gradient(135deg,#7C3AED,#C026D3)',color:'#fff',fontSize:12.5,fontWeight:800,cursor:'pointer',fontFamily:'var(--font-body)'}}>Entrar 🚀</button>
              </div>
            </div>
          </div>
        )}

        {/* ── Mensagem nova do Bate-Papo (Uniko FIT) — card no canto superior direito ── */}
        {UNIKO_FIT_ATIVO && authUser && chatToast && (
          <div onClick={abrirChatDoToast} role="button"
            style={{position:'fixed',top:20,right:20,zIndex:9998,width:320,maxWidth:'92vw',background:'#fff',borderRadius:16,cursor:'pointer',
              boxShadow:'0 16px 50px rgba(0,0,0,0.35)',border:'1px solid rgba(255,107,53,0.25)',overflow:'hidden',animation:'inviteIn .3s ease',fontFamily:'var(--font-body)'}}>
            <style>{`@keyframes inviteIn{from{opacity:0;transform:translateY(-16px)}to{opacity:1;transform:translateY(0)}}`}</style>
            <div style={{height:5,background:'linear-gradient(90deg,#FF6B35,#F43F5E)'}}/>
            <div style={{padding:'14px 16px',display:'flex',alignItems:'center',gap:11}}>
              <div style={{position:'relative',flexShrink:0}}>
                <img src={chatToast.photo||'/UNIKO_NEW.png'} alt="" style={{width:42,height:42,borderRadius:'50%',objectFit:'cover',background:'#eee',border:'2px solid #FF6B35'}}/>
                <img src="/uniko-fit-icon-v2.png" alt="" style={{position:'absolute',bottom:-4,right:-4,width:22,height:22,borderRadius:'50%',objectFit:'contain',background:'#fff',padding:1,boxSizing:'border-box',boxShadow:'0 1px 4px rgba(0,0,0,.3)'}}/>
              </div>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:11,fontWeight:700,color:'#FF6B35',letterSpacing:'.02em',marginBottom:2}}>Bate-Papo · Uniko FIT</div>
                <div style={{fontSize:13,color:'#1a1320',lineHeight:1.35,overflow:'hidden',display:'-webkit-box',WebkitLineClamp:2,WebkitBoxOrient:'vertical'}}>
                  <b>{nomeChamado(chatToast.player)}:</b> {chatToast.texto}
                </div>
              </div>
              <button onClick={e => { e.stopPropagation(); setChatToast(null); }} aria-label="Fechar"
                style={{border:'none',background:'none',cursor:'pointer',color:'#999',fontSize:16,lineHeight:1,padding:4,flexShrink:0}}>✕</button>
            </div>
          </div>
        )}

        {/* ── Assistente UNIKO — posição contextual; ancorado no destaque da tela inicial ── */}
        {/* Some dentro do Uniko Fit e do Uniko Safer (pedido explícito — layout próprio, sem espaço pro robô). */}
        {/* Também some no módulo 7 Benefícios: lá só o assistente virtual da própria 7 Benefícios deve aparecer (pedido explícito). */}
        {screen!=='desenvolvimento' && screen!=='uniko-fit' && screen!=='uniko-safer' && screen!=='uniko-security' && screen!=='uniko-call' && screen!=='7-beneficios' && !(isMobile && screen==='alexa') && <AssistenteGlobal authUser={authUser} notif={lembreteNotif} onDismissNotif={dismissNotif} onDragStateChange={setAssistantDragging} inPortal={screen==='colaborador'} inHome={screen==='modules'} />}

        {/* ── Tarefas de hoje fixadas (alfinete no widget do menu) — flutua em qualquer tela ── */}
        {screen !== 'desenvolvimento' && authUser && <TarefasFixas authUser={authUser} />}

        {/* ── Capture o Uniko — widget GLOBAL (aparece em qualquer tela, com som) ── */}
        {screen !== 'desenvolvimento' && authUser && captureCfg && <CaptureUnikoWidget cfg={captureCfg} inPortal={screen==='colaborador'} />}
        {screen !== 'desenvolvimento' && authUser && captureNumeroCfg && <CaptureNumeroWidget cfg={captureNumeroCfg} inPortal={screen==='colaborador'} />}

        {authUser && notificationSettingsOpen && (
          <NotificationSettingsModal authUser={authUser} emailNotificationStatus={emailNotificationStatus}
            onClose={() => setNotificationSettingsOpen(false)} />
        )}

        {/* ── Diagnóstico de performance — invisível até alguém teclar Ctrl+Alt+P
            (ou abrir com ?perf=1). Mede FPS/travadas e desliga os suspeitos um
            a um pra achar o que está engasgando. Ver shared/diagnosticoPerf.jsx. */}
        <PerfHud />
      </div>
    </>
  );
}
