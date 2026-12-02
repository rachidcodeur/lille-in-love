'use client';

import { useCallback, useRef, useState } from 'react';
import { photoTimeout } from '@/lib/photo-timeout';
import { decoder, estHeic, versJpeg } from '@/lib/heic';
import { formatDe } from '@/lib/format-image';
import { PHOTO_INPUT_MAX_BYTES, PHOTO_FORMATS } from '@/lib/photo-limits';

export type UploadedPhoto = {
  /** Identifiant local, le temps de l'affichage. */
  key: string;
  previewUrl: string;
  /** Chemin renvoyé par /api/upload — c'est lui qu'on envoie à la soumission. */
  path?: string;
  mimeType?: string;
  sizeBytes?: number;
  status: 'envoi' | 'pret' | 'echec';
  error?: string;
};

type Props = {
  apiBase: string;
  photos: UploadedPhoto[];
  max: number;
  onChange: (photos: UploadedPhoto[]) => void;
  error?: string;
};

// « image/* » plutôt qu'une liste : sur iPhone, restreindre les types pousse
// le sélecteur à proposer « Parcourir » plutôt que la photothèque, et certains
// Android ne déclarent aucun type pour un HEIC — il serait alors refusé avant
// même d'être lu. Le format réel est vérifié à la lecture, puis sur le serveur.
const ACCEPT = 'image/*';

/**
 * Met une photo en état d'être envoyée.
 *
 * Deux problèmes d'un coup : le poids (4 à 10 Mo sur un téléphone) et le
 * format. Le HEIC de l'iPhone n'est lisible que par Safari : converti ici en
 * JPEG, il s'affiche ensuite partout — dans la vignette, dans le back-office,
 * et dans le navigateur du curateur.
 *
 * Si rien ne parvient à décoder le fichier, on renvoie l'original : une
 * candidature ne se perd pas pour un format.
 */
async function preparer(fichier: File): Promise<File> {
  try {
    const heic = await estHeic(fichier, fichier.name);

    // Une petite photo déjà lisible partout n'a aucune raison d'être retouchée.
    const format = formatDe(new Uint8Array(await fichier.slice(0, 64).arrayBuffer()));
    const standard = ['image/jpeg', 'image/png', 'image/webp'].includes(format?.mimeType ?? '');
    if (standard && fichier.size < 900 * 1024) return fichier;

    const bitmap = await decoder(fichier, heic);
    if (!bitmap) return fichier;

    let jpeg: File | null;
    try { jpeg = await versJpeg(bitmap, fichier.name); }
    finally { bitmap.close(); }

    if (!jpeg) return fichier;
    // Ne pas alourdir : une photo déjà légère et lisible reste telle quelle.
    return standard && jpeg.size >= fichier.size ? fichier : jpeg;
  } catch {
    return fichier;
  }
}

