'use strict';

const apiBase = 'https://autovalorpt-backend.onrender.com';
const form = document.getElementById('request');
const vehicle = document.getElementById('vehicle');
const contact = document.getElementById('contact');
const steps = form.querySelectorAll('.steps li');
const photoInput = document.getElementById('photos');
const photoList = document.getElementById('photo-list');
const photoStatus = document.getElementById('photo-status');
const sendStatus = document.getElementById('send-status');
const submit = document.getElementById('submit');
const back = document.getElementById('back');
const contactFields = document.getElementById('contact-fields');
const fallback = document.getElementById('fallback');
const whatsapp = document.getElementById('whatsapp');
const receipt = document.getElementById('receipt');
const photoLimit = 6 * 1024 * 1024;
const photos = [];
let preparing = false;
let sending = false;
let requestKey;

form.elements.ano.max = new Date().getFullYear();
form.hidden = false;
fetch(apiBase + '/health').catch(() => {});

function showStep(second) {
  vehicle.hidden = second;
  contact.hidden = !second;
  steps[Number(!second)].removeAttribute('aria-current');
  steps[Number(second)].setAttribute('aria-current', 'step');
  if (second) {
    const { marca, modelo, ano, km } = form.elements;
    document.getElementById('vehicle-summary').textContent =
      [marca.value, modelo.value].join(' ') + ' · ' + ano.value + ' · ' +
      Number(km.value).toLocaleString('pt-PT') + ' km';
  }
  (second ? contact : vehicle).querySelector('h2').focus();
}

function validSection(section) {
  for (const field of section.querySelectorAll('input:not([type=file]), textarea, select')) {
    if (field.type !== 'number') field.value = field.value.trim();
    field.setCustomValidity('');
    if (field.name === 'km' && field.value) {
      const km = field.value.replace(/[\u00a0\u202f]/g, ' ');
      const digits = km.replace(/[ .]/g, '');
      const valid = /^\d+$/.test(km) || /^\d{1,3}([ .])\d{3}(?:\1\d{3})?$/.test(km);
      if (valid && Number(digits) <= 9999999) {
        field.value = String(Number(digits));
      } else {
        field.setCustomValidity('Indica os quilómetros sem casas decimais. Por exemplo, 85000, 85 000 ou 85.000.');
      }
    }
    if (field.name === 'contacto' && field.value) {
      const digits = field.value.replace(/[\s()+.\-]/g, '');
      if (!/^\d{7,15}$/.test(digits)) field.setCustomValidity('Indica um número de telefone válido, com indicativo se necessário.');
    }
    if (!field.checkValidity()) {
      const details = field.closest('details');
      if (details) details.open = true;
      field.reportValidity();
      return false;
    }
  }
  return true;
}

form.addEventListener('input', event => {
  if (event.target !== photoInput) requestKey = undefined;
  if (event.target.setCustomValidity) event.target.setCustomValidity('');
});

function say(element, message, error = false) {
  element.textContent = message;
  element.classList.toggle('error', error);
  element.hidden = !message;
}

function renderPhotos() {
  photoList.replaceChildren();
  for (const [index, item] of photos.entries()) {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.textContent = item.original.name;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', 'Remover ' + item.original.name);
    remove.addEventListener('click', () => {
      if (preparing || sending) return;
      photos.splice(index, 1);
      requestKey = undefined;
      renderPhotos();
      say(photoStatus, photos.length ? 'Fotos selecionadas: ' + photos.length + '.' : 'Fotos removidas.');
      photoInput.focus();
    });
    li.append(name, remove);
    photoList.append(li);
  }
  photoList.hidden = photos.length === 0;
}

