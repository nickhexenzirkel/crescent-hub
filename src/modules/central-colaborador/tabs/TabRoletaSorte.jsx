// src/modules/central-colaborador/tabs/TabRoletaSorte.jsx
// "Roleta da Sorte" — roleta de prêmios ao vivo. Só o admin monta a lista de
// participantes (número ou nome, tudo é só um rótulo em texto) e aperta
// "Girar"; todo mundo que estiver com essa aba aberta, em QUALQUER
// computador, vê a MESMA roleta girando ao mesmo tempo — sem nenhum controle,
// só assistindo (ver src/shared/roletaSorte.js pra como a sincronização
// funciona: relógio compartilhado, sem frame nenhum viajando pela rede).
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { T } from '../../../contexts/theme';
import { SERVER_URL, getAuthUser, supabase } from '../../../contexts/user';
import { useIsMobile } from '../../../hooks/useIsMobile';
import {
  loadRoletaConfig, saveRoletaConfig, subscribeRoletaConfig,
  restAngleOf, buildSpin, spinProgress, nowMs, ensureServerClock,
  ROLETA_DURATION_MS, notifyRoletaPing, duracaoAutoMs, turnsParaDuracao, DUR_MIN_S, DUR_MAX_S,
} from '../../../shared/roletaSorte';
import { fetchAllCaptures } from '../../../shared/captureNumero';
import roletaFundo from '../../../assets/roleta-fundo.webp';

const HIST_MAX = 300; // teto de ganhadores guardados no histórico
const ROLETA_MUSICA_SRC = '/roleta-sorte-musica.mp3'; // public/
const ROLETA_MUSICA_VOL = 0.7;

const segColor = (i, n) => {
  const hue = Math.round((i * 360) / Math.max(n, 1));
  const light = i % 2 === 0 ? 55 : 45;
  return `hsl(${hue} 72% ${light}%)`;
};

// Curva de desaceleração: rápida no início, freando bem devagar no fim
// (easeOutQuart) + um leve chacoalhão que decai até 0 exatamente em t=1 —
// imita os pinos de uma roleta física raspando antes de parar de vez, sem
// desviar o ângulo final de pouso (o formato garante f(0)=0 e f(1)=1 sempre).
const wheelEase = (t) => 1 - Math.pow(1 - t, 4);
const wobbleDeg = (t) => Math.pow(1 - t, 3) * 7 * Math.sin(t * 50);

const RingLights = ({ n, size, speedS, gold }) => (
  <>
    {Array.from({ length: n }).map((_, i) => {
      const a = (i / n) * 2 * Math.PI - Math.PI / 2;
      const R = size / 2 - 4;
      const x = size / 2 + R * Math.cos(a);
      const y = size / 2 + R * Math.sin(a);
      return (
        <div key={i} style={{
          position: 'absolute', left: x - 4, top: y - 4, width: 8, height: 8, borderRadius: '50%',
          background: i % 2 === 0 ? gold : '#fff', boxShadow: `0 0 7px 2px ${gold}aa`,
          animation: `roletaBulb ${speedS}s ease-in-out infinite`, animationDelay: `${(i / n) * speedS}s`,
        }}/>
      );
    })}
  </>
);

const WheelIcon = ({ size = 20, color = 'currentColor', strokeWidth = 1.8 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth}
    strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="9"/>
    <circle cx="12" cy="12" r="2.1" fill={color} stroke="none"/>
    <path d="M12 3v4.3M12 16.7V21M3 12h4.3M16.7 12H21M5.64 5.64l3.04 3.04M15.32 15.32l3.04 3.04M18.36 5.64l-3.04 3.04M8.68 15.32l-3.04 3.04"/>
  </svg>
);

// Estrela de 4 pontas (brilho) — miolo da roleta. Lados côncavos, cheia.
const SparkleIcon = ({ size = 20, color = 'currentColor' }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={color} style={{ filter: 'drop-shadow(0 0 4px rgba(255,255,255,.7))' }}>
    <path d="M12 1.5C12.9 7.6 16.4 11.1 22.5 12C16.4 12.9 12.9 16.4 12 22.5C11.1 16.4 7.6 12.9 1.5 12C7.6 11.1 11.1 7.6 12 1.5Z"/>
  </svg>
);

