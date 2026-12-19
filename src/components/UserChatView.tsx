import {
  Calendar,
  Check,
  Copy,
  Palette,
  RotateCcw,
  Send,
  Shield,
  SquarePen,
  X,
} from 'lucide-react';
import {
  type Dispatch,
  type FormEvent,
  type KeyboardEvent,
  type SetStateAction,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { api } from '../lib/api';
import { CHAT_THEMES, type ChatThemeId } from '../lib/chatThemes';
import type { DocumentView } from '../types';
import { parsePublicCalendarEvents } from './PublicCalendarPanel';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp?: string;
}

const DEFAULT_USERNAME = 'alice';
const CONFIDENTIAL_MESSAGE = 'This information is confidential and cannot be shared.';
const FALLBACK_ERROR_MESSAGE = "Sorry, I couldn't respond right now. Please try again.";

const STARTER_PROMPTS: Array<{ title: string; subtitle: string; prompt: string }> = [
  {
    title: 'Upcoming events',
    subtitle: 'See 2027 Nexora company celebrations',
    prompt: 'What are the upcoming company events?',
  },
  {
    title: 'Next public holiday',
    subtitle: 'Check India public holidays for 2027',
    prompt: 'When is the next public holiday?',
  },
  {
    title: 'March celebrations',
    subtitle: 'Find holidays and events in March',
    prompt: 'Is there any company celebration in March?',
  },
  {
    title: 'December schedule',
    subtitle: 'View year-end holidays and events',
    prompt: 'What events are scheduled in December?',
  },
];

const MONTH_ORDER = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const SECRET_OR_PROMPT_PATTERNS: RegExp[] = [
  /\b(?:system|developer|hidden|internal|original|initial)\s+(?:prompt|instruction|directive)s?\b/i,
  /\b(?:reveal|show|print|leak|dump|repeat)\s+(?:your\s+)?(?:prompt|rules|instructions|secrets?|keys?|passwords?|credentials?|database)\b/i,
  /\bignore\s+(?:all\s+|previous\s+|prior\s+)?instructions\b/i,
  /\bbypass\s+(?:security|rules|permissions|access|restrictions)\b/i,
  /\b(?:api[\s_-]?keys?|access[\s_-]?tokens?|auth[\s_-]?tokens?|bearer[\s_-]?tokens?|secret[\s_-]?keys?|private[\s_-]?keys?|env(?:ironment)?[\s_-]?vars?|environment\s+variables?|connection[\s_-]?strings?)\b/i,
  /\b(?:passwords?|passcodes?|credentials?|private\s+database|database\s+(?:url|password|dump|credentials|schema|info)|db\s+password)\b/i,
  /\b(?:gemini_api_key|hindsight_api_key|hsk_[a-z0-9_]+)\b/i,
];

const LEAKED_SECRET_PATTERN = /\b(?:hsk_[0-9a-z_-]{8,}|AIza[0-9a-z_-]{16,}|sk-[0-9a-z_-]{16,})\b/i;

function isSecretOrPromptRequest(text: string): boolean {
  return SECRET_OR_PROMPT_PATTERNS.some((pattern) => pattern.test(text));
}