async function preparePhoto(file) {
  if (!file.type.startsWith('image/') && !/\.(jpe?g|png|heic|heif|webp|gif|avif)$/i.test(file.name)) {
    throw new Error('Escolhe fotografias da galeria em formato de imagem.');
  }
  if (!file.size) throw new Error('A foto «' + file.name + '» está vazia. Escolhe outra.');
  if (file.size < photoLimit) return file;
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 2000 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    if (!blob || blob.size >= photoLimit) throw new Error();
    return new File([blob], file.name.replace(/\.[^.]*$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch {
    throw new Error('A foto «' + file.name + '» é demasiado grande. Escolhe uma versão inferior a 6 MB.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

photoInput.addEventListener('change', async () => {
  if (preparing || sending) return;
  const selected = Array.from(photoInput.files);
  photoInput.value = '';
  if (!selected.length) return;
  if (photos.length + selected.length > 10) {
    say(photoStatus, 'Podes juntar até 10 fotos. Escolhe menos de cada vez ou remove uma das selecionadas.', true);
    return;
  }
  preparing = true;
  photoInput.disabled = submit.disabled = back.disabled = true;
  say(photoStatus, 'A preparar as fotos…');
  try {
    const additions = [];
    for (const file of selected) additions.push({ original: file, upload: await preparePhoto(file) });
    photos.push(...additions);
    requestKey = undefined;
    renderPhotos();
    say(photoStatus, 'Fotos selecionadas: ' + photos.length + '.');
  } catch (error) {
    say(photoStatus, error.message + ' Esta seleção não foi adicionada.', true);
  } finally {
    preparing = false;
    photoInput.disabled = submit.disabled = back.disabled = false;
  }
});

function requestData() {
  const data = new FormData(form);
  const notes = [
    ['Versão', data.get('versao')], ['Matrícula', data.get('matricula')], ['Caixa', data.get('caixa')]
  ].filter(([, value]) => value).map(([label, value]) => label + ': ' + value);
  if (data.get('observacoes')) notes.push(data.get('observacoes'));
  data.set('observacoes', notes.join('\n'));
  for (const item of photos) data.append('fotos', item.upload, item.upload.name);
  return data;
}

function whatsappMessage() {
  const data = requestData();
  const labels = [['marca', 'Marca'], ['modelo', 'Modelo'], ['ano', 'Ano'], ['km', 'Quilómetros'],
    ['combustivel', 'Combustível'], ['observacoes', 'Detalhes'], ['nome', 'Nome'],
    ['contacto', 'Telemóvel'], ['email', 'E-mail']];
  const lines = labels.filter(([key]) => data.get(key)).map(([key, label]) => label + ': ' + data.get(key));
  return 'Olá! Gostaria de pedir uma avaliação da minha retoma.\n\n' + lines.join('\n');
}

whatsapp.addEventListener('click', () => {
  whatsapp.href = 'https://wa.me/351965637736?text=' + encodeURIComponent(whatsappMessage());
});

back.addEventListener('click', () => {
  fallback.hidden = true;
  say(sendStatus, '');
  showStep(false);
});

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (sending || preparing) return;
  if (!vehicle.hidden) {
    if (validSection(vehicle)) showStep(true);
    return;
  }
  if (!validSection(contact)) return;
  const data = requestData();
  requestKey ??= crypto.randomUUID();
  data.set('idempotencyKey', requestKey);
  sending = true;
  contactFields.disabled = back.disabled = submit.disabled = true;
  submit.textContent = 'A enviar…';
  form.setAttribute('aria-busy', 'true');
  fallback.hidden = true;
  say(sendStatus, 'A enviar o pedido. Mantém esta página aberta.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120000);
  try {
    const response = await fetch(apiBase + '/api/avaliacoes', {
      method: 'POST', body: data, signal: controller.signal
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.ok !== true || !result.id) {
      if (response.status === 413) throw new Error('As fotos excedem o limite de envio. Remove algumas fotos e tenta de novo.');
      throw new Error('Não conseguimos confirmar a receção do pedido. Os teus dados continuam aqui.');
    }
    const reference = String(result.id);
    document.getElementById('reference').textContent = 'Referência: ' + reference;
    const share = document.getElementById('share-reference');
    share.hidden = result.notificado !== false;
    document.getElementById('receipt-message').textContent = share.hidden
      ? 'A equipa AutoValorPT vai analisar a tua retoma e contactar-te.'
      : 'O teu pedido ficou guardado. Para avisares a equipa, partilha a referência pelo WhatsApp.';
    if (!share.hidden) {
      share.href = 'https://wa.me/351965637736?text=' + encodeURIComponent('Olá! Enviei um pedido de avaliação de retoma. A referência é ' + reference + '.');
    }
    requestKey = undefined;
    form.hidden = true;
    receipt.hidden = false;
    document.getElementById('receipt-title').focus();
    form.reset();
    photos.length = 0;
    renderPhotos();
  } catch (error) {
    const message = error.name === 'AbortError' || error instanceof TypeError
      ? 'A ligação terminou sem confirmação. Os teus dados continuam aqui.' : error.message;
    say(sendStatus, message, true);
    fallback.hidden = false;
  } finally {
    clearTimeout(timer);
    sending = false;
    contactFields.disabled = back.disabled = submit.disabled = false;
    submit.textContent = 'Enviar pedido de avaliação';
    form.removeAttribute('aria-busy');
  }
});

document.getElementById('restart').addEventListener('click', () => {
  say(sendStatus, '');
  say(photoStatus, '');
  fallback.hidden = true;
  receipt.hidden = true;
  vehicle.querySelector('details').open = false;
  form.hidden = false;
  showStep(false);
});
