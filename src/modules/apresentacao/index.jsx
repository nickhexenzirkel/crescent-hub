import { T } from '../../contexts/theme';
import deckHtml from './apresentacao.html?raw';
import cafeUrl from './fotos/cafe-da-manha.jpg?url';
import massagemUrl from './fotos/massagem.jpg?url';
import bolosUrl from './fotos/festival-de-bolos.jpg?url';
import spaUrl from './fotos/spa.jpg?url';

const htmlComFotos = deckHtml
  .replace('__FOTO_CAFE__', cafeUrl)
  .replace('__FOTO_MASSAGEM__', massagemUrl)
  .replace('__FOTO_BOLOS__', bolosUrl)
  .replace('__FOTO_SPA__', spaUrl);

export default function Apresentacao({ onBack, assistantDragging = false }) {
  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: T.page, color: T.text, fontFamily: 'var(--font-body)' }}>
      <header style={{ minHeight: 52, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '8px 16px', background: T.surface, borderBottom: `1px solid ${T.border}` }}>
        <button type="button" onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px', border: `1px solid ${T.border}`, borderRadius: 10, background: T.page, color: T.text, font: 'inherit', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
          <span aria-hidden="true">←</span> Voltar aos módulos
        </button>
        <strong style={{ fontSize: 14, color: T.text }}>Apresentação</strong>
      </header>
      <iframe
        title="Apresentação institucional do Uniko"
        srcDoc={htmlComFotos}
        sandbox="allow-scripts"
        style={{ width: '100%', flex: 1, minHeight: 0, border: 0, background: '#101725', pointerEvents: assistantDragging ? 'none' : 'auto' }}
      />
    </div>
  );
}
