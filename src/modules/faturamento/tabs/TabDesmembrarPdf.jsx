import { useRef, useState } from 'react';
import { T } from '../../../contexts/theme';
import { StarDivider } from '../../../shared/components';
import { StellarHero } from '../StellarHero';
import { gerarPacoteDesmembrado, tiposDocumentoPdf } from '../desmembrarPdf';

const botao = {
  display: 'inline-flex', alignItems: 'center', gap: 8, border: 'none', borderRadius: 10,
  padding: '11px 20px', fontSize: 13.5, fontWeight: 650, cursor: 'pointer',
  fontFamily: 'var(--font-body)',
};

const nomeCurto = (nome) => nome.length > 58 ? `${nome.slice(0, 55)}...` : nome;

export const TabDesmembrarPdf = () => {
  const [arquivos, setArquivos] = useState([]);
  const [resultados, setResultados] = useState([]);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState('');
  const [progresso, setProgresso] = useState('');
  const [arrastando, setArrastando] = useState(false);
  const inputRef = useRef(null);

  const selecionarArquivos = (files) => {
    if (busy) return;
    const selecionados = [...(files || [])];
    const pdfs = selecionados.filter((arquivo) => /\.pdf$/i.test(arquivo.name));
    if (selecionados.length && !pdfs.length) {
      setErro('Selecione arquivos no formato PDF.');
      return;
    }
    setArquivos((atuais) => [
      ...atuais,
      ...pdfs.filter((arquivo) => !atuais.some((atual) =>
        atual.name === arquivo.name && atual.size === arquivo.size && atual.lastModified === arquivo.lastModified)),
    ]);
    setResultados([]);
    setErro('');
  };

  const removerArquivo = (arquivo) => {
    setArquivos((atuais) => atuais.filter((atual) => atual !== arquivo));
    setResultados([]);
  };

  const desmembrar = async () => {
    setBusy(true);
    setErro('');
    setResultados([]);
    try {
      const pacote = await gerarPacoteDesmembrado(arquivos, (atual, total, nome) => {
        setProgresso(`Analisando PDF ${atual}/${total}: ${nome}`);
      });
      const url = URL.createObjectURL(pacote.blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `PDFs_desmembrados_${new Date().toLocaleDateString('pt-BR').replace(/\//g, '-')}.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      setResultados(pacote.resultados);
    } catch (e) {
      setErro(e?.message || 'Não foi possível desmembrar os PDFs selecionados.');
    } finally {
      setBusy(false);
      setProgresso('');
    }
  };

  return (
    <div style={{ fontFamily: 'var(--font-body)' }}>
      <StellarHero
        compact
        eyebrow="7SERV · Documentos"
        title="Desmembrar PDF"
        subtitle="Separe as notas fiscais dos relatórios de consumo e de retenção e baixe tudo organizado em um ZIP."
        icon={(
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3v18M3 12h18" />
            <path d="M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z" />
          </svg>
        )}
      />

      <div style={{ maxWidth: 900, display: 'grid', gap: 16 }}>
        <section>
          <div style={{ marginBottom: 8, color: T.textT, fontSize: 11.5, fontWeight: 700 }}>
            PDFs das notas fiscais
          </div>
          <div
            role="button"
            tabIndex={0}
            onClick={() => { if (!busy) inputRef.current?.click(); }}
            onKeyDown={(event) => { if (!busy && (event.key === 'Enter' || event.key === ' ')) inputRef.current?.click(); }}
            onDragOver={(event) => { event.preventDefault(); setArrastando(true); }}
            onDragLeave={() => setArrastando(false)}
            onDrop={(event) => {
              event.preventDefault();
              setArrastando(false);
              selecionarArquivos(event.dataTransfer.files);
            }}
            style={{
              border: `1px dashed ${arrastando ? T.gold : T.border}`,
              borderRadius: 12,
              padding: 22,
              background: arrastando ? T.goldGl : T.surface,
              color: T.text,
              cursor: busy ? 'default' : 'pointer',
              textAlign: 'center',
            }}
          >
            Solte um ou mais PDFs aqui ou clique para selecionar
            <div style={{ marginTop: 6, color: T.textT, fontSize: 12 }}>
              Cada arquivo será separado em uma pasta própria dentro do ZIP.
            </div>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,application/pdf"
            multiple
            hidden
            onChange={(event) => {
              selecionarArquivos(event.target.files);
              event.target.value = '';
            }}
          />
        </section>

        {arquivos.length > 0 && (
          <div style={{ display: 'grid', gap: 7 }}>
            {arquivos.map((arquivo, indice) => (
              <div key={`${arquivo.name}-${arquivo.size}-${arquivo.lastModified}`} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
                padding: '9px 12px', border: `1px solid ${T.border}`, borderRadius: 9,
                background: T.surface, color: T.text, fontSize: 12.5,
              }}>
                <span>{indice + 1}. {nomeCurto(arquivo.name)}</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => removerArquivo(arquivo)}
                  style={{ border: 0, background: 'transparent', color: T.textT, cursor: 'pointer' }}
                >
                  Remover
                </button>
              </div>
            ))}
            <button type="button" disabled={busy} onClick={() => { setArquivos([]); setResultados([]); setErro(''); }} style={{
              ...botao, justifySelf: 'start', padding: '5px 8px', background: 'transparent', color: T.textT,
            }}>
              Remover todos
            </button>
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            disabled={!arquivos.length || busy}
            onClick={desmembrar}
            style={{ ...botao, background: T.gold, color: '#fff', opacity: !arquivos.length || busy ? 0.6 : 1 }}
          >
            {busy ? 'Processando...' : 'Desmembrar e baixar (.zip)'}
          </button>
          {progresso && <span style={{ color: T.textT, fontSize: 12 }}>{progresso}</span>}
        </div>

        {erro && <div role="alert" style={{ padding: 12, borderRadius: 10, background: 'rgba(192,64,80,.08)', color: T.text }}>{erro}</div>}

        {resultados.length > 0 && (
          <>
            <StarDivider my={3} />
            <div style={{ display: 'grid', gap: 12 }}>
              {resultados.map((resultado, indice) => (
                <section key={`${resultado.nome}-${indice}`} style={{
                  padding: 14, border: `1px solid ${T.border}`, borderRadius: 10, background: T.surface,
                }}>
                  <div style={{ color: T.text, fontSize: 13, fontWeight: 650, marginBottom: 8 }}>{resultado.nome}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 16px', color: T.textT, fontSize: 12 }}>
                    {tiposDocumentoPdf.map((tipo) => (
                      <span key={tipo.id}>{tipo.titulo}: {resultado.paginas[tipo.id]} pág.</span>
                    ))}
                  </div>
                  {resultado.naoIdentificadas.length > 0 && (
                    <div role="status" style={{ marginTop: 8, color: T.textT, fontSize: 12 }}>
                      Páginas não identificadas ({resultado.naoIdentificadas.join(', ')}) foram preservadas em um PDF separado dentro do ZIP.
                    </div>
                  )}
                  {!Object.values(resultado.paginas).some(Boolean) && resultado.naoIdentificadas.length === 0 && (
                    <div role="status" style={{ marginTop: 8, color: T.textT, fontSize: 12 }}>
                      Este PDF não contém páginas com texto reconhecível.
                    </div>
                  )}
                </section>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
