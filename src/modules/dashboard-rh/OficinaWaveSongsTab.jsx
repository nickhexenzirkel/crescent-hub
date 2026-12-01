import { useEffect, useState } from 'react';
import { T } from '../../contexts/theme';
import { supabase } from '../../contexts/user';

const BUCKET = 'uniko-wave-audio';
const LIMITE_BYTES = 50 * 1024 * 1024;
const DURACAO_MAXIMA = 600;

const extrairVideoId = (valor) => {
  const texto = String(valor || '').trim();
  if (!texto) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(texto) ? texto : `https://${texto}`);
    const host = url.hostname.replace(/^www\./, '');
    if (host === 'youtu.be') return url.pathname.slice(1).match(/^[\w-]{11}$/)?.[0] || null;
    if (!['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'].includes(host)) return null;
    const id = url.searchParams.get('v') || url.pathname.match(/^\/(?:embed|shorts)\/([\w-]{11})/)?.[1];
    return /^[\w-]{11}$/.test(id || '') ? id : null;
  } catch {
    return null;
  }
};

const slugify = (texto) => String(texto || '')
  .trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'musica';

const formatarDuracao = (segundos) => {
  const total = Math.floor(Number(segundos) || 0);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

const OficinaWaveSongsTab = ({ cardBg, adminName }) => {
  const [lista, setLista] = useState([]);
  const [nome, setNome] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [audioFile, setAudioFile] = useState(null);
  const [audioAtual, setAudioAtual] = useState(null);
  const [editId, setEditId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState('');

  const carregar = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase.from('uniko_wave_fixed_songs')
        .select('*').order('sort', { ascending: true }).order('created_at', { ascending: true });
      if (error) throw error;
      setLista(data || []);
    } catch (error) {
      setMsg(`⚠️ Não foi possível carregar as músicas: ${error.message || 'erro desconhecido'}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { carregar(); }, []);

  const resetar = () => {
    setNome('');
    setYoutubeUrl('');
    setAudioFile(null);
    setAudioAtual(null);
    setEditId(null);
    const input = document.getElementById('wave-song-mp3');
    if (input) input.value = '';
  };

  const editar = (song) => {
    setEditId(song.id);
    setNome(song.nome || '');
    setYoutubeUrl(song.clip_video_id ? `https://www.youtube.com/watch?v=${song.clip_video_id}` : '');
    setAudioAtual(song);
    setAudioFile(null);
    setMsg('');
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  };

  const validarAudio = async (file) => {
    if (!file) return null;
    if (!file.name.toLowerCase().endsWith('.mp3') && file.type !== 'audio/mpeg') {
      throw new Error('Envie um arquivo MP3.');
    }
    if (file.size > LIMITE_BYTES) throw new Error('O MP3 pode ter no máximo 50 MB.');
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) throw new Error('Este navegador não consegue analisar áudio.');
    const context = new AudioCtx();
    try {
      const buffer = await context.decodeAudioData(await file.arrayBuffer());
      if (!Number.isFinite(buffer.duration) || buffer.duration <= 0) throw new Error('Não consegui identificar a duração do MP3.');
      if (buffer.duration > DURACAO_MAXIMA) throw new Error('A música deve ter no máximo 10 minutos.');
      return buffer.duration;
    } catch (error) {
      throw new Error(error.message || 'Não consegui ler esse MP3.');
    } finally {
      await context.close().catch(() => {});
    }
  };

  const salvar = async () => {
    const titulo = nome.trim();
    if (!titulo) { setMsg('⚠️ Informe o nome da música.'); return; }
    const clipId = extrairVideoId(youtubeUrl);
    if (youtubeUrl.trim() && !clipId) { setMsg('⚠️ Cole um link válido de vídeo do YouTube.'); return; }
    if (!editId && !audioFile) { setMsg('⚠️ Envie o MP3 da música.'); return; }

    setSaving(true);
    setMsg('');
    let novoArquivo = null;
    try {
      let duration = Number(audioAtual?.duration) || 0;
      if (audioFile) {
        setUploading(true);
        duration = await validarAudio(audioFile);
        const ext = audioFile.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') || 'mp3';
        const uuid = crypto?.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        novoArquivo = `${slugify(titulo)}-${uuid}.${ext}`;
        const { error } = await supabase.storage.from(BUCKET).upload(novoArquivo, audioFile, {
          contentType: 'audio/mpeg', upsert: false,
        });
        if (error) throw error;
      }

      const audioPath = novoArquivo || audioAtual?.audio_path;
      const audioUrl = novoArquivo
        ? supabase.storage.from(BUCKET).getPublicUrl(novoArquivo).data.publicUrl
        : audioAtual?.audio_url;
      const payload = {
        nome: titulo, audio_url: audioUrl, audio_path: audioPath,
        clip_video_id: clipId, duration, updated_at: new Date().toISOString(),
      };
      if (!audioUrl || !audioPath) throw new Error('Selecione um MP3 para esta música.');

      if (editId) {
        const { error } = await supabase.from('uniko_wave_fixed_songs').update(payload).eq('id', editId);
        if (error) throw error;
      } else {
        const id = `${slugify(titulo)}-${Math.random().toString(36).slice(2, 6)}`;
        const { error } = await supabase.from('uniko_wave_fixed_songs').insert({
          ...payload, id, active: true, sort: lista.length, created_by: adminName || null,
        });
        if (error) throw error;
      }
      if (novoArquivo && audioAtual?.audio_path) {
        const { error } = await supabase.storage.from(BUCKET).remove([audioAtual.audio_path]);
        if (error) setMsg(`✅ Música salva. Não consegui remover o MP3 anterior: ${error.message}`);
      } else {
        setMsg(editId ? '✅ Música atualizada.' : '✅ Música adicionada à biblioteca fixa.');
      }
      resetar();
      await carregar();
    } catch (error) {
      if (novoArquivo) {
        const { error: cleanupError } = await supabase.storage.from(BUCKET).remove([novoArquivo]);
        if (cleanupError) console.error('[oficina-wave-musicas] falha ao limpar upload incompleto:', cleanupError);
      }
      setMsg(`⚠️ ${error.message || 'Erro ao salvar a música. Verifique se o SQL supabase_uniko_wave_musicas.sql foi executado.'}`);
    } finally {
      setUploading(false);
      setSaving(false);
    }
  };

  const alternar = async (song) => {
    try {
      const { error } = await supabase.from('uniko_wave_fixed_songs')
        .update({ active: !song.active, updated_at: new Date().toISOString() }).eq('id', song.id);
      if (error) throw error;
      await carregar();
    } catch (error) {
      setMsg(`⚠️ Não consegui alterar a publicação: ${error.message || ''}`);
    }
  };

  const excluir = async (song) => {
    if (!window.confirm(`Excluir a música "${song.nome}" da biblioteca fixa?`)) return;
    try {
      const { error: rowError } = await supabase.from('uniko_wave_fixed_songs').delete().eq('id', song.id);
      if (rowError) throw rowError;
      const { error: fileError } = await supabase.storage.from(BUCKET).remove([song.audio_path]);
      if (fileError) throw new Error(`A música foi removida, mas o MP3 não pôde ser apagado: ${fileError.message}`);
      if (editId === song.id) resetar();
      await carregar();
      setMsg('✅ Música removida.');
    } catch (error) {
      setMsg(`⚠️ ${error.message || 'Erro ao excluir a música.'}`);
    }
  };

  const inputStyle = {
    width: '100%', padding: '10px 12px', borderRadius: 9, border: `1px solid ${T.border}`,
    background: T.surface, color: T.text, fontFamily: 'var(--font-body)', fontSize: 13, boxSizing: 'border-box',
  };
  const labelStyle = { display: 'block', marginBottom: 6, color: T.textD, fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.06em' };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <section style={{ padding: 18, borderRadius: 13, background: cardBg, border: `1px solid ${T.border}`, boxShadow: T.shM }}>
        <h3 style={{ margin: '0 0 7px', color: T.text, fontSize: 15 }}>🎵 Biblioteca fixa do Teclado Estelar</h3>
        <div style={{ color: T.textS, fontSize: 12.5, lineHeight: 1.5 }}>
          O jogo extrai o ritmo do MP3 cadastrado. O link do YouTube é usado apenas como clipe visual; o som e o ritmo nunca dependem do YouTube.
          Envie arquivos de até 50 MB e 10 minutos. Clipe é opcional.
        </div>
      </section>

      <section style={{ padding: 18, borderRadius: 13, background: cardBg, border: `1px solid ${editId ? T.gold : T.border}`, boxShadow: T.shM, display: 'flex', flexDirection: 'column', gap: 13 }}>
        {editId && <strong style={{ color: T.gold, fontSize: 13 }}>Editando: {nome}</strong>}
        <div>
          <label style={labelStyle}>Nome da música</label>
          <input value={nome} onChange={e => setNome(e.target.value)} placeholder="Ex.: Minha música" style={inputStyle}/>
        </div>
        <div>
          <label style={labelStyle}>Arquivo MP3 {editId ? '(opcional para manter o atual)' : ''}</label>
          <input id="wave-song-mp3" type="file" accept=".mp3,audio/mpeg" onChange={e => setAudioFile(e.target.files?.[0] || null)} style={{ ...inputStyle, padding: 8 }}/>
          <div style={{ marginTop: 5, color: T.textT, fontSize: 11.5 }}>
            {audioFile ? `${audioFile.name} · ${(audioFile.size / 1048576).toFixed(1)} MB` : audioAtual ? `MP3 atual · ${formatarDuracao(audioAtual.duration)}` : 'O MP3 fornece o áudio e o mapa de ritmo da partida.'}
          </div>
        </div>
        <div>
          <label style={labelStyle}>Link do clipe no YouTube (opcional)</label>
          <input type="url" value={youtubeUrl} onChange={e => setYoutubeUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=..." style={inputStyle}/>
          <div style={{ marginTop: 5, color: T.textT, fontSize: 11.5 }}>Será exibido sem som ao fundo apenas no modo Teclado Estelar.</div>
        </div>
        {msg && <div role="status" style={{ color: msg.startsWith('✅') ? '#16a34a' : '#C04050', fontSize: 12.5 }}>{msg}</div>}
        <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap' }}>
          <button onClick={salvar} disabled={saving} style={{ padding: '10px 20px', border: 0, borderRadius: 9, cursor: saving ? 'default' : 'pointer', background: `linear-gradient(135deg,${T.gold},${T.goldL || T.gold}cc)`, color: '#fff', fontWeight: 700, opacity: saving ? .65 : 1 }}>
            {uploading ? 'Analisando e enviando MP3…' : saving ? 'Salvando…' : editId ? '💾 Salvar alterações' : '🎵 Adicionar música'}
          </button>
          {editId && <button onClick={resetar} disabled={saving} style={{ padding: '10px 16px', border: `1px solid ${T.border}`, borderRadius: 9, background: 'transparent', color: T.text, cursor: 'pointer' }}>Cancelar</button>}
        </div>
      </section>

      <section style={{ overflow: 'hidden', borderRadius: 13, background: cardBg, border: `1px solid ${T.border}` }}>
        <div style={{ padding: '12px 16px', color: T.textT, fontSize: 12, fontWeight: 700, textTransform: 'uppercase' }}>Músicas cadastradas ({lista.length})</div>
        {loading ? <div style={{ padding: 18, color: T.textT, fontSize: 13 }}>Carregando…</div> : lista.length ? lista.map((song, index) => (
          <div key={song.id} style={{ display: 'flex', alignItems: 'center', gap: 11, flexWrap: 'wrap', padding: '12px 16px', borderTop: `1px solid ${T.border}` }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ color: T.text, fontSize: 13, fontWeight: 700 }}>{song.nome}</div>
              <div style={{ color: T.textT, fontSize: 11.5, marginTop: 3 }}>{formatarDuracao(song.duration)} · {song.clip_video_id ? 'Clipe vinculado' : 'Sem clipe'} · {song.active ? 'Publicada' : 'Oculta'}</div>
            </div>
            <button onClick={() => alternar(song)} style={{ padding: '7px 10px', border: `1px solid ${T.border}`, borderRadius: 8, color: T.text, background: 'transparent', cursor: 'pointer' }}>{song.active ? 'Ocultar' : 'Publicar'}</button>
            <button onClick={() => editar(song)} aria-label={`Editar ${song.nome}`} style={{ padding: '7px 10px', border: `1px solid ${T.border}`, borderRadius: 8, color: T.text, background: 'transparent', cursor: 'pointer' }}>✏️</button>
            <button onClick={() => excluir(song)} aria-label={`Excluir ${song.nome}`} style={{ padding: '7px 10px', border: '1px solid rgba(192,64,80,.3)', borderRadius: 8, color: '#C04050', background: 'transparent', cursor: 'pointer' }}>Excluir</button>
          </div>
        )) : <div style={{ padding: 18, color: T.textT, fontSize: 13 }}>Nenhuma música cadastrada ainda.</div>}
      </section>
    </div>
  );
};

export default OficinaWaveSongsTab;
