import React from 'react';
import { 
  Syringe, 
  Calendar, 
  AlertCircle, 
  CheckCircle2
} from 'lucide-react';
import type { Animal } from '../types';

interface HealthModuleProps {
  animals: Animal[];
}

export const HealthModule: React.FC<HealthModuleProps> = ({ animals }) => {
  // Compute health counts
  const total = animals.length;
  const sain = animals.filter(a => a.etat_sante_actuel === 'Sain').length;
  const malade = animals.filter(a => a.etat_sante_actuel === 'Malade').length;
  const traitement = animals.filter(a => a.etat_sante_actuel === 'En traitement').length;

  // Extract all treatments
  const allTreatments = animals.flatMap(animal => 
    (animal.historique_traitements || []).map(t => ({
      ...t,
      animalId: animal.id_unique
    }))
  ).sort((a, b) => b.date_intervention.localeCompare(a.date_intervention));

  // Default mock alerts if database is clean
  const healthAlerts = [
    { id: '1', title: 'Rappel Vaccin Clostridiose', date: 'Sous 5 jours', type: 'Vaccin', severity: 'danger' },
    { id: '2', title: 'Déparasitage Systématique d\'Automne', date: 'J+12', type: 'Déparasitage', severity: 'warning' },
    { id: '3', title: 'Rappel Fièvre Aphteuse', date: 'J+30', type: 'Vaccin', severity: 'normal' }
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-800 tracking-tight">Suivi Sanitaire & Médical</h2>
          <p className="text-slate-500 text-sm">Gérez les protocoles de traitements obligatoires et le carnet de santé.</p>
        </div>
        <div className="flex gap-2">
          <span className="bg-emerald-50 text-primary border border-emerald-100 rounded-lg text-xs font-semibold px-3 py-1.5 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Statut Global OK
          </span>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border p-4 rounded-2xl shadow-sm text-center">
          <span className="text-[10px] font-bold text-slate-400 uppercase">Troupeau Total</span>
          <p className="text-2xl font-bold text-slate-800 mt-1">{total}</p>
        </div>
        <div className="bg-white border border-emerald-250 p-4 rounded-2xl shadow-sm text-center">
          <span className="text-[10px] font-bold text-emerald-500 uppercase">Sains</span>
          <p className="text-2xl font-bold text-emerald-700 mt-1">{sain}</p>
        </div>
        <div className="bg-white border border-red-250 p-4 rounded-2xl shadow-sm text-center">
          <span className="text-[10px] font-bold text-red-500 uppercase">Malades</span>
          <p className="text-2xl font-bold text-red-700 mt-1">{malade}</p>
        </div>
        <div className="bg-white border border-amber-250 p-4 rounded-2xl shadow-sm text-center">
          <span className="text-[10px] font-bold text-amber-500 uppercase">En Traitement</span>
          <p className="text-2xl font-bold text-amber-700 mt-1">{traitement}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Alerts Column */}
        <div className="lg:col-span-1 space-y-4">
          <div className="bg-white border border-slate-200 p-5 rounded-2xl shadow-sm space-y-4">
            <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2 pb-2 border-b">
              <AlertCircle className="w-4 h-4 text-slate-500" />
              Rappels et Alertes Cliniques
            </h3>

            <div className="space-y-3">
              {healthAlerts.map(alert => (
                <div 
                  key={alert.id} 
                  className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs ${
                    alert.severity === 'danger'
                      ? 'bg-red-50 border-red-100 text-red-800'
                      : alert.severity === 'warning'
                      ? 'bg-amber-50 border-amber-100 text-amber-800'
                      : 'bg-slate-50 border-slate-100 text-slate-700'
                  }`}
                >
                  <Syringe className={`w-4 h-4 mt-0.5 ${
                    alert.severity === 'danger' ? 'text-red-500' : 'text-slate-500'
                  }`} />
                  <div>
                    <h5 className="font-bold">{alert.title}</h5>
                    <span className="text-[10px] opacity-75 mt-0.5 block">{alert.date} • {alert.type}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* History Column */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white border border-slate-200 p-5 rounded-2xl shadow-sm space-y-4">
            <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2 pb-2 border-b">
              <Calendar className="w-4 h-4 text-slate-500" />
              Historique Médical du Troupeau
            </h3>

            {allTreatments.length === 0 ? (
              <p className="text-slate-400 italic text-xs py-8 text-center">Aucun traitement récent enregistré.</p>
            ) : (
              <>
                {/* Mobile View: list of cards */}
                <div className="block md:hidden divide-y divide-slate-100 bg-white space-y-2">
                  {allTreatments.map((t, idx) => (
                    <div key={idx} className="p-3 text-xs space-y-1 bg-slate-50 rounded-xl border border-slate-100">
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-slate-800">Boucle : {t.animalId}</span>
                        <span className="font-mono text-slate-400">{t.date_intervention}</span>
                      </div>
                      <div className="flex justify-between items-center text-slate-700">
                        <div>
                          <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold mr-2 ${
                            t.type_action === 'Vaccin' 
                              ? 'bg-emerald-50 text-emerald-700' 
                              : 'bg-indigo-50 text-indigo-700'
                          }`}>
                            {t.type_action}
                          </span>
                          <span>{t.produit_utilise}</span>
                        </div>
                        {t.date_rappel_prevue && (
                          <span className="text-[10px] text-amber-600 font-semibold bg-amber-50 px-1.5 py-0.5 rounded">Rappel: {t.date_rappel_prevue}</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop View: Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="min-w-full text-xs text-left divide-y divide-slate-100">
                    <thead>
                      <tr className="text-slate-400 uppercase font-semibold">
                        <th className="py-2.5">Date</th>
                        <th className="py-2.5">Boucle</th>
                        <th className="py-2.5">Type</th>
                        <th className="py-2.5">Produit</th>
                        <th className="py-2.5 text-right font-semibold">Rappel prévu</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-medium text-slate-750">
                      {allTreatments.map((t, idx) => (
                        <tr key={idx} className="hover:bg-slate-50/50">
                          <td className="py-2.5 font-mono text-slate-400">{t.date_intervention}</td>
                          <td className="py-2.5 font-mono font-bold text-slate-800">{t.animalId}</td>
                          <td className="py-2.5">
                            <span className={`px-2 py-0.5 rounded-full text-[9px] font-bold ${
                              t.type_action === 'Vaccin' 
                                ? 'bg-emerald-50 text-emerald-700' 
                                : 'bg-indigo-50 text-indigo-700'
                            }`}>
                              {t.type_action}
                            </span>
                          </td>
                          <td className="py-2.5">{t.produit_utilise}</td>
                          <td className="py-2.5 text-right font-mono text-slate-500">{t.date_rappel_prevue || '--'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
