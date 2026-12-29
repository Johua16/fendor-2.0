// Adds the FCT delivery areas customers can choose, with one price each, and prices the areas that
// already exist. Prints the plan unless --apply is given. Safe to run again: an area that exists (any
// letter case) is never added twice. Only these prices are written; nothing is deleted or renamed.
//   node scripts/seed-abuja-areas.ts --prices=zones            JAM-Forte zone rates by area
//   node scripts/seed-abuja-areas.ts --prices=5000             one naira price everywhere
//   node scripts/seed-abuja-areas.ts --prices=5000 --only=Giri just the named areas
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { database, type Database } from '../src/lib/server/database.ts';

/** Areas named in JAM-Forte's rate card keep its zone. The others are placed with their neighbours by Fendora. */
export const ABUJA_AREAS: { naira: number; areas: string[] }[] = [
  { naira: 1700, areas: ['Kubwa', 'Kubwa Phase 2', 'Kubwa Phase 3', 'Kubwa Phase 4', 'Dutse', 'Dutse Alhaji', 'Gado Nasko', 'Byazhin', 'Arab Road'] },
  { naira: 3000, areas: ['Ushafa', 'Bwari', 'Dawaki', 'Gwarinpa', 'Kagini', 'Mpape', 'Karsana'] },
  { naira: 4000, areas: ['Wuse', 'Wuse 2', 'Maitama', 'Jabi', 'Utako', 'Garki', 'Garki 2', 'Central Area', 'Life Camp', 'Katampe', 'Katampe Extension', 'Jahi', 'Wuye', 'Mabushi', 'Kado', 'Dape', 'Gishiri', 'Kaura', 'Durumi', 'Area 1', 'Area 3', 'Area 8', 'Area 10', 'Area 11', 'Idu', 'Karmo', 'Dakibiyu'] },
  { naira: 6000, areas: ['Lugbe', 'Apo', 'Gudu', 'Karu', 'Nyanya', 'Asokoro', 'Guzape', 'Dei-Dei', 'Jikwoyi', 'Kugbo', 'Lokogoma', 'Galadimawa', 'Gaduwa', 'Dakwo', 'Kabusa', 'Wumba', 'Games Village', 'Kpegyi', 'Karshi', 'Orozo', 'Gwagwa', 'Zuba', 'Tunga Maje', 'Sauka', 'Pyakasa', 'Trademore', 'Chika', 'Aleita'] },
  { naira: 7000, areas: ['Kuje', 'Gwagwalada', 'Giri', 'Kurudu', 'Airport Road', 'Iddo', 'Gosa', 'Dobi', 'Paiko', 'Kwali', 'Yangoji', 'Abaji', 'Rubochi', 'Gwako', 'Anagada'] },
];

export type SeedPlan = { add: { name: string; naira: number }[]; reprice: { id: string; name: string; from: string | null; naira: number }[]; same: number };
export async function seedAbujaAreas(db: Database, prices: 'zones' | number, options: { only?: string[]; apply: boolean }): Promise<SeedPlan> {
  const only = options.only?.map(x => x.toLowerCase()), key = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  const wanted = ABUJA_AREAS.flatMap(g => g.areas.map(name => ({ name, naira: prices === 'zones' ? g.naira : prices }))).filter(a => !only || only.includes(a.name.toLowerCase()));
  if (only && wanted.length !== only.length) throw new Error('An area in --only is not in the list.');
  return db.transaction(async t => {
    const rows = (await t.query<{ id: string; name: string; fee_kobo: string | null; active: boolean }>("SELECT id,name,fee_kobo::text,active FROM delivery_zones WHERE lower(state) IN ('fct','abuja','fct, abuja','federal capital territory') FOR UPDATE")).rows;
    const plan: SeedPlan = { add: [], reprice: [], same: 0 };
    for (const a of wanted) {
      const found = rows.filter(r => key(r.name) === key(a.name));
      if (!found.length) plan.add.push(a);
      for (const r of found) if (r.fee_kobo === String(a.naira * 100)) plan.same++; else plan.reprice.push({ id: r.id, name: r.name, from: r.fee_kobo, naira: a.naira });
    }
    if (!options.apply) return plan;
    const audit = (id: string, action: string, note: string) => t.query('INSERT INTO operation_audit(id,actor_id,subject_id,action,note) VALUES($1,NULL,$2,$3,$4)', [randomUUID(), id, action, note]);
    // The state and city match the areas already on the site, so the list stays in one group.
    const like = (await t.query<{ state: string; city: string }>("SELECT state,city FROM delivery_zones WHERE lower(name)='wuse' AND active LIMIT 1")).rows[0] ?? { state: 'FCT', city: 'Abuja' };
    for (const a of plan.add) {
      const id = randomUUID();
      await t.query('INSERT INTO delivery_zones(id,name,state,city,fee_kobo) VALUES($1,$2,$3,$4,$5)', [id, a.name, like.state, like.city, a.naira * 100]);
      await audit(id, 'zone_created', `${a.name} at ${a.naira} naira, chosen by the founder`);
    }
    for (const r of plan.reprice) {
      await t.query('UPDATE delivery_zones SET fee_kobo=$2 WHERE id=$1', [r.id, r.naira * 100]);
      await audit(r.id, 'standard_price_updated', `zone:${r.id} set to ${r.naira * 100} kobo (was ${r.from ?? 'no price'}), chosen by the founder`);
    }
    return plan;
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const arg = (n: string) => process.argv.find(a => a.startsWith(`--${n}=`))?.slice(n.length + 3), raw = arg('prices');
  const prices = raw === 'zones' ? 'zones' as const : Number(raw);
  if (prices !== 'zones' && (!Number.isSafeInteger(prices) || prices <= 0)) throw new Error('Give --prices=zones or --prices=<naira>.');
  const apply = process.argv.includes('--apply'), db = database();
  try {
    const p = await seedAbujaAreas(db, prices, { only: arg('only')?.split(',').map(s => s.trim()), apply });
    for (const a of p.add) console.log(`add      ${a.name}  ₦${a.naira}`);
    for (const r of p.reprice) console.log(`reprice  ${r.name}  ${r.from === null ? 'no price' : `₦${Number(r.from) / 100}`} -> ₦${r.naira}`);
    console.log(`${apply ? 'Applied' : 'Plan only'}: ${p.add.length} added, ${p.reprice.length} repriced, ${p.same} already right.`);
  } finally { await db.close(); }
}
