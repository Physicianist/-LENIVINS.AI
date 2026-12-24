'use strict';

const byId = id => document.getElementById(id);
const decimal = value => value.toFixed(1).replace('.', ',');
const months = ['Июнь', 'Июль', 'Август'];
const traffic = { hot: [9, 14, 18], warm: [92, 127, 176] };
const cohorts = {
  warm: { name: 'Тёплые', reached: [100, 64, 18, 7] },
  hot: { name: 'Горячие', reached: [100, 82, 61, 43] }
};

function bindSwitch(key, update) {
  const buttons = document.querySelectorAll('[data-' + key + ']');
  for (const button of buttons) {
    button.addEventListener('click', () => {
      for (const option of buttons) option.setAttribute('aria-pressed', option === button);
      update(button.dataset[key]);
    });
    if (button.getAttribute('aria-pressed') === 'true') update(button.dataset[key]);
  }
}

for (const [kind, values] of Object.entries(traffic)) {
  const chart = byId(kind + '-chart');
  const max = Math.max(...values);
  values.forEach((value, index) => {
    const column = document.createElement('div');
    column.className = 'column';
    column.innerHTML = `<div class="bar" data-${kind}-bar="${index}" style="height:${value * 100 / max}%">
      <b>${value}</b></div><span>${months[index]}</span>`;
    chart.append(column);
  });
}

bindSwitch('month', selected => {
  const index = Number(selected);
  for (const [kind, values] of Object.entries(traffic)) {
    const growth = (values[index] / values[0] - 1) * 100;
    byId(kind + '-growth').textContent = index === 0 ? 'База' :
      '+' + growth.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + '%';
    const columns = byId(kind + '-chart').children;
    for (let i = 0; i < columns.length; i++) columns[i].classList.toggle('chosen', i === index);
  }
});

const stages = ['Начали диалог', 'Заказ или взнос', 'Полная оплата за 14 дней'];
bindSwitch('funnel', kind => {
  const { reached } = cohorts[kind];
  const [, conversations, orders] = reached;
  const losses = stages.map((_, i) => reached[i] - reached[i + 1]);
  byId('stages').replaceChildren(...stages.map((name, i) => {
    const count = reached[i + 1];
    const row = document.createElement('div');
    row.className = losses[i] === Math.max(...losses) ? 'stage bottleneck' : 'stage';
    row.innerHTML = `<span>${name}</span>
      <div class="track" aria-hidden="true"><i style="width:${count}%"></i><i style="width:${losses[i]}%"></i></div>
      <b>${count}</b><strong>−${losses[i]}</strong>`;
    return row;
  }));
  byId('loss-count').textContent = conversations - orders;
  byId('loss-base').textContent = conversations;
  byId('conversion').textContent = Math.round(orders * 100 / conversations) + '%';
  byId('conversion-target').textContent = kind === 'warm' ? '→ цель 36%' : '';
});

const dailyWork = 48;
const hoursPerShift = 7;
const minimumTeam = Math.ceil(dailyWork / hoursPerShift);
const slider = byId('managers');

function calculateStaff() {
  const count = Number(slider.value);
  const week = Number(document.querySelector('[data-week][aria-pressed="true"]').dataset.week);
  const capacity = count * hoursPerShift;
  const difference = capacity - dailyWork;
  const shifts = count * 7;
  const staff = Math.ceil(shifts / week);
  const fewerShifts = (staff - 1) * week;
  const status = byId('status');
  slider.style.setProperty('--fill', (count - slider.min) / (slider.max - slider.min) * 100 + '%');
  byId('manager-count').textContent = count;
  byId('load').textContent = decimal(dailyWork / count);
  byId('capacity').textContent = capacity;
  status.textContent = count < minimumTeam ? 'Дефицит' : count === minimumTeam ? 'Баланс' : 'Резерв';
  status.parentElement.classList.toggle('negative', difference < 0);
  byId('gap').textContent = difference < 0 ? `Не хватает ${-difference} ч в день` : `Запас ${difference} ч в день`;
  byId('roster-title').textContent = `Штат при графике ${week}/${7 - week}`;
  byId('staff-total').textContent = staff;
  byId('staff-reserve').textContent = staff + 2;
  const operation = shifts % week ? 'округляем вверх до ' + staff : 'получаем ' + staff;
  byId('formula').textContent = `${count} × 7 дней = ${shifts} смен в неделю. Каждый работает ${week} смен. Делим ${shifts} на ${week} и ${operation}.`;
  byId('shortfall').textContent = `Если взять на человека меньше, получится ${staff - 1} × ${week} = ${fewerShifts} смен из ${shifts}.`;
}

slider.addEventListener('input', calculateStaff);
bindSwitch('week', calculateStaff);
