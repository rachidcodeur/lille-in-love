/**
 * Faux Supabase (PostgREST + Storage) et faux Resend, en mémoire.
 *
 * Sert uniquement à éprouver la chaîne complète — inscription, curation,
 * programmation des emails — sans toucher aux vrais services. Il ne reproduit
 * que ce que l'application appelle réellement, plus la contrainte d'unicité
 * de lil_emails, dont dépend le filet anti-doublon.
 */
import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';

const tables = {
  lil_members: [],
  lil_photos: [],
  lil_curators: [
    { id: randomUUID(), email: 'curateur.1@lilleinlove.fr', full_name: 'Curateur 1', is_active: true, created_at: new Date().toISOString() },
    { id: randomUUID(), email: 'curateur.2@lilleinlove.fr', full_name: 'Curateur 2', is_active: true, created_at: new Date(Date.now() + 1000).toISOString() },
  ],
  lil_reviews: [],
  lil_emails: [],
  lil_soirees: [],
  lil_soiree_participants: [],
  lil_crush_participants: [],
  lil_crush_rounds: [],
  lil_crush_likes: [],
  lil_crush_matches: [],
  lil_crush_push: [],
  lil_crush_questionnaires: [],
  lil_blacklist: [],
};

const storage = new Map();       // chemin -> { contentType, size }
export const sentEmails = [];    // journal des envois Resend
const cancelled = new Set();
let refuseCancel = false;
let refuseBatch = false;       // l'envoi par lots échoue, piloté par /__refuse-batch      // refus définitif, piloté par /__refuse-cancel
let cancelQueuedFois = 0;      // refus passagers « Email is not scheduled »

const log = [];
const record = (entry) => log.push({ at: Date.now(), ...entry });

/* ---------------------------------------------------------------- */
/* Les colonnes qu'une migration pas encore jouée n'a pas créées     */
/* ---------------------------------------------------------------- */
/*
 * Ce faux serveur accepte par défaut n'importe quelle colonne : une table
 * n'est qu'un tableau d'objets. La vraie base, elle, refuse tout l'ordre
 * d'écriture quand une seule colonne manque — et c'est passé entre les
 * mailles : du code écrivait une colonne portée par une migration qu'on
 * n'avait pas encore jouée, et c'est le match tout entier qui ne se
 * faisait plus.
 *
 * On peut donc déclarer, le temps d'un test, qu'une colonne n'existe pas,
 * et vérifier que l'application s'en remet. Piloté par
 * « /__colonnes-absentes?table=…&colonnes=a,b ».
 */
const colonnesAbsentes = new Map();

/*
 * L'autre gentillesse de ce faux serveur : il rend toujours les lignes
 * dans l'ordre où elles ont été insérées. Une vraie base ne promet rien
 * sans ORDER BY — elle sert les lignes dans l'ordre qui l'arrange, et cet
 * ordre change d'une requête à l'autre. Une page qui se redessine toutes
 * les huit secondes voyait donc ses cartes se redistribuer sous le pouce.
 *
 * Déclarer une table « à l'ordre instable » fait alterner l'ordre rendu à
 * chaque lecture qui ne demande rien. Alterner et non tirer au hasard :
 * un test doit échouer toujours, pas une fois sur deux.
 */
const ordreInstable = new Set();
let tourDeLecture = 0;

const absentes = (table) => colonnesAbsentes.get(table) ?? null;

/** Le refus de PostgREST à l'écriture d'une colonne inconnue. */
function colonneManquanteEnEcriture(table, item) {
  const manquantes = absentes(table);
  if (!manquantes) return null;
  const fautive = Object.keys(item).find((c) => manquantes.has(c));
  return fautive
    ? {
        code: 'PGRST204',
        message: `Could not find the '${fautive}' column of '${table}' in the schema cache`,
      }
    : null;
}

/** Et son refus à la lecture, qui ne porte pas le même code. */
function colonneManquanteEnLecture(table, params) {
  const manquantes = absentes(table);
  if (!manquantes) return null;
  const demandees = (params.get('select') ?? '')
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);
  const fautive = demandees.find((c) => manquantes.has(c));
  return fautive
    ? { code: '42703', message: `column ${table}.${fautive} does not exist` }
    : null;
}

