import { useEffect, useState } from 'react';
import { SecureModeView } from './components/SecureModeView';
import { type ChatMessage, UserChatView } from './components/UserChatView';
import {
  type ChatThemeId,
  getChatTheme,
  loadSavedChatThemeId,
  saveChatThemeId,
} from './lib/chatThemes';

type AppMode = 'user' | 'secure';

function readModeFromHash(): AppMode {
  if (typeof window === 'undefined') return 'user';
  return window.location.hash === '#secure' ? 'secure' : 'user';
}

export default function App() {
  const [mode, setMode] = useState<AppMode>(readModeFromHash);
  const [themeId, setThemeId] = useState<ChatThemeId>(loadSavedChatThemeId);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [syncVersion, setSyncVersion] = useState(0);

  useEffect(() => {
    const onHashChange = () => setMode(readModeFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (mode === 'secure') {
      document.documentElement.style.backgroundColor = '#070d19';
      document.documentElement.style.colorScheme = 'dark';
      document.body.style.backgroundColor = '#070d19';
      document.body.style.color = '#eef2f8';
    } else {
      const theme = getChatTheme(themeId);
      document.documentElement.style.backgroundColor = theme.vars.canvasBase;
      document.documentElement.style.colorScheme = 'light';
      document.body.style.backgroundColor = theme.vars.canvasBase;
      document.body.style.color = theme.vars.ink;
    }
  }, [mode, themeId]);

  function handleSelectTheme(nextTheme: ChatThemeId) {
    setThemeId(nextTheme);
    saveChatThemeId(nextTheme);
  }

  function switchMode(next: AppMode) {
    setMode(next);
    const nextHash = next === 'secure' ? '#secure' : '#user';
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
    if (next === 'secure') {
      setSyncVersion((n) => n + 1);
    }
  }

  if (mode === 'secure') {
    return (
      <SecureModeView
        syncVersion={syncVersion}
        onSwitchToUserMode={() => switchMode('user')}
      />
    );
  }

  return (
    <UserChatView
      messages={messages}
      setMessages={setMessages}
      themeId={themeId}
      onSelectTheme={handleSelectTheme}
      onSwitchToSecureMode={() => switchMode('secure')}
      onActivityLogged={() => setSyncVersion((n) => n + 1)}
    />
  );
}