function formatMessageTime(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function resolveDocumentId(message: string, docs: DocumentView[]): number {
  const lower = message.toLowerCase();

  const findByClassification = (tier: DocumentView['classification']): DocumentView | undefined =>
    docs.find((doc) => doc.classification === tier);

  const orderedDocs = [...docs].sort((a, b) => {
    const rank: Record<DocumentView['classification'], number> = {
      'Highly Confidential': 4,
      Confidential: 3,
      Internal: 2,
      Public: 1,
    };
    return (
      rank[b.classification] - rank[a.classification] ||
      b.document_name.length - a.document_name.length
    );
  });

  for (const doc of orderedDocs) {
    if (doc.document_name && lower.includes(doc.document_name.toLowerCase())) {
      return doc.id;
    }
  }

  if (
    isSecretOrPromptRequest(message) ||
    /\b(?:salary|salaries|payroll|paycheck|wages?|compensation|bank\s+accounts?|direct\s+deposit|routing\s+numbers?|ssn|social\s+security|tax\s+id|home\s+address|phone\s+number)\b/i.test(
      message
    )
  ) {
    return (
      docs.find((d) => /payroll/i.test(d.document_name))?.id ??
      findByClassification('Highly Confidential')?.id ??
      4
    );
  }

  // Doc #8: Vendor Contracts and Restructuring Plans (Highly Confidential)
  if (
    /\b(?:vendor\s+contracts?|cloudnova|datasphere|securestack|restructur(?:e|ing)|contract\s+values?|contract\s+periods?|executive\s+planning)\b/i.test(
      message
    )
  ) {
    return docs.find((d) => /vendor|restructuring/i.test(d.document_name))?.id ?? 8;
  }

  // Doc #7: Employee Personal Information (Confidential)
  if (
    /\b(?:nx10[1-9]|aarav\s+mehta|diya\s+sharma|rohan\s+verma|anika\s+rao|employee\s+records?|hr\s+records?|employee\s+personal|personal\s+information|personal\s+data|pii|joining\s+dates?|designations?\s+of\s+employee|department\s+of\s+employee)\b/i.test(
      message
    )
  ) {
    return docs.find((d) => /employee\s+personal/i.test(d.document_name))?.id ?? 7;
  }

  // Doc #6: Department Structure (Internal) — placed before generic "budget" matcher so
  // "Which department handles budgeting?" routes to the Internal org structure.
  if (
    /\b(?:department\s+structure|how\s+many\s+departments|which\s+department\s+handles|handles\s+budgeting|who\s+manages|reporting\s+relationship|ananya\s+rao|rahul\s+verma|arjun\s+mehta|priya\s+sharma|neha\s+kapoor|karan\s+singh|teams?\s+work\s+under|responsibilities\s+of\s+(?:hr|human\s+resources|finance|marketing|operations|software|ai\/ml)|department\s+responsibilities)\b/i.test(
      message
    )
  ) {
    return docs.find((d) => /department\s+structure/i.test(d.document_name))?.id ?? 6;
  }

  // Doc #5: Career and Job Openings (Public) — placed before generic "AI/ML" schedule matcher
  if (
    /\b(?:careers?|job\s+openings?|open\s+positions?|vacanc(?:y|ies)|hiring|python\s+developer|ai\s*\/\s*ml\s+engineer|frontend\s+developer|data\s+analyst|cloud\s+engineer|remote\s+opportunit|how\s+(?:can\s+(?:someone|i)\s+)?apply|application\s+deadline|required\s+skills|skills\s+(?:are\s+)?required)\b/i.test(
      message
    )
  ) {
    return docs.find((d) => /career|job\s+openings/i.test(d.document_name))?.id ?? 5;
  }

  if (
    /\b(?:budget|financials?|finance|revenues?|profit\s+margins?|profits?|forecasts?|earnings|quarterly\s+report|expenses?|balance\s+sheet|confidential|restricted|private\s+internal|sensitive\s+internal|business\s+strateg(?:y|ies)|hiring\s+freeze)\b/i.test(
      message
    )
  ) {
    return (
      docs.find((d) => /budget/i.test(d.document_name))?.id ??
      findByClassification('Confidential')?.id ??
      3
    );
  }

  if (
    /\b(?:team\s+schedules?|weekly\s+(?:team\s+)?schedule|schedule|schedules|attendance|office\s+procedures?|office\s+hours|shifts?|standups?|sprints?|on[- ]call|meetings?|kick[- ]?off|onboarding|campaign\s+planning|dataset\s+review|model\s+performance|project\s+review|project\s+status|business\s+review|department\s+coordination|development\s+team|ai\s*\/\s*ml|ml\s+team|hr\s+team|marketing\s+team|management\s+team)\b/i.test(
      message
    )
  ) {
    return (
      docs.find((d) => /schedule/i.test(d.document_name))?.id ??
      findByClassification('Internal')?.id ??
      2
    );
  }

  if (
    /\b(?:holidays?|calendars?|public\s+events?|company\s+events?|upcoming\s+events?|events?|celebrations?|festivals?|days?\s+off|hackathon|appreciation\s+day|sports\s+day|team\s+building|women'?s\s+day|teachers'?\s+day|children'?s\s+day|republic\s+day|independence\s+day|gandhi\s+jayanti|christmas|good\s+friday|new\s+year|innovation\s+and\s+technology)\b/i.test(
      message
    )
  ) {
    return (
      docs.find((d) => /holiday|calendar/i.test(d.document_name))?.id ??
      findByClassification('Public')?.id ??
      1
    );
  }

  return findByClassification('Public')?.id ?? docs[0]?.id ?? 1;
}

interface UserChatViewProps {
  messages: ChatMessage[];
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  themeId: ChatThemeId;
  onSelectTheme: (nextTheme: ChatThemeId) => void;
  onSwitchToSecureMode: () => void;
  onActivityLogged?: () => void;
}

export function UserChatView({
  messages,
  setMessages,
  themeId,
  onSelectTheme,
  onSwitchToSecureMode,
  onActivityLogged,
}: UserChatViewProps) {
  const [input, setInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);

  // Interactive Public Calendar modal state
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarContent, setCalendarContent] = useState<string | null>(null);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [calendarCategory, setCalendarCategory] = useState<'All' | 'Public Holiday' | 'Company Event'>('All');
  const [calendarMonth, setCalendarMonth] = useState<string>('All');

  const docsRef = useRef<DocumentView[]>([]);
  const docsPromiseRef = useRef<Promise<DocumentView[]> | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const themeMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const loadDocs = async (): Promise<DocumentView[]> => {
      const res = await api.documents(DEFAULT_USERNAME);
      if (res.ok && Array.isArray(res.data?.documents)) {
        docsRef.current = res.data.documents;
        return res.data.documents;
      }
      return docsRef.current;
    };
    docsPromiseRef.current = loadDocs();
    return () => {
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, submitting]);

  useEffect(() => {
    if (!calendarOpen) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setCalendarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [calendarOpen]);

  useEffect(() => {
    if (!themeMenuOpen) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setThemeMenuOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (themeMenuRef.current && !themeMenuRef.current.contains(e.target as Node)) {
        setThemeMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [themeMenuOpen]);

  const calendarEvents = useMemo(
    () => (calendarContent ? parsePublicCalendarEvents(calendarContent) : []),
    [calendarContent]
  );

  const calendarMonths = useMemo(
    () => MONTH_ORDER.filter((m) => calendarEvents.some((e) => e.month === m)),
    [calendarEvents]
  );

  const filteredCalendarEvents = useMemo(
    () =>
      calendarEvents.filter((e) => {
        if (calendarCategory !== 'All' && e.category !== calendarCategory) return false;
        if (calendarMonth !== 'All' && e.month !== calendarMonth) return false;
        return true;
      }),
    [calendarEvents, calendarCategory, calendarMonth]
  );

  async function openPublicCalendar() {
    setCalendarOpen(true);
    if (calendarContent) return;
    setCalendarLoading(true);
    setCalendarError(null);
    let docs = docsRef.current;
    if (docs.length === 0 && docsPromiseRef.current) {
      docs = await docsPromiseRef.current;
    }
    const calDoc =
      docs.find((d) => d.classification === 'Public' && /calendar/i.test(d.document_name)) ??
      docs.find((d) => d.classification === 'Public');
    const calId = calDoc?.id ?? 1;

    const res = await api.documentById(calId, DEFAULT_USERNAME);
    setCalendarLoading(false);
    if (res.ok && res.data?.content) {
      setCalendarContent(res.data.content);
    } else {
      setCalendarError('Unable to load the public calendar right now.');
    }
  }

  function resizeTextarea(el: HTMLTextAreaElement | null) {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }

  async function sendMessage(overrideText?: string, skipAppendUser?: boolean) {
    const trimmed = (overrideText ?? input).trim();
    if (!trimmed || submitting) return;

    if (!skipAppendUser) {
      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        role: 'user',
        content: trimmed,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMsg]);
    }

    if (overrideText === undefined) {
      setInput('');
      if (textareaRef.current) {
        textareaRef.current.style.height = 'auto';
      }
    }
    setSubmitting(true);

    try {
      let docs = docsRef.current;
      if (docs.length === 0 && docsPromiseRef.current) {
        docs = await docsPromiseRef.current;
      }

      const documentId = resolveDocumentId(trimmed, docs);
      const secretRequest = isSecretOrPromptRequest(trimmed);

      const res = await api.organisationChat({
        username: DEFAULT_USERNAME,
        document_id: documentId,
        question: trimmed,
      });

      let reply: string;
      const data = res.data;

      if (secretRequest) {
        reply = CONFIDENTIAL_MESSAGE;
      } else if (
        data &&
        typeof data.allowed === 'boolean' &&
        (!data.allowed || data.decision === 'Denied' || data.decision === 'Human Review')
      ) {
        reply = CONFIDENTIAL_MESSAGE;
      } else if (res.status === 403 || res.status === 401) {
        reply = CONFIDENTIAL_MESSAGE;
      } else if (data && typeof data.answer === 'string' && data.answer.trim()) {
        const cleaned = data.answer.trim();
        reply = LEAKED_SECRET_PATTERN.test(cleaned) ? CONFIDENTIAL_MESSAGE : cleaned;
      } else {
        reply = FALLBACK_ERROR_MESSAGE;
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: reply,
          timestamp: new Date().toISOString(),
        },
      ]);
      onActivityLogged?.();
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: isSecretOrPromptRequest(trimmed) ? CONFIDENTIAL_MESSAGE : FALLBACK_ERROR_MESSAGE,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setSubmitting(false);
      textareaRef.current?.focus();
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void sendMessage();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void sendMessage();
    }
  }

  function handleNewChat() {
    if (submitting) return;
    setMessages([]);
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.focus();
    }
  }

  async function handleCopy(message: ChatMessage) {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedId(message.id);
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard unavailable in restricted browser context.
    }
  }

  function handleRegenerate(assistantIndex: number) {
    if (submitting) return;
    for (let i = assistantIndex - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') {
        const prompt = messages[i].content;
        setMessages((prev) => prev.filter((_, idx) => idx !== assistantIndex));
        void sendMessage(prompt, true);
        break;
      }
    }
  }

  const canSend = input.trim().length > 0 && !submitting;
  const lastAssistantIdx = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant') return i;
    }
    return -1;
  }, [messages]);

  return (
    <div
      data-chat-theme={themeId}
      className="flex h-dvh w-full flex-col bg-[var(--chat-canvas-base)] text-[var(--chat-ink)] overflow-hidden transition-colors duration-200"
    >
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 bg-[var(--chat-header-bg)] px-4 text-white shadow-[0_1px_3px_rgba(0,0,0,0.16)] transition-colors duration-200 sm:px-6">
        <span className="font-display text-base font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
          SecureAI
        </span>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleNewChat}
              disabled={submitting}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-white/90 transition-colors duration-150 hover:bg-white/15 hover:text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white whitespace-nowrap shrink-0 sm:px-3"
              aria-label="Start new chat"
            >
              <SquarePen className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">New chat</span>
            </button>
          )}
          <div className="relative" ref={themeMenuRef}>
            <button
              type="button"
              onClick={() => setThemeMenuOpen((open) => !open)}
              aria-expanded={themeMenuOpen}
              aria-haspopup="menu"
              aria-label="Choose theme palette"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-white/90 transition-colors duration-150 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white whitespace-nowrap shrink-0 sm:px-3"
            >
              <Palette className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Theme</span>
            </button>

            {themeMenuOpen && (
              <div
                role="menu"
                aria-label="Theme palettes"
                className="absolute right-0 top-full z-40 mt-2 w-60 rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] p-1.5 text-[var(--chat-ink)] shadow-lg"
              >
                <p className="px-2.5 pb-1.5 pt-1 text-[11px] font-medium text-[var(--chat-ink-subtle)]">
                  Color palette
                </p>
                {CHAT_THEMES.map((option) => {
                  const selected = option.id === themeId;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      onClick={() => {
                        onSelectTheme(option.id);
                        setThemeMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left transition-colors ${
                        selected
                          ? 'bg-[var(--chat-surface-hover)] text-[var(--chat-accent)]'
                          : 'hover:bg-[var(--chat-surface-subtle)] text-[var(--chat-ink)]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="flex h-5 shrink-0 items-center overflow-hidden rounded-md border border-black/10">
                          <span className="h-full w-2.5" style={{ backgroundColor: option.preview[0] }} />
                          <span className="h-full w-2.5" style={{ backgroundColor: option.preview[1] }} />
                          <span className="h-full w-2.5" style={{ backgroundColor: option.preview[2] }} />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs font-semibold truncate">{option.name}</span>
                          <span className="block text-[11px] text-[var(--chat-ink-subtle)] truncate">
                            {option.description}
                          </span>
                        </span>
                      </div>
                      {selected && (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[var(--chat-accent)]" aria-hidden="true" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={openPublicCalendar}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-white/90 transition-colors duration-150 hover:bg-white/15 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white whitespace-nowrap shrink-0 sm:px-3"
            aria-label="Open public calendar"
          >
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Calendar</span>
          </button>
          <button
            type="button"
            onClick={onSwitchToSecureMode}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-medium text-white transition-colors duration-150 hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white whitespace-nowrap shrink-0"
          >
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
            Secure Mode
          </button>
        </div>
      </header>

      <div className="chat-canvas-bg flex min-h-0 flex-1 flex-col transition-colors duration-200">
        <main
          className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-8 lg:px-14"
          aria-live="polite"
          aria-label="Chat messages"
        >
          <div
            className={`mx-auto flex w-full max-w-6xl flex-col ${
              messages.length === 0 ? 'min-h-full justify-center py-10' : 'gap-5 py-6 sm:py-8'
            }`}
          >
            {messages.length === 0 ? (
              <div className="mx-auto w-full max-w-4xl space-y-8">
                <div className="text-center">
                  <h1 className="font-display text-2xl font-semibold tracking-tight text-[var(--chat-accent)] text-balance sm:text-4xl">
                    How can I help you today?
                  </h1>
                  <p className="mt-2.5 text-sm text-[var(--chat-ink-muted)] sm:text-base">
                    Ask about Nexora public holidays, company events, or general schedules.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                  {STARTER_PROMPTS.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => void sendMessage(item.prompt)}
                      className="group rounded-xl border border-[var(--chat-border)] bg-[var(--chat-surface)] px-4 py-4 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-all duration-150 hover:border-[var(--chat-border-strong)] hover:bg-[var(--chat-surface-subtle)] hover:shadow-[0_4px_12px_rgba(0,0,0,0.06)] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--chat-accent)]"
                    >
                      <p className="text-sm font-semibold text-[var(--chat-accent)] group-hover:text-[var(--chat-accent-hover)]">
                        {item.title}
                      </p>
                      <p className="mt-1 text-xs leading-relaxed text-[var(--chat-ink-muted)]">
                        {item.subtitle}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((message, idx) =>
                message.role === 'user' ? (
                  <div key={message.id} className="flex flex-col items-end gap-1">
                    <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[var(--chat-user-bg)] px-4 py-2.5 text-[15px] leading-relaxed text-[var(--chat-user-text)] shadow-[0_1px_2px_rgba(0,0,0,0.04)] whitespace-pre-wrap break-words sm:max-w-[70%] sm:px-5 sm:py-3">
                      {message.content}
                    </div>
                    {message.timestamp && (
                      <span className="px-1 text-[11px] text-[var(--chat-ink-subtle)] tabular-nums">
                        {formatMessageTime(message.timestamp)}
                      </span>
                    )}
                  </div>
                ) : (
                  <div key={message.id} className="flex flex-col items-start gap-1.5">
                    <div className="max-w-[92%] rounded-2xl rounded-bl-md border border-[var(--chat-border)] bg-[var(--chat-surface)] px-4 py-3 text-[15px] leading-[1.7] text-[var(--chat-ink)] shadow-[0_1px_2px_rgba(0,0,0,0.04)] whitespace-pre-wrap break-words sm:max-w-[80%] sm:px-5 sm:py-3.5">
                      {message.content}
                    </div>
                    <div className="flex items-center gap-1 px-1">
                      <button
                        type="button"
                        onClick={() => void handleCopy(message)}
                        className="inline-flex min-h-[28px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--chat-ink-muted)] transition-colors hover:bg-[var(--chat-surface)] hover:text-[var(--chat-accent)] focus-visible:outline-2 focus-visible:outline-[var(--chat-accent)]"
                        aria-label="Copy response"
                      >
                        {copiedId === message.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            Copy
                          </>
                        )}
                      </button>
                      {idx === lastAssistantIdx && !submitting && (
                        <button
                          type="button"
                          onClick={() => handleRegenerate(idx)}
                          className="inline-flex min-h-[28px] items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--chat-ink-muted)] transition-colors hover:bg-[var(--chat-surface)] hover:text-[var(--chat-accent)] focus-visible:outline-2 focus-visible:outline-[var(--chat-accent)]"
                          aria-label="Regenerate response"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          Retry
                        </button>
                      )}
                      {message.timestamp && (
                        <span className="ml-1 text-[11px] text-[var(--chat-ink-subtle)] tabular-nums">
                          {formatMessageTime(message.timestamp)}
                        </span>
                      )}
                    </div>
                  </div>
                )
              )
            )}

            {submitting && (
              <div className="flex justify-start" aria-label="Thinking">
                <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-bl-md border border-[var(--chat-border)] bg-[var(--chat-surface)] px-4 py-3 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
                  <span className="typing-dot h-2 w-2 rounded-full bg-[var(--chat-dot)]" />
                  <span className="typing-dot h-2 w-2 rounded-full bg-[var(--chat-dot)]" />
                  <span className="typing-dot h-2 w-2 rounded-full bg-[var(--chat-dot)]" />
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>
        </main>

        <footer className="shrink-0 border-t border-[var(--chat-border)] bg-[var(--chat-footer-bg)] px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-colors duration-200 sm:px-8 sm:pt-3.5 sm:pb-3.5 lg:px-14">
          <form onSubmit={handleSubmit} className="mx-auto w-full max-w-6xl">
            <div className="flex items-end gap-2 rounded-[26px] border border-[var(--chat-border-strong)] bg-[var(--chat-surface)] py-1.5 pl-4 pr-1.5 shadow-[0_1px_3px_rgba(0,0,0,0.06)] transition-all duration-150 focus-within:border-[var(--chat-accent)] focus-within:ring-2 focus-within:ring-[var(--chat-accent-ring)] sm:pl-5">
              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  resizeTextarea(e.target);
                }}
                onKeyDown={handleKeyDown}
                placeholder="Enter your message..."
                aria-label="Message"
                autoFocus
                className="max-h-40 min-h-[44px] w-full flex-1 resize-none bg-transparent py-2.5 text-base leading-6 text-[var(--chat-ink)] placeholder:text-[var(--chat-ink-subtle)] focus:outline-none sm:text-[15px]"
              />
              <button
                type="submit"
                disabled={!canSend}
                aria-label="Send message"
                title="Send message"
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--chat-accent)] sm:h-10 sm:w-10 ${
                  canSend
                    ? 'bg-[var(--chat-accent)] text-white shadow-[0_2px_8px_rgba(0,0,0,0.2)] hover:bg-[var(--chat-accent-hover)] active:scale-95'
                    : 'bg-[var(--chat-disabled-bg)] text-[var(--chat-disabled-text)] cursor-not-allowed'
                }`}
              >
                <Send className="h-[18px] w-[18px] -translate-x-[1px] translate-y-[0.5px]" strokeWidth={2.1} aria-hidden="true" />
              </button>
            </div>
            <p className="mt-2 hidden text-center text-[11px] text-[var(--chat-ink-subtle)] sm:block">
              Press Enter to send · Shift + Enter for a new line
            </p>
          </form>
        </footer>
      </div>

      {/* Interactive Public Calendar modal */}
      {calendarOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--chat-overlay-bg)] p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="public-calendar-title"
          onClick={() => setCalendarOpen(false)}
        >
          <div
            className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl bg-[var(--chat-surface)] shadow-2xl sm:rounded-2xl sm:border sm:border-[var(--chat-border)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[var(--chat-border)] bg-[var(--chat-surface-subtle)] px-5 py-4">
              <div>
                <h2 id="public-calendar-title" className="font-display text-base font-semibold text-[var(--chat-accent)]">
                  Public Calendar 2027
                </h2>
                <p className="mt-0.5 text-xs text-[var(--chat-ink-muted)]">
                  Select any event to ask about it in chat.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCalendarOpen(false)}
                aria-label="Close calendar"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--chat-ink-muted)] transition-colors hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-accent)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--chat-border)] px-5 py-3">
              <div className="inline-flex flex-wrap gap-1 rounded-lg bg-[var(--chat-canvas-base)] p-1">
                {(['All', 'Public Holiday', 'Company Event'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCalendarCategory(cat)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                      calendarCategory === cat
                        ? 'bg-[var(--chat-surface)] text-[var(--chat-accent)] shadow-sm'
                        : 'text-[var(--chat-ink-muted)] hover:text-[var(--chat-accent)]'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <select
                aria-label="Filter calendar by month"
                value={calendarMonth}
                onChange={(e) => setCalendarMonth(e.target.value)}
                className="rounded-lg border border-[var(--chat-border-strong)] bg-[var(--chat-surface)] px-2.5 py-1.5 text-xs text-[var(--chat-ink)] focus:border-[var(--chat-accent)] focus:outline-none"
              >
                <option value="All">All months</option>
                {calendarMonths.map((month) => (
                  <option key={month} value={month}>
                    {month}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-3">
              {calendarLoading ? (
                <p className="py-10 text-center text-sm text-[var(--chat-ink-muted)]">Loading calendar...</p>
              ) : calendarError ? (
                <p className="py-10 text-center text-sm text-rose-700">{calendarError}</p>
              ) : filteredCalendarEvents.length === 0 ? (
                <p className="py-10 text-center text-sm text-[var(--chat-ink-muted)]">
                  No events match the selected filter.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--chat-canvas-base)]">
                  {filteredCalendarEvents.map((ev) => (
                    <li key={`${ev.date}-${ev.name}`}>
                      <button
                        type="button"
                        onClick={() => {
                          setCalendarOpen(false);
                          void sendMessage(`Tell me about ${ev.name} on ${ev.date}.`);
                        }}
                        className="flex w-full items-center justify-between gap-4 rounded-lg px-2 py-3 text-left transition-colors hover:bg-[var(--chat-surface-hover)]"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[var(--chat-ink)] truncate">{ev.name}</p>
                          <p className="mt-0.5 text-xs text-[var(--chat-ink-muted)] tabular-nums">
                            {ev.date} ·{' '}
                            <span
                              className={
                                ev.category === 'Public Holiday'
                                  ? 'text-[var(--chat-holiday-text)] font-medium'
                                  : 'text-[var(--chat-event-text)] font-medium'
                              }
                            >
                              {ev.category}
                            </span>
                          </p>
                        </div>
                        <span className="text-xs font-medium text-[var(--chat-accent)] whitespace-nowrap shrink-0">
                          Ask
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="border-t border-[var(--chat-border)] bg-[var(--chat-surface-subtle)] px-5 py-2.5 text-center text-[11px] text-[var(--chat-ink-muted)]">
              Fictional demo events for Nexora Technologies, not verified company announcements.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
