// src/components/AnimalColorLegend.tsx
import React from 'react';
import { useLanguage } from '../context/LanguageContext';

export const AnimalColorLegend: React.FC = () => {
  const { language } = useLanguage();
  const isAr = language === 'ar';

  return (
    <div className="flex flex-wrap items-center gap-2 text-[10px] font-extrabold">
      <span className="inline-flex items-center gap-1 bg-blue-100 text-blue-800 border border-blue-200 px-2 py-0.5 rounded-full">
        <span className="w-2 h-2 rounded-full bg-blue-500"></span>
        {isAr ? '♂ ذكور' : '♂ Mâles'}
      </span>
      <span className="inline-flex items-center gap-1 bg-pink-100 text-pink-800 border border-pink-200 px-2 py-0.5 rounded-full">
        <span className="w-2 h-2 rounded-full bg-pink-500"></span>
        {isAr ? '♀ إناث' : '♀ Femelles'}
      </span>
      <span className="inline-flex items-center gap-1 bg-amber-100 text-amber-900 border border-amber-300 px-2 py-0.5 rounded-full">
        <span className="w-2 h-2 rounded-full bg-amber-400"></span>
        {isAr ? 'مواليد جدد' : 'Nouveau-nés'}
      </span>
    </div>
  );
};