/* ---------------------------------------------------------------- */
/* La vue lil_members_overview, recalculée à la lecture              */
/* ---------------------------------------------------------------- */
function overview() {
  return tables.lil_members.map((m) => ({
    ...m,
    // « not null default false » en base : une fiche sans la colonne n'est
    // pas une fiche au legacy inconnu, c'est une candidature du site actuel.
    legacy: m.legacy ?? false,
    age: m.birth_date
      ? Math.floor((Date.now() - new Date(m.birth_date).getTime()) / (365.25 * 864e5))
      : null,
    photo_count: tables.lil_photos.filter((p) => p.member_id === m.id).length,
    votes_oui: tables.lil_reviews.filter((r) => r.member_id === m.id && r.vote === 'oui').length,
    votes_non: tables.lil_reviews.filter((r) => r.member_id === m.id && r.vote === 'non').length,
    votes_total: tables.lil_reviews.filter((r) => r.member_id === m.id).length,
  }));
}

function readTable(name) {
  return name === 'lil_members_overview' ? overview() : (tables[name] ?? []);
}

/* ---------------------------------------------------------------- */
/* Filtres PostgREST : eq, in, is, ilike, gte, lte, or, order, limit */
/* ---------------------------------------------------------------- */
function ilike(valeur, motif) {
  if (valeur === null || valeur === undefined) return false;
  const regex = new RegExp(
    '^' + motif.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/[*%]/g, '.*') + '$',
    'i',
  );
  return regex.test(String(valeur));
}

