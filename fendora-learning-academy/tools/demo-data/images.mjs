import sharp from '/home/user/fendor-2.0/apps/web/node_modules/sharp/dist/index.mjs';
import {writeFileSync,mkdirSync} from 'node:fs';
mkdirSync('/home/user/seed/img',{recursive:true});
const items=[['roses','#c2185b','#f8bbd0','Red rose bouquet'],['cake','#6d4c41','#ffe0b2','Chocolate cake'],['hamper','#2e7d32','#c8e6c9','Gift hamper'],['mug','#1565c0','#bbdefb','Name mug'],['scarf','#6a1b9a','#e1bee7','Silk scarf'],['candle','#ef6c00','#ffe0b2','Scented candle'],['logo','#0b3d2e','#d4af37','Store logo'],['banner','#0b3d2e','#f5efe0','Banner'],['proof','#455a64','#eceff1','Delivery proof']];
for(const [k,c1,c2,label] of items){
 const w=k==='banner'?1600:1000,h=k==='banner'?600:1000;
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c2}"/><stop offset="1" stop-color="#ffffff"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/>
 <g transform="translate(${w/2-170},${h/2-200})"><rect x="0" y="120" width="340" height="260" rx="18" fill="${c1}"/><rect x="-20" y="70" width="380" height="80" rx="14" fill="${c1}" opacity=".85"/><rect x="150" y="70" width="40" height="310" fill="${c2}"/><path d="M170 70 C110 -10 40 20 90 70 Z M170 70 C230 -10 300 20 250 70 Z" fill="${c2}" stroke="${c1}" stroke-width="6"/></g>
 <text x="50%" y="${h-70}" font-family="sans-serif" font-size="${k==='banner'?64:52}" text-anchor="middle" fill="${c1}">${label} (demo)</text></svg>`;
 writeFileSync(`/home/user/seed/img/${k}.png`, await sharp(Buffer.from(svg)).png().toBuffer());
}
console.log('ok');
