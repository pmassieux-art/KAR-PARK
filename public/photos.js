// Catalogue local, consulté après connexion. Aucune requête image vers un tiers.
let catalog={models:{}};
export const modelKey=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
export function setPhotoCatalog(value){catalog=value&&value.models&&typeof value.models==='object'?value:{models:{}};}
export function modelPhoto(vehicle){const entry=catalog.models[modelKey(vehicle?.model)];return entry?.status==='verified'&&entry.photo?entry.photo:null;}
export const photoUrl=photo=>'/api/model-photos/'+encodeURIComponent(photo.file);
export function photoSummary(vehicles){const available=vehicles.filter(v=>modelPhoto(v)).length;return {available,missing:vehicles.length-available,total:vehicles.length};}
export function vehicleThumbnail(vehicle,esc,icon){
 const photo=modelPhoto(vehicle);
 if(!photo)return `<span class="vehicle-photo missing" title="Illustration à compléter : modèle ou photo à préciser">${icon('car')}<small>À illustrer</small></span>`;
 return `<button type="button" class="vehicle-photo" data-pro="vehicle-detail" data-id="${esc(vehicle.id)}" aria-label="Voir l’illustration de ${esc(vehicle.model)}" title="Illustration du modèle · ${esc(photo.author)} · ${esc(photo.license)}"><img src="${photoUrl(photo)}" alt="Illustration du modèle ${esc(photo.modelTitle)}" loading="lazy" decoding="async" width="112" height="72"><small>Illustration</small></button>`;
}
export function vehiclePhotoFigure(vehicle,esc){
 const photo=modelPhoto(vehicle);
 if(!photo)return '<div class="vehicle-photo-empty"><b>Illustration à compléter</b><p>Le modèle ou la photographie correspondant à ce libellé reste à préciser.</p></div>';
 return `<figure class="vehicle-photo-figure"><img src="${photoUrl(photo)}" alt="Illustration du modèle ${esc(photo.modelTitle)}" width="640" height="420"><figcaption><strong>Illustration · ${esc(photo.modelTitle)}</strong><p>Photo du modèle. La génération, la motorisation, la couleur, la carrosserie et les équipements peuvent différer de votre véhicule.</p><p>Photo : ${esc(photo.author)} · <a href="${esc(photo.licenseUrl)}" target="_blank" rel="noopener noreferrer">${esc(photo.license)}</a> · <a href="${esc(photo.source)}" target="_blank" rel="noopener noreferrer">Source Wikimedia Commons</a></p><details><summary>Crédits et provenance</summary><p>${esc(photo.title)}</p><p>${esc(photo.changes)} · Référence consultée le ${esc(photo.retrievedAt)}.</p></details></figcaption></figure>`;
}