function compare(a, b) {
  if (a === null || a === undefined) return b === null || b === undefined ? 0 : 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

function applyFilters(rows, params) {
  let out = rows;

  for (const [key, raw] of params.entries()) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(key)) continue;

    // « or=(a.neq.x,a.is.null) » : une ligne passe si l'une des conditions
    // passe. On réutilise le même moteur, condition par condition.
    if (key === 'or') {
      // On ne peut pas découper bêtement sur les virgules : « ov.{A,C} »
      // en contient une qui appartient au tableau, pas à la liste des
      // conditions. On ne coupe donc qu'en dehors des accolades.
      const decouper = (texte) => {
        const bouts = [];
        let courant = '';
        let profondeur = 0;
        for (const c of texte) {
          if (c === '{') profondeur += 1;
          else if (c === '}') profondeur -= 1;
          if (c === ',' && profondeur === 0) {
            bouts.push(courant);
            courant = '';
            continue;
          }
          courant += c;
        }
        if (courant) bouts.push(courant);
        return bouts;
      };
      const conditions = decouper(raw.replace(/^\(|\)$/g, ''));
      out = out.filter((row) =>
        conditions.some((condition) => {
          const [colonne, operateur, ...valeur] = condition.split('.');
          const v = valeur.join('.');
          const actuel = row[colonne];
          if (operateur === 'is') return v === 'null' && (actuel === null || actuel === undefined);
          if (operateur === 'neq') return actuel !== undefined && actuel !== null && String(actuel) !== v;
          if (operateur === 'ov') {
            const voulues = v.replace(/^\{|\}$/g, '').split(',').filter(Boolean);
            const siennes = Array.isArray(actuel) ? actuel : [];
            return voulues.some((x) => siennes.includes(x));
          }
          // « eq.{} » : l'ensemble vide. Comparer les chaînes dirait que
          // « {} » vaut « » et laisserait passer n'importe quoi.
          if (operateur === 'eq' && v.startsWith('{') && v.endsWith('}')) {
            const attendues = v.replace(/^\{|\}$/g, '').split(',').filter(Boolean);
            const siennes = Array.isArray(actuel) ? actuel : [];
            return (
              siennes.length === attendues.length && attendues.every((x) => siennes.includes(x))
            );
          }
          if (operateur === 'eq') return String(actuel) === v;
          if (operateur === 'ilike') return ilike(actuel, v);
          if (operateur === 'in') {
            const liste = v.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, ''));
            return liste.includes(String(actuel));
          }
          throw new Error(`opérateur non géré dans or : ${condition}`);
        }),
      );
      continue;
    }

    const [op, ...rest] = raw.split('.');
    const value = rest.join('.');

    // « ov.{a,b} » : les deux tableaux ont-ils une valeur en commun ?
    // C'est le filtre des soirées demandées.
    if (op === 'ov') {
      const voulues = value.replace(/^\{|\}$/g, '').split(',').filter(Boolean);
      out = out.filter((row) => {
        const siennes = Array.isArray(row[key]) ? row[key] : [];
        return voulues.some((v) => siennes.includes(v));
      });
      continue;
    }

    if (op === 'eq' && value.startsWith('{') && value.endsWith('}')) {
      const attendues = value.replace(/^\{|\}$/g, '').split(',').filter(Boolean);
      out = out.filter((row) => {
        const siennes = Array.isArray(row[key]) ? row[key] : [];
        return siennes.length === attendues.length && attendues.every((x) => siennes.includes(x));
      });
      continue;
    }

    if (op === 'eq') {
      out = out.filter((row) => {
        const actual = row[key];
        if (typeof actual === 'boolean') return String(actual) === value;
        if (actual === null || actual === undefined) return false;
        // citext : la comparaison d'email ignore la casse
        if (key.includes('email')) return String(actual).toLowerCase() === value.toLowerCase();
        return String(actual) === value;
      });
    } else if (op === 'neq') {
      // « neq » : tout sauf celle-là. Sert à éteindre les autres soirées
      // sans éteindre celle qu'on est en train d'allumer.
      out = out.filter((row) => {
        const actual = row[key];
        if (actual === null || actual === undefined) return true;
        return String(actual) !== value;
      });
    } else if (op === 'in') {
      const list = value.replace(/^\(|\)$/g, '').split(',').map((v) => v.replace(/^"|"$/g, ''));
      out = out.filter((row) => list.includes(String(row[key])));
    } else if (op === 'not') {
      // « not.is.null » : la négation d'un opérateur, telle que PostgREST
      // l'écrit. Seul ce cas-là nous sert — la corbeille.
      if (value !== 'is.null') throw new Error(`not.${value} non géré`);
      out = out.filter((row) => row[key] !== null && row[key] !== undefined);
    } else if (op === 'is') {
      // « is.null » : une colonne absente de l'objet vaut null, comme en base.
      // « is.true » / « is.false » : la façon dont PostgREST teste un booléen.
      if (value === 'true') out = out.filter((row) => row[key] === true);
      else if (value === 'false') out = out.filter((row) => row[key] === false);
      else if (value === 'null') out = out.filter((row) => row[key] === null || row[key] === undefined);
      else throw new Error(`is.${value} non géré`);
    } else if (op === 'ilike') {
      out = out.filter((row) => ilike(row[key], value));
    } else if (op === 'gte' || op === 'lte') {
      const seuil = Number(value);
      out = out.filter((row) => {
        const actual = row[key];
        // Postgres écarte les null d'une comparaison : on fait pareil.
        if (actual === null || actual === undefined) return false;
        return op === 'gte' ? Number(actual) >= seuil : Number(actual) <= seuil;
      });
    } else {
      // Sans ça, un opérateur non géré serait ignoré en silence et un test
      // passerait alors que le filtre ne filtre rien.
      throw new Error(`opérateur PostgREST non géré : ${key}=${raw}`);
    }
  }

  // « order=a.asc,b.desc.nullslast » : plusieurs colonnes, dans l'ordre.
  const order = params.get('order');
  if (order) {
    const clauses = order.split(',').map((clause) => {
      const [field, ...options] = clause.split('.');
      return {
        field,
        desc: options.includes('desc'),
        nullsFirst: options.includes('nullsfirst'),
      };
    });
    out = [...out].sort((a, b) => {
      for (const { field, desc, nullsFirst } of clauses) {
        const av = a[field] ?? null;
        const bv = b[field] ?? null;
        if (av === null || bv === null) {
          if (av === bv) continue;
          return (av === null ? 1 : -1) * (nullsFirst ? -1 : 1);
        }
        const cmp = compare(av, bv);
        if (cmp !== 0) return desc ? -cmp : cmp;
      }
      return 0;
    });
  }

  const limit = params.get('limit');
  if (limit) out = out.slice(0, Number(limit));

  return out;
}

/**
 * « Un seul like par manche » — la règle maîtresse du crush time.
 *
 * Elle est tenue en base par une contrainte d'unicité, et l'application
 * compte dessus : elle insère sans regarder avant, puis lit le refus. Un
 * faux serveur qui laisserait passer un second like ferait croire que la
 * règle marche, et la soirée découvrirait le contraire.
 */