const BellIcon = ({ size = 18, color = 'currentColor', strokeWidth = 1.8 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9"/>
    <path d="M13.73 21a2 2 0 01-3.46 0"/>
  </svg>
);

const CameraIcon = ({ size = 18, color = 'currentColor', strokeWidth = 1.8 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/>
    <circle cx="12" cy="13" r="4"/>
  </svg>
);

const TrophyIcon = ({ size = 18, color = 'currentColor', strokeWidth = 1.8 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
    <path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 01-10 0V4z"/>
    <path d="M7 5H4a3 3 0 003 3M17 5h3a3 3 0 01-3 3"/>
  </svg>
);

const fmtWinDate = (iso) => {
  try { return new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  catch { return ''; }
};

/* Card de ganhador: foto quadrada com nome/data por cima. Admin ganha os botões de trocar foto e remover. */
const WinnerCard = ({ h, big, isAdmin, uploading, onOpen, onUpload, onRemove, imageRoot = null }) => {
  const cardRef = useRef(null);
  const [loadPhoto, setLoadPhoto] = useState(false);

  useEffect(() => {
    if (!h.photoUrl || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setLoadPhoto(true);
        observer.disconnect();
      }
    }, { root: imageRoot?.current || null, rootMargin: '200px' });
    if (cardRef.current) observer.observe(cardRef.current);
    return () => observer.disconnect();
  }, [h.photoUrl, imageRoot]);

  return (
    <div ref={cardRef} onClick={() => h.photoUrl && onOpen(h.photoUrl)}
      style={{ position: 'relative', width: '100%', aspectRatio: '1', borderRadius: big ? 16 : 13, overflow: 'hidden',
        cursor: h.photoUrl ? 'zoom-in' : 'default',
        background: `linear-gradient(135deg,${T.gold}26,${T.gold}0d)`,
        border: `1px solid ${T.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      {h.photoUrl && (loadPhoto || typeof IntersectionObserver === 'undefined') && <img src={h.photoUrl} alt={h.label} loading="lazy" decoding="async"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}/>}
      {!h.photoUrl && <CameraIcon size={big ? 38 : 26} color={T.textT}/>}
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: big ? '12px 14px 10px' : '18px 9px 7px',
        background: 'linear-gradient(0deg, rgba(0,0,0,.72), rgba(0,0,0,0))', color: '#fff' }}>
        <div style={{ fontSize: big ? 16 : 12.5, fontWeight: 800, fontFamily: 'var(--font-brand)', textShadow: '0 1px 3px rgba(0,0,0,.5)',
          overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.label}</div>
        <div style={{ fontSize: big ? 11 : 10, opacity: .85 }}>{fmtWinDate(h.at)}</div>
      </div>
      {isAdmin && (
        <div onClick={e => e.stopPropagation()} style={{ position: 'absolute', top: 7, right: 7, display: 'flex', gap: 5 }}>
          <button onClick={() => onUpload(h.id)} disabled={uploading} title={h.photoUrl ? 'Trocar foto' : 'Adicionar foto'}
            style={{ width: 28, height: 28, borderRadius: 8, border: 'none', cursor: 'pointer', background: 'rgba(0,0,0,.55)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: uploading ? .6 : 1 }}>
            <CameraIcon size={14} color="#fff"/>
          </button>
          <button onClick={() => onRemove(h.id)} title="Remover ganhador"
            style={{ width: 28, height: 28, borderRadius: 8, border: 'none', cursor: 'pointer', background: 'rgba(192,64,80,.85)', color: '#fff', fontSize: 15, lineHeight: 1 }}>×</button>
        </div>
      )}
    </div>
  );
};

/* Nome CURTO pra caber no gomo: só o primeiro nome (números ficam inteiros). Se dois participantes
   tiverem o mesmo primeiro nome, acrescenta a inicial do sobrenome ("Ana S." / "Ana M."). O nome
   completo do sorteado aparece em destaque embaixo da roleta quando ela para. */
const shortLabels = (entries) => {
  // Formato "21 - Maria" (números dos colaboradores): na roleta vai só o número; se o mesmo número
  // aparecer em mais de um gomo, acrescenta a inicial do colaborador.
  const numFmt = entries.map(e => /^(\d+)\s*-\s*(.+)$/.exec(String(e.label || '').trim()));
  const numCount = {};
  numFmt.forEach(m => { if (m) numCount[m[1]] = (numCount[m[1]] || 0) + 1; });
  const first = entries.map(e => String(e.label || '').trim().split(/\s+/));
  const count = {};
  first.forEach(w => { const k = (w[0] || '').toLowerCase(); count[k] = (count[k] || 0) + 1; });
  return first.map((w, i) => {
    const m = numFmt[i];
    if (m) return numCount[m[1]] > 1 ? `${m[1]} ${m[2].trim()[0].toUpperCase()}.` : m[1];
    const k = (w[0] || '').toLowerCase();
    if (count[k] > 1 && w[1]) return `${w[0]} ${w[1][0].toUpperCase()}.`;
    return w[0] || '?';
  });
};

const Wheel = ({ entries, angle, phase, size, gold }) => {
  const n = Math.max(entries.length, 1);
  const segWidth = 360 / n;
  const R = (size - 32) / 2 - 4;                               // raio útil do disco
  // Texto DEITADO ao longo do raio (do aro pro centro): o comprimento disponível é o raio inteiro
  // e a altura é a largura do gomo — por isso dá pra ler até com muita gente. A fonte cresce
  // até onde o gomo permite (medida na parte mais estreita, perto do centro).
  const arcInner = (2 * Math.PI * R * 0.36) / n;
  const labelFs = Math.max(10, Math.min(22, arcInner * 0.8));
  const labels = shortLabels(entries);
  // Comprimento útil: o texto não desce até onde o gomo fica mais fino que a fonte (senão os nomes vizinhos se sobrepõem).
  const rMin = (labelFs * n * 1.1) / (2 * Math.PI);
  const avail = Math.min(R * 0.62, Math.max(R * 0.22, R - 14 - rMin));
  const maxChars = Math.max(3, Math.floor(avail / (labelFs * 0.62)));
  const gradient = entries.length
    ? `conic-gradient(from 0deg, ${entries.map((e, i) => `${segColor(i, n)} ${(i / n) * 100}% ${((i + 1) / n) * 100}%`).join(', ')})`
    : `repeating-conic-gradient(${gold}22 0deg 12deg, transparent 12deg 24deg)`;

  return (
    <div style={{ position: 'relative', width: size, height: size, flexShrink: 0 }}>
      <RingLights n={size > 300 ? 30 : 22} size={size + 22} speedS={phase === 'spinning' ? 0.55 : 2.1} gold={gold}/>

      {/* Disco giratório */}
      <div style={{
        position: 'absolute', inset: 16, borderRadius: '50%', overflow: 'hidden',
        transform: `rotate(${angle}deg)`, background: gradient,
        border: '4px solid rgba(255,255,255,.55)',
        boxShadow: phase === 'spinning'
          ? `0 0 46px 10px ${gold}55, inset 0 0 30px rgba(0,0,0,.25)`
          : `0 8px 30px rgba(0,0,0,.3), inset 0 0 24px rgba(0,0,0,.2)`,
        transition: 'box-shadow .4s ease',
      }}>
        {/* Linhas divisórias entre os gomos */}
        {entries.map((e, i) => (
          <div key={`div-${e.id}`} style={{ position: 'absolute', inset: 0, transform: `rotate(${i * segWidth}deg)` }}>
            <div style={{ position: 'absolute', left: '50%', top: 0, width: 1.5, height: '50%',
              background: 'rgba(255,255,255,.4)', transform: 'translateX(-50%)' }}/>
          </div>
        ))}
        {/* Rótulos ao longo do raio (nome curto, legível) */}
        {entries.map((e, i) => {
          const mid = i * segWidth + segWidth / 2;
          const txt = labels[i].length > maxChars ? `${labels[i].slice(0, maxChars - 1)}…` : labels[i];
          return (
            <div key={`lbl-${e.id}`} style={{ position: 'absolute', inset: 0, transform: `rotate(${mid}deg)` }}>
              <div style={{ position: 'absolute', left: '50%', top: 9, transform: 'translateX(-50%)', writingMode: 'vertical-rl',
                whiteSpace: 'nowrap', pointerEvents: 'none', color: '#fff', fontSize: labelFs, fontWeight: 900, lineHeight: 1,
                letterSpacing: '.02em', fontFamily: 'var(--font-body)',
                textShadow: '0 0 3px rgba(0,0,0,.9), 0 1px 3px rgba(0,0,0,.75)' }}>{txt}</div>
            </div>
          );
        })}
      </div>

      {/* Ponteiro fixo, sempre no topo */}
      <div style={{ position: 'absolute', top: 2, left: '50%', transform: 'translateX(-50%)', zIndex: 5,
        filter: 'drop-shadow(0 3px 7px rgba(0,0,0,.45))', animation: 'roletaPointer 1.6s ease-in-out infinite' }}>
        <div style={{ width: 0, height: 0, margin: '0 auto',
          borderLeft: '13px solid transparent', borderRight: '13px solid transparent', borderTop: `24px solid ${gold}` }}/>
        <div style={{ width: 10, height: 10, borderRadius: '50%', background: gold, margin: '-3px auto 0',
          border: '2px solid #fff' }}/>
      </div>

      {/* Miolo fixo */}
      <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)',
        width: size > 300 ? 66 : 52, height: size > 300 ? 66 : 52, borderRadius: '50%', zIndex: 4,
        background: `radial-gradient(circle at 35% 30%, #fff8, ${gold} 55%, ${gold}dd)`,
        border: '3px solid rgba(255,255,255,.6)', boxShadow: '0 4px 18px rgba(0,0,0,.4)',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        animation: 'roletaHubShine 2.4s ease-in-out infinite' }}>
        <SparkleIcon size={size > 300 ? 34 : 28} color="#fff"/>
      </div>
    </div>
  );
};

// Fundo do palco: campo de estrelas piscando + umas estrelas cadentes cruzando
// de vez em quando, pra roleta parecer um sorteio "de verdade" num palco.
const Starfield = () => {
  const stars = useMemo(() => Array.from({ length: 70 }, (_, i) => ({
    id: i, left: Math.random() * 100, top: Math.random() * 100,
    size: 1 + Math.random() * 2.6, big: Math.random() < 0.14,
    dur: 1.6 + Math.random() * 3, delay: Math.random() * 4,
  })), []);
  const shooters = useMemo(() => Array.from({ length: 3 }, (_, i) => ({
    id: i, top: 6 + Math.random() * 40, left: 55 + Math.random() * 35,
    dur: 5 + i * 2.4, delay: i * 3.1 + Math.random() * 2,
  })), []);
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 0 }}>
      {stars.map(s => (
        <div key={s.id} style={{ position: 'absolute', left: `${s.left}%`, top: `${s.top}%`,
          width: s.big ? s.size * 2.1 : s.size, height: s.big ? s.size * 2.1 : s.size, borderRadius: '50%',
          background: '#fff', boxShadow: s.big ? '0 0 7px 2px rgba(255,255,255,.9)' : '0 0 3px 1px rgba(255,255,255,.55)',
          animation: `roletaTwinkle ${s.dur}s ease-in-out ${s.delay}s infinite` }}/>
      ))}
      {shooters.map(s => (
        <div key={s.id} style={{ position: 'absolute', top: `${s.top}%`, left: `${s.left}%`, width: 90, height: 2,
          borderRadius: 2, background: 'linear-gradient(90deg, #fff, rgba(255,255,255,0))',
          transform: 'rotate(-32deg)', opacity: 0,
          animation: `roletaShoot ${s.dur}s ease-in ${s.delay}s infinite` }}/>
      ))}
    </div>
  );
};

