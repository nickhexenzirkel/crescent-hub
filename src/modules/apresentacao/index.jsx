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

export default function Apresentacao({ assistantDragging = false }) {
  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: T.page, color: T.text, fontFamily: 'var(--font-body)' }}>
      <iframe
        title="Apresentação institucional do Uniko"
        srcDoc={htmlComFotos}
        sandbox="allow-scripts"
        style={{ width: '100%', flex: 1, minHeight: 0, border: 0, background: '#101725', pointerEvents: assistantDragging ? 'none' : 'auto' }}
      />
    </div>
  );
}
