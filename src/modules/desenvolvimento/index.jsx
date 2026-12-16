import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { T } from '../../contexts/theme';
import { supabase } from '../../contexts/user';
import { useIsMobile } from '../../hooks/useIsMobile';
import ConexaoSetorial from '../conexao-setorial';
import { podeAcessarDesenvolvimento } from './access';

const CATEGORIAS = [
  ['nova_funcionalidade', 'Nova funcionalidade'],
  ['melhoria', 'Melhoria'],
  ['correcao', 'Correção'],
  ['integracao', 'Integração'],
];
const STATUS_IDEIA = [
  ['nova', 'Nova'],
  ['em_avaliacao', 'Em avaliação'],
  ['aprovada', 'Aprovada'],
  ['planejada', 'Planejada'],
  ['descartada', 'Descartada'],
];
const PRIORIDADES = [['baixa', 'Baixa'], ['media', 'Média'], ['alta', 'Alta']];
const STATUS_SPRINT = [['ativa', 'Em andamento'], ['planejada', 'Planejadas'], ['concluida', 'Concluídas']];
const MODULOS = [
  'Portal do Colaborador', 'Central Alexa', 'Oficina Uniko', 'KanBan', 'Prisma Store',
  'Ponto Eletrônico', 'Dashboard RH', 'Uniko FIT', 'Outro',
];
const NAV = [
  { id: 'painel', label: 'Painel', icon: <><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="4" rx="1" /><rect x="14" y="10" width="7" height="11" rx="1" /><rect x="3" y="13" width="7" height="8" rx="1" /></> },
  { id: 'ideias', label: 'Banco de ideias', icon: <><path d="M9 18h6M10 22h4" /><path d="M8.2 14.5A7 7 0 1 1 15.8 14.5c-.9.7-1.3 1.4-1.5 2.5h-4.6c-.2-1.1-.6-1.8-1.5-2.5Z" /></> },
  { id: 'sprints', label: 'Sprints', icon: <><path d="M4 19V5M4 19h17" /><path d="m7 15 4-4 3 2 6-7" /><path d="M16 6h4v4" /></> },
  { id: 'kanban', label: 'Quadro KanBan', icon: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16M15 4v16" /></> },
];

const labelOf = (options, value) => options.find(([key]) => key === value)?.[1] || value || '—';
const asDate = (value) => value ? new Date(value).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) : '—';
const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toUpperCase() || '?';
const norm = (value) => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

function Icon({ children, size = 18, strokeWidth = 1.8 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
}

function makeEvents(data) {
  const rows = [...(data.events || [])];
  for (const card of data.cards || []) {
    for (const item of Array.isArray(card.history) ? card.history : []) {
      rows.push({
        id: `card:${card.id}:${item.id || item.at}`,
        actor: item.who || card.created_by || 'Integrante',
        summary: `${card.title}: ${item.text || 'atualizou a tarefa'}`,
        created_at: item.at || card.updated_at || card.created_at,
        entity_type: 'tarefa',
      });
    }
  }
  return rows
    .filter(row => row.created_at && row.actor && row.summary)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

function activityBuckets(events, days, nowValue) {
  const now = new Date(nowValue);
  const count = days === 7 ? 7 : days === 30 ? 10 : 13;
  const bucketDays = Math.ceil(days / count);
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - days + 1);
  const buckets = Array.from({ length: count }, (_, index) => {
    const date = new Date(start);
    date.setDate(start.getDate() + index * bucketDays);
    return { label: date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }), count: 0 };
  });
  for (const event of events) {
    const age = Math.floor((now.getTime() - new Date(event.created_at).getTime()) / 86400000);
    if (age < 0 || age >= days) continue;
    const index = Math.min(count - 1, Math.floor((days - 1 - age) / bucketDays));
    buckets[index].count++;
  }
  return buckets;
}

function BarChart({ events, days, color, now }) {
  const buckets = now ? activityBuckets(events, days, now) : [];
  const max = Math.max(1, ...buckets.map(item => item.count));
  return (
    <div style={{ display: 'flex', alignItems: 'end', gap: 5, height: 86, paddingTop: 10 }}>
      {buckets.map((bucket, index) => (
        <div key={`${bucket.label}-${index}`} title={`${bucket.label}: ${bucket.count} atualizações`}
          style={{ flex: 1, minWidth: 3, height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'end', alignItems: 'center', gap: 4 }}>
          <div style={{ width: '100%', maxWidth: 24, height: `${Math.max(4, bucket.count / max * 58)}px`, borderRadius: '5px 5px 2px 2px', background: color, opacity: bucket.count ? 0.9 : 0.18 }} />
          {index % (days === 7 ? 1 : 2) === 0 && <span style={{ fontSize: 9, color: T.textT, whiteSpace: 'nowrap' }}>{bucket.label}</span>}
        </div>
      ))}
    </div>
  );
}

function Progress({ value, color = T.blue, height = 8 }) {
  const percent = Math.max(0, Math.min(100, Number(value) || 0));
  return <div style={{ height, borderRadius: 99, background: T.blueGl || 'rgba(52,120,200,.12)', overflow: 'hidden' }}>
    <div style={{ width: `${percent}%`, height: '100%', borderRadius: 99, background: color, transition: 'width .25s ease' }} />
  </div>;
}