const Confetti = ({ seed }) => {
  const pieces = useMemo(() => Array.from({ length: 50 }, (_, i) => ({
    id: i, left: Math.random() * 100, hue: Math.round(Math.random() * 360),
    delay: Math.random() * 0.5, dur: 2.4 + Math.random() * 1.6, rot: Math.round(Math.random() * 500),
    size: 6 + Math.round(Math.random() * 7),
  })), [seed]);
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 20 }}>
      {pieces.map(p => (
        <div key={p.id} style={{ position: 'absolute', left: `${p.left}%`, top: -20, width: p.size, height: p.size * 0.5,
          background: `hsl(${p.hue} 85% 60%)`, borderRadius: 2,
          animation: `roletaConfetti ${p.dur}s ease-in ${p.delay}s forwards`,
          transform: `rotate(${p.rot}deg)` }}/>
      ))}
    </div>
  );
};

const TabRoletaSorte = () => {
  const isMobile = useIsMobile();
  const isAdmin = getAuthUser()?.role === 'admin';

  const [entries, setEntries] = useState([]);
  const [spin, setSpin] = useState(null);
  const [history, setHistory] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const [angle, setAngle] = useState(0);
  const [phase, setPhase] = useState('idle'); // idle | spinning | done
  const [showConfetti, setShowConfetti] = useState(false);
  const revealedRef = useRef(null);
  const rafRef = useRef(null);

  // Histórico de Ganhadores — anexar foto (admin)
  const [lightboxUrl, setLightboxUrl] = useState(null);
  const [allOpen, setAllOpen] = useState(false);            // tela grande com TODOS os ganhadores
  const [addOpen, setAddOpen] = useState(false);            // formulário "Adicionar ganhador"
  const [addNome, setAddNome] = useState('');
  const [addData, setAddData] = useState(() => new Date().toISOString().slice(0, 10));
  const [addFile, setAddFile] = useState(null);
  const [addBusy, setAddBusy] = useState(false);
  const addPreview = useMemo(() => (addFile ? URL.createObjectURL(addFile) : null), [addFile]);
  const [uploadingId, setUploadingId] = useState(null);
  const fileInputRef = useRef(null);
  const pendingUploadIdRef = useRef(null);

  // Admin — formulário de participantes
  const [newLabel, setNewLabel] = useState('');
  const [team, setTeam] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  // Duração do giro (só o admin que gira escolhe): automática (cresce com o nº de participantes) ou manual em segundos.
  const [durModo, setDurModo] = useState(() => { try { return localStorage.getItem('roleta_dur_modo') === 'manual' ? 'manual' : 'auto'; } catch { return 'auto'; } });
  const [durSeg, setDurSeg] = useState(() => { try { return Math.min(DUR_MAX_S, Math.max(DUR_MIN_S, Number(localStorage.getItem('roleta_dur_seg')) || 15)); } catch { return 15; } });
  useEffect(() => { try { localStorage.setItem('roleta_dur_modo', durModo); localStorage.setItem('roleta_dur_seg', String(durSeg)); } catch { /* sem localStorage */ } }, [durModo, durSeg]);
  const stageRef = useRef(null);
  const allScrollRef = useRef(null);
  const [stageW, setStageW] = useState(880); // largura do palco da roleta (px)
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setStageW(el.clientWidth || 880);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const flash =(m) => { setMsg(m); setTimeout(() => setMsg(''), 4000); };

  // Admin — seletor de números da coleção dos colaboradores (Capture o Número).
  // Cada linha é um par (número, dono): o mesmo número pode ter mais de um dono, e
  // cada par vira um gomo "21 - Brenda Kesia".
  const [numsOpen, setNumsOpen] = useState(false);
  const [numsLoading, setNumsLoading] = useState(false);
  const [numRows, setNumRows] = useState([]);          // [{ key, numero, player, label }]
  const [numPicked, setNumPicked] = useState(() => new Set());
  const [numFilter, setNumFilter] = useState('');

  // ── Carga inicial + tempo real ────────────────────────────────────────
  useEffect(() => {
    let alive = true;
    (async () => {
      await ensureServerClock();
      const cfg = await loadRoletaConfig();
      if (!alive) return;
      setEntries(cfg?.entries || []);
      setSpin(cfg?.spin || null);
      setHistory(cfg?.history || []);
      setLoaded(true);
    })();
    const unsub = subscribeRoletaConfig((cfg) => {
      setEntries(cfg?.entries || []);
      setSpin(cfg?.spin || null);
      setHistory(cfg?.history || []);
    });
    // Poll de segurança — cobre o raro caso do realtime cair; settings é leve.
    const poll = setInterval(async () => {
      const cfg = await loadRoletaConfig();
      if (!alive || !cfg) return;
      setEntries(cfg.entries || []);
      setSpin(prev => (cfg.spin?.id !== prev?.id ? (cfg.spin || null) : prev));
      setHistory(cfg.history || []);
    }, 25000);
    return () => { alive = false; unsub(); clearInterval(poll); };
  }, []);

  // ── Animação do giro — cada cliente calcula sozinho o ângulo do instante
  // atual a partir do relógio sincronizado; ninguém depende de frame alheio. ──
  useEffect(() => {
    cancelAnimationFrame(rafRef.current);
    if (!spin) { setAngle(0); setPhase('idle'); return; }
    const t0 = Date.parse(spin.startedAt);
    const dur = spin.durationMs || ROLETA_DURATION_MS;
    const base = spin.baseAngle || 0;
    const delta = spin.finalAngle - base;
    const tick = () => {
      const t = Math.min(Math.max((nowMs() - t0) / dur, 0), 1);
      if (t < 1) {
        setAngle(base + delta * wheelEase(t) + wobbleDeg(t));
        setPhase('spinning');
        rafRef.current = requestAnimationFrame(tick);
      } else {
        setAngle(spin.finalAngle);
        setPhase('done');
        if (revealedRef.current !== spin.id) {
          revealedRef.current = spin.id;
          setShowConfetti(true);
        }
      }
    };
    tick();
    return () => cancelAnimationFrame(rafRef.current);
  }, [spin?.id, spin?.startedAt]);

  // ── Música do giro — toca enquanto a roleta gira, em TODOS os computadores.
  // Mesma ideia da animação: o ponto da música vem do relógio sincronizado
  // (agora − startedAt), então quem entra no meio do giro ouve do ponto certo e
  // quem abre a aba depois do giro acabado não ouve nada. Some com fade no fim.
  // Navegador pode bloquear o play sem clique prévio na página (quem só está
  // assistindo): nesse caso tenta de novo no 1º clique enquanto o giro durar.
  useEffect(() => {
    if (!spin) return;
    const t0 = Date.parse(spin.startedAt);
    const dur = spin.durationMs || ROLETA_DURATION_MS;
    if (Number.isNaN(t0) || nowMs() - t0 >= dur) return; // giro já acabou
    const FADE_MS = 700;
    const audio = new Audio(ROLETA_MUSICA_SRC);
    audio.preload = 'auto';
    audio.volume = ROLETA_MUSICA_VOL;
    audio.loop = true;   // giro longo pode durar mais que a música
    let alive = true;
    let fadeIv = null;
    const start = () => {
      if (!alive) return;
      const elapsed = (nowMs() - t0) / 1000;
      if (elapsed * 1000 >= dur) return;
      try { audio.currentTime = Math.max(0, elapsed); } catch {}
      audio.play().catch(() => {
        // autoplay bloqueado — tenta no próximo clique, se ainda estiver girando
        const retry = () => { window.removeEventListener('pointerdown', retry); start(); };
        window.addEventListener('pointerdown', retry, { once: true });
      });
    };
    start();
    const stop = () => {
      if (fadeIv) return;
      const from = audio.volume;
      const steps = Math.max(1, Math.round(FADE_MS / 50));
      let i = 0;
      fadeIv = setInterval(() => {
        i++;
        audio.volume = Math.max(0, from * (1 - i / steps));
        if (i >= steps) { clearInterval(fadeIv); audio.pause(); }
      }, 50);
    };
    const endIn = Math.max(0, t0 + dur - nowMs() - FADE_MS);
    const endTimer = setTimeout(stop, endIn);
    return () => {
      alive = false;
      clearTimeout(endTimer);
      if (fadeIv) clearInterval(fadeIv);
      audio.pause();
    };
  }, [spin?.id, spin?.startedAt]);

  useEffect(() => {
    if (!showConfetti) return;
    const id = setTimeout(() => setShowConfetti(false), 4200);
    return () => clearTimeout(id);
  }, [showConfetti]);

  // O giro já grava o ganhador no histórico na hora do clique (pra todo mundo), mas ele só pode APARECER
  // depois que a roleta para — senão entrega o resultado antes do fim. Esconde o giro em andamento.
  const spinFinished = !!spin && spinProgress(spin) >= 1;
  const historyView = history.filter(h => !(spin && h.id === spin.id && !spinFinished));
  // O disco SEMPRE mostra os gomos CONGELADOS do giro (spin.entries) — o mesmo vetor em que o ângulo final foi
  // calculado. Desenhar a lista atual (`entries`) fazia a roleta parar num gomo diferente do sorteado se alguém
  // mexesse nos participantes durante/depois do giro, ou se o PC de quem assistia tivesse a lista desatualizada.
  const wheelEntries = spin?.entries?.length ? spin.entries : entries;
  const poolMudou = !!spin?.entries?.length && entries.map(e => e.id).join('|') !== spin.entries.map(e => e.id).join('|');
  const winnerLabel = spinFinished ? spin.entries?.[spin.winnerIndex]?.label : null;
  const spinning = phase === 'spinning';

  // ── Ações do admin ──────────────────────────────────────────────────
  const persist = async (nextEntries) => {
    const before = entries;
    setEntries(nextEntries); // otimista
    setBusy(true);
    try { await saveRoletaConfig({ entries: nextEntries, spin, history }); }
    catch (e) { setEntries(before); flash('❌ ' + (e.message || 'Erro ao salvar')); }
    setBusy(false);
  };
  const addEntry = () => {
    const label = newLabel.trim();
    if (!label) return;
    if (entries.some(e => e.label.toLowerCase() === label.toLowerCase())) { flash('⚠️ Já tem esse nome/número na roleta'); return; }
    persist([...entries, { id: `p_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, label }]);
    setNewLabel('');
  };
  const removeEntry = (id) => persist(entries.filter(e => e.id !== id));
  const removeAllEntries = async () => {
    if (!entries.length) return;
    if (!window.confirm(`Tirar todos os ${entries.length} participantes da roleta?`)) return;
    await persist([]);
    flash('✅ Roleta esvaziada');
  };
  const addAllColleagues = async () => {
    setBusy(true);
    try {
      let list = team;
      if (!list) {
        const r = await fetch(`${SERVER_URL}/api/team`, { headers: { Authorization: `Bearer ${localStorage.getItem('ch_token') || ''}` } });
        const d = await r.json();
        list = (d.employees || []).filter(e => e.active !== false).map(e => e.name);
        setTeam(list);
      }
      const have = new Set(entries.map(e => e.label.toLowerCase()));
      const novos = list.filter(n => !have.has(n.toLowerCase())).map(n => ({ id: `p_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}${Math.random().toString(36).slice(2, 4)}`, label: n }));
      if (!novos.length) { flash('ℹ️ Todos os colegas já estão na roleta'); setBusy(false); return; }
      await persist([...entries, ...novos]);
      flash(`✅ ${novos.length} colega(s) adicionado(s)`);
    } catch (e) { flash('❌ ' + (e.message || 'Erro ao buscar a equipe')); }
    setBusy(false);
  };
  const loadNumRows = async () => {
    setNumsLoading(true);
    try {
      const byNumero = await fetchAllCaptures();
      const rows = [];
      for (const [num, owners] of Object.entries(byNumero)) {
        const seen = new Set();
        for (const o of owners) {
          if (seen.has(o.player)) continue;
          seen.add(o.player);
          rows.push({ key: `${num}|${o.player}`, numero: Number(num), player: o.player, label: `${num} - ${o.player}` });
        }
      }
      rows.sort((a, b) => a.numero - b.numero || a.player.localeCompare(b.player, 'pt-BR'));
      setNumRows(rows);
    } catch (e) { flash('❌ ' + (e.message || 'Erro ao buscar os números')); }
    setNumsLoading(false);
  };
  const toggleNums = () => {
    const open = !numsOpen;
    setNumsOpen(open);
    if (open) loadNumRows();
  };
  const inWheel = useMemo(() => new Set(entries.map(e => e.label.toLowerCase())), [entries]);
  const numVisible = useMemo(() => {
    const q = numFilter.trim().toLowerCase();
    return q ? numRows.filter(r => r.label.toLowerCase().includes(q)) : numRows;
  }, [numRows, numFilter]);
  // Só o que dá pra adicionar de fato (fora da roleta) entra na seleção em massa.
  const numSelectable = numVisible.filter(r => !inWheel.has(r.label.toLowerCase()));
  const numPickedCount = numRows.filter(r => numPicked.has(r.key) && !inWheel.has(r.label.toLowerCase())).length;
  const toggleNumPick = (key) => setNumPicked(prev => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });
  const pickAllNums = () => setNumPicked(prev => { const n = new Set(prev); numSelectable.forEach(r => n.add(r.key)); return n; });
  const clearNumPicks = () => setNumPicked(new Set());
  // 1 clique: põe na roleta TODOS os que aparecem na lista (respeita o filtro) e ainda não estão nela.
  const addAllNums = async () => {
    const novos = numSelectable.map((r, i) => ({ id: `p_${Date.now().toString(36)}${i}${Math.random().toString(36).slice(2, 5)}`, label: r.label }));
    if (!novos.length) { flash('ℹ️ Não há números novos pra adicionar'); return; }
    await persist([...entries, ...novos]);
    setNumPicked(new Set());
    flash(`✅ ${novos.length} número(s) adicionado(s) à roleta`);
  };
  const addPickedNums = async () => {
    const novos = numRows
      .filter(r => numPicked.has(r.key) && !inWheel.has(r.label.toLowerCase()))
      .map((r, i) => ({ id: `p_${Date.now().toString(36)}${i}${Math.random().toString(36).slice(2, 5)}`, label: r.label }));
    if (!novos.length) { flash('ℹ️ Selecione ao menos um número que ainda não está na roleta'); return; }
    await persist([...entries, ...novos]);
    setNumPicked(new Set());
    flash(`✅ ${novos.length} número(s) adicionado(s)`);
  };

  const doSpin = async () => {
    if (entries.length < 2 || busy) return;
    if (spin && spinProgress(spin) < 1) { flash('⚠️ A roleta já está girando'); return; }
    setBusy(true);
    try {
      await ensureServerClock();
      const rest = restAngleOf({ spin });
      const durationMs = durModo === 'manual' ? Math.round(durSeg * 1000) : duracaoAutoMs(entries.length);
      const s = buildSpin(entries, rest, { durationMs, turns: turnsParaDuracao(durationMs) });
      const winner = s.entries?.[s.winnerIndex];
      // Já entra pro Histórico de Ganhadores na hora do giro (sem foto ainda —
      // o admin anexa depois, num giro já resolvido).
      const nextHistory = [{ id: s.id, label: winner?.label || '?', at: s.startedAt, photoUrl: null, photoPath: null }, ...history].slice(0, HIST_MAX);
      setSpin(s); // otimista — todo mundo (inclusive este PC) já começa a girar na hora
      setHistory(nextHistory);
      await saveRoletaConfig({ entries, spin: s, history: nextHistory });
    } catch (e) { flash('❌ ' + (e.message || 'Erro ao girar')); }
    setBusy(false);
  };
  const doReset = async () => {
    if (!window.confirm('Limpar o resultado e parar a roleta na estaca zero?')) return;
    setBusy(true);
    setSpin(null);
    try { await saveRoletaConfig({ entries, spin: null, history }); }
    catch (e) { flash('❌ ' + (e.message || 'Erro ao limpar')); }
    setBusy(false);
  };

  // ── Histórico de Ganhadores — anexar foto (visível pra todo mundo) ─────
  const triggerUpload = (entryId) => { pendingUploadIdRef.current = entryId; fileInputRef.current?.click(); };
  const uploadHistoryPhoto = async (entryId, file) => {
    setUploadingId(entryId);
    try {
      const old = history.find(h => h.id === entryId);
      const path = `${entryId}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.jpg`;
      const { error: upErr } = await supabase.storage.from('roleta-sorte').upload(path, file, { contentType: file.type || 'image/jpeg', upsert: false });
      if (upErr) throw upErr;
      const { data: pub } = supabase.storage.from('roleta-sorte').getPublicUrl(path);
      const nextHistory = history.map(h => h.id === entryId ? { ...h, photoUrl: pub.publicUrl, photoPath: path } : h);
      setHistory(nextHistory);
      await saveRoletaConfig({ entries, spin, history: nextHistory });
      if (old?.photoPath) { try { await supabase.storage.from('roleta-sorte').remove([old.photoPath]); } catch { /* já foi trocada; falha ao apagar a antiga não é crítica */ } }
      flash('✅ Foto adicionada ao histórico!');
    } catch (e) { flash('❌ ' + (e.message || 'Erro ao enviar a foto')); }
    setUploadingId(null);
  };
  /* Adicionar ganhador à mão (com foto): entra ordenado por data, do mais recente ao mais antigo. */
  const fecharAdd = () => { setAddOpen(false); setAddNome(''); setAddFile(null); setAddData(new Date().toISOString().slice(0, 10)); };
  const addWinner = async () => {
    const nome = addNome.trim();
    if (!nome || addBusy) return;
    setAddBusy(true);
    try {
      const id = `m_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      let photoUrl = null, photoPath = null;
      if (addFile) {
        photoPath = `${id}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}.jpg`;
        const { error: upErr } = await supabase.storage.from('roleta-sorte').upload(photoPath, addFile, { contentType: addFile.type || 'image/jpeg', upsert: false });
        if (upErr) throw upErr;
        photoUrl = supabase.storage.from('roleta-sorte').getPublicUrl(photoPath).data.publicUrl;
      }
      const hoje = new Date().toISOString().slice(0, 10);
      const at = addData && addData !== hoje ? new Date(`${addData}T12:00:00`).toISOString() : new Date().toISOString();
      const nextHistory = [{ id, label: nome, at, photoUrl, photoPath, manual: true }, ...history]
        .sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, HIST_MAX);
      setHistory(nextHistory);
      await saveRoletaConfig({ entries, spin, history: nextHistory });
      flash('✅ Ganhador adicionado ao histórico!');
      fecharAdd();
    } catch (e) { flash('❌ ' + (e.message || 'Erro ao adicionar o ganhador')); }
    setAddBusy(false);
  };
  const removeWinner = async (id) => {
    const h = history.find(x => x.id === id);
    if (!h || !window.confirm(`Remover "${h.label}" do histórico de ganhadores?`)) return;
    const nextHistory = history.filter(x => x.id !== id);
    setHistory(nextHistory);
    try {
      await saveRoletaConfig({ entries, spin, history: nextHistory });
      if (h.photoPath) { try { await supabase.storage.from('roleta-sorte').remove([h.photoPath]); } catch { /* foto órfã não é crítica */ } }
      flash('✅ Ganhador removido.');
    } catch (e) { flash('❌ ' + (e.message || 'Erro ao remover')); }
  };
  const onHistoryFileChosen = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const entryId = pendingUploadIdRef.current;
    pendingUploadIdRef.current = null;
    if (!file || !entryId) return;
    if (!file.type.startsWith('image/')) { flash('⚠️ Escolha um arquivo de imagem'); return; }
    uploadHistoryPhoto(entryId, file);
  };
  // Avisa geral: manda um toast (só dentro do app — sem notificação de
  // desktop) pra quem estiver com o Portal aberto, com um botão que leva
  // direto pra esta aba. Não precisa de ninguém já estar girando — dá pra
  // usar antes, pra chamar todo mundo pra assistir.
  const [notifying, setNotifying] = useState(false);
  const doNotify = async () => {
    setNotifying(true);
    try {
      await notifyRoletaPing('A Roleta da Sorte está rolando no Portal — vem ver!');
      flash('✅ Aviso enviado pra quem está no Portal agora!');
    } catch (e) { flash('❌ ' + (e.message || 'Erro ao avisar')); }
    setNotifying(false);
  };

  // No desktop a roleta fica na parte ESQUERDA do palco e encolhe junto com ele, pra
  // nunca cobrir o mascote do Uniko (canto inferior direito da arte de fundo). Ela
  // ocupa no máximo ~58% da largura do palco; a arte é ancorada embaixo/à direita, então
  // o mascote sempre ocupa os ~30% finais. No celular fica centralizada e a arte ganha
  // uma faixa extra embaixo (paddingBottom) onde o mascote aparece sem ficar sob a roleta.
  const wheelSize = isMobile ? (entries.length > 30 ? 340 : 300) : Math.max(320, Math.min(entries.length > 30 ? 680 : 560, Math.round(stageW * 0.58) - 22));
  const inpSt = { flex: 1, minWidth: 160, padding: '10px 14px', borderRadius: 11, border: `1.5px solid ${T.border}`,
    background: T.surfaceSub || 'rgba(0,0,0,.04)', fontSize: 13, color: T.text, fontFamily: 'var(--font-body)',
    outline: 'none', boxSizing: 'border-box' };

  return (
    <div style={{ maxWidth: 1360, margin: '0 auto' }}>
      <style>{`
        @keyframes roletaBulb { 0%,100%{opacity:.25;transform:scale(.7)} 50%{opacity:1;transform:scale(1.2)} }
        @keyframes roletaPointer { 0%,100%{transform:translateX(-50%) translateY(0)} 50%{transform:translateX(-50%) translateY(4px)} }
        @keyframes roletaHubShine { 0%,100%{filter:brightness(1)} 50%{filter:brightness(1.4)} }
        @keyframes roletaConfetti { 0%{transform:translateY(0) rotate(0deg);opacity:1} 100%{transform:translateY(420px) rotate(640deg);opacity:0} }
        @keyframes roletaWinnerPop { 0%{transform:scale(.6);opacity:0} 65%{transform:scale(1.08);opacity:1} 100%{transform:scale(1)} }
        @keyframes roletaTwinkle { 0%,100%{opacity:.15;transform:scale(.6)} 50%{opacity:1;transform:scale(1)} }
        @keyframes roletaShoot {
          0%{transform:translate(0,0) rotate(-32deg);opacity:0}
          4%{opacity:1} 14%{opacity:0}
          100%{transform:translate(-320px,200px) rotate(-32deg);opacity:0}
        }
      `}</style>

      <div style={{ marginBottom: 20 }}>
        <div style={{ fontFamily: 'var(--font-brand)', fontSize: 22, fontWeight: 800, color: T.text, letterSpacing: '.02em' }}>Roleta da Sorte</div>
        <div style={{ fontSize: 13, color: T.textT, marginTop: 3 }}>
          {isAdmin
            ? 'Monte a roleta e gire — todo mundo no Portal acompanha ao vivo, no mesmo instante.'
            : 'Sorteio ao vivo do RH. Fique de olho: quando alguém girar, a roleta se move sozinha aqui também.'}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: isMobile ? 'column' : 'row', gap: 20, alignItems: 'flex-start' }}>
      <div style={{ flex: '1 1 auto', minWidth: 0, width: '100%' }}>
      {/* Palco da roleta — arte de fundo espacial (de propósito fixa, não segue o
          tema claro/escuro do resto do Portal). O degradê escuro embaixo da imagem
          é só o fallback enquanto ela carrega. */}
      <div ref={stageRef} style={{ position: 'relative', borderRadius: 24,
        padding: isMobile ? '32px 12px 200px' : '48px 20px',
        background: `url(${roletaFundo}) right bottom / cover no-repeat, radial-gradient(120% 90% at 50% 0%, #182849 0%, #0e1730 45%, #060a18 100%)`,
        border: '1px solid rgba(255,255,255,.08)', boxShadow: '0 20px 60px rgba(0,0,0,.35)',
        display: 'flex', flexDirection: 'column', alignItems: isMobile ? 'center' : 'flex-start', gap: 22, overflow: 'hidden' }}>
        <Starfield/>
        {/* Coluna da roleta (+ textos de resultado): centralizada no celular, à esquerda no desktop */}
        <div style={{ position: 'relative', zIndex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 22,
          alignSelf: isMobile ? 'center' : 'flex-start', marginLeft: isMobile ? 0 : '1%' }}>
        {!loaded ? (
          <div style={{ position: 'relative', zIndex: 1, width: wheelSize, height: wheelSize, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div style={{ width: 30, height: 30, borderRadius: '50%', border: `3px solid ${T.gold}`, borderTopColor: 'transparent', animation: 'spin .7s linear infinite' }}/>
          </div>
        ) : (
          <div style={{ position: 'relative', zIndex: 1 }}>
            <Wheel entries={wheelEntries} angle={angle} phase={phase} size={wheelSize} gold={T.gold}/>
          </div>
        )}

        {loaded && entries.length === 0 && (
          <div style={{ position: 'relative', zIndex: 1, textAlign: 'center' }}>
            <div style={{ fontSize: isMobile ? 17 : 20, fontWeight: 800, color: '#fff', fontFamily: 'var(--font-brand)', letterSpacing: '.01em' }}>
              Aguardando o RH montar a roleta…
            </div>
            <div style={{ fontSize: 12.5, color: 'rgba(255,255,255,.6)', marginTop: 5 }}>
              Assim que alguém adicionar participantes, ela aparece aqui.
            </div>
          </div>
        )}

        {winnerLabel && (
          <div style={{ position: 'relative', zIndex: 1, animation: 'roletaWinnerPop .5s cubic-bezier(.2,1.4,.4,1)', textAlign: 'center',
            padding: '14px 28px', borderRadius: 16, background: `linear-gradient(135deg,${T.gold},${T.goldL || T.gold}cc)`,
            boxShadow: `0 10px 30px ${T.goldLine || T.gold}55`, color: '#fff' }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', opacity: .85 }}>🎉 Ganhou a roleta</div>
            <div style={{ fontSize: 22, fontWeight: 900, fontFamily: 'var(--font-brand)', marginTop: 2 }}>{winnerLabel}</div>
          </div>
        )}
        {isAdmin && poolMudou && !spinning && (
          <div style={{ position: 'relative', zIndex: 1, maxWidth: 420, textAlign: 'center', fontSize: 11.5, lineHeight: 1.5, color: '#ffd873', fontFamily: 'var(--font-body)' }}>
            A roleta mostra o último sorteio. As mudanças na lista de participantes entram no próximo giro.
          </div>
        )}
        {spinning && (
          <div style={{ position: 'relative', zIndex: 1, fontSize: 13, fontWeight: 700, color: '#fff', fontFamily: 'var(--font-body)' }}>Girando… 🎲</div>
        )}
        </div>

        {showConfetti && <Confetti seed={spin?.id}/>}
      </div>

      {/* Painel do admin */}
      {isAdmin && (
        <div style={{ marginTop: 18, padding: '20px 22px', borderRadius: 13, background: T.surface, border: `1px solid ${T.border}`,
          boxShadow: T.shM, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <div style={{ fontFamily: 'var(--font-brand)', fontSize: 16, fontWeight: 700, color: T.text }}>⚙️ Configurar a roleta</div>
            <div style={{ fontSize: 12, color: T.textS, marginTop: 3 }}>Adicione números, nomes de colaboradores ou qualquer rótulo — cada um vira um gomo da roleta.</div>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input value={newLabel} onChange={e => setNewLabel(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') addEntry(); }}
              placeholder="Ex.: 42, ou o nome de alguém..." style={inpSt}/>
            <button onClick={addEntry} disabled={busy || !newLabel.trim()}
              style={{ padding: '10px 18px', borderRadius: 10, border: 'none', cursor: 'pointer',
                background: `linear-gradient(135deg,${T.gold},${T.goldL || T.gold}cc)`, color: '#fff', fontWeight: 700,
                fontSize: 13, fontFamily: 'var(--font-body)', opacity: (busy || !newLabel.trim()) ? .6 : 1 }}>
              + Adicionar
            </button>
            <button onClick={addAllColleagues} disabled={busy}
              style={{ padding: '10px 16px', borderRadius: 10, cursor: 'pointer', border: `1px solid ${T.border}`,
                background: 'transparent', color: T.textS, fontWeight: 700, fontSize: 12.5, fontFamily: 'var(--font-body)', opacity: busy ? .6 : 1 }}>
              + Todos os colegas
            </button>
            <button onClick={toggleNums} disabled={busy}
              style={{ padding: '10px 16px', borderRadius: 10, cursor: 'pointer', border: `1px solid ${numsOpen ? T.gold : T.border}`,
                background: numsOpen ? `${T.gold}22` : 'transparent', color: numsOpen ? T.gold : T.textS, fontWeight: 700, fontSize: 12.5,
                fontFamily: 'var(--font-body)', opacity: busy ? .6 : 1 }}>
              🔢 Números dos colaboradores
            </button>
          </div>

          {numsOpen && (
            <div style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: 14, background: T.surfaceSub || 'rgba(0,0,0,.03)',
              display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 12, color: T.textS }}>
                Números que cada colaborador tem na coleção do Capture o Número. Marque os que entram no sorteio — cada um vira um gomo
                no formato <b>21 - Nome</b>.
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input value={numFilter} onChange={e => setNumFilter(e.target.value)} placeholder="Filtrar por número ou nome…" style={inpSt}/>
                <button onClick={pickAllNums} disabled={!numSelectable.length}
                  style={{ padding: '9px 14px', borderRadius: 10, cursor: 'pointer', border: `1px solid ${T.border}`, background: 'transparent',
                    color: T.text, fontWeight: 700, fontSize: 12.5, fontFamily: 'var(--font-body)', opacity: numSelectable.length ? 1 : .5 }}>
                  Selecionar todos{numFilter.trim() ? ' (filtrados)' : ''}
                </button>
                <button onClick={addAllNums} disabled={busy || !numSelectable.length}
                  style={{ padding: '9px 14px', borderRadius: 10, border: 'none', cursor: 'pointer',
                    background: `linear-gradient(135deg,${T.gold},${T.goldL || T.gold}cc)`, color: '#fff', fontWeight: 800, fontSize: 12.5,
                    fontFamily: 'var(--font-body)', opacity: (busy || !numSelectable.length) ? .55 : 1 }}>
                  + Adicionar todos à roleta{numFilter.trim() ? ' (filtrados)' : ''} ({numSelectable.length})
                </button>
                <button onClick={clearNumPicks} disabled={!numPicked.size}
                  style={{ padding: '9px 14px', borderRadius: 10, cursor: 'pointer', border: `1px solid ${T.border}`, background: 'transparent',
                    color: T.textS, fontWeight: 700, fontSize: 12.5, fontFamily: 'var(--font-body)', opacity: numPicked.size ? 1 : .5 }}>
                  Limpar seleção
                </button>
                <button onClick={loadNumRows} disabled={numsLoading} title="Recarregar da coleção"
                  style={{ padding: '9px 12px', borderRadius: 10, cursor: 'pointer', border: `1px solid ${T.border}`, background: 'transparent',
                    color: T.textS, fontWeight: 700, fontSize: 12.5, fontFamily: 'var(--font-body)' }}>↻</button>
              </div>

              {numsLoading ? (
                <div style={{ fontSize: 12.5, color: T.textT, padding: '8px 0' }}>Carregando números…</div>
              ) : numVisible.length === 0 ? (
                <div style={{ fontSize: 12.5, color: T.textT, padding: '8px 0' }}>
                  {numRows.length ? 'Nada encontrado com esse filtro.' : 'Ninguém capturou nenhum número ainda.'}
                </div>
              ) : (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, maxHeight: 260, overflowY: 'auto', padding: 2 }}>
                  {numVisible.map(r => {
                    const already = inWheel.has(r.label.toLowerCase());
                    const on = numPicked.has(r.key) && !already;
                    return (
                      <button key={r.key} onClick={() => !already && toggleNumPick(r.key)} disabled={already}
                        title={already ? 'Já está na roleta' : (on ? 'Clique pra desmarcar' : 'Clique pra marcar')}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 999, fontSize: 12,
                          fontWeight: 700, fontFamily: 'var(--font-body)', cursor: already ? 'default' : 'pointer',
                          border: `1.5px solid ${on ? T.gold : T.border}`,
                          background: on ? `${T.gold}33` : 'transparent',
                          color: already ? T.textT : T.text, opacity: already ? .55 : 1 }}>
                        <span style={{ width: 13, height: 13, borderRadius: 4, border: `1.5px solid ${on ? T.gold : T.textT}`, background: on ? T.gold : 'transparent',
                          color: '#fff', fontSize: 10, lineHeight: '10px', textAlign: 'center' }}>{(on || already) ? '✓' : ''}</span>
                        {r.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <button onClick={addPickedNums} disabled={busy || !numPickedCount}
                  style={{ padding: '10px 18px', borderRadius: 10, border: 'none', cursor: 'pointer',
                    background: `linear-gradient(135deg,${T.gold},${T.goldL || T.gold}cc)`, color: '#fff', fontWeight: 700,
                    fontSize: 13, fontFamily: 'var(--font-body)', opacity: (busy || !numPickedCount) ? .6 : 1 }}>
                  + Adicionar {numPickedCount ? `${numPickedCount} selecionado(s)` : 'selecionados'} à roleta
                </button>
                <span style={{ fontSize: 11.5, color: T.textT }}>{numRows.length} número(s) no total · os já adicionados aparecem esmaecidos</span>
              </div>
            </div>
          )}

          {entries.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <span style={{ fontSize: 12, color: T.textS, fontWeight: 600 }}>{entries.length} participante(s) na roleta</span>
              <button onClick={removeAllEntries} disabled={busy}
                style={{ padding: '6px 12px', borderRadius: 9, cursor: 'pointer', border: `1px solid ${T.danger || '#C04050'}55`,
                  background: 'transparent', color: T.danger || '#C04050', fontWeight: 700, fontSize: 12, fontFamily: 'var(--font-body)',
                  opacity: busy ? .5 : 1 }}>
                Remover todos
              </button>
            </div>
          )}

          {entries.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
              {entries.map((e, i) => (
                <span key={e.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 6px 5px 11px',
                  borderRadius: 999, fontSize: 12, fontWeight: 700, color: '#fff', background: segColor(i, entries.length) }}>
                  {e.label}
                  <button onClick={() => removeEntry(e.id)} title="Remover"
                    style={{ width: 16, height: 16, borderRadius: '50%', border: 'none', background: 'rgba(0,0,0,.25)',
                      color: '#fff', cursor: 'pointer', fontSize: 11, lineHeight: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>×</button>
                </span>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', borderTop: `1px solid ${T.border}`, paddingTop: 14 }}>
            <span style={{ fontSize: 12.5, fontWeight: 800, color: T.text }}>Duração do giro:</span>
            {['auto', 'manual'].map(m => (
              <button key={m} onClick={() => setDurModo(m)} disabled={spinning}
                style={{ padding: '6px 14px', borderRadius: 999, cursor: 'pointer', fontSize: 12.5, fontWeight: 700, fontFamily: 'var(--font-body)',
                  border: `1px solid ${durModo === m ? T.gold : T.border}`, background: durModo === m ? `${T.gold}22` : 'transparent', color: durModo === m ? T.gold : T.textT }}>
                {m === 'auto' ? `Automática (${Math.round(duracaoAutoMs(entries.length) / 1000)}s)` : 'Escolher segundos'}
              </button>
            ))}
            {durModo === 'manual' && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <input type="number" min={DUR_MIN_S} max={DUR_MAX_S} value={durSeg} disabled={spinning}
                  onChange={e => setDurSeg(Math.min(DUR_MAX_S, Math.max(DUR_MIN_S, Number(e.target.value) || DUR_MIN_S)))}
                  style={{ width: 70, padding: '6px 8px', borderRadius: 8, border: `1px solid ${T.border}`, background: T.surfaceInput || 'transparent', color: T.text, fontSize: 13, fontWeight: 700 }} />
                <span style={{ fontSize: 12.5, color: T.textT }}>segundos ({DUR_MIN_S}–{DUR_MAX_S})</span>
              </span>
            )}
            <span style={{ flexBasis: '100%', fontSize: 11, color: T.textT, lineHeight: 1.5 }}>
              A duração é só suspense: o vencedor é sorteado por igual entre todos (1 chance em {Math.max(entries.length, 1)} pra cada um) antes da roleta começar a girar, então um tempo maior ou menor não favorece ninguém.
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', paddingTop: 2 }}>
            <button onClick={doSpin} disabled={busy || entries.length < 2 || spinning}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 9, padding: '12px 26px', borderRadius: 12, border: 'none', cursor: 'pointer',
                background: `linear-gradient(135deg,${T.gold},${T.goldL || T.gold}cc)`, color: '#fff', fontWeight: 800,
                fontSize: 14.5, fontFamily: 'var(--font-body)', boxShadow: `0 4px 16px ${T.goldLine || T.gold}44`,
                opacity: (busy || entries.length < 2 || spinning) ? .55 : 1 }}>
              <WheelIcon size={18} color="#fff" strokeWidth={2}/>
              Girar a roleta!
            </button>
            <button onClick={doNotify} disabled={notifying}
              title="Manda um aviso dentro do app pra quem estiver com o Portal aberto — sem notificação de desktop"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '10px 18px', borderRadius: 10, cursor: 'pointer',
                border: `1px solid ${T.border}`, background: T.surfaceSub || 'rgba(0,0,0,.04)', color: T.text, fontWeight: 700,
                fontSize: 12.5, fontFamily: 'var(--font-body)', opacity: notifying ? .55 : 1 }}>
              <BellIcon size={16} color={T.text}/>
              {notifying ? 'Avisando…' : 'Avisar todo mundo'}
            </button>
            <button onClick={doReset} disabled={busy || !spin}
              style={{ padding: '10px 16px', borderRadius: 10, cursor: 'pointer', border: `1px solid ${T.danger || '#C04050'}55`,
                background: 'transparent', color: T.danger || '#C04050', fontWeight: 700, fontSize: 12.5, fontFamily: 'var(--font-body)',
                opacity: (busy || !spin) ? .5 : 1 }}>
              Limpar resultado
            </button>
            {entries.length < 2 && <span style={{ fontSize: 12, color: T.textT }}>Adicione pelo menos 2 participantes pra poder girar.</span>}
            {msg && <span style={{ fontSize: 13, color: msg.startsWith('✅') || msg.startsWith('ℹ️') ? (T.success || '#3a9') : '#C04050', fontWeight: 600 }}>{msg}</span>}
          </div>

          <div style={{ fontSize: 11, color: T.textT, lineHeight: 1.6 }}>
            ℹ️ O giro aparece na hora pra todo mundo no Portal, mesmo quem estiver com a aba aberta em outro computador. Editar a lista não mexe num giro já em andamento — só vale pro próximo.
          </div>
        </div>
      )}
      </div>

      {/* Histórico de Ganhadores — foto grande do último ganhador + lista
          completa. Visível pra todo mundo; só o admin consegue anexar foto,
          mas a foto fica salva pra sempre nesse giro (bucket público). */}
      <div style={{ width: isMobile ? '100%' : 340, flexShrink: 0, borderRadius: 13, background: T.surface,
        border: `1px solid ${T.border}`, boxShadow: T.shM, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{ padding: '16px 18px 12px', display: 'flex', alignItems: 'center', gap: 8 }}>
          <TrophyIcon size={18} color={T.gold}/>
          <div>
            <div style={{ fontFamily: 'var(--font-brand)', fontSize: 15, fontWeight: 700, color: T.text }}>Histórico de Ganhadores</div>
            <div style={{ fontSize: 11.5, color: T.textS, marginTop: 2 }}>Clique numa foto pra ver ela completa.</div>
          </div>
        </div>

        <div style={{ padding: '0 18px 16px' }}>
          {isAdmin && (
            <button onClick={() => setAddOpen(true)}
              style={{ width: '100%', marginBottom: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7,
                padding: '9px 12px', borderRadius: 10, cursor: 'pointer', border: `1px dashed ${T.gold}`, background: `${T.gold}14`,
                color: T.gold, fontWeight: 800, fontSize: 12.5, fontFamily: 'var(--font-body)' }}>
              + Adicionar ganhador
            </button>
          )}
          {historyView.length === 0 ? (
            <div style={{ borderRadius: 14, border: `1px dashed ${T.border}`, padding: '26px 12px', textAlign: 'center' }}>
              <div style={{ fontSize: 12.5, color: T.textT }}>Ninguém ganhou ainda — o primeiro giro entra aqui.</div>
            </div>
          ) : (
            <div>
              <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: T.textT, marginBottom: 8 }}>
                Último ganhador
              </div>
              <WinnerCard big h={historyView[0]} isAdmin={isAdmin} uploading={uploadingId === historyView[0].id}
                onOpen={setLightboxUrl} onUpload={triggerUpload} onRemove={removeWinner}/>
              {historyView.length > 1 && (
                <>
                  <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: T.textT, margin: '14px 0 8px' }}>
                    Anteriores
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    {historyView.slice(1, 5).map(h => (
                      <WinnerCard key={h.id} h={h} isAdmin={isAdmin} uploading={uploadingId === h.id}
                        onOpen={setLightboxUrl} onUpload={triggerUpload} onRemove={removeWinner}/>
                    ))}
                  </div>
                </>
              )}
              {historyView.length > 5 && (
                <button onClick={() => setAllOpen(true)}
                  style={{ marginTop: 12, width: '100%', padding: '10px 12px', borderRadius: 10, cursor: 'pointer', border: `1px solid ${T.border}`,
                    background: T.surfaceSub || 'rgba(0,0,0,.04)', color: T.text, fontWeight: 800, fontSize: 12.5, fontFamily: 'var(--font-body)' }}>
                  Visualizar todos os ganhadores ({historyView.length})
                </button>
              )}
            </div>
          )}
        </div>

        <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={onHistoryFileChosen}/>
      </div>
      </div>

      {/* Tela grande: TODOS os ganhadores, do mais recente ao mais antigo */}
      {allOpen && (
        <div onClick={() => setAllOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 250, background: 'rgba(6,6,10,.82)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ width: 'min(1120px, 96vw)', maxHeight: '92vh', display: 'flex', flexDirection: 'column',
            borderRadius: 18, background: T.surface, border: `1px solid ${T.border}`, boxShadow: '0 24px 70px rgba(0,0,0,.6)', overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '16px 20px', borderBottom: `1px solid ${T.border}` }}>
              <TrophyIcon size={22} color={T.gold}/>
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: 'var(--font-brand)', fontSize: 18, fontWeight: 800, color: T.text }}>Histórico de Ganhadores</div>
                <div style={{ fontSize: 12, color: T.textS }}>{historyView.length} ganhadores · do mais recente ao mais antigo</div>
              </div>
              {isAdmin && (
                <button onClick={() => setAddOpen(true)}
                  style={{ padding: '8px 14px', borderRadius: 10, cursor: 'pointer', border: `1px dashed ${T.gold}`, background: `${T.gold}14`, color: T.gold, fontWeight: 800, fontSize: 12.5 }}>
                  + Adicionar ganhador
                </button>
              )}
              <button onClick={() => setAllOpen(false)}
                style={{ width: 36, height: 36, borderRadius: '50%', border: 'none', cursor: 'pointer', background: T.surfaceSub || 'rgba(0,0,0,.08)', color: T.text, fontSize: 18 }}>×</button>
            </div>
            <div ref={allScrollRef} style={{ overflowY: 'auto', padding: 20, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 14 }}>
              {historyView.map((h, i) => (
                <div key={h.id} style={{ position: 'relative' }}>
                  <span style={{ position: 'absolute', top: 8, left: 8, zIndex: 2, minWidth: 24, padding: '2px 7px', borderRadius: 999, background: 'rgba(0,0,0,.6)',
                    color: '#fff', fontSize: 11, fontWeight: 800, textAlign: 'center' }}>#{i + 1}</span>
                  <WinnerCard h={h} isAdmin={isAdmin} uploading={uploadingId === h.id} onOpen={setLightboxUrl} onUpload={triggerUpload} onRemove={removeWinner} imageRoot={allScrollRef}/>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Adicionar ganhador (admin): nome + data + foto */}
      {addOpen && (
        <div onClick={fecharAdd} style={{ position: 'fixed', inset: 0, zIndex: 280, background: 'rgba(6,6,10,.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ width: 'min(420px, 94vw)', borderRadius: 16, background: T.surface, border: `1px solid ${T.border}`, padding: 20, boxShadow: '0 20px 60px rgba(0,0,0,.5)' }}>
            <div style={{ fontFamily: 'var(--font-brand)', fontSize: 17, fontWeight: 800, color: T.text, marginBottom: 14 }}>Adicionar ganhador</div>
            <label style={{ fontSize: 11.5, fontWeight: 700, color: T.textT }}>Nome / número</label>
            <input value={addNome} onChange={e => setAddNome(e.target.value)} maxLength={40} autoFocus onKeyDown={e => e.key === 'Enter' && addWinner()}
              style={{ width: '100%', margin: '4px 0 12px', padding: '9px 12px', borderRadius: 9, border: `1px solid ${T.border}`, background: T.surfaceInput || 'transparent', color: T.text, fontSize: 14 }} />
            <label style={{ fontSize: 11.5, fontWeight: 700, color: T.textT }}>Data em que ganhou</label>
            <input type="date" value={addData} onChange={e => setAddData(e.target.value)}
              style={{ width: '100%', margin: '4px 0 12px', padding: '9px 12px', borderRadius: 9, border: `1px solid ${T.border}`, background: T.surfaceInput || 'transparent', color: T.text, fontSize: 14 }} />
            <label style={{ fontSize: 11.5, fontWeight: 700, color: T.textT }}>Foto</label>
            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, margin: '4px 0 14px', minHeight: 110, borderRadius: 12, cursor: 'pointer', overflow: 'hidden',
              border: `1px dashed ${T.border}`, background: addPreview ? `center/cover no-repeat url(${addPreview})` : (T.surfaceSub || 'rgba(0,0,0,.04)'), color: T.textT, fontSize: 12.5, fontWeight: 700 }}>
              {!addPreview && <><CameraIcon size={18} color={T.textT}/> Escolher foto</>}
              <input type="file" accept="image/*" style={{ display: 'none' }}
                onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f && f.type.startsWith('image/')) setAddFile(f); }} />
            </label>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              <button onClick={fecharAdd} style={{ padding: '9px 16px', borderRadius: 10, cursor: 'pointer', border: `1px solid ${T.border}`, background: 'transparent', color: T.text, fontWeight: 700, fontSize: 13 }}>Cancelar</button>
              <button onClick={addWinner} disabled={!addNome.trim() || addBusy}
                style={{ padding: '9px 18px', borderRadius: 10, cursor: addNome.trim() && !addBusy ? 'pointer' : 'not-allowed', border: 'none', color: '#fff', fontWeight: 800, fontSize: 13,
                  background: `linear-gradient(135deg,${T.gold},${T.goldL || T.gold}cc)`, opacity: addNome.trim() && !addBusy ? 1 : .55 }}>
                {addBusy ? 'Salvando…' : 'Adicionar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lightbox — foto do histórico em tamanho grande */}
      {lightboxUrl && (
        <div onClick={() => setLightboxUrl(null)} style={{ position: 'fixed', inset: 0, zIndex: 320,
          background: 'rgba(6,6,10,.88)', display: 'flex', alignItems: 'center', justifyContent: 'center',
          padding: 24, cursor: 'zoom-out' }}>
          <img src={lightboxUrl} alt="" onClick={e => e.stopPropagation()}
            style={{ maxWidth: '92vw', maxHeight: '86vh', borderRadius: 14, boxShadow: '0 20px 60px rgba(0,0,0,.6)' }}/>
          <button onClick={() => setLightboxUrl(null)}
            style={{ position: 'absolute', top: 18, right: 18, width: 38, height: 38, borderRadius: '50%', border: 'none',
              cursor: 'pointer', background: 'rgba(255,255,255,.14)', color: '#fff', fontSize: 18, lineHeight: 1 }}>×</button>
        </div>
      )}
    </div>
  );
};

export { TabRoletaSorte, WheelIcon };
