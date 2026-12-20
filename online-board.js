const rebalancedFamilies = new Set(['jap','ist','ny','ath']);
const rentBasePrice = (base, type) => { if (!base) return 0; const price = Math.round(base * .8 / 10) * 10; return rebalancedFamilies.has(type) ? Math.round(price * .9 / 10) * 10 : price; };
const purchasePrice = (base, type) => type==='ath'&&base?600:Math.round(rentBasePrice(base,type)*85/1000)*10;
export const rentRate = (type, full) => rebalancedFamilies.has(type) ? (full ? .36 : .16) : (full ? .3 : .12);
export const rentAmount = (c, full) => {
 const fixed=c.type==='ath'?150:c.type==='ny'?({25:100,26:110,27:120})[c.i]:undefined;
 return fixed===undefined?c.rentBase*rentRate(c.type,full):fixed*(full?rentRate(c.type,true)/rentRate(c.type,false):1);
};
export const board=[
['Départ','start'],['Musée de Dalí','esp',180],['Roue de la chance','wheel'],['Sagrada Família','esp',200],['Immunité','immunity'],['Tour Eiffel','par',320],['Arc de Triomphe','par',300],['Louvre','par',340],['Butin','loot'],['Big Ben','lon',380],['Tower Bridge','lon',400],['Turbo','turbo'],['Jet d’eau','ch',425],['Chance','chance'],['Pyramides de Gizeh','egy',480],['Sphinx','egy',500],['GAV','jail'],['Mont Fuji','jap',530],['Château d’Osaka','jap',550],['Château de Chillon','ch',450],['Deal','deal'],['Sainte-Sophie','ist',600],['Taxe','tax'],['Mosquée bleue','ist',620],['Braquage','rob'],['Madison Square Garden','ny',650],['Empire State Building','ny',675],['Brooklyn Bridge','ny',700],['Chance','chance'],['Parthénon','ath',800],['Acropole','ath',850],['Casino','casino']
].map((a,i)=>({i,name:a[0],type:a[1],price:purchasePrice(a[2],a[1]),rentBase:rentBasePrice(a[2],a[1]),owner:-1,level:0}));
