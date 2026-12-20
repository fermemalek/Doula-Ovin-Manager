async()=>{
 const {computeFeedAutonomy:estimate}=await import('/src/stock/feedStockEngine.ts')
 const {scaleMix}=await import('/src/nutrition/scale.ts')
 const level=n=>estimate({product:{id:'a',conso_reference_manuelle_kg_jour:10},batches:[{product_id:'a',statut:'actif',quantite_restante:n}],movements:[]}).niveau
 for(const [qty,expected] of [[160,undefined],[150,'anticipation'],[70,'alerte'],[30,'critique']]){
   if(level(qty)!==expected) throw Error('stock '+qty)
 }
 const source=[43,25,20,8,2,1,1,.8,.1,.1,.1].map(quantite_kg=>({quantite_kg}))
 const mix=scaleMix(source,500)
 if(source[0].quantite_kg!==43||Math.abs(mix.reduce((s,x)=>s+x.quantite_kg,0)-500)>.00001||Math.abs(mix[0].quantite_kg-500*43/101.1)>.000001)throw Error('scale')
 return 'PASS stock levels and mix'
}
