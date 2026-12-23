const form = document.querySelector('#intake');
const fields = form.elements;
const status = document.querySelector('#status');
const submit = form.querySelector('button[type="submit"]');
const dialog = document.querySelector('#parking-dialog');
const parkingEdit = document.querySelector('#parking-edit');
const carFields = document.querySelector('#car-fields');
const checkboxes = ['no_telegram', 'stay', 'camera', 'dinosaur', 'parking', 'parking_already_sent'];
const parkingNames = ['parking_already_sent', 'car_make', 'car_plate', 'driver_name'];
const draftKey = 'mathcool-team-2026-12-27';

let draft = {};
try { draft = JSON.parse(localStorage.getItem(draftKey) || '{}') || {}; } catch {}
const responseId = draft.id || crypto.randomUUID();
for (const [name, value] of Object.entries(draft)) {
  const field = fields.namedItem(name);
  if (!field) continue;
  if (name === 'grade') {
    const grades = Array.isArray(value) ? value : [value];
    for (const option of field) option.checked = grades.includes(option.value);
  } else if (checkboxes.includes(name)) field.checked = value;
  else field.value = value;
}

function updateFields() {
  const alternateContact = fields.no_telegram.checked;
  document.querySelector('#telegram-field').hidden = alternateContact;
  fields.telegram.disabled = alternateContact;
  document.querySelector('#contact-fields').hidden = !alternateContact;
  document.querySelector('#contact-fields').disabled = !alternateContact;
  fields.telegram.required = !alternateContact;
  fields.phone.required = alternateContact && !fields.email.value.trim();
  fields.email.required = alternateContact && !fields.phone.value.trim();
  const attending = fields.attendance.value !== 'Не смогу';
  const judge = attending && fields.role.value === 'judge';
  const staying = judge && fields.stay.checked;
  document.querySelector('#shift').hidden = !attending;
  document.querySelector('#shift-fields').disabled = !attending;
  document.querySelector('#extras').hidden = !attending;
  document.querySelector('#extra-fields').disabled = !attending;
  fields.role[0].required = fields.attendance.value === 'Да';
  document.querySelector('#judge').hidden = !judge;
  document.querySelector('#judge').disabled = !judge;
  document.querySelector('#until').hidden = !staying;
  fields.until.required = staying;
  fields.until.disabled = !staying;
  document.querySelector('#parking-fields').disabled = !attending || !fields.parking.checked;
  carFields.hidden = fields.parking_already_sent.checked;
  carFields.disabled = carFields.hidden;
  parkingEdit.hidden = !fields.parking.checked;
}

let parkingDraft;
function openParking(wasChecked) {
  parkingDraft = {
    wasChecked,
    alreadySent: fields.parking_already_sent.checked,
    details: parkingNames.slice(1).map(name => fields[name].value)
  };
  dialog.showModal();
}
function finishParking(save) {
  if (save && !fields.parking_already_sent.checked) {
    for (const name of ['car_make', 'car_plate']) {
      const field = fields[name];
      field.value = field.value.trim();
      if (!field.reportValidity()) return;
    }
  }
  if (!save) {
    fields.parking.checked = parkingDraft.wasChecked;
    fields.parking_already_sent.checked = parkingDraft.alreadySent;
    parkingNames.slice(1).forEach((name, index) => {
      fields[name].value = parkingDraft.details[index];
    });
  }
  dialog.close();
  updateFields();
  (fields.parking.checked ? parkingEdit : fields.parking).focus();
}

form.addEventListener('change', (event) => {
  updateFields();
  if (event.target === fields.parking && fields.parking.checked) openParking(false);
});
for (const name of ['phone', 'email']) fields[name].addEventListener('input', updateFields);
parkingEdit.addEventListener('click', () => openParking(true));
document.querySelector('#parking-done').addEventListener('click', () => finishParking(true));
document.querySelector('#parking-cancel').addEventListener('click', () => finishParking(false));
dialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  finishParking(false);
});
form.addEventListener('invalid', (event) => {
  if (dialog.contains(event.target) && !dialog.open) openParking(true);
}, true);
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (dialog.open) {
    finishParking(true);
    return;
  }
  const entries = new FormData(form);
  const data = Object.fromEntries(entries);
  data.grade = entries.getAll('grade');
  data.id = responseId;
  for (const name of checkboxes) data[name] = name in data;
  submit.disabled = true;
  status.textContent = 'Сохраняем ответ…';
  // Save the identifier before sending so a retry updates the same response.
  try { localStorage.setItem(draftKey, JSON.stringify(data)); } catch {}
  try {
    const response = await fetch('https://math-kluychiki.ru/mathcool-team/api', {
      method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(data)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Ответ не сохранился.');
    status.textContent = 'Ответ сохранён.';
  } catch (error) {
    status.textContent = error instanceof TypeError || error instanceof SyntaxError
      ? 'Не удалось сохранить ответ. Проверьте подключение и повторите отправку.'
      : error.message;
  } finally { submit.disabled = false; }
});
updateFields();
submit.disabled = false;
