export type ChatThemeId = 'teal' | 'slate' | 'stone' | 'indigo';

export interface ChatTheme {
  id: ChatThemeId;
  name: string;
  description: string;
  preview: [string, string, string];
  vars: {
    canvasTop: string;
    canvasBottom: string;
    canvasBase: string;
    headerBg: string;
    headerText: string;
    surface: string;
    surfaceSubtle: string;
    surfaceHover: string;
    footerBg: string;
    border: string;
    borderStrong: string;
    userBubbleBg: string;
    userBubbleText: string;
    ink: string;
    inkMuted: string;
    inkSubtle: string;
    accent: string;
    accentHover: string;
    accentSoft: string;
    accentRing: string;
    dot: string;
    disabledBg: string;
    disabledText: string;
    selectionBg: string;
    selectionText: string;
    holidayText: string;
    eventText: string;
    overlayBg: string;
  };
}

export const CHAT_THEME_STORAGE_KEY = 'secureai-user-theme';

export const CHAT_THEMES: ChatTheme[] = [
  {
    id: 'teal',
    name: 'Forest Teal',
    description: 'Deep teal & soft mist',
    preview: ['#0F3D3E', '#EAF0EF', '#D7E7E4'],
    vars: {
      canvasTop: '#EDF3F2',
      canvasBottom: '#E0E9E7',
      canvasBase: '#E7EFED',
      headerBg: '#0F3D3E',
      headerText: '#FFFFFF',
      surface: '#FFFFFF',
      surfaceSubtle: '#F5F9F8',
      surfaceHover: '#E8F1EF',
      footerBg: '#DFE8E6',
      border: '#CBD7D5',
      borderStrong: '#AEC1BD',
      userBubbleBg: '#D4E6E3',
      userBubbleText: '#0E2D2E',
      ink: '#162626',
      inkMuted: '#465B5A',
      inkSubtle: '#5E7573',
      accent: '#0F3D3E',
      accentHover: '#0A2D2E',
      accentSoft: '#DCEAE7',
      accentRing: 'rgba(15, 61, 62, 0.16)',
      dot: '#2D6A68',
      disabledBg: '#CFDBD8',
      disabledText: '#7D928F',
      selectionBg: '#CBE0DD',
      selectionText: '#0A2D2E',
      holidayText: '#14585A',
      eventText: '#9A5B13',
      overlayBg: 'rgba(10, 32, 32, 0.42)',
    },
  },
  {
    id: 'slate',
    name: 'Executive Slate',
    description: 'Charcoal navy & pearl gray',
    preview: ['#1E293B', '#EDF1F5', '#DCE6F2'],
    vars: {
      canvasTop: '#F0F4F8',
      canvasBottom: '#E3E9F0',
      canvasBase: '#E9EEF4',
      headerBg: '#1E293B',
      headerText: '#FFFFFF',
      surface: '#FFFFFF',
      surfaceSubtle: '#F8FAFC',
      surfaceHover: '#EDF2F7',
      footerBg: '#E1E7EF',
      border: '#CBD5E1',
      borderStrong: '#AEBCCF',
      userBubbleBg: '#D9E4F1',
      userBubbleText: '#142338',
      ink: '#1E293B',
      inkMuted: '#475569',
      inkSubtle: '#64748B',
      accent: '#1E293B',
      accentHover: '#0F172A',
      accentSoft: '#E2EBF5',
      accentRing: 'rgba(30, 41, 59, 0.16)',
      dot: '#3B5980',
      disabledBg: '#CFD8E3',
      disabledText: '#8293A8',
      selectionBg: '#D4E2F2',
      selectionText: '#0F172A',
      holidayText: '#1D4E89',
      eventText: '#9A5B13',
      overlayBg: 'rgba(15, 23, 42, 0.42)',
    },
  },
  {
    id: 'stone',
    name: 'Warm Stone',
    description: 'Espresso & soft linen',
    preview: ['#3B302A', '#F1EDE7', '#E6DDD2'],
    vars: {
      canvasTop: '#F4F0EA',
      canvasBottom: '#E8E2D9',
      canvasBase: '#EEEAE3',
      headerBg: '#3B302A',
      headerText: '#FFFFFF',
      surface: '#FFFFFF',
      surfaceSubtle: '#FAF8F5',
      surfaceHover: '#F0EBE3',
      footerBg: '#E6E0D6',
      border: '#D5CCC0',
      borderStrong: '#BCB0A0',
      userBubbleBg: '#E5DACD',
      userBubbleText: '#2C221D',
      ink: '#29211D',
      inkMuted: '#5C4F47',
      inkSubtle: '#74655C',
      accent: '#3B302A',
      accentHover: '#29201C',
      accentSoft: '#EBE3D8',
      accentRing: 'rgba(59, 48, 42, 0.16)',
      dot: '#7A6254',
      disabledBg: '#D8CFC4',
      disabledText: '#96887B',
      selectionBg: '#E4D8C9',
      selectionText: '#29201C',
      holidayText: '#4F4239',
      eventText: '#965414',
      overlayBg: 'rgba(38, 28, 22, 0.42)',
    },
  },
  {
    id: 'indigo',
    name: 'Royal Indigo',
    description: 'Deep sapphire & cool mist',
    preview: ['#1F2D54', '#ECEFF6', '#DCE2F3'],
    vars: {
      canvasTop: '#F0F2F8',
      canvasBottom: '#E3E7F2',
      canvasBase: '#E9ECF5',
      headerBg: '#1F2D54',
      headerText: '#FFFFFF',
      surface: '#FFFFFF',
      surfaceSubtle: '#F7F8FC',
      surfaceHover: '#ECEFF8',
      footerBg: '#E0E5F1',
      border: '#CBD2E4',
      borderStrong: '#ADB7D1',
      userBubbleBg: '#D8DFF2',
      userBubbleText: '#17213F',
      ink: '#1C2540',
      inkMuted: '#4A5573',
      inkSubtle: '#616E8F',
      accent: '#1F2D54',
      accentHover: '#15203E',
      accentSoft: '#E2E7F5',
      accentRing: 'rgba(31, 45, 84, 0.16)',
      dot: '#445994',
      disabledBg: '#CFD6E6',
      disabledText: '#828EAD',
      selectionBg: '#D5DDF2',
      selectionText: '#15203E',
      holidayText: '#274082',
      eventText: '#9A5B13',
      overlayBg: 'rgba(18, 26, 48, 0.42)',
    },
  },
];

export function getChatTheme(id: ChatThemeId): ChatTheme {
  return CHAT_THEMES.find((theme) => theme.id === id) ?? CHAT_THEMES[0];
}

export function loadSavedChatThemeId(): ChatThemeId {
  if (typeof window === 'undefined') return 'teal';
  try {
    const saved = window.localStorage.getItem(CHAT_THEME_STORAGE_KEY);
    if (saved && CHAT_THEMES.some((theme) => theme.id === saved)) {
      return saved as ChatThemeId;
    }
  } catch {
    // localStorage may be blocked in restricted contexts.
  }
  return 'teal';
}

export function saveChatThemeId(id: ChatThemeId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CHAT_THEME_STORAGE_KEY, id);
  } catch {
    // Ignore storage write errors.
  }
}
