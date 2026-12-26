import {qualifiedNativeProfile} from './utils/ov-profile-native';
// Sandbox TEST wiring (FM-APK-SIM-001):
// Old @capacitor/local-notifications hook neutralized and replaced by native FmAlarm + v2 core.
import { useEffect, useRef } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { liveQuery } from 'dexie';
import { readReminders } from './reminderEngine';
import type { AlarmAction } from './alarmPlan';
import { createFmNativeAdapter } from './utils/fm-native-adapter.mjs';
import { readOVNotificationPlan } from './utils/ov-notification-adapter.mjs';
import { reconcileNotifications } from './utils/notification-core.mjs';

export const android = Capacitor.getPlatform() === 'android';
const key = 'doula-notifications-enabled';
export const enabled = () => !qualifiedNativeProfile() && localStorage.getItem(key) === 'yes';

const nativeAdapter = android ? createFmNativeAdapter(registerPlugin) : null;

let queue = Promise.resolve();
let info = '';
let lastJournal: any[] = [];

export const status = () => info;
export const getNativeJournal = () => lastJournal;

function report(s: string) {
  info = s;
  window.dispatchEvent(new Event('doula-status'));
}

async function readCapabilities() {
  if (!nativeAdapter) return { status: 'web', appId: 'OV', notifications: false, exact: false, unknownState: false };
  return nativeAdapter.capabilities();
}

async function reconcile() {
  if (!android || !nativeAdapter) {
    report(enabled() ? 'Mode aperçu web (FmAlarm natif Android requis).' : 'Alertes désactivées');
    return;
  }
  const caps = await readCapabilities();
  if (caps.status === 'unsupported-api') {
    report('API Android < 24 non supportée (FmAlarm bloqué).');
    return;
  }
  if (caps.status !== 'ok' || caps.appId !== 'OV' || caps.unknownState) {
    report('État natif FmAlarm inconnu : réconciliation suspendue.');
    return;
  }
  const listed = await nativeAdapter.listManaged();
  const previous = listed.rows.filter(row => !enabled() || !JSON.parse(row.key)[1].startsWith('test:'));
  lastJournal = previous;
  const plan = await readOVNotificationPlan({
    now: new Date().toISOString(),
    preferences: {
      enabled: enabled(),
      notificationPermission: Boolean(caps.notifications),
      exactPermission: Boolean(caps.exact),
      silent: false,
      allowUrgent: false
    },
    previous
  });
  const result = await reconcileNotifications({ plan, previous, adapter: nativeAdapter });
  if (!result.complete) throw Error('Réconciliation incomplète');
  const after = await nativeAdapter.listManaged();
  lastJournal = Array.isArray(after?.rows) ? after.rows : [];
  report(
    enabled()
      ? `${lastJournal.length} échéance(s) gérée(s) via FmAlarm v2 · ${caps.notifications ? 'notif OK' : 'permission notif absente'} · ${caps.exact ? 'exact' : 'approximatif'}`
      : 'Alertes désactivées (FmAlarm nettoyé)'
  );
}

export function sync() {
  if(qualifiedNativeProfile()){report('Notifications suspendues — qualification profil');return Promise.resolve();}
  queue = queue.then(reconcile).catch((err) => {
    report('Échec FmAlarm : ' + (err?.message || 'erreur inconnue'));
  });
  return queue;
}

export async function toggle() {
  if(qualifiedNativeProfile()){report('Notifications suspendues — qualification profil');return Promise.resolve();}
  localStorage.setItem(key, enabled() ? 'no' : 'yes');
  await sync();
}

export async function test() {
  if(qualifiedNativeProfile()){report('Notifications suspendues — qualification profil');return Promise.resolve();}
  if (!android || !nativeAdapter) {
    report('Test natif FmAlarm disponible uniquement sur Android (API >= 24).');
    return;
  }
  const caps = await readCapabilities();
  if (caps.status === 'unsupported-api') {
    report('Test refusé : API Android < 24.');
    return;
  }
  if (caps.status !== 'ok' || caps.appId !== 'OV' || caps.unknownState || !caps.notifications) {
    report('Test refusé : permission notification Android absente.');
    return;
  }
  const dueAt = new Date(Date.now() + 60000).toISOString();
  const k = JSON.stringify(['OV', 'test:'+crypto.randomUUID(), 'due']);
  const hash = fnv1aPositive(k);
  const current = await nativeAdapter.listManaged();
  if(current.rows.some(row=>row.id===hash))throw Error('Collision identifiant test');
  const res = await nativeAdapter.schedule({
    appId: 'OV',
    key: k,
    id: hash,
    revision: 0,
    dueAt,
    title: 'Test isolé FmAlarm OV',
    silent: false,
    urgent: false,
    requestedUrgent: false,
    mode: caps.exact ? 'exact' : 'approximate',
    approved: true,
    status: 'scheduled'
  });
  report(`Test FmAlarm planifié dans 60 s (${res.mode}).`);
}

function fnv1aPositive(str: string): number {
  const bytes = new TextEncoder().encode(str);
  let hash = 0x811c9dc5;
  for (const b of bytes) {
    hash ^= b & 0xff;
    hash = Math.imul(hash, 0x01000193);
  }
  return ((hash >>> 0) % 2147483646) + 1;
}

export async function exact() {
  if(qualifiedNativeProfile()){report('Notifications suspendues — qualification profil');return Promise.resolve();}
  const caps = await readCapabilities();
  report(caps.exact ? 'Alarmes précises déjà autorisées.' : 'Autorisation alarmes précises non accordée dans Android.');
}

export function useAlarms(open: (action?: AlarmAction) => void) {
  const ref = useRef(open);
  ref.current = open;
  useEffect(() => {
    if(qualifiedNativeProfile()){report('Notifications suspendues — qualification profil');return;}
    const showWeb = (e: Event) => {
      const detail = (e as CustomEvent<AlarmAction>).detail;
      ref.current(detail);
    };
    const refresh = () => {
      if (!document.hidden && enabled()) void sync();
    };
    const sub = liveQuery(readReminders).subscribe({
      next: () => {
        if (enabled()) void sync();
      },
      error: () => report('Lecture des rappels impossible')
    });
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('doula-open', showWeb);
    return () => {
      sub.unsubscribe();
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('doula-open', showWeb);
    };
  }, []);
}
