import { T } from '../../../contexts/theme';
import { StarDivider, Card } from '../../../shared/components';
import { StellarHero } from '../StellarHero';
import { canSeeTab } from '../Sidebar';

const FEATURES = [
  {
    id: 'pdf-editor',
    color: '#8B5FE8',
    bg: 'rgba(139,95,232,0.10)',
    title: 'Editor de PDF',
    desc: 'Edite o texto existente do PDF, adicione textos, imagens e assinaturas — direto no navegador.',
    steps: ['Carregue o PDF', 'Edite o texto ou adicione elementos', 'Salve o PDF editado'],
    icon: (c) => (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><circle cx="10" cy="14" r="2"/><path d="M20 20l-3-3"/>
      </svg>
    ),
  },
  {
    id: 'pdf-organizar',
    color: '#6C5CE7',
    bg: 'rgba(108,92,231,0.10)',
    title: 'Organizar PDF',
    desc: 'Mova e exclua páginas vendo cada uma em miniatura, e salve o PDF na nova ordem.',
    steps: ['Carregue o PDF', 'Arraste as miniaturas ou exclua páginas', 'Salve o PDF reorganizado'],
    icon: (c) => (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>
      </svg>
    ),
  },
  {
    id: 'pdf-mesclar',
    color: '#A855F7',
    bg: 'rgba(168,85,247,0.10)',
    title: 'Mesclar PDF',
    desc: 'Junte vários PDFs num único arquivo, na ordem que você definir.',
    steps: ['Carregue os PDFs', 'Defina a ordem dos arquivos', 'Baixe o PDF mesclado'],
    icon: (c) => (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="18" rx="1.5"/><rect x="14" y="3" width="7" height="18" rx="1.5"/><path d="M10 8h4M10 12h4M10 16h4"/>
      </svg>
    ),
  },
  {
    id: 'desmembrar-pdf',
    color: '#0E8FA8',
    bg: 'rgba(14,143,168,0.10)',
    title: 'Desmembrar PDF',
    desc: 'Separe as notas fiscais, os relatórios de consumo e os relatórios de retenção em PDFs organizados por nota.',
    steps: ['Anexe um ou mais PDFs', 'Confira as páginas identificadas', 'Baixe os documentos em um ZIP'],
    icon: (c) => (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3v18M3 12h18"/><path d="M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z"/>
      </svg>
    ),
  },
  {
    id: 'xml',
    color: '#1A6FB5',
    bg: 'rgba(26,111,181,0.10)',
    tabGate: true,
    title: 'Controle de Notas',
    desc: 'Importa arquivos XML (NF-e / NFS-e) e exporta para Excel no formato padrão da planilha de faturamento. Suporta múltiplos arquivos de uma vez.',
    steps: ['Selecione os arquivos .xml', 'Visualize os dados na tabela', 'Exporte para Excel (.xlsx)'],
    icon: (c) => (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/>
        <polyline points="14 2 14 8 20 8"/>
        <line x1="9" y1="13" x2="15" y2="13"/>
        <line x1="9" y1="17" x2="13" y2="17"/>
      </svg>
    ),
  },
  {
    id: 'assinatura',
    color: '#C04050',
    bg: 'rgba(192,64,80,0.10)',
    tabGate: true,
    title: 'Assinatura Automática',
    desc: 'Carregue um PDF e o sistema aplica a rúbrica automaticamente na linha da assinatura, devolvendo o documento já assinado para download.',
    steps: ['Solte o PDF a ser assinado', 'O sistema localiza a linha da assinatura', 'Baixe o PDF assinado'],
    icon: (c) => (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M20 19.5v.5a2 2 0 01-2 2H4a2 2 0 01-2-2V4a2 2 0 012-2h9"/>
        <polyline points="13 8 16 5 21 10 18 13"/>
        <line x1="8" y1="17" x2="12" y2="17"/><line x1="8" y1="13" x2="10" y2="13"/>
      </svg>
    ),
  },
  {
    id: 'historico-assinatura',
    color: '#5B7FD4',
    bg: 'rgba(91,127,212,0.10)',
    adminOnly: true,
    title: 'Histórico de Assinatura',
    desc: 'Auditoria de todas as assinaturas automáticas: o usuário que assinou, o login usado e a data/hora de cada assinatura.',
    steps: ['Acompanhe cada assinatura feita', 'Veja usuário, login e horário', 'Busque por usuário ou arquivo'],
    icon: (c) => (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/>
      </svg>
    ),
  },
  {
    id: 'carta',
    color: '#1A9C70',
    bg: 'rgba(26,156,112,0.10)',
    title: 'Carta de Correção',
    desc: 'Gere a Carta de Correção Eletrônica (CC-e) de uma NF-e. (Em desenvolvimento.)',
    steps: ['Informe os dados da NF-e', 'Descreva a correção', 'Gere a carta'],
    icon: (c) => (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/>
      </svg>
    ),
  },
  {
    id: 'empenho',
    color: '#5B60D0',
    bg: 'rgba(91,96,208,0.10)',
    title: 'Leitura de Empenho',
    desc: 'Arraste as Notas de Empenho (inclusive escaneadas) e baixe uma planilha com a secretaria, o número e o valor empenhado de cada uma.',
    steps: ['Solte os PDFs dos empenhos', 'O sistema lê cada um (OCR se for imagem)', 'Baixe a planilha'],
    icon: (c) => (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="9" x2="9" y2="21"/>
      </svg>
    ),
  },
  {
    id: 'baixar-os',
    color: '#0E8FA8',
    bg: 'rgba(14,143,168,0.10)',
    adminOnly: true,
    title: 'Baixar Ordens de Serviço',
    desc: 'Envie a planilha de manutenção e o robô baixa da Wowlet o PDF de cada ordem, organizado em pastas por secretaria e setor.',
    steps: ['Envie a planilha', 'Informe o login da Wowlet', 'Baixe o zip com as pastas'],
    icon: (c) => (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3v12"/><polyline points="7 11 12 16 17 11"/><path d="M5 21h14"/>
      </svg>
    ),
  },
  {
    id: 'oficio-emissao',
    color: '#C0307A',
    bg: 'rgba(192,48,122,0.10)',
    title: 'Ofício de Emissão',
    desc: 'Arraste as notas fiscais e gere o ofício ou relatório nos modelos Eusébio, Juazeiro do Piauí, Câmara de Aquiraz ou DETRAN. O modelo DETRAN reúne duas notas em um único ofício.',
    steps: ['Solte as notas fiscais', 'Escolha o modelo', 'Baixe os ofícios'],
    icon: (c) => (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/>
      </svg>
    ),
  },
  {
    id: 'gerar-recibos',
    color: '#A46A20',
    bg: 'rgba(164,106,32,0.10)',
    title: 'Gerar Recibos',
    desc: 'Prepare minutas de recibos da 7SERV a partir da planilha de faturamento e das notas fiscais, para conferência e assinatura.',
    steps: ['Envie a planilha', 'Opcionalmente anexe os PDFs das notas', 'Confira os dados e baixe as minutas'],
    icon: (c) => (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
        <path d="M14 2v6h6M8 13h8M8 17h8"/>
      </svg>
    ),
  },
  {
    id: 'controle-clientes',
    color: '#2E8B57',
    bg: 'rgba(46,139,87,0.10)',
    title: 'Controle de Clientes',
    desc: 'Monte a sua carteira com comercial, categoria, período, setor e método (MIA, MISA ou manual) e baixe a planilha em 7 modelos ou imprima.',
    steps: ['Cadastre os clientes', 'Escolha o modelo e a orientação', 'Baixe ou imprima'],
    icon: (c) => (
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/>
      </svg>
    ),
  },
];