export function PhotoUpload({ apiBase, photos, max, onChange, error }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const originals = useRef(new Map<string, File>());
  const pending = useRef(Promise.resolve());

  // Les envois se terminent dans le désordre et peuvent aboutir avant le
  // re-rendu de React. On tient donc la liste à jour dans une ref, mise à
  // jour au moment même où on la publie : sans cela, un envoi rapide
  // s'appliquerait à une liste qui ne contient pas encore sa photo, et la
  // vignette resterait bloquée sur « Envoi… ».
  const latest = useRef(photos);
  latest.current = photos;

  const commit = useCallback(
    (next: UploadedPhoto[]) => {
      latest.current = next;
      onChange(next);
    },
    [onChange],
  );

  const upload = useCallback(
    async (file: File, key: string) => {
      const patch = (update: Partial<UploadedPhoto>) => {
        commit(latest.current.map((p) => (p.key === key ? { ...p, ...update } : p)));
      };

      let stage = 'preparation';
      const report = (code: string) => {
        void fetch(`${apiBase}/api/upload/diagnostic`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ stage, code, bytes: file.size, mime: file.type.slice(0, 80),
            device: /iPhone|iPad/i.test(navigator.userAgent) ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : 'other' })
        }).catch(() => {});
      };
      try {
        if (!latest.current.some((p) => p.key === key)) return;
        const prepared = await photoTimeout(preparer(file), 30_000, 'PREPARATION_TIMEOUT').catch((error) => {
          if (error instanceof Error && error.message === 'PREPARATION_TIMEOUT') {
            report('PREPARATION_TIMEOUT');
            return file; // Le serveur prend le relais, sans bloquer les autres photos.
          }
          throw error;
        });
        stage = 'upload';
        if (!latest.current.some((p) => p.key === key)) return;

        // La vignette montrait le fichier d'origine : un HEIC n'y apparaît
        // pas hors de Safari. Une fois converti, on la remplace — la personne
        // voit enfin ce qu'elle vient de choisir.
        if (prepared !== file) {
          const ancienne = latest.current.find((p) => p.key === key)?.previewUrl;
          patch({ previewUrl: URL.createObjectURL(prepared) });
          if (ancienne) URL.revokeObjectURL(ancienne);
        }

        if (prepared.size > PHOTO_INPUT_MAX_BYTES) {
          patch({ status: 'echec', error: 'Photo trop lourde (50 Mo max).' });
          return;
        }

        const body = new FormData();
        body.append('file', prepared);

        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 120_000);
        let response: Response;
        let payload: { path?: string; mimeType?: string; sizeBytes?: number; previewUrl?: string; error?: string };
        try {
          response = await fetch(`${apiBase}/api/upload`, { method: 'POST', body, signal: controller.signal });
          payload = await response.json().catch(() => ({}));
        } finally {
          window.clearTimeout(timeout);
        }

        if (!response.ok || !payload.path) {
          report(`HTTP_${response.status}`);
          patch({ status: 'echec', error: payload.error ?? (response.status === 413
            ? 'Le serveur refuse le poids de cette photo. Essaie une version plus légère.'
            : 'Envoi impossible pour le moment. Réessaie.') });
          return;
        }

        const previousPreview = latest.current.find((p) => p.key === key)?.previewUrl;
        patch({
          status: 'pret',
          path: payload.path,
          mimeType: payload.mimeType,
          sizeBytes: payload.sizeBytes,
          ...(payload.previewUrl ? { previewUrl: payload.previewUrl } : {}),
        });
        if (payload.previewUrl && previousPreview) URL.revokeObjectURL(previousPreview);
        originals.current.delete(key);
      } catch (error) {
        const timeout = error instanceof Error && error.name === 'AbortError';
        report(timeout ? 'UPLOAD_TIMEOUT' : 'NETWORK');
        patch({ status: 'echec', error: timeout
          ? 'L’envoi prend trop de temps. Vérifie ta connexion, puis réessaie avec une photo plus légère.'
          : 'Connexion interrompue. Vérifie ton réseau puis appuie sur Réessayer.' });
      }
    },
    [apiBase, commit],
  );

  const accept = useCallback(
    (fileList: FileList | null) => {
      if (!fileList?.length) return;

      const room = max - latest.current.length;
      if (room <= 0) return;

      const incoming: UploadedPhoto[] = [];
      const queue: { file: File; key: string }[] = [];

      for (const file of Array.from(fileList).slice(0, room)) {
        const key = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        if (file.size > PHOTO_INPUT_MAX_BYTES) {
          incoming.push({
            key,
            previewUrl: '',
            status: 'echec',
            error: 'Fichier trop lourd (50 Mo max).',
          });
          continue;
        }
        incoming.push({ key, previewUrl: URL.createObjectURL(file), status: 'envoi' });
        originals.current.set(key, file);
        queue.push({ file, key });
      }

      // La liste d'abord, les envois ensuite.
      commit([...latest.current, ...incoming]);
      // Une conversion à la fois : plusieurs HEIC simultanés peuvent saturer un téléphone.
      for (const item of queue) {
        pending.current = pending.current.then(() => upload(item.file, item.key));
      }
    },
    [max, commit, upload],
  );

  const remove = (key: string) => {
    originals.current.delete(key);
    const target = latest.current.find((p) => p.key === key);
    if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
    commit(latest.current.filter((p) => p.key !== key));
  };

  const full = photos.length >= max;

  return (
    <div>
      {!full && (
        <div
          className="lil-dropzone"
          role="button"
          tabIndex={0}
          data-dragging={dragging}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            accept(event.dataTransfer.files);
          }}
        >
          <p className="lil-dropzone-title">
            {photos.length === 0 ? 'Choisis tes photos' : 'Ajouter une autre photo'}
          </p>
          <p className="lil-dropzone-sub">
            {PHOTO_FORMATS} — 50 Mo maximum par photo. {max - photos.length} restante
            {max - photos.length > 1 ? 's' : ''}
          </p>
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(event) => {
          accept(event.target.files);
          // Permet de re-choisir le même fichier après l'avoir retiré.
          event.target.value = '';
        }}
      />

      {photos.length > 0 && (
        <div className="lil-thumbs">
          {photos.map((photo) => (
            <div className="lil-thumb" key={photo.key}>
              {photo.previewUrl && <img src={photo.previewUrl} alt="" />}
              {photo.status !== 'pret' && (
                <div className="lil-thumb-progress">
                  {photo.status === 'envoi' ? 'Préparation et envoi…' : (photo.error ?? 'Échec')}
                  {photo.status === 'echec' && originals.current.has(photo.key) && (
                    <button type="button" className="lil-thumb-retry" onClick={() => {
                      const file = originals.current.get(photo.key);
                      if (!file) return;
                      commit(latest.current.map((p) => p.key === photo.key ? { ...p, status: 'envoi', error: undefined } : p));
                      pending.current = pending.current.then(() => upload(file, photo.key));
                    }}>Réessayer</button>
                  )}
                </div>
              )}
              <button
                type="button"
                className="lil-thumb-remove"
                aria-label="Retirer cette photo"
                onClick={() => remove(photo.key)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      {error && (
        <p className="lil-error" role="alert">
          <span aria-hidden="true">↳</span>
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
