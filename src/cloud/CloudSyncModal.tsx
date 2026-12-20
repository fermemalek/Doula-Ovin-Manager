import { uiText } from '../utils/uiText';
// src/cloud/CloudSyncModal.tsx
import React, { useState, useEffect } from 'react';
import { Cloud, CloudOff, RefreshCw, LogOut, X, CheckCircle2, AlertTriangle } from 'lucide-react';
import {
  getCloudSyncState,
  signInFarm,
  signUpFarm,
  signOutFarm,
  forceFullSync,
  type CloudSyncSnapshot
} from './cloudSync';

interface CloudSyncModalProps {
  onClose: () => void;
}

export const CloudSyncModal: React.FC<CloudSyncModalProps> = ({ onClose }) => {
  const [syncState, setSyncState] = useState<CloudSyncSnapshot>(getCloudSyncState());
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const update = () => setSyncState(getCloudSyncState());
    window.addEventListener('doula-cloud-state', update);
    return () => window.removeEventListener('doula-cloud-state', update);
  }, []);

  const formatAuthError = (err: any): string => {
    const code = err?.code || '';
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
      return 'E-mail ou mot de passe incorrect.';
    }
    if (code === 'auth/email-already-in-use') {
      return 'Cet e-mail possède déjà un compte. Utilisez « Se connecter ».';
    }
    if (code === 'auth/weak-password') {
      return 'Le mot de passe doit contenir au moins 6 caractères.';
    }
    if (code === 'auth/invalid-email') {
      return 'Adresse e-mail invalide.';
    }
    if (code === 'auth/network-request-failed') {
      return 'Pas de connexion Internet. Réessayez avec la 4G ou le Wi-Fi.';
    }
    return err?.message || 'Erreur de connexion.';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        await signInFarm(email, password);
      } else {
        await signUpFarm(email, password);
      }
      setPassword('');
    } catch (err: any) {
      setFormError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleManualSync = async () => {
    setBusy(true);
    setFormError(null);
    try {
      await forceFullSync();
    } catch (err: any) {
      setFormError(err?.message || 'Erreur lors de la synchronisation.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      await signOutFarm();
    } finally {
      setBusy(false);
    }
  };

  const isConnected = !!syncState.userId;

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end sm:justify-center sm:items-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-white rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl w-full sm:max-w-md space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <h3 className="text-base font-extrabold text-slate-800 flex items-center gap-2">
            {syncState.status === 'offline' ? (
              <CloudOff className="w-5 h-5 text-amber-600" />
            ) : (
              <Cloud className="w-5 h-5 text-[#2C5E43]" />
            )}
            {uiText("Synchronisation Téléphone ↔ PC")}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full bg-slate-100 text-slate-500"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isConnected ? (
          <div className="space-y-4">
            <div
              className={`p-4 rounded-2xl border space-y-1.5 ${
                syncState.status === 'error'
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : syncState.status === 'offline'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <div className="flex items-center gap-2 font-extrabold text-sm">
                {syncState.status === 'error' ? (
                  <AlertTriangle className="w-4 h-4 text-red-600" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                )}
                <span>
                  {syncState.status === 'syncing'
                    ? 'Synchronisation en cours...'
                    : syncState.status === 'offline'
                    ? 'Mode hors ligne (synchro auto au retour du réseau)'
                    : syncState.status === 'error'
                    ? 'Erreur de synchronisation'
                    : 'Synchronisation active en temps réel'}
                </span>
              </div>
              <p className="text-xs opacity-85">
                {uiText("Compte connecté :")} <strong>{syncState.userEmail}</strong>
              </p>
              {syncState.lastSyncAt && (
                <p className="text-[11px] opacity-75">
                  {uiText("Dernière synchro :")}{' '}
                  {new Date(syncState.lastSyncAt).toLocaleTimeString('fr-FR', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit'
                  })}
                </p>
              )}
              {syncState.error && (
                <p className="text-xs font-semibold text-red-700 pt-1">{syncState.error}</p>
              )}
            </div>

            <p className="text-xs text-slate-500">
              {uiText("Connectez-vous avec ce même compte sur votre téléphone (APK) et sur votre PC : tout ce que vous saisissez est partagé automatiquement.")}
            </p>

            {formError && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-semibold p-3 rounded-xl">
                {formError}
              </div>
            )}

            <div className="space-y-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleManualSync}
                className="w-full py-3 rounded-xl bg-[#2C5E43] text-white font-bold text-sm hover:bg-[#245035] flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} />
                {uiText("Synchroniser maintenant")}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleLogout}
                className="w-full py-3 rounded-xl bg-red-50 text-red-600 font-bold text-sm hover:bg-red-100 flex items-center justify-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                {uiText("Se déconnecter")}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <p className="text-xs text-slate-600 leading-relaxed">
              {uiText("Créez un compte ferme (ou connectez-vous avec le même compte sur votre téléphone APK et votre PC) pour synchroniser automatiquement votre troupeau, vos lots, vos tâches et vos observations.")}
            </p>

            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setFormError(null);
                }}
                className={`py-2 rounded-lg transition-colors ${
                  mode === 'login' ? 'bg-white text-[#2C5E43] shadow-sm' : 'text-slate-500'
                }`}
              >
                {uiText("Se connecter")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setFormError(null);
                }}
                className={`py-2 rounded-lg transition-colors ${
                  mode === 'register' ? 'bg-white text-[#2C5E43] shadow-sm' : 'text-slate-500'
                }`}
              >
                {uiText("Créer le compte")}
              </button>
            </div>

            {formError && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs font-semibold p-3 rounded-xl">
                {formError}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {uiText("Adresse e-mail de la ferme *")}
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder={uiText("Ex: ferme.ghano@gmail.com")}
                  className="w-full border border-slate-300 rounded-xl p-2.5 text-sm outline-none focus:ring-2 focus:ring-[#2C5E43]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">
                  {uiText("Mot de passe (6 caractères min.) *")}
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••"
                  className="w-full border border-slate-300 rounded-xl p-2.5 text-sm outline-none focus:ring-2 focus:ring-[#2C5E43]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3.5 rounded-xl bg-[#2C5E43] text-white font-bold text-sm hover:bg-[#245035] disabled:opacity-50"
            >
              {busy
                ? 'Connexion...'
                : mode === 'login'
                ? 'Se connecter et synchroniser'
                : 'Créer le compte et synchroniser'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