export const TabInicio = ({ setTab, isAdmin, authUser, hidden = [] }) => {
  const features = FEATURES.filter(f => f.tabGate ? canSeeTab(f.id, authUser, isAdmin) : (!f.adminOnly || isAdmin)).filter(f => !hidden.includes(f.id));
  return (
    <div style={{padding:'32px 40px 48px',fontFamily:'var(--font-body)'}}>
      <StellarHero
        eyebrow="Módulo de Documentos"
        title="Oficina Estelar"
        subtitle="Controle suas notas fiscais e assine documentos automaticamente — tudo direto no navegador."
        icon={(
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="3" width="20" height="14" rx="2"/>
            <path d="M8 21h8M12 17v4"/>
          </svg>
        )}
      />

      {/* Funcionalidades */}
      <div style={{display:'flex',alignItems:'center',gap:12,marginBottom:18}}>
        <span style={{fontSize:12,fontWeight:700,color:T.textD,letterSpacing:'.1em',textTransform:'uppercase'}}>Funcionalidades</span>
        <div style={{flex:1}}><StarDivider my={0} dim/></div>
      </div>

      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(320px,1fr))',gap:20,marginBottom:36}}>
        {features.map(f => (
          <Card key={f.id} onClick={() => setTab(f.id)} style={{padding:'26px'}}>
            <div style={{position:'absolute',top:0,left:'10%',right:'10%',height:2,
              background:`linear-gradient(90deg,transparent,${f.color}99,transparent)`,borderRadius:999}}/>
            <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',marginBottom:16}}>
              <div style={{width:52,height:52,borderRadius:14,background:f.bg,
                border:`1px solid ${f.color}26`,display:'flex',alignItems:'center',justifyContent:'center'}}>
                {f.icon(f.color)}
              </div>
              <div style={{padding:'4px 11px',borderRadius:20,background:f.bg,
                fontSize:11,fontWeight:600,color:f.color,letterSpacing:'.04em'}}>Acessar →</div>
            </div>
            <div style={{fontSize:17,fontWeight:600,color:T.text,marginBottom:8}}>{f.title}</div>
            <div style={{fontSize:13.5,color:T.textS,lineHeight:1.6,marginBottom:18}}>{f.desc}</div>
            <div style={{borderTop:`1px solid ${T.divider}`,paddingTop:16}}>
              <div style={{fontSize:11,fontWeight:700,color:T.textD,letterSpacing:'.07em',marginBottom:10}}>COMO USAR</div>
              {f.steps.map((s, i) => (
                <div key={i} style={{display:'flex',alignItems:'center',gap:10,marginBottom:6}}>
                  <div style={{width:20,height:20,borderRadius:'50%',background:f.bg,
                    border:`1px solid ${f.color}38`,display:'flex',alignItems:'center',
                    justifyContent:'center',fontSize:10,fontWeight:700,color:f.color,flexShrink:0}}>{i + 1}</div>
                  <span style={{fontSize:13,color:T.textS}}>{s}</span>
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>

    </div>
  );
};
