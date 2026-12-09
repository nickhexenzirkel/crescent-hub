import React, { useEffect, useMemo, useRef, useState } from 'react';
import { T } from '../../contexts/theme';
import { useIsMobile } from '../../hooks/useIsMobile';
import { normalizePaintWord, loadPaintDrawing, loadPaintDrawings, savePaintDrawing, savePaintImage } from '../../shared/unikoPaintDrawings';
import { UNIKO_PAINT_THEMES } from '../central-colaborador/tabs/TabUnikoPaint';

const CANVAS_WIDTH = 1000;
const CANVAS_HEIGHT = 625;
const COLORS = ['#172235', '#2864A8', '#E74C70', '#F3A712', '#2D9D78', '#8D5BD6', '#FFFFFF'];
const OPENVERSE_BULK_KEY = 'uniko-paint-openverse-bulk-v1';
const OPENVERSE_LICENSES = new Set(['cc0', 'pdm', 'by']);

const buscarOpenverse = async (query, pageSize = 8) => {
  const url = new URL('https://api.openverse.org/v1/images/');
  url.searchParams.set('q', query);
  url.searchParams.set('license', 'cc0,pdm,by');
  url.searchParams.set('category', 'illustration');
  url.searchParams.set('page_size', String(pageSize));
  const response = await fetch(url.toString(), { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    const error = new Error(response.status === 429
      ? 'O limite diário de buscas do Openverse foi atingido.'
      : `Openverse respondeu ${response.status}.`);
    error.status = response.status;
    throw error;
  }
  const data = await response.json();
  return (data.results || []).filter(item =>
    OPENVERSE_LICENSES.has(item.license) && /^https:\/\//i.test(item.thumbnail || '')
    && /^https:\/\//i.test(item.foreign_landing_url || '')
    && (item.license !== 'by' || (!!item.attribution && /^https:\/\//i.test(item.license_url || ''))));
};

const imagemLicenciada = (item, word) => ({
  imageUrl: item.thumbnail,
  sourceUrl: item.foreign_landing_url,
  title: item.title || word,
  creator: item.creator || '',
  creatorUrl: item.creator_url || '',
  license: item.license,
  licenseVersion: item.license_version || '',
  licenseUrl: item.license_url || '',
  provider: item.provider || item.source || 'Openverse',
  attribution: item.attribution || '',
});

const UnikoPaintTab = ({ cardBg }) => {
  const themeInicial = UNIKO_PAINT_THEMES.find(item => item.id !== 'geral') || UNIKO_PAINT_THEMES[0];
  const [themeId, setThemeId] = useState(themeInicial?.id || 'geral');
  const theme = UNIKO_PAINT_THEMES.find(item => item.id === themeId) || themeInicial;
  const [word, setWord] = useState(theme?.words[0] || '');
  const [recording, setRecording] = useState(false);
  const [actions, setActions] = useState([]);
  const [drawings, setDrawings] = useState({});
  const [loadingWord, setLoadingWord] = useState(true);
  const [loadingDrawings, setLoadingDrawings] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [color, setColor] = useState(COLORS[0]);
  const [thickness, setThickness] = useState(7);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [imageQuery, setImageQuery] = useState(`${word} illustration`);
  const [imageCandidates, setImageCandidates] = useState([]);
  const [searchingImages, setSearchingImages] = useState(false);
  const [savingImageId, setSavingImageId] = useState('');
  const [imageSearchError, setImageSearchError] = useState('');
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkStatus, setBulkStatus] = useState('');
  const [bulkCheckpoint, setBulkCheckpoint] = useState(null);
  const isMobile = useIsMobile();
  const canvasRef = useRef(null);
  const strokeRef = useRef(null);
  const actionsRef = useRef([]);
  const imageSearchRequest = useRef(0);
  const cancelBulkRef = useRef(false);
  const bulkRunningRef = useRef(false);
  const bg = cardBg || T.surface;
  const dirtyRef = useRef(false);

  const words = useMemo(() => theme?.words || [], [theme]);
  const generalTheme = UNIKO_PAINT_THEMES.find(item => item.id === 'geral');
  const checkpointTheme = UNIKO_PAINT_THEMES.find(item => item.id === bulkCheckpoint?.themeId);
  const savedCount = words.filter(item => drawings[normalizePaintWord(item)]).length;
  const currentKey = normalizePaintWord(word);
  const searchKey = normalizePaintWord(search);
  const filteredWords = words.filter(item => !searchKey || normalizePaintWord(item).includes(searchKey));
  const visibleWords = filteredWords.slice(0, 100);
  const approvedImage = drawings[currentKey]?.kind === 'bot-image' ? drawings[currentKey] : null;

  const renderCanvas = (list) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    list.forEach(action => {
      if (action.t !== 's' || !action.pts?.length) return;
      ctx.beginPath();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = action.w || 1;
      ctx.strokeStyle = action.e ? '#FFFFFF' : action.c;
      ctx.moveTo(action.pts[0].x * CANVAS_WIDTH, action.pts[0].y * CANVAS_HEIGHT);
      action.pts.slice(1).forEach(point => ctx.lineTo(point.x * CANVAS_WIDTH, point.y * CANVAS_HEIGHT));
      if (action.pts.length === 1) {
        ctx.lineTo(action.pts[0].x * CANVAS_WIDTH + 0.1, action.pts[0].y * CANVAS_HEIGHT);
      }
      ctx.stroke();
    });
  };

  useEffect(() => {
    let active = true;
    loadPaintDrawings()
      .then(data => { if (active) setDrawings(current => ({ ...data, ...current })); })
      .catch(error => {
        console.error('[uniko-paint] carregar desenhos registrados:', error);
        if (active) setMessage('Não foi possível carregar os desenhos salvos. Tente novamente.');
      })
      .finally(() => { if (active) setLoadingDrawings(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(OPENVERSE_BULK_KEY);
      if (saved) setBulkCheckpoint(JSON.parse(saved));
    } catch (error) {
      console.error('[uniko-paint] carregar progresso Openverse:', error);
      setBulkStatus('Não foi possível ler o progresso salvo do preenchimento automático.');
    }
  }, []);

  useEffect(() => {
    let active = true;
    imageSearchRequest.current += 1;
    setImageQuery(`${word} illustration`);
    setImageCandidates([]);
    setImageSearchError('');
    setSearchingImages(false);
    setLoadingWord(true);
    actionsRef.current = [];
    setActions([]);
    dirtyRef.current = false;
    setDirty(false);
    loadPaintDrawing(word)
      .then(drawing => {
        if (!active) return;
        const next = drawing?.actions || [];
        actionsRef.current = next;
        setActions(next);
        dirtyRef.current = false;
        setDirty(false);
      })
      .catch(error => {
        console.error('[uniko-paint] carregar desenho:', error);
        if (active) setMessage('Erro ao abrir o desenho salvo. Tente novamente.');
      })
      .finally(() => { if (active) setLoadingWord(false); });
    return () => { active = false; };
  }, [word]);

  useEffect(() => { renderCanvas(actions); }, [actions, recording]);

  const buscarImagens = async () => {
    if (bulkRunningRef.current) return;
    const query = imageQuery.trim();
    if (!query) {
      setImageSearchError('Digite o que deseja pesquisar.');
      return;
    }
    const requestId = ++imageSearchRequest.current;
    setSearchingImages(true);
    setImageSearchError('');
    setImageCandidates([]);
    try {
      const options = await buscarOpenverse(query);
      if (requestId !== imageSearchRequest.current) return;
      setImageCandidates(options);
      if (!options.length) setImageSearchError('Nenhuma ilustração reutilizável foi encontrada. Tente outra busca.');
    } catch (error) {
      if (requestId !== imageSearchRequest.current) return;
      console.error('[uniko-paint] pesquisar imagens Openverse:', error);
      setImageSearchError(`Não foi possível pesquisar imagens: ${error.message || 'erro inesperado.'}`);
    } finally {
      if (requestId === imageSearchRequest.current) setSearchingImages(false);
    }
  };

  const aprovarImagem = async (item) => {
    if (bulkRunningRef.current) return;
    setSavingImageId(item.id);
    setImageSearchError('');
    try {
      const image = imagemLicenciada(item, word);
      await savePaintImage(word, image);
      setDrawings(current => ({ ...current, [currentKey]: { kind: 'bot-image', word, ...image } }));
      setMessage(`Imagem licenciada salva para "${word}". Os bots vão usá-la nas próximas partidas.`);
    } catch (error) {
      console.error('[uniko-paint] salvar imagem licenciada:', error);
      setImageSearchError(`Não foi possível salvar a imagem: ${error.message || 'erro inesperado.'}`);
    } finally {
      setSavingImageId('');
    }
  };

  const preencherTemaAutomaticamente = async (targetTheme) => {
    if (!targetTheme || bulkRunningRef.current) return;
    bulkRunningRef.current = true;
    cancelBulkRef.current = false;
    setBulkRunning(true);
    setBulkStatus('');
    setImageSearchError('');
    setThemeId(targetTheme.id);
    setWord(targetTheme.words[0] || '');
    setRecording(true);

    let checkpoint = null;
    try {
      const stored = localStorage.getItem(OPENVERSE_BULK_KEY);
      checkpoint = stored ? JSON.parse(stored) : null;
    } catch (error) {
      bulkRunningRef.current = false;
      setBulkRunning(false);
      setBulkStatus(`Não foi possível recuperar o progresso salvo: ${error.message || ''}`);
      return;
    }
    const resume = checkpoint?.themeId === targetTheme.id && checkpoint.total === targetTheme.words.length;
    let index = resume ? Math.min(targetTheme.words.length, Math.max(0, Number(checkpoint.nextIndex) || 0)) : 0;
    let found = resume
      ? Number(checkpoint.found) || 0
      : targetTheme.words.filter(currentWord => drawings[normalizePaintWord(currentWord)]?.kind === 'bot-image').length;
    let missing = resume ? Number(checkpoint.missing) || 0 : 0;
    const savedKeys = new Set(Object.keys(drawings).filter(key =>
      drawings[key]?.kind === 'bot-image' || Array.isArray(drawings[key]?.actions)));
    const saveProgress = (nextIndex) => {
      const next = { themeId: targetTheme.id, total: targetTheme.words.length, nextIndex, found, missing };
      localStorage.setItem(OPENVERSE_BULK_KEY, JSON.stringify(next));
      setBulkCheckpoint(next);
    };

    try {
      while (index < targetTheme.words.length) {
        if (cancelBulkRef.current) {
          saveProgress(index);
          setBulkStatus(`Pausado em ${index} de ${targetTheme.words.length}. Clique em retomar para continuar.`);
          return;
        }
        const currentIndex = index;
        const currentWord = targetTheme.words[currentIndex];
        const key = normalizePaintWord(currentWord);
        if (savedKeys.has(key)) {
          index++;
          if (index % 10 === 0 || index === targetTheme.words.length) {
            saveProgress(index);
            setBulkStatus(`Verificando ${index} de ${targetTheme.words.length} · ${found} imagens salvas · ${missing} sem resultado.`);
          }
          continue;
        }
        setBulkStatus(`Buscando ${currentIndex + 1} de ${targetTheme.words.length}: ${currentWord}`);
        const options = await buscarOpenverse(currentWord);
        if (cancelBulkRef.current) {
          saveProgress(currentIndex);
          setBulkStatus(`Pausado em ${currentIndex} de ${targetTheme.words.length}. Clique em retomar para continuar.`);
          return;
        }
        if (options.length) {
          const item = options[0];
          const image = imagemLicenciada(item, currentWord);
          await savePaintImage(currentWord, image);
          savedKeys.add(key);
          setDrawings(current => ({ ...current, [key]: { kind: 'bot-image', word: currentWord, ...image } }));
          found++;
        } else {
          missing++;
        }
        index++;
        saveProgress(index);
        if (index % 10 === 0 || index === targetTheme.words.length) {
          setBulkStatus(`Processando ${index} de ${targetTheme.words.length} · ${found} imagens salvas · ${missing} sem resultado.`);
        }
        if (index < targetTheme.words.length) await new Promise(resolve => setTimeout(resolve, 1300));
      }
      localStorage.removeItem(OPENVERSE_BULK_KEY);
      setBulkCheckpoint(null);
      setBulkStatus(`Concluído: ${found} imagens salvas; ${missing} palavras sem resultado reutilizável.`);
    } catch (error) {
      console.error('[uniko-paint] preenchimento automático Openverse:', error);
      try { saveProgress(index); } catch (saveError) {
        console.error('[uniko-paint] salvar progresso Openverse:', saveError);
      }
      const limite = error.status === 429;
      setBulkStatus(limite
        ? `Limite diário do Openverse atingido em ${index} de ${targetTheme.words.length}. O progresso foi salvo; retome amanhã.`
        : `Preenchimento pausado em ${index} de ${targetTheme.words.length}: ${error.message || 'erro inesperado.'} O progresso foi salvo.`);
    } finally {
      bulkRunningRef.current = false;
      setBulkRunning(false);
    }
  };

  const selecionarTema = (nextId) => {
    const nextTheme = UNIKO_PAINT_THEMES.find(item => item.id === nextId);
    if (!nextTheme) return;
    setThemeId(nextId);
    setWord(nextTheme.words[0] || '');
    setRecording(false);
    setSearch('');
    setMessage('');
  };

  const selecionarPalavra = (nextWord) => {
    if (dirtyRef.current) {
      setMessage('Salve ou descarte o desenho atual antes de trocar de palavra.');
      return;
    }
    setWord(nextWord);
    setMessage('');
  };

  const ponto = (event) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
    };
  };

  const desenharTrecho = (from, to, stroke) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.beginPath();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = stroke.w;
    ctx.strokeStyle = stroke.e ? '#FFFFFF' : stroke.c;
    ctx.moveTo(from.x * CANVAS_WIDTH, from.y * CANVAS_HEIGHT);
    ctx.lineTo(to.x * CANVAS_WIDTH, to.y * CANVAS_HEIGHT);
    ctx.stroke();
  };

  const iniciarTraco = (event) => {
    if (!recording || loadingWord || saving || bulkRunningRef.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = ponto(event);
    const stroke = { t: 's', pts: [point], c: color, w: thickness, e: color === '#FFFFFF' };
    strokeRef.current = stroke;
    desenharTrecho(point, point, stroke);
  };

  const continuarTraco = (event) => {
    const stroke = strokeRef.current;
    if (!stroke) return;
    const next = ponto(event);
    const previous = stroke.pts[stroke.pts.length - 1];
    stroke.pts.push(next);
    desenharTrecho(previous, next, stroke);
  };

  const finalizarTraco = () => {
    const stroke = strokeRef.current;
    if (!stroke) return;
    strokeRef.current = null;
    const next = [...actionsRef.current, stroke];
    actionsRef.current = next;
    setActions(next);
    dirtyRef.current = true;
    setDirty(true);
  };

  const editarAcoes = (next) => {
    if (bulkRunningRef.current) return;
    actionsRef.current = next;
    setActions(next);
    dirtyRef.current = true;
    setDirty(true);
  };

  const salvar = async () => {
    if (bulkRunningRef.current) return;
    setSaving(true);
    setMessage('');
    try {
      await savePaintDrawing(word, actionsRef.current);
      setDrawings(current => ({ ...current, [currentKey]: { word, actions: actionsRef.current } }));
      dirtyRef.current = false;
      setDirty(false);
      setMessage(`Desenho de "${word}" salvo. Os bots já podem usá-lo nas próximas partidas.`);
    } catch (error) {
      console.error('[uniko-paint] salvar desenho:', error);
      setMessage(`Não foi possível salvar: ${error.message || 'erro inesperado.'}`);
    } finally {
      setSaving(false);
    }
  };

  const descartar = () => {
    const next = drawings[currentKey]?.actions || [];
    actionsRef.current = next;
    setActions(next);
    dirtyRef.current = false;
    setDirty(false);
    setMessage('Alterações descartadas.');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ padding: '16px 20px', borderRadius: 13, background: bg, border: `1px solid ${T.border}`, boxShadow: T.shM }}>
        <div style={{ fontFamily: 'var(--font-brand)', fontSize: 18, fontWeight: 700, color: T.text }}>
          Uniko Paint — desenhos dos bots
        </div>
        <div style={{ fontSize: 13, color: T.textS, marginTop: 4 }}>
            Busque imagens licenciadas no Openverse para uma palavra ou preencha um tema automaticamente. Os bots usam imagens salvas; sem imagem ou desenho manual, não geram mais os vetores antigos.
        </div>
      </div>

      <div style={{ padding: 18, borderRadius: 13, background: bg, border: `1px solid ${T.border}`, boxShadow: T.shM }}>
        <div style={{ display: 'flex', alignItems: 'end', flexWrap: 'wrap', gap: 12 }}>
          <label style={{ flex: '1 1 220px', fontSize: 12, fontWeight: 700, color: T.textS }}>
            Tema
            <select value={themeId} onChange={event => selecionarTema(event.target.value)} disabled={dirty || loadingWord || searchingImages || !!savingImageId || bulkRunning}
              style={{ display: 'block', width: '100%', marginTop: 5, padding: '10px 12px', borderRadius: 9, border: `1px solid ${T.border}`, background: T.surface, color: T.text, font: 'inherit' }}>
              {UNIKO_PAINT_THEMES.map(item => <option key={item.id} value={item.id}>{item.emoji} {item.nome}</option>)}
            </select>
          </label>
          <div style={{ fontSize: 12, color: T.textS, paddingBottom: 8 }}>
            {loadingDrawings ? 'Carregando desenhos salvos...' : `${savedCount} de ${words.length} palavras com desenho salvo neste tema`}
          </div>
          {!recording && (
            <button type="button" disabled={loadingWord} onClick={() => setRecording(true)}
              style={{ border: 0, borderRadius: 9, padding: '11px 16px', background: T.gold, color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
              Iniciar modo de registro
            </button>
          )}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
          <button type="button" disabled={bulkRunning || loadingDrawings || dirty || searchingImages || !!savingImageId}
            onClick={() => preencherTemaAutomaticamente(theme)}
            style={{ border: 0, borderRadius: 8, padding: '9px 12px', background: T.gold, color: '#fff', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
            {bulkRunning && bulkCheckpoint?.themeId === themeId ? 'Preenchendo tema...' : 'Preencher tema atual automaticamente'}
          </button>
          {generalTheme && themeId !== 'geral' && (
            <button type="button" disabled={bulkRunning || loadingDrawings || dirty || searchingImages || !!savingImageId}
              onClick={() => preencherTemaAutomaticamente(generalTheme)}
              style={{ border: `1px solid ${T.gold}`, borderRadius: 8, padding: '9px 12px', background: 'transparent', color: T.gold, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
              Preencher Geral automaticamente ({generalTheme.words.length})
            </button>
          )}
          {bulkRunning && <button type="button" onClick={() => { cancelBulkRef.current = true; }}
            style={{ border: `1px solid ${T.border}`, borderRadius: 8, padding: '9px 12px', background: T.surface, color: T.text, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
            Pausar preenchimento
          </button>}
          {!bulkRunning && checkpointTheme && (
            <button type="button" disabled={loadingDrawings || dirty}
              onClick={() => preencherTemaAutomaticamente(checkpointTheme)}
              style={{ border: `1px solid ${T.border}`, borderRadius: 8, padding: '9px 12px', background: T.surface, color: T.text, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
              Retomar {checkpointTheme.nome} ({bulkCheckpoint.nextIndex}/{bulkCheckpoint.total})
            </button>
          )}
        </div>
        <div style={{ fontSize: 11, color: T.textS, marginTop: 7 }}>
          Preenche apenas palavras sem imagem ou desenho salvo, usando o primeiro resultado com licença CC0, domínio público ou CC BY. O limite diário do Openverse pode exigir retomar o progresso no dia seguinte.
        </div>
        {bulkStatus && <div role="status" style={{ fontSize: 12, color: bulkStatus.startsWith('Não foi') || bulkStatus.startsWith('Preenchimento pausado') ? T.danger : T.textS, marginTop: 8 }}>{bulkStatus}</div>}
      </div>

      {recording && (
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(190px, 260px) minmax(0, 1fr)', gap: 14, alignItems: 'start' }}>
          <div style={{ padding: 12, borderRadius: 13, background: bg, border: `1px solid ${T.border}`, maxHeight: isMobile ? 260 : 620, overflowY: 'auto' }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: T.text, margin: '2px 4px 10px' }}>Palavras do tema</div>
            <input aria-label="Buscar palavra do tema" value={search} onChange={event => setSearch(event.target.value)}
              placeholder="Buscar palavra..."
              style={{ width: '100%', boxSizing: 'border-box', marginBottom: 8, padding: '8px 9px', borderRadius: 8, border: `1px solid ${T.border}`, background: T.surface, color: T.text, font: 'inherit', fontSize: 12 }} />
            {filteredWords.length > 100 && <div style={{ fontSize: 11, color: T.textS, padding: '0 4px 7px' }}>Mostrando 100 de {filteredWords.length}. Refine a busca para localizar outras palavras.</div>}
            {visibleWords.map(item => {
              const hasDrawing = !!drawings[normalizePaintWord(item)];
              return (
                <button key={`${normalizePaintWord(item)}-${item}`} type="button" disabled={dirty || loadingWord || searchingImages || !!savingImageId || bulkRunning}
                  onClick={() => selecionarPalavra(item)}
                  style={{ width: '100%', display: 'flex', justifyContent: 'space-between', gap: 8, padding: '8px 9px', borderRadius: 8, border: 'none', marginBottom: 3, textAlign: 'left', cursor: dirty || loadingWord || searchingImages || savingImageId || bulkRunning ? 'not-allowed' : 'pointer', color: T.text, background: item === word ? `${T.gold}20` : 'transparent', fontSize: 12 }}>
                  <span>{item}</span><span aria-label={hasDrawing ? 'Desenho salvo' : 'Sem desenho'}>{hasDrawing ? '✅' : '○'}</span>
                </button>
              );
            })}
            {!visibleWords.length && <div style={{ fontSize: 12, color: T.textS, padding: 8 }}>Nenhuma palavra encontrada.</div>}
          </div>

          <div style={{ minWidth: 0, padding: 14, borderRadius: 13, background: bg, border: `1px solid ${T.border}` }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
              <div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: T.textS }}>PALAVRA ATUAL</div>
                <div style={{ fontSize: 19, fontWeight: 800, color: T.text }}>{word}</div>
                {dirty && <div style={{ fontSize: 11, color: T.textS, marginTop: 3 }}>Salve ou descarte as alterações para trocar de palavra.</div>}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                {COLORS.map(item => (
                  <button key={item} type="button" title={`Cor ${item}`} onClick={() => setColor(item)}
                    style={{ width: 25, height: 25, borderRadius: '50%', border: `2px solid ${color === item ? T.gold : T.border}`, background: item, cursor: 'pointer' }} />
                ))}
                <label style={{ fontSize: 11, color: T.textS }}>
                  Traço
                  <select value={thickness} onChange={event => setThickness(Number(event.target.value))}
                    style={{ marginLeft: 5, padding: '5px 7px', borderRadius: 7, border: `1px solid ${T.border}`, background: T.surface, color: T.text }}>
                    {[3, 5, 7, 10, 14].map(value => <option key={value} value={value}>{value}px</option>)}
                  </select>
                </label>
              </div>
            </div>

            {approvedImage && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12, padding: 10, borderRadius: 9, border: `1px solid ${T.border}`, background: T.surface }}>
                <img src={approvedImage.imageUrl} alt={approvedImage.title || word}
                  style={{ width: 76, height: 66, objectFit: 'contain', borderRadius: 6, background: '#fff' }} />
                <div style={{ minWidth: 0, fontSize: 11, color: T.textS }}>
                  <div style={{ fontWeight: 700, color: T.text }}>Imagem aprovada · {approvedImage.license.toUpperCase()}{approvedImage.licenseVersion && ` ${approvedImage.licenseVersion}`}</div>
                  <div>{approvedImage.title}{approvedImage.creator ? ` · ${approvedImage.creator}` : ''}</div>
                  <a href={approvedImage.sourceUrl} target="_blank" rel="noopener noreferrer" style={{ color: T.gold }}>Ver fonte</a>
                  {approvedImage.licenseUrl && <> · <a href={approvedImage.licenseUrl} target="_blank" rel="noopener noreferrer" style={{ color: T.gold }}>Ver licença</a></>}
                </div>
              </div>
            )}

            <div style={{ width: '100%', border: `1px solid ${T.border}`, borderRadius: 10, overflow: 'hidden', background: '#fff', lineHeight: 0 }}>
              <canvas ref={canvasRef} width={CANVAS_WIDTH} height={CANVAS_HEIGHT}
                onPointerDown={iniciarTraco} onPointerMove={continuarTraco}
                onPointerUp={finalizarTraco} onPointerCancel={finalizarTraco}
                style={{ width: '100%', height: 'auto', display: 'block', touchAction: recording ? 'none' : 'auto', cursor: recording ? 'crosshair' : 'not-allowed' }} />
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
              <button type="button" disabled={!recording || !actions.length || loadingWord || saving || bulkRunning}
                onClick={() => editarAcoes(actionsRef.current.slice(0, -1))}
                style={{ padding: '9px 12px', borderRadius: 8, border: `1px solid ${T.border}`, background: T.surface, color: T.text, cursor: 'pointer' }}>Desfazer</button>
              <button type="button" disabled={!recording || loadingWord || saving || bulkRunning}
                onClick={() => editarAcoes([])}
                style={{ padding: '9px 12px', borderRadius: 8, border: `1px solid ${T.border}`, background: T.surface, color: T.text, cursor: 'pointer' }}>Limpar</button>
              {dirty && <button type="button" disabled={saving || bulkRunning} onClick={descartar}
                style={{ padding: '9px 12px', borderRadius: 8, border: `1px solid ${T.border}`, background: T.surface, color: T.text, cursor: 'pointer' }}>Descartar alterações</button>}
              <button type="button" disabled={!recording || !actions.length || !dirty || loadingWord || saving || bulkRunning} onClick={salvar}
                style={{ marginLeft: 'auto', padding: '9px 16px', borderRadius: 8, border: 0, background: T.gold, color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                {saving ? 'Salvando...' : 'Salvar desenho'}
              </button>
            </div>
            <div style={{ fontSize: 12, color: T.textS, marginTop: 8 }}>
              Pinte com o mouse ou toque na tela. A borracha usa a cor branca.
            </div>
            <div style={{ marginTop: 16, paddingTop: 14, borderTop: `1px solid ${T.border}` }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: T.text, marginBottom: 7 }}>Buscar ilustração reutilizável</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input value={imageQuery} disabled={searchingImages || !!savingImageId || bulkRunning}
                  onChange={event => setImageQuery(event.target.value)} onKeyDown={event => event.key === 'Enter' && buscarImagens()}
                  aria-label="Termo de busca de imagem" placeholder="Ex.: notebook illustration"
                  style={{ flex: '1 1 220px', minWidth: 0, padding: '9px 10px', borderRadius: 8, border: `1px solid ${T.border}`, background: T.surface, color: T.text, font: 'inherit', fontSize: 12 }} />
                <button type="button" disabled={searchingImages || !!savingImageId || bulkRunning} onClick={buscarImagens}
                  style={{ padding: '9px 13px', borderRadius: 8, border: 0, background: T.gold, color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                  {searchingImages ? 'Buscando...' : 'Buscar no Openverse'}
                </button>
              </div>
              <div style={{ fontSize: 11, color: T.textS, marginTop: 6 }}>
                Resultados limitados a CC0, domínio público e CC BY. Confira a fonte antes de aprovar; a atribuição fica visível na partida.
              </div>
              {!!imageCandidates.length && (
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(auto-fill, minmax(150px, 1fr))', gap: 9, marginTop: 12 }}>
                  {imageCandidates.map(item => (
                    <div key={item.id} style={{ minWidth: 0, padding: 8, borderRadius: 9, border: `1px solid ${T.border}`, background: T.surface }}>
                      <a href={item.foreign_landing_url} target="_blank" rel="noopener noreferrer" title="Abrir fonte da imagem">
                        <img src={item.thumbnail} alt={item.title || ''} loading="lazy"
                          style={{ width: '100%', height: 100, objectFit: 'contain', borderRadius: 6, background: '#fff' }} />
                      </a>
                      <div style={{ fontSize: 10.5, fontWeight: 700, color: T.text, marginTop: 6, lineHeight: 1.3 }}>{item.title || 'Ilustração'}</div>
                      <div style={{ fontSize: 10, color: T.textS, marginTop: 3 }}>{item.creator || 'Autor não informado'} · {item.license.toUpperCase()}{item.license_version ? ` ${item.license_version}` : ''}</div>
                      {item.license_url && <a href={item.license_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 10, color: T.gold }}>Ver licença</a>}
                      <button type="button" disabled={!!savingImageId || bulkRunning} onClick={() => aprovarImagem(item)}
                        style={{ width: '100%', marginTop: 7, padding: '7px 8px', borderRadius: 7, border: 0, background: T.gold, color: '#fff', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>
                        {savingImageId === item.id ? 'Salvando...' : 'Usar esta imagem'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {imageSearchError && <div role="alert" style={{ marginTop: 9, color: T.danger, fontSize: 12 }}>{imageSearchError}</div>}
            </div>
            {message && <div role="status" style={{ fontSize: 12, color: message.startsWith('Não') || message.startsWith('Erro') ? T.danger : T.textS, marginTop: 10 }}>{message}</div>}
          </div>
        </div>
      )}
      {!recording && message && <div role="status" style={{ fontSize: 12, color: T.textS }}>{message}</div>}
    </div>
  );
};

export default UnikoPaintTab;
