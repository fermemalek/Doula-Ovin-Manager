import React from 'react';
import type { TabId } from '../types';

interface DashboardHomeProps {
  onNavigateToTab: (tab: TabId) => void;
  onOpenModal: (type: 'infos' | 'alertes' | 'veto' | 'nutrition' | 'rappels' | 'stats') => void;
}

// Composant réutilisable pour éviter de répéter le code 6 fois
const ActionCard = ({ 
  icon, 
  label, 
  count, 
  countColor, 
  onClick 
}: { 
  icon: React.ReactNode; 
  label: string; 
  count: string; 
  countColor: string;
  onClick: () => void;
}) => (
  <button
    onClick={onClick}
    className="bg-white border border-slate-100 rounded-2xl p-3 flex flex-col items-center justify-center gap-2 shadow-sm active:scale-95 transition-transform duration-150"
  >
    <div className="w-10 h-10 flex items-center justify-center text-slate-700">
      {icon}
    </div>
    <span className="text-[11px] font-bold text-slate-700 leading-tight text-center">
      {label}
    </span>
    <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${countColor}`}>
      {count}
    </span>
  </button>
);

export const DashboardHome: React.FC<DashboardHomeProps> = ({ 
  onNavigateToTab,
  onOpenModal
}) => {
  return (
    <div className="flex flex-col gap-6 pb-24 text-slate-800">
      
      {/* Section Actions */}
      <div className="space-y-3">
        <h3 className="font-bold text-sm text-slate-500 uppercase tracking-wider px-1">
          Actions du jour
        </h3>
        
        <div className="grid grid-cols-3 gap-3">
          <ActionCard 
            icon={<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8"><path strokeLinecap="round" strokeLinejoin="round" d="m11.25 11.25.041-.02a.75.75 0 0 1 1.063.852l-.708 2.836a.75.75 0 0 0 1.063.853l.041-.021M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-3.75h.008v.008H12V8.25Z" /></svg>}
            label="Info Élevage"
            count="4 Infos"
            countColor="bg-blue-100 text-blue-700"
            onClick={() => onOpenModal('infos')}
          />

          <ActionCard 
            icon={<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8"><path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 0 0 5.454-1.31A8.967 8.967 0 0 1 18 9.75V9A6 6 0 0 0 6 9v.75a8.967 8.967 0 0 1-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 0 1-5.714 0m5.714 0a3 3 0 1 1-5.714 0" /></svg>}
            label="Alertes"
            count="0 Active"
            countColor="bg-slate-100 text-slate-500"
            onClick={() => onOpenModal('alertes')}
          />

          <ActionCard 
            icon={<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8"><path strokeLinecap="round" strokeLinejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12Z" /></svg>}
            label="Vétérinaire"
            count="1 Nouvelle"
            countColor="bg-orange-100 text-orange-700"
            onClick={() => onOpenModal('veto')}
          />

          <ActionCard 
            icon={<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8"><path strokeLinecap="round" strokeLinejoin="round" d="M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.773-4.227-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z" /></svg>}
            label="Nutrition"
            count="3 Nouvelles"
            countColor="bg-orange-100 text-orange-700"
            onClick={() => onOpenModal('nutrition')}
          />

          <ActionCard 
            icon={<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8"><path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" /></svg>}
            label="Rappels"
            count="5 Aujourd'hui"
            countColor="bg-green-100 text-green-700"
            onClick={() => onOpenModal('rappels')}
          />

          <ActionCard 
            icon={<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-8 h-8"><path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 0 1 3 19.875v-6.75ZM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V8.625ZM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 0 1-1.125-1.125V4.125Z" /></svg>}
            label="Statistiques"
            count="Hebdo"
            countColor="bg-slate-100 text-slate-600"
            onClick={() => onOpenModal('stats')}
          />
        </div>
      </div>

      {/* Bouton d'action principal */}
      <button 
        onClick={() => onNavigateToTab('moutons')}
        className="w-full bg-[#2C5E43] hover:bg-[#245035] active:bg-[#1a3b28] text-white rounded-2xl py-4 px-6 font-bold text-base shadow-lg active:scale-[0.98] transition-all duration-150 flex items-center justify-center gap-2"
      >
        Gérer mon Élevage
        <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-5 h-5">
          <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5 21 12m0 0-7.5 7.5M21 12H3" />
        </svg>
      </button>

      {/* Carte Optimisation Alimentaire */}
      <div className="bg-white border border-slate-100 p-4 rounded-2xl shadow-sm">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-500 mb-1">Optimisation Alimentaire</p>
            <p className="text-2xl font-black text-slate-800 tracking-tight">
              145,50 <span className="text-sm font-bold text-slate-500">DZD</span>
            </p>
            <p className="text-[10px] text-slate-400 font-medium mt-1">Coût moyen / animal / jour</p>
          </div>
          
          <div className="h-16 w-24 bg-slate-50 rounded-xl p-2 relative">
            <svg className="w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
              <path d="M 0 80 Q 30 20, 50 50 T 100 20" fill="none" stroke="#2C5E43" strokeWidth="4" strokeLinecap="round"/>
              <path d="M 0 90 Q 40 50, 60 70 T 100 40" fill="none" stroke="#F59E0B" strokeWidth="3" strokeLinecap="round" strokeDasharray="4 2"/>
            </svg>
          </div>
        </div>
      </div>

    </div>
  );
};