function violeUnLikeParManche(row) {
  return tables.lil_crush_likes.some(
    (existant) => existant.round_id === row.round_id && existant.de_id === row.de_id,
  );
}

/** L'index unique (member_id, template) limité aux statuts actifs. */
function violatesEmailUnique(row) {
  return tables.lil_emails.some(
    (existing) =>
      existing.member_id === row.member_id &&
      existing.template === row.template &&
      ['programme', 'envoye'].includes(existing.status),
  );
}

function json(res, status, body, extraHeaders = {}) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Range': '0-0/*',
    ...extraHeaders,
  });
  res.end(payload);
}

async function readBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks);
  if (!raw.length) return null;
  try {
    return JSON.parse(raw.toString('utf8'));
  } catch {
    return raw; // corps binaire (upload de photo)
  }
}

async function traiter(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname;

  // Supabase autorise les appels depuis n'importe quelle page web : c'est ce
  // qui permet au formulaire autonome d'écrire depuis WordPress. On reproduit
  // ce comportement, sinon le navigateur bloquerait avant d'envoyer.
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin ?? '*');
  res.setHeader('Access-Control-Allow-Headers', '*, apikey, authorization, content-type, prefer, x-upsert');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Expose-Headers', 'content-range, location');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }
  const body = await readBody(req);
  const prefer = req.headers['prefer'] ?? '';
  const wantsSingle = String(req.headers['accept'] ?? '').includes('pgrst.object');

  /* ---------------- Resend ---------------- */
  // Envoi par lots : un tableau d'emails, une réponse { data: [{ id }] } dans l'ordre.
  if (path === '/emails/batch' && req.method === 'POST') {
    if (refuseBatch) {
      record({ what: 'resend:batch-refuse', taille: body.length });
      return json(res, 500, { name: 'application_error', message: 'lot refusé (simulation)' });
    }
    const ids = body.map((email) => {
      const id = randomUUID();
      sentEmails.push({ id, ...email, lot: true, receivedAt: new Date().toISOString() });
      return { id };
    });
    record({ what: 'resend:batch', taille: body.length });
    return json(res, 200, { data: ids });
  }
  if (path === '/__ordre-instable' && req.method === 'POST') {
    const table = url.searchParams.get('table');
    if (url.searchParams.get('on') === '1') ordreInstable.add(table);
    else ordreInstable.delete(table);
    return json(res, 200, { table, instable: ordreInstable.has(table) });
  }
  if (path === '/__colonnes-absentes' && req.method === 'POST') {
    const table = url.searchParams.get('table');
    const liste = (url.searchParams.get('colonnes') ?? '').split(',').filter(Boolean);
    if (liste.length === 0) colonnesAbsentes.delete(table);
    else colonnesAbsentes.set(table, new Set(liste));
    return json(res, 200, { table, colonnes: liste });
  }
  if (path === '/__refuse-batch' && req.method === 'POST') {
    refuseBatch = url.searchParams.get('on') === '1';
    return json(res, 200, { refuseBatch });
  }

  if (path === '/emails' && req.method === 'POST') {
    const id = randomUUID();
    sentEmails.push({ id, ...body, receivedAt: new Date().toISOString() });
    record({ what: 'resend:send', subject: body.subject, scheduled_at: body.scheduled_at ?? null });
    return json(res, 200, { id });
  }
  if (/^\/emails\/[^/]+\/cancel$/.test(path) && req.method === 'POST') {
    const id = path.split('/')[2];
    // Permet au test de vérifier qu'un refus d'annulation est bien signalé,
    // et non avalé en silence.
    if (refuseCancel) {
      record({ what: 'resend:cancel-refuse', id });
      return json(res, 422, { name: 'validation_error', message: 'trop tard pour annuler' });
    }
    // Reproduit le vrai comportement de Resend : un email tout juste
    // programmé n'est pas encore annulable pendant quelques secondes.
    if (cancelQueuedFois > 0) {
      cancelQueuedFois -= 1;
      record({ what: 'resend:cancel-pas-encore', id, restant: cancelQueuedFois });
      return json(res, 422, { name: 'validation_error', message: 'Email is not scheduled' });
    }
    cancelled.add(id);
    record({ what: 'resend:cancel', id });
    return json(res, 200, { object: 'email', id });
  }
  if (path === '/__refuse-cancel' && req.method === 'POST') {
    refuseCancel = url.searchParams.get('on') === '1';
    return json(res, 200, { refuseCancel });
  }
  if (path === '/__cancel-pas-encore' && req.method === 'POST') {
    cancelQueuedFois = Number(url.searchParams.get('fois') ?? '0');
    return json(res, 200, { cancelQueuedFois });
  }

  /* ---------------- Storage ---------------- */
  if (path.startsWith('/storage/v1/object/')) {
    if (path === '/storage/v1/object/move' && req.method === 'POST') {
      const { sourceKey, destinationKey } = body;
      if (!storage.has(sourceKey)) return json(res, 404, { message: 'not found' });
      storage.set(destinationKey, storage.get(sourceKey));
      storage.delete(sourceKey);
      return json(res, 200, { message: 'ok' });
    }
    if (path.startsWith('/storage/v1/object/sign/') && req.method === 'POST') {
      const paths = body.paths ?? [body.path];
      return json(
        res,
        200,
        // base64url : le chemin contient des « / » qui, encodés dans une
        // chaîne de requête, se font ré-encoder en route. Évitons-les.
        paths.map((p) => ({
          path: p,
          signedURL: `/fake-photo?p=${Buffer.from(p).toString('base64url')}`,
        })),
      );
    }
    // Le nom du bucket, quel qu'il soit, ne fait pas partie de la clé : la
    // reprise des anciennes candidatures lit dans un bucket et écrit dans un
    // autre, et ce faux stockage doit tenir les deux rôles.
    const clef = (p) =>
      decodeURIComponent(p.replace(/^\/storage\/v1\/object\/(?:authenticated\/|public\/)?[^/]+\//, ''));

    if (req.method === 'POST' || req.method === 'PUT') {
      const key = clef(path);
      storage.set(key, { size: body?.length ?? 0, bytes: Buffer.isBuffer(body) ? body : null });
      return json(res, 200, { Key: key });
    }

    if (req.method === 'GET') {
      const file = storage.get(clef(path));
      if (!file?.bytes) return json(res, 404, { message: 'objet absent' });
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': file.bytes.length });
      return res.end(file.bytes);
    }
  }

  /* ---------------- Fonctions de la base ---------------- */
  if (path === '/rest/v1/rpc/lil_ranger_photos' && req.method === 'POST') {
    const { p_member, p_ordre } = body ?? {};
    // Comme la vraie : elle refuse une photo qui n'est pas à cette
    // candidature, sinon on déplacerait celle de quelqu'un d'autre.
    const siennes = tables.lil_photos.filter((p) => p.member_id === p_member);
    if ((p_ordre ?? []).some((id) => !siennes.some((p) => p.id === id))) {
      return json(res, 400, { message: 'Une des photos n’appartient pas à cette candidature.' });
    }
    (p_ordre ?? []).forEach((id, index) => {
      const photo = tables.lil_photos.find((p) => p.id === id);
      if (photo) photo.position = index + 1;
    });
    record({ what: 'rpc:lil_ranger_photos', id: p_member, ordre: p_ordre });
    return json(res, 200, null);
  }

  /* ---------------- PostgREST ---------------- */
  if (path.startsWith('/rest/v1/')) {
    const table = path.replace('/rest/v1/', '');
    const params = url.searchParams;

    if (req.method === 'GET') {
      const refusLecture = colonneManquanteEnLecture(table, params);
      if (refusLecture) return json(res, 400, refusLecture);

      let rows = applyFilters(readTable(table), params);

      // Rien n'a été demandé, et la table est déclarée instable : on rend
      // l'ordre inverse une fois sur deux, comme le ferait une vraie base.
      if (ordreInstable.has(table) && !params.get('order')) {
        tourDeLecture += 1;
        if (tourDeLecture % 2 === 0) rows = [...rows].reverse();
      }

      if (prefer.includes('count=exact') && String(req.headers['range-unit'] ?? '') !== '') {
        // head:true → supabase-js n'attend que l'en-tête Content-Range
      }
      if (prefer.includes('count=exact')) {
        return json(res, 200, rows, { 'Content-Range': `0-${rows.length}/${rows.length}` });
      }
      if (wantsSingle) {
        if (rows.length === 0) return json(res, 406, { code: 'PGRST116', message: 'no rows' });
        return json(res, 200, rows[0]);
      }
      return json(res, 200, rows);
    }

    if (req.method === 'POST') {
      const incoming = Array.isArray(body) ? body : [body];
      for (const item of incoming) {
        const refus = colonneManquanteEnEcriture(table, item);
        if (refus) return json(res, 400, refus);
      }
      const isUpsert = prefer.includes('resolution=merge-duplicates');
      const ignoreDoublons = prefer.includes('resolution=ignore-duplicates');
      // « on_conflict=soiree_id,email » : les colonnes qui font la clé.
      const surConflit = (params.get('on_conflict') ?? '').split(',').filter(Boolean);
      const created = [];

      /** La ligne déjà présente qui porte les mêmes valeurs de clé. */
      const memeCle = (item) =>
        surConflit.length > 0 &&
        tables[table].find((existante) =>
          surConflit.every(
            (colonne) =>
              String(existante[colonne] ?? '').toLowerCase() ===
              String(item[colonne] ?? '').toLowerCase(),
          ),
        );

      for (const item of incoming) {
        if (ignoreDoublons || isUpsert) {
          const deja = memeCle(item);
          if (deja) {
            // « ignore-duplicates » n'écrit rien et ne renvoie rien : c'est
            // ce qui permet de compter ce qui a vraiment été ajouté.
            if (isUpsert) {
              Object.assign(deja, item, { updated_at: new Date().toISOString() });
              created.push(deja);
            }
            continue;
          }
        }

        if (table === 'lil_crush_likes' && violeUnLikeParManche(item)) {
          return json(res, 409, {
            code: '23505',
            message:
              'duplicate key value violates unique constraint "lil_crush_likes_un_par_manche"',
          });
        }

        if (table === 'lil_emails' && !isUpsert && violatesEmailUnique(item)) {
          return json(res, 409, {
            code: '23505',
            message: 'duplicate key value violates unique constraint "lil_emails_once_per_member"',
          });
        }
        if (table === 'lil_members' && tables.lil_members.some(
          (m) => String(m.email).toLowerCase() === String(item.email).toLowerCase(),
        )) {
          return json(res, 409, { code: '23505', message: 'duplicate key value violates unique constraint' });
        }

        // Upsert sur la clé primaire, comme PostgREST par défaut.
        if (isUpsert && item.id) {
          const existing = tables[table].find((r) => r.id === item.id);
          if (existing) {
            Object.assign(existing, item, { updated_at: new Date().toISOString() });
            created.push(existing);
            continue;
          }
        }

        if (isUpsert && table === 'lil_reviews') {
          const existing = tables.lil_reviews.find(
            (r) => r.member_id === item.member_id && r.curator_id === item.curator_id,
          );
          if (existing) {
            Object.assign(existing, item);
            created.push(existing);
            continue;
          }
        }

        const row = {
          id: item.id ?? randomUUID(),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          status: item.status ?? (table === 'lil_emails' ? 'programme' : 'nouveau'),
          form_version: item.form_version ?? 'complet',
          interests: item.interests ?? [],
          ...item,
        };
        tables[table].push(row);
        created.push(row);
        record({ what: `insert:${table}`, id: row.id });
      }

      // .single() / .maybeSingle() : PostgREST renvoie l'objet seul,
      // c'est ce dont dépend `const { data: member } = ...insert().single()`.
      if (wantsSingle) return json(res, 201, created[0] ?? null);
      return json(res, 201, created);
    }

    if (req.method === 'PATCH') {
      const refusPatch = colonneManquanteEnEcriture(table, body ?? {});
      if (refusPatch) return json(res, 400, refusPatch);

      const rows = applyFilters(readTable(table), params);
      for (const row of rows) {
        const target = tables[table].find((r) => r.id === row.id);
        if (target) Object.assign(target, body, { updated_at: new Date().toISOString() });
        record({ what: `update:${table}`, id: row.id, patch: body });
      }
      if (wantsSingle) return json(res, 200, rows[0] ?? null);
      return json(res, 200, rows);
    }

    if (req.method === 'DELETE') {
      const rows = applyFilters(readTable(table), params);
      const ids = new Set(rows.map((r) => r.id));
      tables[table] = tables[table].filter((r) => !ids.has(r.id));

      // « on delete cascade » : effacer une soirée fait tomber son crush
      // time. Sans cela, le faux serveur laisserait croire qu'on peut
      // retirer une soirée sans conséquence.
      if (table === 'lil_soirees') {
        const manches = new Set(
          tables.lil_crush_rounds.filter((r) => ids.has(r.soiree_id)).map((r) => r.id),
        );
        tables.lil_crush_rounds = tables.lil_crush_rounds.filter((r) => !ids.has(r.soiree_id));
        tables.lil_crush_matches = tables.lil_crush_matches.filter((m) => !ids.has(m.soiree_id));
        tables.lil_crush_likes = tables.lil_crush_likes.filter((l) => !manches.has(l.round_id));
        tables.lil_crush_participants = tables.lil_crush_participants.filter(
          (p) => !ids.has(p.soiree_id),
        );
        tables.lil_soiree_participants = tables.lil_soiree_participants.filter(
          (p) => !ids.has(p.soiree_id),
        );
        // « on delete set null » pour les emails : leur trace reste.
        for (const email of tables.lil_emails) {
          if (ids.has(email.soiree_id)) email.soiree_id = null;
        }
      }

      return json(res, 200, rows);
    }
  }

  /* ---------------- Image signée réellement servie ---------------- */
  if (path === '/storage/v1/fake-photo' || path === '/fake-photo') {
    const encoded = url.searchParams.get('p');
    const key = encoded ? Buffer.from(encoded, 'base64url').toString('utf8') : null;
    const file = key ? storage.get(key) : null;
    if (!file?.bytes) return json(res, 404, { message: 'photo absente' });
    // Le type suit l'extension, comme le ferait Supabase : le back-office
    // doit rencontrer un vrai image/heic pour qu'on puisse tester sa reprise.
    const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic' };
    const ext = (key.split('.').pop() ?? '').toLowerCase();
    res.writeHead(200, {
      'Content-Type': TYPES[ext] ?? 'application/octet-stream',
      'Content-Length': file.bytes.length,
    });
    return res.end(file.bytes);
  }

  /* ---------------- Introspection pour les tests ---------------- */
  if (path === '/__state') {
    return json(res, 200, {
      members: tables.lil_members,
      emails: tables.lil_emails,
      soirees: tables.lil_soirees,
      participants: tables.lil_soiree_participants,
      crushParticipants: tables.lil_crush_participants,
      crushRounds: tables.lil_crush_rounds,
      crushLikes: tables.lil_crush_likes,
      crushMatches: tables.lil_crush_matches,
      crushPush: tables.lil_crush_push,
      crushQuestionnaires: tables.lil_crush_questionnaires,
      reviews: tables.lil_reviews,
      photos: tables.lil_photos,
      curators: tables.lil_curators,
      blacklist: tables.lil_blacklist,
      sent: sentEmails,
      cancelled: [...cancelled],
      storage: [...storage.keys()],
      log,
    });
  }
  if (path === '/__reset') {
    tables.lil_members = [];
    tables.lil_photos = [];
    tables.lil_reviews = [];
    tables.lil_emails = [];
    tables.lil_soirees = [];
    tables.lil_soiree_participants = [];
    tables.lil_crush_participants = [];
    tables.lil_crush_rounds = [];
    tables.lil_crush_likes = [];
    tables.lil_crush_matches = [];
    tables.lil_crush_push = [];
    tables.lil_crush_questionnaires = [];
    tables.lil_blacklist = [];
    refuseBatch = false;
    sentEmails.length = 0;
    cancelled.clear();
    refuseCancel = false;
    cancelQueuedFois = 0;
    storage.clear();
    colonnesAbsentes.clear();
    ordreInstable.clear();
    tourDeLecture = 0;
    log.length = 0;
    return json(res, 200, { ok: true });
  }

  json(res, 404, { message: `non géré : ${req.method} ${path}` });
}

const server = createServer(async (req, res) => {
  try {
    await traiter(req, res);
  } catch (erreur) {
    // Un faux serveur qui meurt en silence ferait échouer la suite entière
    // sans dire pourquoi. On répond, et le test lit le message.
    console.error('[faux backend]', erreur);
    json(res, 400, { message: String(erreur?.message ?? erreur) });
  }
});

const PORT = Number(process.env.FAKE_PORT ?? 54321);
server.listen(PORT, () => console.log(`faux Supabase + Resend sur http://localhost:${PORT}`));