export default function Desenvolvimento({ onBack, authUser }) {
  const isMobile = useIsMobile();
  const [page, setPage] = useState('painel');
  const [data, setData] = useState({
    room: null, lists: [], cards: [], ideas: [], comments: [], sprints: [], sprintCards: [], profiles: [], events: [],
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [toast, setToast] = useState('');
  const [period, setPeriod] = useState(30);
  const [now, setNow] = useState(0);
  const [changedSinceVisit, setChangedSinceVisit] = useState([]);
  const [ideaFilters, setIdeaFilters] = useState({ author: '', category: '', module: '', status: '' });
  const [ideaFormOpen, setIdeaFormOpen] = useState(false);
  const [selectedIdea, setSelectedIdea] = useState(null);
  const [ideaForm, setIdeaForm] = useState({ title: '', description: '', module_name: '', category: 'melhoria', priority: 'media' });
  const [commentText, setCommentText] = useState('');
  const [sprintFilter, setSprintFilter] = useState('ativa');
  const [sprintFormOpen, setSprintFormOpen] = useState(false);
  const [editingSprint, setEditingSprint] = useState(null);
  const [sprintForm, setSprintForm] = useState({ name: '', objective: '', starts_on: '', ends_on: '' });
  const [selectedSprintId, setSelectedSprintId] = useState(null);
  const [sprintSection, setSprintSection] = useState('resumo');
  const [retrospective, setRetrospective] = useState('');
  const [finishSprintId, setFinishSprintId] = useState(null);
  const [transferSprintId, setTransferSprintId] = useState('');
  const [profileEditing, setProfileEditing] = useState(null);
  const [profileForm, setProfileForm] = useState({ name: '', area: '', current_activity: '', next_focus: '' });
  const [saving, setSaving] = useState(false);
  const visitRecorded = useRef(false);
  const myName = authUser?.name || 'Nicolas Andrade Barboza';
  const brand = T.blue || '#3478C8';
  const border = T.border || 'rgba(52,120,200,.16)';
  const surface = T.surface || '#fff';

  const loadData = useCallback(async () => {
    const { data: room, error: roomError } = await supabase
      .from('conexao_rooms').select('id,name,color').eq('name', 'Desenvolvimento').maybeSingle();
    if (roomError) throw roomError;

    const [ideasResult, commentsResult, sprintsResult, profilesResult, eventsResult] = await Promise.all([
      supabase.from('development_ideas').select('*').order('created_at', { ascending: false }),
      supabase.from('development_idea_comments').select('*').order('created_at', { ascending: false }),
      supabase.from('development_sprints').select('*').order('created_at', { ascending: false }),
      supabase.from('development_profiles').select('*').order('id'),
      supabase.from('development_events').select('*').order('created_at', { ascending: false }).limit(200),
    ]);
    for (const result of [ideasResult, commentsResult, sprintsResult, profilesResult, eventsResult]) {
      if (result.error) throw result.error;
    }

    let lists = [];
    let cards = [];
    if (room?.id) {
      const { data: listRows, error: listsError } = await supabase.from('conexao_lists')
        .select('*').eq('room_id', room.id).order('position', { ascending: true });
      if (listsError) throw listsError;
      lists = listRows || [];
      if (lists.length) {
        const { data: cardRows, error: cardsError } = await supabase.from('conexao_cards')
          .select('*').in('list_id', lists.map(list => list.id)).order('position', { ascending: true });
        if (cardsError) throw cardsError;
        cards = cardRows || [];
      }
    }
    const { data: links, error: linksError } = await supabase.from('development_sprint_cards').select('*');
    if (linksError) throw linksError;
    const cardIds = new Set(cards.map(card => card.id));
    const loaded = {
      room,
      lists,
      cards,
      ideas: ideasResult.data || [],
      comments: commentsResult.data || [],
      sprints: sprintsResult.data || [],
      sprintCards: (links || []).filter(link => cardIds.has(link.card_id)),
      profiles: profilesResult.data || [],
      events: eventsResult.data || [],
    };
    setData(loaded);
    setLoadError('');
    setLoading(false);
    return loaded;
  }, []);

  useEffect(() => {
    if (!podeAcessarDesenvolvimento(authUser)) return undefined;
    let mounted = true;
    const loadSafely = async () => {
      try {
        const loaded = await loadData();
        if (!mounted) return;
        if (!visitRecorded.current) {
          visitRecorded.current = true;
          const visitKey = `development_last_visit_${authUser?.cpf || ''}`;
          const lastVisit = Number(localStorage.getItem(visitKey) || 0);
          const rows = makeEvents(loaded);
          setChangedSinceVisit(lastVisit ? rows.filter(row => new Date(row.created_at).getTime() > lastVisit).slice(0, 6) : []);
          localStorage.setItem(visitKey, String(Date.now()));
        }
      } catch (error) {
        if (!mounted) return;
        setLoadError(error?.message || 'Não foi possível carregar os dados da Central.');
        setLoading(false);
      }
    };
    loadSafely();
    const channel = supabase.channel('development-central')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'development_ideas' }, loadSafely)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'development_idea_comments' }, loadSafely)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'development_sprints' }, loadSafely)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'development_sprint_cards' }, loadSafely)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'development_events' }, loadSafely)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conexao_cards' }, loadSafely)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conexao_lists' }, loadSafely)
      .subscribe();
    const poll = window.setInterval(loadSafely, 30000);
    return () => {
      mounted = false;
      window.clearInterval(poll);
      supabase.removeChannel(channel);
    };
  }, [authUser, loadData]);

  useEffect(() => {
    const firstTick = window.setTimeout(() => setNow(Date.now()), 0);
    const interval = window.setInterval(() => setNow(Date.now()), 60000);
    return () => {
      window.clearTimeout(firstTick);
      window.clearInterval(interval);
    };
  }, []);

  const events = useMemo(() => makeEvents(data), [data]);
  const eventsInPeriod = useMemo(() => {
    if (!now) return [];
    const since = now - period * 86400000;
    return events.filter(event => new Date(event.created_at).getTime() >= since);
  }, [events, now, period]);
  const activeSprint = data.sprints.find(sprint => sprint.status === 'ativa') || null;
  const linkedCards = useMemo(() => new Map(data.sprintCards.map(link => [link.card_id, link.sprint_id])), [data.sprintCards]);
  const cardsById = useMemo(() => new Map(data.cards.map(card => [card.id, card])), [data.cards]);
  const listsById = useMemo(() => new Map(data.lists.map(list => [list.id, list])), [data.lists]);
  const cardProgress = (sprintId) => {
    const rows = data.sprintCards.filter(link => link.sprint_id === sprintId);
    if (!rows.length) return 0;
    const completed = rows.filter(link => /conclu/i.test(listsById.get(cardsById.get(link.card_id)?.list_id)?.title || '')).length;
    return Math.round(completed / rows.length * 100);
  };
  const activeSprintCards = activeSprint ? data.sprintCards.filter(link => link.sprint_id === activeSprint.id) : [];
  const activeSprintProgress = activeSprint ? cardProgress(activeSprint.id) : 0;
  const completedCards = data.cards.filter(card => /conclu/i.test(listsById.get(card.list_id)?.title || '') && !card.archived);
  const inProgressCards = data.cards.filter(card => /andamento|em progresso|doing/i.test(listsById.get(card.list_id)?.title || '') && !card.archived);
  const pendingRequests = data.cards.filter(card => !card.archived && /a fazer|backlog|to do/i.test(listsById.get(card.list_id)?.title || '')).length;
  const pendingIdeas = data.ideas.filter(idea => ['nova', 'em_avaliacao'].includes(idea.status)).length;
  const projectStats = [
    { label: 'Tarefas concluídas', value: completedCards.length, color: '#299D78' },
    { label: 'Ideias registradas', value: data.ideas.length, color: brand },
    { label: 'Ideias planejadas', value: data.ideas.filter(idea => idea.kanban_card_id).length, color: '#8B6CCB' },
    { label: 'Sprints concluídas', value: data.sprints.filter(sprint => sprint.status === 'concluida').length, color: '#D99538' },
  ];

  const notify = (message) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 3500);
  };
  const logEvent = async (action, entityType, entityId, summary) => {
    const { error } = await supabase.from('development_events').insert({
      actor: myName, action, entity_type: entityType, entity_id: entityId, summary,
    });
    if (error) throw error;
  };
  const run = async (operation, successMessage) => {
    setSaving(true);
    try {
      await operation();
      await loadData();
      if (successMessage) notify(successMessage);
    } catch (error) {
      notify(`Não foi possível salvar: ${error?.message || 'erro desconhecido'}`);
    } finally {
      setSaving(false);
    }
  };

  const saveIdea = (event) => {
    event.preventDefault();
    const title = ideaForm.title.trim();
    if (!title) return;
    run(async () => {
      const { data: idea, error } = await supabase.from('development_ideas').insert({
        ...ideaForm, title, description: ideaForm.description.trim(), author: myName,
      }).select().single();
      if (error) throw error;
      await logEvent('criou', 'ideia', idea.id, `Registrou a ideia “${title}”`);
      setIdeaForm({ title: '', description: '', module_name: '', category: 'melhoria', priority: 'media' });
      setIdeaFormOpen(false);
    }, 'Ideia registrada.');
  };
  const updateIdeaStatus = (idea, status) => run(async () => {
    const { error } = await supabase.from('development_ideas')
      .update({ status, updated_at: new Date().toISOString() }).eq('id', idea.id);
    if (error) throw error;
    await logEvent('alterou status', 'ideia', idea.id, `Atualizou “${idea.title}” para ${labelOf(STATUS_IDEIA, status)}`);
  }, 'Status atualizado.');
  const addIdeaComment = (event) => {
    event.preventDefault();
    const text = commentText.trim();
    if (!text || !selectedIdea) return;
    run(async () => {
      const { data: comment, error } = await supabase.from('development_idea_comments')
        .insert({ idea_id: selectedIdea.id, author: myName, text }).select().single();
      if (error) throw error;
      await logEvent('comentou', 'ideia', selectedIdea.id, `Comentou a ideia “${selectedIdea.title}”`);
      setCommentText('');
      setSelectedIdea({ ...selectedIdea, comments: [...(selectedIdea.comments || []), comment] });
    }, 'Comentário adicionado.');
  };
  const convertIdea = (idea) => run(async () => {
    const { error } = await supabase.rpc('convert_development_idea_to_card', { p_idea_id: idea.id });
    if (error) throw error;
  }, 'Ideia vinculada a uma tarefa do KanBan.');

  const openSprintForm = (sprint = null) => {
    setEditingSprint(sprint);
    setSprintForm(sprint ? {
      name: sprint.name, objective: sprint.objective || '',
      starts_on: sprint.starts_on || '', ends_on: sprint.ends_on || '',
    } : { name: '', objective: '', starts_on: '', ends_on: '' });
    setSprintFormOpen(true);
  };
  const saveSprint = (event) => {
    event.preventDefault();
    const name = sprintForm.name.trim();
    if (!name) return;
    run(async () => {
      const payload = {
        ...sprintForm, name, objective: sprintForm.objective.trim(),
        starts_on: sprintForm.starts_on || null, ends_on: sprintForm.ends_on || null,
        updated_at: new Date().toISOString(),
      };
      if (editingSprint) {
        const { error } = await supabase.from('development_sprints').update(payload).eq('id', editingSprint.id);
        if (error) throw error;
        await logEvent('editou', 'sprint', editingSprint.id, `Editou a Sprint “${name}”`);
      } else {
        const { data: sprint, error } = await supabase.from('development_sprints')
          .insert({ ...payload, status: 'planejada', created_by: myName }).select().single();
        if (error) throw error;
        await logEvent('criou', 'sprint', sprint.id, `Planejou a Sprint “${name}”`);
      }
      setSprintFormOpen(false);
    }, editingSprint ? 'Sprint atualizada.' : 'Sprint planejada.');
  };
  const startSprint = (sprint) => run(async () => {
    if (data.sprints.some(item => item.status === 'ativa' && item.id !== sprint.id)) {
      throw new Error('Já existe uma Sprint em andamento. Encerre-a antes de iniciar outra.');
    }
    const { error } = await supabase.from('development_sprints')
      .update({ status: 'ativa', starts_on: sprint.starts_on || new Date().toISOString().slice(0, 10), updated_at: new Date().toISOString() })
      .eq('id', sprint.id);
    if (error) throw error;
    await logEvent('iniciou', 'sprint', sprint.id, `Iniciou a Sprint “${sprint.name}”`);
  }, 'Sprint iniciada.');
  const saveRetrospective = (sprint) => run(async () => {
    const { error } = await supabase.from('development_sprints')
      .update({ retrospective, updated_at: new Date().toISOString() }).eq('id', sprint.id);
    if (error) throw error;
    await logEvent('registrou retrospectiva', 'sprint', sprint.id, `Atualizou a retrospectiva da Sprint “${sprint.name}”`);
  }, 'Retrospectiva salva.');
  const finishSprint = () => run(async () => {
    if (!finishSprintId) return;
    const { error } = await supabase.rpc('finish_development_sprint', {
      p_sprint_id: finishSprintId,
      p_transfer_to: transferSprintId || null,
    });
    if (error) throw error;
    setFinishSprintId(null);
    setTransferSprintId('');
    setSelectedSprintId(null);
  }, 'Sprint encerrada. As tarefas continuam no KanBan.');
  const toggleSprintTask = (sprint, card, checked) => run(async () => {
    if (checked) {
      const { error } = await supabase.from('development_sprint_cards')
        .insert({ sprint_id: sprint.id, card_id: card.id, added_by: myName });
      if (error) throw error;
      await logEvent('vinculou tarefa', 'sprint', sprint.id, `Adicionou “${card.title}” à Sprint “${sprint.name}”`);
    } else {
      const { error } = await supabase.from('development_sprint_cards')
        .delete().eq('sprint_id', sprint.id).eq('card_id', card.id);
      if (error) throw error;
      await logEvent('removeu tarefa', 'sprint', sprint.id, `Removeu “${card.title}” da Sprint “${sprint.name}”`);
    }
  }, checked ? 'Tarefa vinculada.' : 'Tarefa removida da Sprint.');
  const editProfile = (profile) => {
    setProfileEditing(profile.id);
    setProfileForm({
      name: profile.name || '', area: profile.area || '',
      current_activity: profile.current_activity || '', next_focus: profile.next_focus || '',
    });
  };
  const saveProfile = (event) => {
    event.preventDefault();
    run(async () => {
      const { error } = await supabase.from('development_profiles').update({
        ...profileForm, updated_at: new Date().toISOString(), updated_by: myName,
      }).eq('id', profileEditing);
      if (error) throw error;
      await logEvent('atualizou perfil', 'perfil', null, `Atualizou o perfil de ${profileForm.name || 'integrante'}`);
      setProfileEditing(null);
    }, 'Perfil atualizado.');
  };

  const filteredIdeas = data.ideas.filter(idea =>
    (!ideaFilters.author || idea.author === ideaFilters.author)
    && (!ideaFilters.category || idea.category === ideaFilters.category)
    && (!ideaFilters.module || idea.module_name === ideaFilters.module)
    && (!ideaFilters.status || idea.status === ideaFilters.status));
  const filteredSprints = data.sprints.filter(sprint => sprint.status === sprintFilter);
  const selectedSprint = data.sprints.find(sprint => sprint.id === selectedSprintId) || null;
  const selectedSprintTasks = selectedSprint
    ? data.sprintCards.filter(link => link.sprint_id === selectedSprint.id).map(link => cardsById.get(link.card_id)).filter(Boolean)
    : [];
  const sprintEvents = selectedSprint ? events.filter(event => event.entity_id === selectedSprint.id).slice(0, 30) : [];
  const availableTransfers = data.sprints.filter(sprint => sprint.status === 'planejada' && sprint.id !== finishSprintId);
  const latestEvents = events.slice(0, 8);
  const defaultProfiles = [
    { id: 'nicolas', name: 'Nicolas Andrade Barboza', area: 'Desenvolvimento', current_activity: '', next_focus: '' },
    { id: 'integrante_2', name: 'Integrante 2', area: 'A definir', current_activity: '', next_focus: '' },
  ];
  const profileRows = defaultProfiles.map(fallback =>
    data.profiles.find(profile => profile.id === fallback.id) || fallback);

  const box = {
    background: surface, border: `1px solid ${border}`, borderRadius: 18,
    boxShadow: T.shadow || '0 8px 26px rgba(37,89,145,.06)',
  };
  const button = (primary = false) => ({
    border: primary ? 'none' : `1px solid ${border}`, borderRadius: 11,
    padding: '9px 13px', fontSize: 12.5, fontWeight: 700, cursor: 'pointer',
    color: primary ? '#fff' : T.text, background: primary ? brand : surface,
    fontFamily: 'var(--font-body)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7,
  });
  const inputStyle = {
    width: '100%', boxSizing: 'border-box', border: `1px solid ${border}`, borderRadius: 10,
    padding: '10px 12px', background: T.page, color: T.text, font: 'inherit', fontSize: 13,
  };
  const fieldLabel = { display: 'grid', gap: 6, color: T.textS, fontSize: 12, fontWeight: 700 };

  if (!podeAcessarDesenvolvimento(authUser)) return null;

  const renderEventList = (rows, emptyText = 'Ainda não há atividades registradas.') => (
    rows.length ? <div style={{ display: 'grid', gap: 0 }}>
      {rows.map((event, index) => (
        <div key={event.id} style={{ display: 'flex', gap: 11, padding: '11px 0', borderBottom: index === rows.length - 1 ? 'none' : `1px solid ${border}` }}>
          <div style={{ width: 30, height: 30, flex: '0 0 30px', display: 'grid', placeItems: 'center', borderRadius: 10, color: brand, background: T.blueGl || 'rgba(52,120,200,.1)' }}>
            <Icon size={15}>{event.entity_type === 'ideia' ? NAV[1].icon : event.entity_type === 'sprint' ? NAV[2].icon : NAV[3].icon}</Icon>
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ color: T.text, fontSize: 12.5, lineHeight: 1.45 }}>{event.summary}</div>
            <div style={{ marginTop: 3, color: T.textT, fontSize: 11 }}>{event.actor} · {asDate(event.created_at)}</div>
          </div>
        </div>
      ))}
    </div> : <div style={{ color: T.textT, fontSize: 12.5, padding: '12px 0' }}>{emptyText}</div>
  );

  const renderPanel = () => (
    <div style={{ display: 'grid', gap: 18 }}>
      {!data.room && !loadError && <div role="status" style={{ ...box, padding: 14, color: T.textS }}>
        A sala de desenvolvimento ainda não está configurada. É necessário aplicar a migração <b>supabase_desenvolvimento.sql</b> no Supabase principal.
      </div>}
      {changedSinceVisit.length > 0 && <section style={{ ...box, padding: '16px 18px', borderLeft: `4px solid ${brand}` }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: T.text, marginBottom: 8 }}>O que mudou desde sua última visita?</div>
        {renderEventList(changedSinceVisit, 'Nenhuma novidade desde o último acesso.')}
      </section>}
      <section>
        <div style={{ display: 'flex', alignItems: 'end', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
          <div>
            <div style={{ fontSize: 17, fontWeight: 800, color: T.text }}>Resumo geral</div>
            <div style={{ fontSize: 12, color: T.textT, marginTop: 3 }}>Uma visão compartilhada do trabalho, sem ranking de pessoas.</div>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${isMobile ? 2 : 6}, minmax(0, 1fr))`, gap: 10 }}>
          {[
            { label: 'Sprint ativa', value: activeSprint?.name || 'Nenhuma', note: activeSprint ? `${activeSprintProgress}% concluída` : 'Ainda não iniciada', icon: NAV[2].icon },
            { label: 'Progresso da Sprint', value: activeSprint ? `${activeSprintProgress}%` : '—', note: `${activeSprintCards.length} tarefas vinculadas`, icon: <><path d="M4 12h16" /><path d="m13 5 7 7-7 7" /></> },
            { label: 'Tarefas concluídas', value: completedCards.length, note: 'No quadro Desenvolvimento', icon: <><path d="m5 12 4 4L19 6" /><circle cx="12" cy="12" r="9" /></> },
            { label: 'Em andamento', value: inProgressCards.length, note: 'No quadro Desenvolvimento', icon: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></> },
            { label: 'Ideias aguardando avaliação', value: pendingIdeas, note: 'Novas ou em avaliação', icon: NAV[1].icon },
            { label: 'Solicitações pendentes', value: pendingRequests, note: 'Tarefas na coluna A Fazer', icon: <><path d="M8 6h13M8 12h13M8 18h13" /><path d="M3 6h.01M3 12h.01M3 18h.01" /></> },
          ].map((item, index) => <div key={item.label} style={{ ...box, padding: 14, minWidth: 0, gridColumn: isMobile && index === 0 ? 'span 2' : undefined }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, color: brand }}>
              <span style={{ fontSize: 10.5, fontWeight: 800, lineHeight: 1.4, color: T.textT, textTransform: 'uppercase', letterSpacing: '.04em' }}>{item.label}</span>
              <Icon size={16}>{item.icon}</Icon>
            </div>
            <div style={{ marginTop: 10, color: T.text, fontSize: index === 0 ? 14 : 22, fontWeight: 800, overflowWrap: 'anywhere' }}>{item.value}</div>
            <div style={{ marginTop: 4, color: T.textT, fontSize: 10.5 }}>{item.note}</div>
            {index === 0 && activeSprint && <div style={{ marginTop: 10 }}><Progress value={activeSprintProgress} color={brand} /></div>}
          </div>)}
        </div>
      </section>

      <section>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 10, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 17, fontWeight: 800, color: T.text }}>Evolução dos integrantes</div>
            <div style={{ fontSize: 12, color: T.textT, marginTop: 3 }}>Frequência de atividade não é uma medida de produtividade.</div>
          </div>
          <div style={{ display: 'flex', padding: 3, borderRadius: 11, background: T.blueGl || 'rgba(52,120,200,.08)' }}>
            {[7, 30, 90].map(days => <button key={days} onClick={() => setPeriod(days)} style={{
              ...button(false), border: 0, padding: '6px 10px', fontSize: 11.5,
              background: period === days ? surface : 'transparent', color: period === days ? brand : T.textT,
              boxShadow: period === days ? '0 2px 7px rgba(30,75,120,.1)' : 'none',
            }}>{days} dias</button>)}
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${isMobile ? 1 : 2}, minmax(0, 1fr))`, gap: 12 }}>
          {(profileRows.length ? profileRows : [
            { id: 'nicolas', name: 'Nicolas Andrade Barboza', area: 'Desenvolvimento' },
            { id: 'integrante_2', name: 'Integrante 2', area: 'A definir' },
          ]).map(profile => {
            const personEvents = eventsInPeriod.filter(event => norm(event.actor) === norm(profile.name));
            const personCards = data.cards.filter(card =>
              (norm(card.created_by) === norm(profile.name) || (card.assignees || []).some(name => norm(name) === norm(profile.name)))
              && /conclu/i.test(listsById.get(card.list_id)?.title || ''));
            const weekly = (personEvents.length / Math.max(1, period / 7)).toFixed(1);
            const last = personEvents[0];
            const editable = profileEditing === profile.id;
            return <article key={profile.id} style={{ ...box, padding: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 42, height: 42, borderRadius: 14, display: 'grid', placeItems: 'center', background: T.blueGl || 'rgba(52,120,200,.11)', color: brand, fontSize: 13, fontWeight: 800 }}>{initials(profile.name)}</div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 800, color: T.text, fontSize: 14 }}>{profile.name}</div>
                  <div style={{ color: T.textT, fontSize: 11.5 }}>{profile.area || 'Área não definida'}</div>
                </div>
                <button onClick={() => editable ? setProfileEditing(null) : editProfile(profile)} style={button(false)}>{editable ? 'Cancelar' : 'Editar'}</button>
              </div>
              {editable ? <form onSubmit={saveProfile} style={{ display: 'grid', gap: 9, marginTop: 13 }}>
                <label style={fieldLabel}>Nome<input style={inputStyle} value={profileForm.name} onChange={e => setProfileForm({ ...profileForm, name: e.target.value })} /></label>
                <label style={fieldLabel}>Área<input style={inputStyle} value={profileForm.area} onChange={e => setProfileForm({ ...profileForm, area: e.target.value })} /></label>
                <label style={fieldLabel}>Atividade atual<input style={inputStyle} value={profileForm.current_activity} onChange={e => setProfileForm({ ...profileForm, current_activity: e.target.value })} /></label>
                <label style={fieldLabel}>Próximo foco<input style={inputStyle} value={profileForm.next_focus} onChange={e => setProfileForm({ ...profileForm, next_focus: e.target.value })} /></label>
                <button disabled={saving} style={button(true)}>Salvar informações</button>
              </form> : <>
                <div style={{ marginTop: 13, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  {[
                    ['Atividades no período', personEvents.length],
                    ['Média semanal', `${weekly}`],
                    ['Tarefas concluídas', personCards.length],
                  ].map(([label, value]) => <div key={label} style={{ padding: 9, borderRadius: 11, background: T.page }}>
                    <div style={{ color: T.textT, fontSize: 9.5, fontWeight: 700 }}>{label}</div>
                    <div style={{ color: T.text, fontWeight: 800, fontSize: 17, marginTop: 3 }}>{value}</div>
                  </div>)}
                </div>
                <BarChart events={personEvents} days={period} color={brand} now={now} />
                <div style={{ display: 'grid', gap: 5, marginTop: 8, fontSize: 11.5, color: T.textS }}>
                  <div><b>Última atualização:</b> {last ? `${asDate(last.created_at)} · ${last.summary}` : 'Sem atualizações no período'}</div>
                  <div><b>Atividade atual:</b> {profile.current_activity || 'Não declarada'}</div>
                  <div><b>Próximo foco:</b> {profile.next_focus || 'Não declarado'}</div>
                  {profile.updated_by && <div style={{ color: T.textT }}>Informações registradas por {profile.updated_by}</div>}
                </div>
              </>}
            </article>;
          })}
        </div>
      </section>

      <section>
        <div style={{ fontSize: 17, fontWeight: 800, color: T.text, marginBottom: 10 }}>Evolução do projeto</div>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${isMobile ? 2 : 4}, minmax(0, 1fr))`, gap: 10 }}>
          {projectStats.map(item => <div key={item.label} style={{ ...box, padding: 14 }}>
            <div style={{ color: T.textT, fontSize: 11, fontWeight: 700 }}>{item.label}</div>
            <div style={{ color: item.color, fontSize: 23, fontWeight: 800, marginTop: 5 }}>{item.value}</div>
          </div>)}
        </div>
        <div style={{ ...box, marginTop: 10, padding: 16 }}>
          <div style={{ fontSize: 13, color: T.text, fontWeight: 800, marginBottom: 3 }}>Entregas concluídas ao longo do tempo</div>
          <div style={{ fontSize: 11, color: T.textT }}>Eventos registrados nas tarefas do KanBan</div>
          <BarChart events={events.filter(event => /conclu/i.test(event.summary))} days={period} color="#299D78" now={now} />
        </div>
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${isMobile ? 1 : 2}, minmax(0, 1fr))`, gap: 12 }}>
        <section style={{ ...box, padding: 16 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: T.text, marginBottom: 4 }}>Atividades recentes</div>
          {renderEventList(latestEvents)}
        </section>
        <section style={{ ...box, padding: 16 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: T.text, marginBottom: 4 }}>Registro compartilhado</div>
          <p style={{ color: T.textT, fontSize: 12, lineHeight: 1.55, margin: '6px 0 12px' }}>
            Ideias e Sprints ficam salvas no Supabase. O histórico de tarefas vem do KanBan existente. As atualizações exibidas são registros de atividade, não uma avaliação de desempenho.
          </p>
          {data.profiles.some(profile => profile.id === 'integrante_2' && profile.name === 'Integrante 2') && (
            <div style={{ borderRadius: 11, padding: 11, background: T.page, color: T.textS, fontSize: 11.5 }}>
              O segundo perfil ainda precisa ser identificado e configurado.
            </div>
          )}
        </section>
      </div>
    </div>
  );

  const renderIdeas = () => (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={{ ...box, padding: 18, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div style={{ color: T.text, fontSize: 18, fontWeight: 800 }}>Banco de ideias</div>
          <div style={{ color: T.textT, fontSize: 12, marginTop: 4 }}>Sugestões futuras não são compromissos até entrarem no planejamento.</div>
        </div>
        <button onClick={() => { setSelectedIdea(null); setIdeaFormOpen(!ideaFormOpen); }} style={button(true)}><Icon size={15}><path d="M12 5v14M5 12h14" /></Icon> Nova ideia</button>
      </div>
      {ideaFormOpen && <form onSubmit={saveIdea} style={{ ...box, padding: 18, display: 'grid', gridTemplateColumns: `repeat(${isMobile ? 1 : 2}, minmax(0, 1fr))`, gap: 12 }}>
        <label style={fieldLabel}>Título<input required maxLength={140} style={inputStyle} value={ideaForm.title} onChange={e => setIdeaForm({ ...ideaForm, title: e.target.value })} /></label>
        <label style={fieldLabel}>Módulo relacionado<select style={inputStyle} value={ideaForm.module_name} onChange={e => setIdeaForm({ ...ideaForm, module_name: e.target.value })}>
          <option value="">Não definido</option>{MODULOS.map(module => <option key={module} value={module}>{module}</option>)}
        </select></label>
        <label style={fieldLabel}>Categoria<select style={inputStyle} value={ideaForm.category} onChange={e => setIdeaForm({ ...ideaForm, category: e.target.value })}>
          {CATEGORIAS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label style={fieldLabel}>Prioridade sugerida<select style={inputStyle} value={ideaForm.priority} onChange={e => setIdeaForm({ ...ideaForm, priority: e.target.value })}>
          {PRIORIDADES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label style={{ ...fieldLabel, gridColumn: isMobile ? undefined : '1 / -1' }}>Descrição<textarea rows={3} style={{ ...inputStyle, resize: 'vertical' }} value={ideaForm.description} onChange={e => setIdeaForm({ ...ideaForm, description: e.target.value })} /></label>
        <div style={{ display: 'flex', gap: 8, gridColumn: isMobile ? undefined : '1 / -1' }}>
          <button disabled={saving} style={button(true)}>Salvar ideia</button>
          <button type="button" onClick={() => setIdeaFormOpen(false)} style={button(false)}>Cancelar</button>
        </div>
      </form>}
      <div style={{ ...box, padding: 13, display: 'grid', gridTemplateColumns: `repeat(${isMobile ? 2 : 4}, minmax(0, 1fr))`, gap: 9 }}>
        <select aria-label="Filtrar por autor" style={inputStyle} value={ideaFilters.author} onChange={e => setIdeaFilters({ ...ideaFilters, author: e.target.value })}>
          <option value="">Todos os autores</option>{[...new Set(data.ideas.map(idea => idea.author))].map(author => <option key={author}>{author}</option>)}
        </select>
        <select aria-label="Filtrar por categoria" style={inputStyle} value={ideaFilters.category} onChange={e => setIdeaFilters({ ...ideaFilters, category: e.target.value })}>
          <option value="">Todas as categorias</option>{CATEGORIAS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <select aria-label="Filtrar por módulo" style={inputStyle} value={ideaFilters.module} onChange={e => setIdeaFilters({ ...ideaFilters, module: e.target.value })}>
          <option value="">Todos os módulos</option>{[...new Set(data.ideas.map(idea => idea.module_name).filter(Boolean))].map(module => <option key={module}>{module}</option>)}
        </select>
        <select aria-label="Filtrar por status" style={inputStyle} value={ideaFilters.status} onChange={e => setIdeaFilters({ ...ideaFilters, status: e.target.value })}>
          <option value="">Todos os status</option>{STATUS_IDEIA.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      {loading ? <div style={{ color: T.textT, padding: 20 }}>Carregando ideias…</div> : filteredIdeas.length ? <div style={{ display: 'grid', gap: 10 }}>
        {filteredIdeas.map(idea => <article key={idea.id} style={{ ...box, padding: 16 }}>
          <div style={{ display: 'flex', alignItems: 'start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, color: T.text, fontSize: 15 }}>{idea.title}</h3>
                <span style={{ borderRadius: 20, background: T.blueGl || 'rgba(52,120,200,.1)', color: brand, fontSize: 10.5, fontWeight: 800, padding: '4px 8px' }}>{labelOf(STATUS_IDEIA, idea.status)}</span>
              </div>
              {idea.description && <p style={{ margin: '8px 0', color: T.textS, fontSize: 12.5, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{idea.description}</p>}
              <div style={{ color: T.textT, fontSize: 11.5 }}>{idea.author} · {asDate(idea.created_at)} · {idea.module_name || 'Sem módulo'} · {labelOf(CATEGORIAS, idea.category)} · Prioridade {labelOf(PRIORIDADES, idea.priority)}</div>
              {idea.kanban_card_id && <div style={{ color: '#299D78', fontSize: 11.5, marginTop: 7, fontWeight: 700 }}>Vinculada a uma tarefa no KanBan</div>}
            </div>
            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
              <select aria-label={`Status de ${idea.title}`} value={idea.status} onChange={e => updateIdeaStatus(idea, e.target.value)} style={{ ...inputStyle, width: 'auto', minWidth: 128, padding: '8px 10px' }}>
                {STATUS_IDEIA.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              {!idea.kanban_card_id && ['aprovada', 'planejada'].includes(idea.status) && <button onClick={() => convertIdea(idea)} disabled={saving || !data.room} style={button(true)}>Criar tarefa</button>}
              <button onClick={() => setSelectedIdea(selectedIdea?.id === idea.id ? null : { ...idea, comments: data.comments.filter(comment => comment.idea_id === idea.id) })} style={button(false)}>
                Comentários ({data.comments.filter(comment => comment.idea_id === idea.id).length})
              </button>
            </div>
          </div>
          {selectedIdea?.id === idea.id && <div style={{ marginTop: 13, paddingTop: 12, borderTop: `1px solid ${border}` }}>
            {renderEventList(data.comments.filter(comment => comment.idea_id === idea.id).map(comment => ({
              id: comment.id, actor: comment.author, summary: comment.text, created_at: comment.created_at, entity_type: 'comentario',
            })), 'Ainda não há comentários.')}
            <form onSubmit={addIdeaComment} style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <input aria-label="Novo comentário" style={inputStyle} value={commentText} onChange={e => setCommentText(e.target.value)} placeholder="Escreva um comentário…" />
              <button disabled={saving || !commentText.trim()} style={button(true)}>Enviar</button>
            </form>
          </div>}
        </article>)}
      </div> : <div style={{ ...box, padding: 28, textAlign: 'center', color: T.textT, fontSize: 13 }}>
        Ainda não há ideias com esses filtros. Registre uma sugestão para guardar para depois.
      </div>}
    </div>
  );

  const renderSprintDetail = () => {
    if (!selectedSprint) return null;
    const progress = cardProgress(selectedSprint.id);
    return <div style={{ display: 'grid', gap: 12 }}>
      <section style={{ ...box, padding: 18 }}>
        <div style={{ display: 'flex', alignItems: 'start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <button onClick={() => setSelectedSprintId(null)} style={{ ...button(false), marginBottom: 9 }}>← Todas as Sprints</button>
            <div style={{ color: T.text, fontSize: 20, fontWeight: 800 }}>{selectedSprint.name}</div>
            <div style={{ color: T.textT, fontSize: 12, marginTop: 4 }}>{asDate(selectedSprint.starts_on)} – {asDate(selectedSprint.ends_on)} · {labelOf(STATUS_SPRINT, selectedSprint.status)}</div>
          </div>
          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            <button onClick={() => openSprintForm(selectedSprint)} style={button(false)}>Editar</button>
            {selectedSprint.status === 'planejada' && <button disabled={!!activeSprint} onClick={() => startSprint(selectedSprint)} style={button(true)}>{activeSprint ? 'Já há Sprint ativa' : 'Iniciar Sprint'}</button>}
            {selectedSprint.status === 'ativa' && <button onClick={() => { setFinishSprintId(selectedSprint.id); setTransferSprintId(''); }} style={button(true)}>Encerrar Sprint</button>}
          </div>
        </div>
        <div style={{ marginTop: 15 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', color: T.textS, fontSize: 11.5, marginBottom: 6 }}>
            <span>Progresso automático · {selectedSprintTasks.filter(card => /conclu/i.test(listsById.get(card.list_id)?.title || '')).length} de {selectedSprintTasks.length} tarefas</span><b>{progress}%</b>
          </div>
          <Progress value={progress} />
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 15 }}>
          {['resumo', 'tarefas', 'atividades', 'retrospectiva'].map(section => <button key={section} onClick={() => setSprintSection(section)} style={{
            ...button(false), background: sprintSection === section ? T.blueGl || 'rgba(52,120,200,.1)' : surface,
            color: sprintSection === section ? brand : T.textS, borderColor: sprintSection === section ? brand : border,
          }}>{section[0].toUpperCase() + section.slice(1)}</button>)}
        </div>
      </section>
      {sprintSection === 'resumo' && <section style={{ ...box, padding: 18 }}>
        <h3 style={{ margin: '0 0 8px', color: T.text, fontSize: 14 }}>Objetivo da Sprint</h3>
        <div style={{ color: T.textS, fontSize: 13, lineHeight: 1.6 }}>{selectedSprint.objective || 'Objetivo ainda não informado.'}</div>
        <div style={{ display: 'flex', gap: 8, marginTop: 15, flexWrap: 'wrap' }}>
          <span style={{ ...pill(brand), background: T.blueGl || 'rgba(52,120,200,.1)' }}>{selectedSprintTasks.length} tarefas</span>
          <span style={{ ...pill('#299D78'), background: 'rgba(41,157,120,.1)' }}>{selectedSprintTasks.reduce((count, card) => count + (card.assignees || []).length, 0)} vínculos de responsáveis</span>
        </div>
      </section>}
      {sprintSection === 'tarefas' && <section style={{ ...box, padding: 18 }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: T.text, marginBottom: 10 }}>Tarefas do KanBan</div>
        {data.cards.filter(card => !card.archived).map(card => {
          const attachedSprint = linkedCards.get(card.id);
          const checked = attachedSprint === selectedSprint.id;
          const assignedElsewhere = attachedSprint && !checked;
          const column = listsById.get(card.list_id)?.title || 'Coluna';
          return <label key={card.id} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '10px 0', borderTop: `1px solid ${border}`, opacity: assignedElsewhere ? 0.55 : 1 }}>
            <input type="checkbox" checked={checked} disabled={saving || !!assignedElsewhere || selectedSprint.status === 'concluida'} onChange={e => toggleSprintTask(selectedSprint, card, e.target.checked)} />
            <span style={{ flex: 1, color: T.text, fontSize: 12.5 }}>{card.title}</span>
            <span style={{ color: T.textT, fontSize: 10.5 }}>{column}</span>
            {(card.assignees || []).map(person => <span key={person} style={{ ...pill(brand), background: T.blueGl || 'rgba(52,120,200,.1)' }}>{person}</span>)}
            {assignedElsewhere && <span style={{ color: T.textT, fontSize: 10 }}>Em outra Sprint</span>}
          </label>;
        })}
        {!data.cards.length && <div style={{ color: T.textT, fontSize: 12.5 }}>O KanBan ainda não tem tarefas para vincular.</div>}
      </section>}
      {sprintSection === 'atividades' && <section style={{ ...box, padding: 18 }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: T.text, marginBottom: 5 }}>Atividades desta Sprint</div>
        {renderEventList(sprintEvents, 'Ainda não há atualizações registradas para esta Sprint.')}
      </section>}
      {sprintSection === 'retrospectiva' && <section style={{ ...box, padding: 18 }}>
        <label style={fieldLabel}>O que aprendemos? A retrospectiva fica registrada junto à Sprint.
          <textarea rows={5} style={{ ...inputStyle, resize: 'vertical', marginTop: 7 }} value={retrospective || selectedSprint.retrospective || ''} onChange={e => setRetrospective(e.target.value)} placeholder="O que funcionou, o que pode melhorar e o que fica para a próxima Sprint?" />
        </label>
        <button onClick={() => saveRetrospective(selectedSprint)} disabled={saving} style={{ ...button(true), marginTop: 10 }}>Salvar retrospectiva</button>
      </section>}
    </div>;
  };

  const renderSprints = () => (
    <div style={{ display: 'grid', gap: 14 }}>
      {selectedSprint ? renderSprintDetail() : <>
        <div style={{ ...box, padding: 18, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ color: T.text, fontSize: 18, fontWeight: 800 }}>Sprints</div>
            <div style={{ color: T.textT, fontSize: 12, marginTop: 4 }}>Planeje períodos de trabalho usando tarefas do KanBan, sem duplicá-las.</div>
          </div>
          <button onClick={() => openSprintForm()} style={button(true)}><Icon size={15}><path d="M12 5v14M5 12h14" /></Icon> Planejar Sprint</button>
        </div>
        <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
          {STATUS_SPRINT.map(([status, label]) => <button key={status} onClick={() => setSprintFilter(status)} style={{
            ...button(false), color: sprintFilter === status ? brand : T.textS,
            background: sprintFilter === status ? T.blueGl || 'rgba(52,120,200,.1)' : surface,
          }}>{label} ({data.sprints.filter(sprint => sprint.status === status).length})</button>)}
        </div>
        {filteredSprints.length ? <div style={{ display: 'grid', gridTemplateColumns: `repeat(${isMobile ? 1 : 2}, minmax(0, 1fr))`, gap: 11 }}>
          {filteredSprints.map(sprint => {
            const taskCount = data.sprintCards.filter(link => link.sprint_id === sprint.id).length;
            const progress = cardProgress(sprint.id);
            return <button key={sprint.id} onClick={() => { setSelectedSprintId(sprint.id); setSprintSection('resumo'); setRetrospective(''); }} style={{
              ...box, padding: 17, textAlign: 'left', cursor: 'pointer', color: T.text, fontFamily: 'var(--font-body)',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>{sprint.name}</div>
                  <div style={{ color: T.textT, fontSize: 11.5, marginTop: 4 }}>{asDate(sprint.starts_on)} – {asDate(sprint.ends_on)}</div>
                </div>
                <span style={{ ...pill(sprint.status === 'ativa' ? '#299D78' : brand), background: sprint.status === 'ativa' ? 'rgba(41,157,120,.1)' : T.blueGl || 'rgba(52,120,200,.1)' }}>{labelOf(STATUS_SPRINT, sprint.status)}</span>
              </div>
              <p style={{ color: T.textS, fontSize: 12, lineHeight: 1.5, minHeight: 35, margin: '12px 0' }}>{sprint.objective || 'Objetivo ainda não definido.'}</p>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: T.textT, fontSize: 11, marginBottom: 6 }}><span>{taskCount} tarefas</span><b>{progress}%</b></div>
              <Progress value={progress} />
            </button>;
          })}
        </div> : <div style={{ ...box, padding: 28, textAlign: 'center', color: T.textT, fontSize: 13 }}>
          {sprintFilter === 'ativa' ? 'Nenhuma Sprint em andamento. Você pode iniciar uma Sprint planejada.' : sprintFilter === 'planejada' ? 'Ainda não há Sprints planejadas.' : 'Ainda não há Sprints concluídas.'}
        </div>}
      </>}
    </div>
  );

  const renderSprintForm = () => sprintFormOpen && <div role="dialog" aria-modal="true" aria-label="Planejar Sprint" style={{
    position: 'fixed', inset: 0, zIndex: 1400, background: 'rgba(13,34,58,.38)', display: 'grid', placeItems: 'center', padding: 16,
  }}>
    <form onSubmit={saveSprint} style={{ ...box, width: 520, maxWidth: '100%', padding: 20, display: 'grid', gap: 12 }}>
      <div style={{ color: T.text, fontSize: 17, fontWeight: 800 }}>{editingSprint ? 'Editar Sprint' : 'Planejar Sprint'}</div>
      <label style={fieldLabel}>Nome<input required style={inputStyle} value={sprintForm.name} onChange={e => setSprintForm({ ...sprintForm, name: e.target.value })} /></label>
      <label style={fieldLabel}>Objetivo<textarea rows={3} style={{ ...inputStyle, resize: 'vertical' }} value={sprintForm.objective} onChange={e => setSprintForm({ ...sprintForm, objective: e.target.value })} /></label>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <label style={fieldLabel}>Início<input type="date" style={inputStyle} value={sprintForm.starts_on} onChange={e => setSprintForm({ ...sprintForm, starts_on: e.target.value })} /></label>
        <label style={fieldLabel}>Término<input type="date" min={sprintForm.starts_on || undefined} style={inputStyle} value={sprintForm.ends_on} onChange={e => setSprintForm({ ...sprintForm, ends_on: e.target.value })} /></label>
      </div>
      <div style={{ color: T.textT, fontSize: 11.5 }}>As tarefas serão associadas a partir do KanBan. Nenhuma tarefa será duplicada.</div>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'end' }}>
        <button type="button" onClick={() => setSprintFormOpen(false)} style={button(false)}>Cancelar</button>
        <button disabled={saving} style={button(true)}>Salvar</button>
      </div>
    </form>
  </div>;

  const renderFinishModal = () => finishSprintId && <div role="dialog" aria-modal="true" aria-label="Encerrar Sprint" style={{
    position: 'fixed', inset: 0, zIndex: 1400, background: 'rgba(13,34,58,.38)', display: 'grid', placeItems: 'center', padding: 16,
  }}>
    <div style={{ ...box, width: 480, maxWidth: '100%', padding: 20 }}>
      <div style={{ fontSize: 17, color: T.text, fontWeight: 800 }}>Encerrar Sprint</div>
      <p style={{ color: T.textS, fontSize: 12.5, lineHeight: 1.55 }}>As tarefas não concluídas permanecem no KanBan. Se quiser, transfira-as para uma Sprint planejada.</p>
      <label style={fieldLabel}>Sprint futura (opcional)
        <select style={inputStyle} value={transferSprintId} onChange={e => setTransferSprintId(e.target.value)}>
          <option value="">Manter no histórico desta Sprint</option>
          {availableTransfers.map(sprint => <option key={sprint.id} value={sprint.id}>{sprint.name}</option>)}
        </select>
      </label>
      <div style={{ display: 'flex', justifyContent: 'end', gap: 8, marginTop: 15 }}>
        <button onClick={() => setFinishSprintId(null)} style={button(false)}>Cancelar</button>
        <button disabled={saving} onClick={finishSprint} style={button(true)}>Encerrar Sprint</button>
      </div>
    </div>
  </div>;

  const renderPage = () => {
    if (page === 'painel') return renderPanel();
    if (page === 'ideias') return renderIdeas();
    if (page === 'sprints') return renderSprints();
    return <div style={{ height: '100%', minHeight: 400, overflow: 'hidden' }}>
      {!data.room && !loading && <div style={{ padding: 16, color: T.textS }}>Configure a sala “Desenvolvimento” executando a migração Supabase para abrir o quadro.</div>}
      {data.room && <ConexaoSetorial
        authUser={authUser}
        embedded
        developmentMode
        disableSharing
        onBack={() => setPage('painel')}
        developmentSprints={data.sprints}
        developmentSprintAssignments={Object.fromEntries(linkedCards)}
      />}
    </div>;
  };

  const currentTitle = NAV.find(item => item.id === page)?.label || NAV[0].label;
  const sidebarItem = (item) => {
    const active = page === item.id;
    return <button key={item.id} onClick={() => { setPage(item.id); setSelectedSprintId(null); }} aria-current={active ? 'page' : undefined}
      style={{
        width: '100%', border: 0, borderRadius: 11, padding: isMobile ? '9px 12px' : '11px 12px',
        display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', whiteSpace: 'nowrap',
        background: active ? T.blueGl || 'rgba(52,120,200,.12)' : 'transparent',
        color: active ? brand : T.textS, fontSize: 12.5, fontWeight: active ? 800 : 650,
        fontFamily: 'var(--font-body)', textAlign: 'left',
      }}>
      <Icon size={17}>{item.icon}</Icon>{item.label}
    </button>;
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 800, display: 'flex', flexDirection: isMobile ? 'column' : 'row', background: T.page, color: T.text, fontFamily: 'var(--font-body)', minHeight: 0 }}>
      <aside style={{
        width: isMobile ? '100%' : 226, flex: isMobile ? '0 0 auto' : '0 0 226px',
        padding: isMobile ? '10px 10px 7px' : '19px 13px',
        display: 'flex', flexDirection: isMobile ? 'row' : 'column', gap: 8,
        borderRight: isMobile ? 'none' : `1px solid ${border}`,
        borderBottom: isMobile ? `1px solid ${border}` : 'none',
        background: surface, boxSizing: 'border-box', minWidth: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: isMobile ? '0 5px' : '6px 9px 20px', flex: isMobile ? '0 0 auto' : undefined }}>
          <div style={{ width: 38, height: 38, borderRadius: 12, color: '#fff', background: `linear-gradient(145deg, ${brand}, #5C9BE0)`, display: 'grid', placeItems: 'center', boxShadow: '0 5px 14px rgba(52,120,200,.2)' }}>
            <Icon size={20}><><path d="M4 7h6v6H4zM14 4h6v6h-6zM14 14h6v6h-6zM4 17h6v3H4z" /><path d="M10 10l4-3M10 13l4 3" /></></Icon>
          </div>
          {!isMobile && <div>
            <div style={{ color: T.text, fontWeight: 850, fontSize: 14 }}>Desenvolvimento</div>
            <div style={{ color: T.textT, fontSize: 10.5, marginTop: 2 }}>Central do projeto</div>
          </div>}
        </div>
        <nav aria-label="Navegação da Central de Desenvolvimento" style={{
          display: 'flex', flexDirection: isMobile ? 'row' : 'column', gap: 4, minWidth: 0,
          overflowX: isMobile ? 'auto' : 'visible', flex: isMobile ? '1 1 auto' : undefined,
        }}>
          {NAV.map(sidebarItem)}
        </nav>
        {!isMobile && <div style={{ marginTop: 'auto', borderTop: `1px solid ${border}`, padding: '14px 9px 0' }}>
          <div style={{ fontSize: 11, color: T.textT, lineHeight: 1.5 }}>Espaço interno para colaboração e evolução do projeto.</div>
          <button onClick={onBack} style={{ ...button(false), width: '100%', justifyContent: 'start', marginTop: 13 }}>
            <Icon size={15}><><path d="M19 12H5" /><path d="m12 19-7-7 7-7" /></></Icon> Voltar aos módulos
          </button>
        </div>}
      </aside>
      <main style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <header style={{ flex: '0 0 auto', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: isMobile ? '10px 14px' : '14px 24px', background: surface, borderBottom: `1px solid ${border}` }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ color: T.text, fontSize: isMobile ? 15 : 18, fontWeight: 800 }}>{currentTitle}</div>
            {!isMobile && <div style={{ color: T.textT, fontSize: 11, marginTop: 3 }}>Olá, {myName.split(' ')[0]} · espaço privado</div>}
          </div>
          {isMobile && <button onClick={onBack} style={button(false)} aria-label="Voltar aos módulos"><Icon size={15}><><path d="M19 12H5" /><path d="m12 19-7-7 7-7" /></></Icon></button>}
        </header>
        <div style={{ flex: 1, minHeight: 0, overflowY: page === 'kanban' ? 'hidden' : 'auto', padding: page === 'kanban' ? 0 : (isMobile ? 13 : 22) }}>
          {loadError && <div role="alert" style={{ ...box, padding: 14, marginBottom: 12, color: '#B54745' }}>
            Não foi possível carregar a Central: {loadError}
          </div>}
          {loading && page !== 'kanban' ? <div style={{ ...box, padding: 24, textAlign: 'center', color: T.textT }}>Carregando a Central de Desenvolvimento…</div> : renderPage()}
        </div>
      </main>
      {renderSprintForm()}
      {renderFinishModal()}
      {toast && <div role="status" style={{ position: 'fixed', zIndex: 1600, bottom: 20, left: '50%', transform: 'translateX(-50%)', maxWidth: '90vw', padding: '11px 16px', borderRadius: 12, background: T.text, color: surface, fontSize: 12.5, fontWeight: 700, boxShadow: '0 8px 25px rgba(0,0,0,.2)' }}>{toast}</div>}
    </div>
  );
}

function pill(color) {
  return {
    borderRadius: 99, color, fontSize: 10, fontWeight: 750,
    padding: '4px 8px', display: 'inline-flex', alignItems: 'center', whiteSpace: 'nowrap',
  };
}
