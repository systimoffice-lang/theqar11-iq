import { useCallback, useEffect, useState } from 'react';
import { isIosDevice, isStandalonePwa } from './pushNotifications';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __deferredPwaPrompt?: BeforeInstallPromptEvent | null;
    __pwaInstalled?: boolean;
  }
}

let sharedDeferredPrompt: BeforeInstallPromptEvent | null =
  typeof window !== 'undefined' ? window.__deferredPwaPrompt || null : null;
let sharedInstalled =
  typeof window !== 'undefined'
    ? Boolean(window.__pwaInstalled) || isStandalonePwa()
    : false;
let listenersInitialized = false;
const subscribers = new Set<() => void>();

function notifySubscribers() {
  for (const listener of subscribers) {
    listener();
  }
}

function initGlobalPwaListeners() {
  if (listenersInitialized || typeof window === 'undefined') return;
  listenersInitialized = true;

  if (window.__deferredPwaPrompt) {
    sharedDeferredPrompt = window.__deferredPwaPrompt;
  }
  if (window.__pwaInstalled || isStandalonePwa()) {
    sharedInstalled = true;
  }

  const syncPromptFromWindow = () => {
    if (window.__deferredPwaPrompt) {
      sharedDeferredPrompt = window.__deferredPwaPrompt;
      notifySubscribers();
    }
  };

  const onBeforeInstall = (e: Event) => {
    e.preventDefault();
    const evt = e as BeforeInstallPromptEvent;
    window.__deferredPwaPrompt = evt;
    sharedDeferredPrompt = evt;
    notifySubscribers();
  };

  const onInstalled = () => {
    window.__deferredPwaPrompt = null;
    window.__pwaInstalled = true;
    sharedDeferredPrompt = null;
    sharedInstalled = true;
    notifySubscribers();
  };

  window.addEventListener('beforeinstallprompt', onBeforeInstall);
  window.addEventListener('appinstalled', onInstalled);
  window.addEventListener('alsadiqoon:pwa-prompt-ready', syncPromptFromWindow);
  window.addEventListener('alsadiqoon:pwa-installed', onInstalled);

  try {
    const mq = window.matchMedia('(display-mode: standalone)');
    const onDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        onInstalled();
      }
    };
    mq.addEventListener('change', onDisplayModeChange);
  } catch {
    // ignore unsupported media query listeners
  }
}

initGlobalPwaListeners();

export function isAndroidDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /android/i.test(navigator.userAgent);
}

export function usePWAInstall() {
  const [, setTick] = useState(0);
  const isIos = isIosDevice();
  const isAndroid = isAndroidDevice();

  useEffect(() => {
    initGlobalPwaListeners();
    const listener = () => setTick((t) => t + 1);
    subscribers.add(listener);
    return () => {
      subscribers.delete(listener);
    };
  }, []);

  const promptInstall = useCallback(async (): Promise<boolean> => {
    const promptEvent =
      sharedDeferredPrompt ||
      (typeof window !== 'undefined' ? window.__deferredPwaPrompt || null : null);
    if (!promptEvent) return false;
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      sharedDeferredPrompt = null;
      if (typeof window !== 'undefined') {
        window.__deferredPwaPrompt = null;
      }
      if (outcome === 'accepted') {
        sharedInstalled = true;
      }
      notifySubscribers();
      return outcome === 'accepted';
    } catch {
      return false;
    }
  }, []);

  const canAutoInstall = !sharedInstalled && Boolean(sharedDeferredPrompt);

  return {
    canInstall: canAutoInstall,
    canAutoInstall,
    isInstalled: sharedInstalled,
    isIos,
    isAndroid,
    showIosGuide: isIos && !sharedInstalled,
    promptInstall,
  };
}
