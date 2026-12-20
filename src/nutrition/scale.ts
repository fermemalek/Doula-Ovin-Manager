// Ingredient weights remain in kilograms. Never scale a rounded display total.
export function scaleMix<T extends {quantite_kg:number}>(rows:T[],target:number):T[] {
  const total=rows.reduce((s,x)=>s+x.quantite_kg,0);
  if(!Number.isFinite(total)||total<=0||!Number.isFinite(target)||target<=0||rows.some(x=>x.quantite_kg<0))throw Error('kg > 0');
  const result=rows.map(x=>({...x,quantite_kg:Number((x.quantite_kg/total*target).toFixed(6))}));
  if(result.some((x,i)=>rows[i].quantite_kg>0&&!x.quantite_kg))throw Error('Quantité trop petite · كمية صغيرة جدًا');
  return result;
}
